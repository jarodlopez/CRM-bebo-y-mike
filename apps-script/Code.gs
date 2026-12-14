/**
 * CRM Bebo y Mike -> Hoja "Reporte Bebo & Mike - Invicta" (Apps Script Web App)
 * Vive dentro del archivo de Invicta (Extensiones -> Apps Script). El CRM (Vercel + Firestore) le manda actualizaciones por POST.
 *
 * Qué hace:
 *  - action 'syncLeads': escribe/actualiza TODOS los leads (en cualquier estatus) en la tabla "Agendamientos <Mes>" (mismo formato de Invicta).
 *    Si el lead ya está (por CRM ID, o por nombre en una fila sin ID) actualiza esa fila; si no, lo agrega en la primera fila en blanco
 *    de la tabla (según la columna Prospecto), respetando el vendedor por defecto de la plantilla.
 *    Asistencia y Cierre - Pago solo se escriben si el CRM trae un valor (normalmente los llena el dealer).
 *  - action 'pullLeads': devuelve las filas de las tablas (las que agregue el dealer incluidas) para que el CRM las incorpore.
 *  - action 'publicarFdl': llena "Reporte FDL <Mes>" (Nuevos contactos, Seguimientos, Llamadas propuestas, Llamadas agendadas)
 *    solo en los días con actividad; los demás días no se tocan.
 *
 * Implementación: Ejecutar como "Yo" · Acceso "Cualquier persona". La seguridad la da el token de Firebase + ALLOWED_EMAILS.
 */

// ====== CONFIGURACIÓN ======
var INVICTA_ID = '164xdW2Wu3ms5U1CYMI8yTxhBWvnEdd3Ag8HsVC4SowU'; // archivo "Reporte Bebo & Mike - Invicta"
var FIREBASE_API_KEY = 'AIzaSyAiGCI0QpjJn5EB_m2a0Ndzvjwvf8S87Sw'; // clave web pública del proyecto crmbeboymike
var ALLOWED_EMAILS = ['jlopez@invictabp.com'];                    // mismos correos de firestore.rules
var AGENDADAS_ = ['Confirmación de cita', 'En proceso de documentos', 'Ganado']; // estatus que se marcan "SI ✅" en Agendamiento
var DEFAULT_CANAL_ = 'Campañas Meta', DEFAULT_FUENTE_ = 'Form';
var MESES_ = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

// La tabla de cada "Agendamientos <Mes>" empieza en B9. Las primeras 8 columnas son las de Invicta; las del CRM van a la derecha.
var FIRST_ROW_ = 9, START_COL_ = 2;
var COLS_ = [['nombre', 'Prospecto'], ['canal', 'Canal'], ['fuente', 'Fuente'], ['agendamiento', 'Agendamiento'], ['asistencia', 'Asistencia'],
  ['cierre', 'Cierre - Pago'], ['vendedor', 'Vendedor Asignado'], ['notas', 'Notas Adicionales'],
  ['etapa', 'Estatus'], ['telefono', 'Teléfono'], ['correo', 'Correo electrónico'], ['fecha', 'Fecha de registro'], ['proximo', 'Próximo seguimiento'],
  ['ultimo', 'Última gestión'], ['mes', 'Mes de cita'], ['id', 'CRM ID'],
  ['llamadas', 'Llamadas'], ['whatsapps', 'WhatsApp enviados'], ['emails', 'Emails enviados'], ['ultIntento', 'Último intento'], ['intentosDia', 'Intentos ese día'],
  ['vehiculo', 'Vehículo de interés'], ['citaFecha', 'Fecha y hora de la cita'], ['proxAccion', 'Próxima acción'], ['reactivado', 'Reactivación'], ['ultResultado', 'Último resultado']];
var COL_ = {};
COLS_.forEach(function (c, i) { COL_[c[0]] = i; });

// ====== PUNTO DE ENTRADA ======
function doGet() { return json_({ ok: true, info: 'API de la hoja activa. El CRM la llama con POST.' }); }
function json_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
function AuthError_(msg) { this.message = msg; this.isAuth = true; }

/** Valida el ID token de Firebase y devuelve el correo (minúsculas). Cachea 5 min. */
function verifyToken_(idToken) {
  if (!idToken) throw new AuthError_('Inicia sesión para continuar');
  var cache = CacheService.getScriptCache();
  var key = 'tk_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, idToken)).substring(0, 40);
  var hit = cache.get(key);
  if (hit) return hit;
  var res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FIREBASE_API_KEY, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify({ idToken: idToken })
  });
  if (res.getResponseCode() !== 200) throw new AuthError_('Sesión no válida o vencida');
  var users = JSON.parse(res.getContentText()).users || [];
  if (!users.length || !users[0].email || users[0].disabled) throw new AuthError_('Sesión no válida');
  var email = String(users[0].email).toLowerCase();
  cache.put(key, email, 300);
  return email;
}

