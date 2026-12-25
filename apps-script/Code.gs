/**
 * CRM Bebo y Mike -> Hoja "Reporte Bebo & Mike - Invicta" (Apps Script Web App)
 * Vive dentro del archivo de Invicta (Extensiones -> Apps Script). El CRM (Vercel + Firestore) le manda actualizaciones por POST.
 *
 * Qué hace:
 *  - action 'syncLeads': escribe/actualiza TODOS los leads (en cualquier estatus) en la tabla "Agendamientos <Mes>" (mismo formato de Invicta).
 *    Si el lead ya está (por CRM ID, o por nombre en una fila que sea de la misma persona) actualiza esa fila; si no, lo agrega en la primera
 *    fila en blanco de la tabla (según la columna Prospecto), respetando el vendedor por defecto de la plantilla.
 *    Dos clientes con el mismo nombre y distinto teléfono o correo van en filas distintas.
 *    Asistencia y Cierre - Pago solo se escriben si el CRM trae un valor (normalmente los llena el dealer).
 *  - action 'pullLeads': devuelve las filas de las tablas (las que agregue el dealer incluidas) para que el CRM las incorpore.
 *  - action 'publicarFdl': llena "Reporte FDL <Mes>" (Nuevos contactos, Seguimientos, Llamadas propuestas, Llamadas agendadas)
 *    solo en los días con actividad; los demás días no se tocan.
 *  - acciones 'citas' y 'marcarCita': la página del dealer (…/citas.html?k=<clave>) lista las citas y marca Asistencia y Cierre - Pago.
 *    Se entra con la clave del enlace, sin iniciar sesión; esa clave no sirve para nada más. El CRM recoge lo marcado con 'marcas'.
 *  - action 'respaldo': guarda una copia diaria de todos los leads en un archivo aparte y privado. No toca este archivo.
 *  - acciones 'metaConectar', 'metaLeads' y 'metaListo': leen la hoja (aparte) donde Meta escribe los leads de los formularios, para que entren solos al CRM.
 *
 * Implementación: Ejecutar como "Yo" · Acceso "Cualquier persona". La seguridad la da el token de Firebase + ALLOWED_EMAILS.
 */

// ====== CONFIGURACIÓN ======
var VERSION = 'v5'; // si abres la URL del script en el navegador debe mostrar esta versión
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
function doGet() { return json_({ ok: true, version: VERSION, info: 'API de la hoja activa. El CRM la llama con POST.' }); }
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
    var req = JSON.parse(e.postData.contents), actions;
    if (CON_CLAVE_.hasOwnProperty(req.action)) { validaClave_(req.clave); actions = CON_CLAVE_; }
    else {
      var email = verifyToken_(req.token);
      if (ALLOWED_EMAILS.map(function (x) { return String(x).toLowerCase(); }).indexOf(email) === -1) throw new AuthError_('Tu correo no tiene acceso');
      actions = { ping: ping_, syncLeads: syncLeads_, pullLeads: pullLeads_, publicarFdl: publicarFdl_, borrarLeads: borrarLeads_, moverReactivacion: moverReactivacion_,
        claveCitas: claveCitas_, marcas: marcas_, respaldoEstado: respaldoEstado_, respaldo: respaldo_,
        metaConectar: metaConectar_, metaLeads: metaLeads_, metaListo: metaListo_ };
    }
    if (!actions.hasOwnProperty(req.action)) throw new Error('Acción no permitida');
    if (SOLO_LEE_[req.action]) return json_({ ok: true, result: actions[req.action](req) }); // no escribe en la hoja: no hace falta esperar turno
    var lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try { return json_({ ok: true, result: actions[req.action](req) }); } finally { lock.releaseLock(); }
  } catch (err) {
    return json_({ ok: false, error: (err && err.message) || String(err), auth: !!(err && err.isAuth) });
  }
}
function ping_() { return { archivo: ss_().getName(), version: VERSION }; }

var CON_CLAVE_ = { citas: citas_, marcarCita: marcarCita_ }; // las únicas que se usan sin iniciar sesión
var SOLO_LEE_ = { ping: 1, marcas: 1, citas: 1, respaldoEstado: 1 };

// ====== UTILIDADES ======
function props_() { return PropertiesService.getScriptProperties(); }
function ss_() { return SpreadsheetApp.openById(INVICTA_ID); }
function tz_() { return Session.getScriptTimeZone(); }
function todayKey_() { return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd'); }
function mesIdx_() { return +todayKey_().substring(5, 7) - 1; }
function norm_(v) { return String(v || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim(); }
function colLetter_(n) { var s = ''; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
function esAgendada_(etapa) { return AGENDADAS_.indexOf(etapa) !== -1; }
function agendFor_(etapa) { return esAgendada_(etapa) ? 'SI ✅' : etapa === 'Perdido' ? 'NO 🚫' : ''; }

/**
 * Pestañas de leads de un mes: "Agendamientos <Mes>" (leads nuevos del mes) y "Reactivación Leads <Mes>" (leads anteriores que se trabajaron ese mes).
 * Tolera mayúsculas y espacios de más en el nombre (p. ej. " Reactivación Leads febrero"). -> { tipo: 'ag' | 're', idx } o null
 */
function tabInfo_(name) {
  var m = /^\s*(Agendamientos|Reactivaci[oó]n Leads)\s+(\S+)\s*$/i.exec(String(name || ''));
  if (!m) return null;
  var idx = MESES_.map(function (x) { return x.toLowerCase(); }).indexOf(m[2].toLowerCase());
  return idx === -1 ? null : { tipo: /^agend/i.test(m[1]) ? 'ag' : 're', idx: idx };
}
/** "Agendamientos Diciembre" -> '2026-12' (los meses recientes son de este año, los que están "adelante" del siguiente). */
function tabMes_(name) {
  var t = tabInfo_(name);
  if (!t) return '';
  var cur = new Date(), y = t.idx >= cur.getMonth() - 6 ? cur.getFullYear() : cur.getFullYear() + 1;
  return y + '-' + ('0' + (t.idx + 1)).slice(-2);
}
function leadTabs_() { return ss_().getSheets().filter(function (sh) { return !!tabMes_(sh.getName()); }); }
/** Mes ('yyyy-MM') de la fecha de registro de un lead: acepta fecha de Sheets, "12/14/2026 7:54 AM" o "2026-12-14". '' si no se entiende. */
function fechaMes_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, tz_(), 'yyyy-MM');
  var t = String(v || '').trim(), m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t);
  if (m) return m[3] + '-' + ('0' + m[1]).slice(-2);
  m = /^(\d{4})-(\d{2})-\d{2}/.exec(t);
  return m ? m[1] + '-' + m[2] : '';
}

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