/** El CRM manda texto JSON (text/plain, evita el preflight de CORS): { token, action, ... } */
function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    var email = verifyToken_(req.token);
    if (ALLOWED_EMAILS.map(function (x) { return String(x).toLowerCase(); }).indexOf(email) === -1) throw new AuthError_('Tu correo no tiene acceso');
    var actions = { ping: ping_, syncLeads: syncLeads_, pullLeads: pullLeads_, publicarFdl: publicarFdl_, borrarLeads: borrarLeads_ };
    if (!actions.hasOwnProperty(req.action)) throw new Error('Acción no permitida');
    var lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try { return json_({ ok: true, result: actions[req.action](req) }); } finally { lock.releaseLock(); }
  } catch (err) {
    return json_({ ok: false, error: (err && err.message) || String(err), auth: !!(err && err.isAuth) });
  }
}
function ping_() { return { archivo: ss_().getName() }; }

// ====== UTILIDADES ======
function ss_() { return SpreadsheetApp.openById(INVICTA_ID); }
function tz_() { return Session.getScriptTimeZone(); }
function todayKey_() { return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd'); }
function mesIdx_() { return +todayKey_().substring(5, 7) - 1; }
function norm_(v) { return String(v || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim(); }
function colLetter_(n) { var s = ''; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
function esAgendada_(etapa) { return AGENDADAS_.indexOf(etapa) !== -1; }
function agendFor_(etapa) { return esAgendada_(etapa) ? 'SI ✅' : etapa === 'Perdido' ? 'NO 🚫' : ''; }

/** "Agendamientos Diciembre" -> '2026-12' (los meses recientes son de este año, los que están "adelante" del siguiente). */
function tabMes_(name) {
  var m = /^Agendamientos (\S+)$/.exec(name);
  if (!m) return '';
  var idx = MESES_.indexOf(m[1]);
  if (idx === -1) return '';
  var cur = new Date(), y = idx >= cur.getMonth() - 6 ? cur.getFullYear() : cur.getFullYear() + 1;
  return y + '-' + ('0' + (idx + 1)).slice(-2);
}
function leadTabs_() { return ss_().getSheets().filter(function (sh) { return !!tabMes_(sh.getName()); }); }

function copiarPestana_(ss, origen, nuevo) {
  var tpl = ss.getSheetByName(origen);
  if (!tpl) throw new Error('No encuentro la pestaña "' + origen + '" en el archivo de Invicta');
  var sh = tpl.copyTo(ss);
  sh.setName(nuevo);
  return sh;
}
/** Encabezados propios del CRM a la derecha de la tabla (una sola vez por pestaña). */
function ensureHeaders_(sh) {
  var col = START_COL_ + 8, needCols = START_COL_ + COLS_.length - 1;
  if (sh.getMaxColumns() < needCols) sh.insertColumnsAfter(sh.getMaxColumns(), needCols - sh.getMaxColumns());
  if (String(sh.getRange(FIRST_ROW_ - 1, needCols).getValue()).trim() !== '') return;
  var extra = COLS_.slice(8).map(function (c) { return c[1]; });
  sh.getRange(FIRST_ROW_ - 1, col, 1, extra.length).setValues([extra]).setFontWeight('bold');
  try {
    [COL_.telefono, COL_.mes, COL_.citaFecha].forEach(function (c) { sh.getRange(FIRST_ROW_, START_COL_ + c, sh.getMaxRows() - FIRST_ROW_ + 1, 1).setNumberFormat('@'); });
    sh.hideColumns(START_COL_ + COL_.mes, 2); // "Mes de cita" y "CRM ID" son técnicas
  } catch (e) { /* formato: opcional */ }
}
/** Pestaña "Agendamientos <Mes>" (0 = enero). Si no existe se copia de "Agendamientos Plantilla Base". */
function leadTab_(idx) {
  var ss = ss_(), name = 'Agendamientos ' + MESES_[idx], sh = ss.getSheetByName(name);
  if (!sh) sh = copiarPestana_(ss, 'Agendamientos Plantilla Base', name);
  ensureHeaders_(sh);
  return sh;
}

// ====== OPCIONES DE LOS DESPLEGABLES (salen de la plantilla) ======
function listFromValidation_(dv) {
  try {
    if (!dv) return [];
    var t = dv.getCriteriaType(), v = dv.getCriteriaValues(), C = SpreadsheetApp.DataValidationCriteria;
    if (t === C.VALUE_IN_LIST) return (v[0] || []).map(String);
    if (t === C.VALUE_IN_RANGE) {
      var out = [];
      v[0].getValues().forEach(function (r) { r.forEach(function (x) { if (String(x).trim()) out.push(String(x)); }); });
      return out;
    }
  } catch (e) { /* sin lista */ }
  return [];
}
function opciones_() {
  var op = { canal: [], fuente: [] }, tpl = ss_().getSheetByName('Agendamientos Plantilla Base');
  if (tpl) {
    try {
      var dv = tpl.getRange(FIRST_ROW_, START_COL_ + 1, 1, 2).getDataValidations()[0];
      op.canal = listFromValidation_(dv[0]); op.fuente = listFromValidation_(dv[1]);
    } catch (e) { /* sin validaciones */ }
  }
  return op;
}
/** Valor permitido por el desplegable (sin importar mayúsculas); si no está en la lista, el valor por defecto. */
function enLista_(v, lista, def) {
  var n = norm_(v);
  if (!lista.length) return v || def;
  for (var i = 0; i < lista.length; i++) if (norm_(lista[i]) === n) return lista[i];
  return def;
}

// ====== LEADS -> "Agendamientos <Mes>" ======
function readTab_(sh) {
  var max = Math.max(sh.getMaxRows() - FIRST_ROW_ + 1, 1);
  return sh.getRange(FIRST_ROW_, START_COL_, max, COLS_.length).getValues();
}
/** Primera fila libre según la columna Prospecto (las filas en blanco de la plantilla traen vendedor por defecto: no cuentan). */
function nextFree_(vals) {
  var last = -1;
  vals.forEach(function (r, i) { if (String(r[COL_.nombre]).trim()) last = i; });
  return FIRST_ROW_ + last + 1;
}
/** Combina el lead del CRM con la fila existente (o vacía): solo pisa lo que es del CRM; Asistencia y Cierre quedan como están. */
function mergeRow_(old, l, mes, op) {
  var r = old ? old.slice() : COLS_.map(function () { return ''; });
  r[COL_.nombre] = String(l.nombre || '').trim();
  r[COL_.canal] = enLista_(l.canal, op.canal, DEFAULT_CANAL_);
  r[COL_.fuente] = enLista_(l.formulario, op.fuente, DEFAULT_FUENTE_);
  r[COL_.agendamiento] = agendFor_(l.etapa);
  var v = String(l.vendedor || '').trim();
  if (v && v !== 'Unassigned') r[COL_.vendedor] = v; // sin vendedor: se respeta el de la plantilla
  r[COL_.notas] = String(l.notas || '').substring(0, 500);
  r[COL_.etapa] = l.etapa || '';
  r[COL_.telefono] = String(l.telefono || '');
  r[COL_.correo] = String(l.correo || '');
  r[COL_.fecha] = String(l.fecha || '');
  r[COL_.proximo] = String(l.proximo || '');
  r[COL_.ultimo] = String(l.ultimo || '');
  ['llamadas', 'whatsapps', 'emails', 'intentosDia'].forEach(function (k) { if (l[k] !== undefined && l[k] !== null && l[k] !== '') r[COL_[k]] = Number(l[k]) || 0; });
  if (String(l.ultIntento || '').trim()) r[COL_.ultIntento] = String(l.ultIntento);
  if (String(l.ultResultado || '').trim()) r[COL_.ultResultado] = String(l.ultResultado);
  r[COL_.vehiculo] = String(l.vehiculo || '');
  r[COL_.citaFecha] = String(l.citaFecha || '');
  r[COL_.proxAccion] = String(l.proxAccion || '');
  r[COL_.reactivado] = String(l.reactivado || '');
  // Asistencia y Cierre - Pago los llena el dealer en la hoja: el CRM solo los escribe si trae un valor
  if (String(l.asistencia || '').trim()) r[COL_.asistencia] = String(l.asistencia).trim();
  if (String(l.cierre || '').trim()) r[COL_.cierre] = String(l.cierre).trim();
  if (!r[COL_.mes]) r[COL_.mes] = mes;
  r[COL_.id] = String(l.id);
  return r;
}

/**
 * req.leads = [{ id, nombre, canal, formulario, etapa, propietario->vendedor, telefono, correo, fecha, proximo, ultimo, notas }]
 * Todos los leads quedan en la hoja: el que no está se agrega en la primera fila libre; el que ya está se actualiza en su fila.
 */
function syncLeads_(req) {
  var leads = req.leads || [], op = opciones_(), tabs = {}, byId = {}, byName = {};
  leadTabs_().forEach(function (sh) {
    ensureHeaders_(sh); // por si la pestaña se creó con una versión anterior (menos columnas)
    var vals = readTab_(sh);
    tabs[sh.getName()] = { sh: sh, vals: vals, mes: tabMes_(sh.getName()), dirty: {}, add: [] };
    vals.forEach(function (r, i) {
      if (!String(r[COL_.nombre]).trim()) return;
      var ref = { tab: sh.getName(), i: i };
      if (String(r[COL_.id])) byId[String(r[COL_.id])] = ref;
      // también por nombre: filas con un ID antiguo (de la versión anterior) se reutilizan en vez de duplicarse
      if (!byName[norm_(r[COL_.nombre])]) byName[norm_(r[COL_.nombre])] = ref;
    });
  });
  var cur = null, res = { nuevos: 0, actualizados: 0, omitidos: 0 }, curName = 'Agendamientos ' + MESES_[mesIdx_()];
  leads.forEach(function (l) {
    if (!l || !l.id || !String(l.nombre || '').trim()) { res.omitidos++; return; }
    var ref = byId[String(l.id)] || byName[norm_(l.nombre)];
    if (ref) { // ya está: se actualiza en su fila
      var t = tabs[ref.tab];
      t.vals[ref.i] = mergeRow_(t.vals[ref.i], l, t.mes, op);
      t.dirty[ref.i] = 1;
      byId[String(l.id)] = ref;
      res.actualizados++;
    } else { // nuevo (en cualquier estatus): va a la primera fila libre del mes actual
      if (!cur) {
        var sh = leadTab_(mesIdx_());
        cur = tabs[sh.getName()] = tabs[sh.getName()] || { sh: sh, vals: readTab_(sh), mes: tabMes_(sh.getName()), dirty: {}, add: [] };
        cur.next = nextFree_(cur.vals); curName = sh.getName();
      }
      var idx = cur.next - FIRST_ROW_;
      while (cur.vals.length <= idx) cur.vals.push(COLS_.map(function () { return ''; }));
      cur.vals[idx] = mergeRow_(cur.vals[idx], l, cur.mes, op); // conserva el vendedor por defecto de esa fila
      cur.add.push(idx); cur.next++;
      byId[String(l.id)] = { tab: curName, i: idx };
      res.nuevos++;
    }
  });
  Object.keys(tabs).forEach(function (n) {
    var t = tabs[n], sh = t.sh;
    var need = FIRST_ROW_ + t.vals.length - 1;
    if (t.add.length && sh.getMaxRows() < need) sh.insertRowsAfter(sh.getMaxRows(), need - sh.getMaxRows());
    Object.keys(t.dirty).concat(t.add).forEach(function (i) { sh.getRange(FIRST_ROW_ + +i, START_COL_, 1, COLS_.length).setValues([t.vals[i]]); });
  });
  return res;
}

/** req.ids = CRM IDs de leads eliminados en el CRM: se vacía su fila en la tabla (el vendedor por defecto de la plantilla se conserva). */
function borrarLeads_(req) {
  var ids = {}, n = 0;
  (req.ids || []).forEach(function (i) { ids[String(i)] = 1; });
  leadTabs_().forEach(function (sh) {
    var vals = readTab_(sh);
    vals.forEach(function (r, i) {
      if (!String(r[COL_.id]) || !ids[String(r[COL_.id])]) return;
      var blank = COLS_.map(function () { return ''; });
      blank[COL_.vendedor] = r[COL_.vendedor]; // el de la plantilla
      sh.getRange(FIRST_ROW_ + i, START_COL_, 1, COLS_.length).setValues([blank]);
      n++;
    });
  });
  return { borrados: n };
}

// ====== HOJA -> CRM ======
function cell_(k, v) {
  if (v instanceof Date) {
    if (k === 'citaFecha') return Utilities.formatDate(v, tz_(), "yyyy-MM-dd'T'HH:mm");
    if (k === 'fecha') return Utilities.formatDate(v, tz_(), 'MM/dd/yyyy h:mma').toLowerCase();
    return Utilities.formatDate(v, tz_(), 'yyyy-MM-dd');
  }
  return v === null || v === undefined ? '' : String(v).trim();
}
/** Estatus de una fila que escribió el dealer (sin estatus): Agendamiento SI -> según Cierre; NO -> Perdido; vacío -> Nuevo. */
function stageDesdeHoja_(r) {
  var ag = norm_(r.agendamiento);
  if (/^si/.test(ag)) return /^si/.test(norm_(r.cierre)) ? 'Ganado' : /proceso/.test(norm_(r.cierre)) ? 'En proceso de documentos' : 'Confirmación de cita';
  return /^no/.test(ag) ? 'Perdido' : 'Nuevo';
}
/** Todas las filas de las tablas "Agendamientos <Mes>" (con su CRM ID si lo tienen; las del dealer vienen sin ID). No escribe nada. */
function pullLeads_() {
  var out = [];
  leadTabs_().forEach(function (sh) {
    ensureHeaders_(sh);
    readTab_(sh).forEach(function (r) {
      if (!String(r[COL_.nombre]).trim()) return;
      var o = { tab: sh.getName() };
      COLS_.forEach(function (c, i) { o[c[0]] = cell_(c[0], r[i]); });
      o.fuente = o.fuente || '';
      if (!o.etapa) o.etapa = stageDesdeHoja_(o);
      out.push(o);
    });
  });
  return { filas: out };
}

// ====== REPORTE FDL ======
/**
 * req = { mes: '2026-12', dias: { '2026-12-14': { nuevos, seg, prop, agend }, ... } }
 * Solo escribe los días con actividad (<= hoy); lo que ya tengan cargado los otros días no se toca.
 */
function publicarFdl_(req) {
  var mes = /^\d{4}-\d{2}$/.test(req.mes || '') ? req.mes : todayKey_().substring(0, 7);
  var dias = req.dias || {}, y = +mes.substring(0, 4), mo = +mes.substring(5) - 1, dim = new Date(y, mo + 1, 0).getDate();
  var nombre = MESES_[mo], name = 'Reporte FDL ' + nombre, ss = ss_();
  var sh = ss.getSheetByName(name) || copiarPestana_(ss, 'Plantilla Base', name);
  var weeks = [], w = null;
  for (var i = 1; i <= dim; i++) { // semanas L-V; cada celda es la fecha del día
    var dow = new Date(y, mo, i).getDay();
    if (dow < 1 || dow > 5) continue;
    if (!w || dow === 1) { w = [null, null, null, null, null]; weeks.push(w); }
    w[dow - 1] = mes + '-' + ('0' + i).slice(-2);
  }
  var nW = weeks.length, bloques = Math.max(nW, 4), totalCol = 3 + 5 * bloques, today = todayKey_();
  if (sh.getMaxColumns() < totalCol) sh.insertColumnsAfter(sh.getMaxColumns(), totalCol - sh.getMaxColumns()); // meses de 5 semanas necesitan más columnas que la plantilla
  if (sh.getMaxRows() < 8) sh.insertRowsAfter(sh.getMaxRows(), 8 - sh.getMaxRows());
  if (nW > 4) { // meses de 5 semanas: se amplía la plantilla (que trae 4)
    sh.getRange(2, 23, 5, 1).copyTo(sh.getRange(2, totalCol, 5, 1), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
    for (var k = 4; k < nW; k++) sh.getRange(2, 3, 5, 5).copyTo(sh.getRange(2, 3 + 5 * k, 5, 5), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  }
  var L = ['L', 'M', 'M', 'J', 'V'], n = bloques * 5, head = [], cur = sh.getRange(3, 3, 4, n).getValues(), escritos = 0;
  for (var b = 0; b < bloques; b++) {
    for (var j = 0; j < 5; j++) {
      head.push(b < nW ? L[j] : '');
      var fecha = b < nW ? weeks[b][j] : null, c = fecha ? dias[fecha] : null, ix = b * 5 + j;
      if (c && fecha <= today && (c.nuevos || c.seg || c.prop || c.agend)) {
        cur[0][ix] = c.nuevos || 0; cur[1][ix] = c.seg || 0; cur[2][ix] = c.prop || 0; cur[3][ix] = c.agend || 0; escritos++;
      }
    }
  }
  sh.getRange(2, 2).setValue('Reporte FDL ' + nombre.toUpperCase());
  sh.getRange(2, 3, 1, n).setValues([head]);
  sh.getRange(3, 3, 4, n).setValues(cur);
  sh.getRange(2, totalCol).setValue('TOTAL ');
  var last = colLetter_(totalCol - 1);
  for (var r = 3; r <= 6; r++) sh.getRange(r, totalCol).setFormula('=sum(C' + r + ':' + last + r + ')');
  return { pestana: name, semanas: nW, diasEscritos: escritos };
}