/** Pestaña "Reactivación Leads <Mes>" (0 = enero): la que ya exista (aunque tenga otro formato de nombre) o una copia de la plantilla. */
function findReactTab_(idx) {
  var hit = null;
  ss_().getSheets().forEach(function (sh) { var t = tabInfo_(sh.getName()); if (!hit && t && t.tipo === 're' && t.idx === idx) hit = sh; });
  return hit;
}
function reactTab_(idx) {
  var sh = findReactTab_(idx) || copiarPestana_(ss_(), 'Agendamientos Plantilla Base', 'Reactivación Leads ' + MESES_[idx]);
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

/**
 * Escribe valores en la hoja. Las pestañas de Reactivación (copiadas de la plantilla) traen desplegables estrictos (p. ej. Vendedor: Ricardo / Tricia / Juan Barcelo / otro)
 * y Sheets rechaza lo que no esté en la lista y corta el script a la mitad. Si pasa, se quitan los desplegables de esas celdas y se vuelve a escribir.
 */
function put_(sh, row, col, nrows, ncols, vals) {
  var rng = sh.getRange(row, col, nrows, ncols);
  vals = vals.map(function (r) { return r.map(texto_); });
  try { rng.setValues(vals); }
  catch (e) { rng.clearDataValidations(); rng.setValues(vals); }
}

/** Lo que escribe un cliente en un formulario nunca se guarda como fórmula: el apóstrofo hace que Sheets lo tome como texto. */
function texto_(v) { return typeof v === 'string' && /^['=]/.test(v) ? "'" + v : v; }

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

var ID_VIEJO_ = /^[0-9a-f]{8}$/i; // CRM ID de la primera versión (antes de Firestore): esos leads tienen hoy otro ID
/**
 * ¿La fila `r`, que tiene el mismo nombre, es de este lead? 2 = sí (mismo teléfono o correo) · 1 = puede ser: no tiene CRM ID vigente y nada lo contradice ·
 * 0 = es de otra persona (la fila ya es de otro lead, o el teléfono o el correo no coinciden).
 */
function mismaPersona_(r, l) {
  var tel = function (v) { var d = String(v || '').replace(/\D/g, '').slice(-10); return d.length >= 7 ? d : ''; }, mail = function (v) { return String(v || '').trim().toLowerCase(); };
  var t1 = tel(r[COL_.telefono]), t2 = tel(l.telefono), c1 = mail(r[COL_.correo]), c2 = mail(l.correo), id = String(r[COL_.id]).trim();
  if ((t1 && t1 === t2) || (c1 && c1 === c2)) return 2;
  if ((id && !ID_VIEJO_.test(id)) || (t1 && t2) || (c1 && c2)) return 0;
  return 1;
}
/** De las filas con el mismo nombre, la que es de este lead (null = ninguna: va en una fila nueva). Mira los valores actuales: una fila que ya tomó otro lead no se pisa. */
function filaPorNombre_(l, refs, tabs) {
  var quiza = null;
  for (var i = 0; i < (refs || []).length; i++) {
    var m = mismaPersona_(tabs[refs[i].tab].vals[refs[i].i], l);
    if (m === 2) return refs[i];
    if (m === 1 && !quiza) quiza = refs[i];
  }
  return quiza;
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
      // también por nombre: las filas sin ID o con un ID antiguo se reutilizan en vez de duplicarse, si son de la misma persona (ver mismaPersona_)
      var kn = norm_(r[COL_.nombre]); (byName[kn] = byName[kn] || []).push(ref);
    });
  });
  var res = { nuevos: 0, actualizados: 0, omitidos: 0 }, mesKey = todayKey_().substring(0, 7), dest = {};
  /** Dónde va un lead nuevo: si se registró este mes, a "Agendamientos <Mes>"; si es anterior, a "Reactivación Leads <Mes>" (se trabaja como reactivación). */
  function destino(l) {
    var k = fechaMes_(l.fecha), tipo = k && k < mesKey ? 're' : 'ag';
    if (!dest[tipo]) {
      var sh = tipo === 're' ? reactTab_(mesIdx_()) : leadTab_(mesIdx_());
      var t = tabs[sh.getName()] = tabs[sh.getName()] || { sh: sh, vals: readTab_(sh), mes: tabMes_(sh.getName()), dirty: {}, add: [] };
      t.next = nextFree_(t.vals); dest[tipo] = { t: t, name: sh.getName() };
    }
    return dest[tipo];
  }
  var marcas = marcasCitas_();
  leads.forEach(function (l) {
    if (!l || !l.id || !String(l.nombre || '').trim()) { res.omitidos++; return; }
    var kn = norm_(l.nombre), ref = byId[String(l.id)] || filaPorNombre_(l, byName[kn], tabs);
    if (ref) { // ya está: se actualiza en su fila
      var t = tabs[ref.tab];
      t.vals[ref.i] = conMarca_(mergeRow_(t.vals[ref.i], l, t.mes, op), l, marcas[String(l.id)]);
      t.dirty[ref.i] = 1;
      byId[String(l.id)] = ref;
      res.actualizados++;
    } else { // nuevo (en cualquier estatus): va a la primera fila libre de su pestaña del mes
      var d = destino(l), cur = d.t;
      var idx = cur.next - FIRST_ROW_;
      while (cur.vals.length <= idx) cur.vals.push(COLS_.map(function () { return ''; }));
      cur.vals[idx] = mergeRow_(cur.vals[idx], l, cur.mes, op); // conserva el vendedor por defecto de esa fila
      cur.add.push(idx); cur.next++;
      ref = byId[String(l.id)] = { tab: d.name, i: idx };
      (byName[kn] = byName[kn] || []).push(ref);
      res.nuevos++;
    }
  });
  Object.keys(tabs).forEach(function (n) {
    var t = tabs[n], sh = t.sh;
    var need = FIRST_ROW_ + t.vals.length - 1;
    if (t.add.length && sh.getMaxRows() < need) sh.insertRowsAfter(sh.getMaxRows(), need - sh.getMaxRows());
    Object.keys(t.dirty).concat(t.add).forEach(function (i) { put_(sh, FIRST_ROW_ + +i, START_COL_, 1, COLS_.length, [t.vals[i]]); });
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
      put_(sh, FIRST_ROW_ + i, START_COL_, 1, COLS_.length, [blank]);
      n++;
    });
  });
  return { borrados: n };
}

/**
 * Mueve de "Agendamientos <Mes>" a "Reactivación Leads <Mes>" los leads cuya fecha de registro es de un mes anterior (ya no son leads nuevos del mes).
 * Los que no traen fecha de registro no se mueven (se devuelven en `sinFecha`). req.dryRun = true solo cuenta, sin escribir nada.
 */
function moverReactivacion_(req) {
  var res = { mover: 0, movidos: 0, porMes: {}, sinFecha: [], dryRun: !!req.dryRun };
  leadTabs_().forEach(function (sh) {
    var info = tabInfo_(sh.getName());
    if (info.tipo !== 'ag') return;
    var mes = tabMes_(sh.getName()), vals = readTab_(sh), mover = [];
    vals.forEach(function (r, i) {
      if (!String(r[COL_.nombre]).trim()) return;
      var k = fechaMes_(r[COL_.fecha]);
      if (!k) { if (info.idx === mesIdx_()) res.sinFecha.push(String(r[COL_.nombre]).trim()); return; } // solo se avisa de las del mes en curso
      if (k < mes) mover.push(i);
    });
    if (!mover.length) return;
    res.mover += mover.length;
    res.porMes[MESES_[info.idx]] = (res.porMes[MESES_[info.idx]] || 0) + mover.length;
    if (req.dryRun) return;
    ensureHeaders_(sh);
    var dst = reactTab_(info.idx), dvals = readTab_(dst), next = nextFree_(dvals), need = next + mover.length - 1;
    if (dst.getMaxRows() < need) dst.insertRowsAfter(dst.getMaxRows(), need - dst.getMaxRows());
    // si en la pestaña de destino ya hay una fila sin CRM ID con el mismo nombre (p. ej. una escrita a medias), se completa esa en vez de duplicarla
    var libres = {}; dvals.forEach(function (r, i) { if (String(r[COL_.nombre]).trim() && !String(r[COL_.id]).trim()) libres[norm_(r[COL_.nombre])] = i; });
    var extra = 0;
    mover.forEach(function (i) {
      var row = vals[i].slice(), k = norm_(row[COL_.nombre]), pos;
      row[COL_.mes] = tabMes_(dst.getName());
      if (libres.hasOwnProperty(k)) { pos = FIRST_ROW_ + libres[k]; delete libres[k]; } else { pos = next + extra; extra++; }
      put_(dst, pos, START_COL_, 1, COLS_.length, [row]);
      res.movidos++;
    });
    // la tabla de origen se compacta (sin huecos): los que se quedan suben; las filas libres vuelven al vendedor por defecto de la plantilla
    var tpl = ss_().getSheetByName('Agendamientos Plantilla Base'), defV = tpl ? tpl.getRange(FIRST_ROW_, START_COL_ + COL_.vendedor).getValue() : '';
    var fuera = {}; mover.forEach(function (i) { fuera[i] = 1; });
    var quedan = vals.filter(function (r, i) { return !fuera[i] && String(r[COL_.nombre]).trim(); });
    var ult = -1; vals.forEach(function (r, i) { if (String(r[COL_.nombre]).trim()) ult = i; });
    var desde = mover[0], bloque = [];
    for (var j = desde; j <= ult; j++) {
      var k = j - desde + vals.slice(0, desde).filter(function (r) { return String(r[COL_.nombre]).trim(); }).length;
      var fila = quedan[k];
      if (!fila) { fila = COLS_.map(function () { return ''; }); fila[COL_.vendedor] = defV; }
      bloque.push(fila);
    }
    if (bloque.length) put_(sh, FIRST_ROW_ + desde, START_COL_, bloque.length, COLS_.length, bloque);
  });
  return res;
}

// ====== CITAS: el dealer marca la asistencia desde un enlace ======
var CITAS_ATRAS_ = 14, CITAS_ADELANTE_ = 7, MARCAS_DIAS_ = 60; // días que muestra la página · días que se guarda una marca
var ASISTENCIA_ = { si: 'SI ✅', no: 'NO 🚫', compro: 'SI ✅' };

/** Clave del enlace. req.nueva = true crea otra y la anterior deja de funcionar. */
function claveCitas_(req) {
  var p = props_(), k = p.getProperty('CLAVE_CITAS');
  if (!k || req.nueva) { k = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); p.setProperty('CLAVE_CITAS', k); }
  return { clave: k };
}
function validaClave_(k) {
  var c = props_().getProperty('CLAVE_CITAS');
  if (!c || String(k || '') !== c) throw new AuthError_('Este enlace ya no funciona. Pide uno nuevo.');
}
/**
 * Lo que marcó el dealer: { idLead: { v: 'si' | 'no' | 'compro', t: cuándo, b: 1 si antes marcó «Compró» y lo corrigió } }.
 * Se guarda aparte de la hoja porque la hora dice cuál es el dato más nuevo: el del dealer o el del CRM.
 */
function marcasCitas_() {
  var p = props_().getProperties(), out = {};
  Object.keys(p).forEach(function (k) { if (k.indexOf('M_') === 0) out[k.substring(2)] = JSON.parse(p[k]); });
  return out;
}
/** Una marca vale para la cita si se hizo ese día o después. Si el cliente se reagendó, la marca era de la cita anterior. */
function marcaVale_(m, cita) { return !!m && !!cita && Utilities.formatDate(new Date(m.t), tz_(), 'yyyy-MM-dd') >= String(cita).substring(0, 10); }
/** Al sincronizar: si el dealer marcó la cita después de lo último que vio el CRM (l.marcaT), se respeta lo que marcó. */
function conMarca_(r, l, m) {
  if (!marcaVale_(m, l.citaFecha) || m.t <= String(l.marcaT || '')) return r;
  r[COL_.asistencia] = ASISTENCIA_[m.v];
  if (m.v === 'compro') r[COL_.cierre] = 'SI ✅'; else if (m.b) r[COL_.cierre] = '';
  return r;
}
/** Para el CRM. Lo marcado hace menos de un minuto espera a la próxima consulta, por si el dealer se equivocó de botón y lo corrige. */
function marcas_() {
  var m = marcasCitas_(), lim = new Date(Date.now() - 60000).toISOString();
  Object.keys(m).forEach(function (k) { if (m[k].t > lim) delete m[k]; });
  return { marcas: m };
}
function masDias_(k, n) { var p = k.split('-'); return Utilities.formatDate(new Date(+p[0], +p[1] - 1, +p[2] + n, 12), tz_(), 'yyyy-MM-dd'); }
/** Recorre las filas con cita y CRM ID vigente: fn(pestaña, índice de fila, fila, id, cita). */
function cadaCita_(fn) {
  leadTabs_().forEach(function (sh) {
    if (sh.getMaxColumns() < START_COL_ + COLS_.length - 1) return; // pestaña antigua, sin las columnas del CRM
    readTab_(sh).forEach(function (r, i) {
      var id = String(r[COL_.id]).trim(), c = cell_('citaFecha', r[COL_.citaFecha]);
      if (id && !ID_VIEJO_.test(id) && /^\d{4}-\d{2}-\d{2}/.test(c)) fn(sh, i, r, id, c);
    });
  });
}
/** Página del dealer: citas de los últimos 14 días y los próximos 7. Nombre abreviado, sin teléfono ni correo. */
function citas_() {
  var hoy = todayKey_(), desde = masDias_(hoy, -CITAS_ATRAS_), hasta = masDias_(hoy, CITAS_ADELANTE_), marcas = marcasCitas_(), ya = {}, out = [];
  cadaCita_(function (sh, i, r, id, c) {
    var dia = c.substring(0, 10), a = norm_(r[COL_.asistencia]), m = marcas[id], e = '';
    if (ya[id] || dia < desde || dia > hasta) return;
    if (dia <= hoy) {
      if (marcaVale_(m, c)) e = m.v;
      else if (/^si/.test(a) || r[COL_.etapa] === 'Ganado') e = /^si/.test(norm_(r[COL_.cierre])) || r[COL_.etapa] === 'Ganado' ? 'compro' : 'si';
      else if (/^no/.test(a) && r[COL_.etapa] !== 'Confirmación de cita') e = 'no'; // con cita confirmada, ese «No» puede ser de la cita anterior: se pregunta
    }
    if (r[COL_.etapa] === 'Perdido' && !e) return;
    ya[id] = 1;
    var n = String(r[COL_.nombre]).trim().split(/\s+/);
    out.push({ id: id, nombre: n[0] + (n[1] ? ' ' + n[1].charAt(0).toUpperCase() + '.' : ''), cita: c.substring(0, 16), vehiculo: String(r[COL_.vehiculo] || ''), vendedor: String(r[COL_.vendedor] || ''), estado: e });
  });
  return { hoy: hoy, citas: out.sort(function (a, b) { return a.cita < b.cita ? -1 : a.cita > b.cita ? 1 : 0; }) };
}
/** req = { clave, id, valor: 'si' | 'no' | 'compro' }. Escribe en las columnas de siempre: Asistencia y, si compró, Cierre - Pago. */
function marcarCita_(req) {
  var id = String(req.id || ''), v = String(req.valor || ''), hoy = todayKey_(), hecho = false;
  if (!ASISTENCIA_.hasOwnProperty(v)) throw new Error('Opción no válida');
  var antes = marcasCitas_()[id], m = { v: v, t: new Date().toISOString() };
  cadaCita_(function (sh, i, r, x, c) {
    if (x !== id) return;
    if (c.substring(0, 10) > hoy) throw new Error('Esa cita todavía no ha llegado');
    if (v !== 'compro' && marcaVale_(antes, c) && (antes.v === 'compro' || antes.b)) m.b = 1;
    put_(sh, FIRST_ROW_ + i, START_COL_ + COL_.asistencia, 1, 1, [[ASISTENCIA_[v]]]);
    if (v === 'compro' || m.b) put_(sh, FIRST_ROW_ + i, START_COL_ + COL_.cierre, 1, 1, [[v === 'compro' ? 'SI ✅' : '']]);
    hecho = true;
  });
  if (!hecho) throw new Error('No encuentro esa cita. Actualiza la página.');
  var p = props_(), viejas = masDias_(hoy, -MARCAS_DIAS_), todas = marcasCitas_();
  Object.keys(todas).forEach(function (k) { if (todas[k].t.substring(0, 10) < viejas) p.deleteProperty('M_' + k); });
  p.setProperty('M_' + id, JSON.stringify(m));
  return { estado: v };
}

// ====== RESPALDO: una copia diaria de los leads en un archivo aparte ======
var RESPALDOS_ = 20, CELDA_MAX_ = 49000; // días que se conservan · Sheets no acepta más de 50,000 caracteres por celda

/** { hoy, dia, filas, url }: el último respaldo que se guardó (sin dia si todavía no hay). */
function respaldoEstado_() { var e = JSON.parse(props_().getProperty('RESPALDO') || '{}'); e.hoy = todayKey_(); return e; }
/**
 * req.filas = [[encabezados], [lead], …]. Escribe la pestaña de hoy en «Respaldo CRM Bebo y Mike», un archivo privado en el Drive de la cuenta que implementó
 * este script, y borra de ahí las de más de 20 días de trabajo. El archivo de Invicta no se toca.
 */
function respaldo_(req) {
  var filas = req.filas || [], e = respaldoEstado_(), ss = null, inicial = null;
  if (filas.length < 2) throw new Error('No hay leads para respaldar');
  if (e.id) { try { ss = SpreadsheetApp.openById(e.id); } catch (x) { /* borraron el archivo: se crea otro */ } }
  if (!ss) { ss = SpreadsheetApp.create('Respaldo CRM Bebo y Mike'); inicial = ss.getSheets()[0]; }
  var n = filas[0].length, sh = ss.getSheetByName(e.hoy);
  if (sh) sh.clear(); else sh = ss.insertSheet(e.hoy, 0);
  if (sh.getMaxRows() < filas.length) sh.insertRowsAfter(sh.getMaxRows(), filas.length - sh.getMaxRows());
  if (sh.getMaxColumns() < n) sh.insertColumnsAfter(sh.getMaxColumns(), n - sh.getMaxColumns());
  sh.getRange(1, 1, filas.length, n).setNumberFormat('@').setValues(filas.map(function (r) {
    return r.map(function (v) { v = String(v === null || v === undefined ? '' : v); return texto_(v.length > CELDA_MAX_ ? v.substring(0, CELDA_MAX_) + '… (recortado)' : v); });
  }));
  sh.setFrozenRows(1);
  if (inicial) ss.deleteSheet(inicial); // la hoja en blanco con la que nace el archivo
  ss.getSheets().filter(function (s) { return /^\d{4}-\d{2}-\d{2}$/.test(s.getName()); })
    .sort(function (a, b) { return a.getName() < b.getName() ? 1 : -1; }).slice(RESPALDOS_).forEach(function (s) { ss.deleteSheet(s); });
  props_().setProperty('RESPALDO', JSON.stringify({ id: ss.getId(), dia: e.hoy, filas: filas.length - 1, url: ss.getUrl() }));
  return respaldoEstado_();
}

// ====== LEADS DE META ======
// Meta (formularios instantáneos conectados con Google Sheets) agrega cada lead como una fila nueva en una hoja aparte. Aquí solo se lee esa hoja y se
// recuerda qué filas ya recogió el CRM. Qué significa cada columna lo decide el CRM (core.js, leadsDeMeta), para poder ajustarlo sin volver a implementar.
var META_FILAS_ = 500, META_TURNO_ = 120; // filas más recientes que se miran por pestaña · segundos que una fila queda apartada para el dispositivo que la está guardando

function metaAbre_(id) {
  try { return SpreadsheetApp.openById(id); }
  catch (e) { throw new Error('No puedo abrir la hoja de Meta. Tiene que estar en la cuenta de Google que implementó el Apps Script, o compartida con ella.'); }
}
/** req.url = enlace de la hoja donde escribe Meta ('' = desconectar). Queda sin activar hasta que el CRM confirme qué hacer con las filas que ya tenga. */
function metaConectar_(req) {
  var url = String(req.url || '').trim(), m = /\/d\/([\w-]{20,})/.exec(url);
  if (!url) { props_().deleteProperty('META'); return { conectada: false }; }
  if (!m) throw new Error('Pega el enlace completo de la hoja de Google (docs.google.com/spreadsheets/d/…)');
  if (m[1] === INVICTA_ID) throw new Error('Esa es la hoja de Invicta. Meta tiene que escribir en una hoja aparte.');
  var ss = metaAbre_(m[1]);
  props_().setProperty('META', JSON.stringify({ id: m[1], nombre: ss.getName(), url: ss.getUrl(), activa: false, desde: todayKey_() }));
  return metaLeads_();
}
/** { conectada, activa, nombre, url, desde, tablas: [{ cab: [encabezados], filas: [{ k: clave, v: [valores] }] }] }: solo las filas que el CRM no ha recogido. */
function metaLeads_() {
  var e = JSON.parse(props_().getProperty('META') || '{}');
  if (!e.id) return { conectada: false };
  var p = props_().getProperties(), vistas = {}, cache = CacheService.getScriptCache(), tablas = [];
  Object.keys(p).forEach(function (k) { if (k.indexOf('MV_') === 0) p[k].split(',').forEach(function (x) { vistas[x] = 1; }); });
  metaAbre_(e.id).getSheets().forEach(function (sh) {
    var nf = sh.getLastRow(), nc = sh.getLastColumn();
    if (nf < 1 || nc < 2) return;
    var cab = sh.getRange(1, 1, 1, nc).getValues()[0].map(String);
    if (!cab.some(function (h) { return /phone|tel[eé]fono|celular|whats ?app|e-?mail|correo/i.test(h); })) return; // no es una tabla de leads
    var iId = cab.map(norm_).map(function (h) { return /^(lead|leadgen)?[ _]?id$/.test(h); }).indexOf(true), ini = Math.max(2, nf - META_FILAS_ + 1);
    var filas = nf < 2 ? [] : sh.getRange(ini, 1, nf - ini + 1, nc).getValues().map(function (r) {
      var v = r.map(function (x) { return x instanceof Date ? x.toISOString() : String(x === null || x === undefined ? '' : x); }), id = iId === -1 ? '' : r[iId];
      // la clave es el ID del lead si viene como texto (un número tan largo pierde cifras); si no, una huella de la fila
      return { v: v, k: typeof id === 'string' && id.trim() ? id.replace(/[^\w-]/g, '').substring(0, 80) : 'h' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(v))).substring(0, 24) };
    }).filter(function (f) { return f.v.join('').trim() && !vistas[f.k]; });
    if (e.activa && filas.length) { // con el CRM abierto en dos dispositivos, cada fila se la lleva uno solo
      var turno = cache.getAll(filas.map(function (f) { return 'MT_' + f.k; })), aparta = {};
      filas = filas.filter(function (f) { return !turno['MT_' + f.k]; });
      filas.forEach(function (f) { aparta['MT_' + f.k] = '1'; });
      if (filas.length) cache.putAll(aparta, META_TURNO_);
    }
    if (filas.length) tablas.push({ cab: cab, filas: filas });
  });
  return { conectada: true, activa: !!e.activa, nombre: e.nombre, url: e.url, desde: e.desde, tablas: tablas };
}
/** req = { ks: [claves de las filas que ya recogió el CRM], activar: true la primera vez }. Aunque después se borre el lead, esa fila no vuelve a entrar. */
function metaListo_(req) {
  var p = props_(), e = JSON.parse(p.getProperty('META') || '{}'), ks = (req.ks || []).map(function (k) { return String(k).replace(/[^\w-]/g, ''); }).filter(Boolean);
  for (var i = 0; i < ks.length; i += 200) p.setProperty('MV_' + Date.now() + '_' + i, ks.slice(i, i + 200).join(',')); // una propiedad no admite más de 9 KB
  if (req.activar && e.id) { e.activa = true; p.setProperty('META', JSON.stringify(e)); }
  return { vistas: ks.length, activa: !!e.activa };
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
    var esRe = tabInfo_(sh.getName()).tipo === 're';
    readTab_(sh).forEach(function (r) {
      if (!String(r[COL_.nombre]).trim()) return;
      if (esRe && !String(r[COL_.id]).trim()) return; // filas antiguas de Reactivación (sin CRM ID) no se importan: ya están reportadas ahí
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
      if (c && fecha <= today && (c.nuevos || c.seg || c.prop || c.agend || c.cero)) { // cero = ese día solo tenía leads que se eliminaron en el CRM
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
