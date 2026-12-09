/**
 * CRM Leads Bebo y Mike - API en Google Apps Script
 * Lee y escribe directamente en la hoja de Google Sheets.
 * La interfaz vive en Vercel (public/index.html) y llama a esta API con el login de Firebase.
 *
 * Implementación: Ejecutar como "Yo" · Acceso "Cualquier persona".
 * La seguridad la da el token de Firebase: sin sesión válida y sin estar en ALLOWED_EMAILS no se ejecuta nada.
 */

// ====== ACCESO (login con Firebase) ======
var FIREBASE_API_KEY = 'AIzaSyAiGCI0QpjJn5EB_m2a0Ndzvjwvf8S87Sw'; // clave web pública del proyecto crmbeboymike
// Correos que pueden usar el CRM (los mismos que creas en Firebase -> Authentication -> Usuarios).
var ALLOWED_EMAILS = ['TU_CORREO@gmail.com', 'bebo@gmail.com', 'mike@gmail.com'];

// ====== CONFIGURACIÓN ======
var SPREADSHEET_ID = '1wvLAWIAHcIlAmdLDk4we7n0ptCzWsyzKNsazUTN1bII';
var SHEET_NAME = 'leads (1).csv'; // si no existe, usa la primera hoja
var STAGES = ['Nuevo', 'Por agendar', 'Por reagendar', 'Confirmación de cita', 'En proceso de documentos', 'Ganado', 'Perdido'];
var STAGE_CITA = 'Confirmación de cita';  // al mover un lead aquí cuenta como "Agendamiento"
var TEAM_NAME = 'Stars Team';             // aparece en el encabezado del reporte
var AGENT_NAME = 'Jarod';                 // nombre en el reporte enviado por correo automático
// Resultados rápidos al registrar una gestión
var PRESETS = {
  Llamada: ['Buzón de voz', 'No contesta', 'Responde llamada', 'Número no disponible', 'Pidió que lo llamen más tarde'],
  WhatsApp: ['Se envió mensaje de WhatsApp', 'Se envió mensaje de WhatsApp de confirmación', 'Se envió WhatsApp de seguimiento de registro y documentos', 'Respondió por WhatsApp'],
  Email: ['Se envió email']
};
var OWNERS = ['Bebo', 'Mike', 'Noel Ramos'];
var PRIORITIES = ['Alta', 'Media', 'Baja'];
var LOG_SHEET = 'Bitacora';        // hoja donde se registra cada acción
var REPORT_START_HOUR = 8;         // envío automático por correo: reporte de inicio
var REPORT_END_HOUR = 17;          // envío automático por correo: reporte de cierre
var EFECTIVO_ = /^(Responde llamada|Pidió que lo llamen|Respondió)/i; // resultados que cuentan como "contactado"
var DIAS_HABILES_ = [1, 2, 3, 4, 5]; // 0=dom ... 6=sáb (agrega 6 si trabajas sábados)

// Columnas originales de la hoja (por nombre de encabezado)
var BASE = {
  fecha: 'Fecha de creación',
  nombre: 'Nombre',
  correo: 'Correo electrónico',
  origen: 'Origen',
  formulario: 'Formulario',
  canal: 'Canal',
  etapa: 'Etapa',
  propietario: 'Propietario',
  etiquetas: 'Etiquetas',
  telefono: 'Teléfono',
  telefono2: 'Número de teléfono secundario',
  whatsapp: 'Número de WhatsApp'
};
// Columnas que el CRM agrega al final de la hoja si no existen
var EXTRA = {
  id: 'CRM ID',
  prioridad: 'Prioridad',
  ultimoContacto: 'Último contacto',
  proximo: 'Próximo seguimiento',
  historial: 'Historial'
};

// ====== PUNTO DE ENTRADA DE LA API ======
var CURRENT_USER_ = ''; // correo verificado de quien hace la petición

function doGet() {
  return json_({ ok: true, info: 'API del CRM activa. La interfaz está en Vercel.' });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function AuthError_(msg) { this.message = msg; this.isAuth = true; }

/** Valida el ID token de Firebase y devuelve el correo (en minúsculas). Cachea 5 min. */
function verifyToken_(idToken) {
  if (!idToken) throw new AuthError_('Inicia sesión para continuar');
  var cache = CacheService.getScriptCache();
  var key = 'tk_' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, idToken)).substring(0, 40);
  var hit = cache.get(key);
  if (hit) return hit;
  var res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FIREBASE_API_KEY, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ idToken: idToken })
  });
  if (res.getResponseCode() !== 200) throw new AuthError_('Sesión no válida o vencida');
  var users = JSON.parse(res.getContentText()).users || [];
  if (!users.length || !users[0].email || users[0].disabled) throw new AuthError_('Sesión no válida');
  var email = String(users[0].email).toLowerCase();
  cache.put(key, email, 300);
  return email;
}

/** La interfaz envía POST con texto JSON: { token, fn, args } */
function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    var email = verifyToken_(req.token);
    var allowed = ALLOWED_EMAILS.map(function (x) { return String(x).toLowerCase(); });
    if (allowed.indexOf(email) === -1) throw new AuthError_('Tu correo no tiene acceso a este CRM');
    var api = {
      getBootstrap: getBootstrap, updateLead: updateLead, bulkUpdate: bulkUpdate, addNote: addNote,
      logActivity: logActivity, bulkLog: bulkLog, createLead: createLead, getReport: getReport, getControl: getControl
    };
    if (!api.hasOwnProperty(req.fn)) throw new Error('Función no permitida');
    CURRENT_USER_ = email;
    var result = api[req.fn].apply(null, req.args || []);
    return json_({ ok: true, result: result === undefined ? null : result });
  } catch (err) {
    return json_({ ok: false, error: (err && err.message) || String(err), auth: !!(err && err.isAuth) });
  } finally {
    CURRENT_USER_ = '';
  }
}

// ====== UTILIDADES ======
function getSheet_() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  return ss.getSheetByName(SHEET_NAME) || ss.getSheets()[0];
}

/** Asegura encabezados extra y devuelve mapa clave -> índice de columna (0-based). */
function getColumns_(sh) {
  var lastCol = Math.max(sh.getLastColumn(), 1);
  var headers = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  var map = {};
  var all = {};
  Object.keys(BASE).forEach(function (k) { all[k] = BASE[k]; });
  Object.keys(EXTRA).forEach(function (k) { all[k] = EXTRA[k]; });

  var added = false;
  Object.keys(all).forEach(function (k) {
    var idx = headers.indexOf(all[k]);
    if (idx === -1) {
      if (k in BASE) { return; } // columna base ausente: se ignora
      headers.push(all[k]);
      idx = headers.length - 1;
      sh.getRange(1, idx + 1).setValue(all[k]).setFontWeight('bold');
      added = true;
    }
    map[k] = idx;
  });
  if (added) SpreadsheetApp.flush();
  return map;
}

function fmtCell_(v) {
  if (v instanceof Date) {
    return Utilities.formatDate(v, Session.getScriptTimeZone(), 'MM/dd/yyyy h:mma').toLowerCase();
  }
  return v === null || v === undefined ? '' : String(v);
}

function fmtDateOnly_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return v ? String(v).substring(0, 10) : '';
}

function userEmail_() {
  if (CURRENT_USER_) return CURRENT_USER_;
  try { return Session.getActiveUser().getEmail() || 'usuario'; } catch (e) { return 'usuario'; }
}

/** Las filas antiguas con etapa "Registrado" (o vacía) cuentan como "Nuevo". */
function normStage_(s) {
  s = String(s || '').trim();
  return (!s || s === 'Registrado') ? STAGES[0] : s;
}

function rowToLead_(row, cols, rowNum) {
  function g(k) { return k in cols ? row[cols[k]] : ''; }
  return {
    id: String(g('id')),
    row: rowNum,
    fecha: fmtCell_(g('fecha')),
    nombre: fmtCell_(g('nombre')),
    correo: fmtCell_(g('correo')),
    origen: fmtCell_(g('origen')),
    formulario: fmtCell_(g('formulario')),
    canal: fmtCell_(g('canal')),
    etapa: normStage_(fmtCell_(g('etapa'))),
    propietario: fmtCell_(g('propietario')),
    etiquetas: fmtCell_(g('etiquetas')),
    telefono: fmtCell_(g('telefono')),
    telefono2: fmtCell_(g('telefono2')),
    whatsapp: fmtCell_(g('whatsapp')),
    prioridad: fmtCell_(g('prioridad')),
    ultimoContacto: fmtDateOnly_(g('ultimoContacto')),
    proximo: fmtDateOnly_(g('proximo')),
    historial: fmtCell_(g('historial'))
  };
}

/** Busca el número de fila (1-based) de un lead por CRM ID. */
function findRow_(sh, cols, id) {
  var last = sh.getLastRow();
  if (last < 2) return -1;
  var ids = sh.getRange(2, cols.id + 1, last - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(id)) return i + 2;
  }
  return -1;
}

// ====== API ======
function getBootstrap() {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = getSheet_();
    var cols = getColumns_(sh);
    var last = sh.getLastRow();
    var leads = [];
    if (last >= 2) {
      var width = sh.getLastColumn();
      var range = sh.getRange(2, 1, last - 1, width);
      var values = range.getValues();
      // Genera IDs faltantes en lote
      var idsCol = [];
      var needIds = false;
      for (var i = 0; i < values.length; i++) {
        if (!values[i][cols.id]) {
          values[i][cols.id] = Utilities.getUuid().substring(0, 8);
          needIds = true;
        }
        idsCol.push([values[i][cols.id]]);
      }
      if (needIds) sh.getRange(2, cols.id + 1, idsCol.length, 1).setValues(idsCol);
      var att = attemptsByLead_();
      for (var j = 0; j < values.length; j++) {
        if (!values[j][cols.nombre] && !values[j][cols.correo] && !values[j][cols.telefono] && !values[j][cols.whatsapp]) continue;
        var L = rowToLead_(values[j], cols, j + 2);
        L.intentos = att[L.id] || 0;
        leads.push(L);
      }
    }
    return {
      leads: leads,
      stages: STAGES,
      owners: OWNERS,
      priorities: PRIORITIES,
      presets: PRESETS,
      user: userEmail_(),
      tz: Session.getScriptTimeZone()
    };
  } finally {
    lock.releaseLock();
  }
}

var FIELD_KEYS_ = ['nombre', 'correo', 'origen', 'canal', 'etapa', 'propietario', 'telefono', 'telefono2',
  'whatsapp', 'prioridad', 'ultimoContacto', 'proximo', 'etiquetas'];

/** Actualiza campos de un lead. patch = {etapa:'Contactado', propietario:'Mike', ...} */
function updateLead(id, patch) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = getSheet_();
    var cols = getColumns_(sh);
    var r = findRow_(sh, cols, id);
    if (r === -1) throw new Error('Lead no encontrado');
    var before = rowToLead_(sh.getRange(r, 1, 1, sh.getLastColumn()).getValues()[0], cols, r);
    Object.keys(patch).forEach(function (k) {
      if (FIELD_KEYS_.indexOf(k) === -1 || !(k in cols)) return;
      sh.getRange(r, cols[k] + 1).setValue(patch[k]);
    });
    if (patch.etapa && patch.etapa !== STAGES[0] && !('ultimoContacto' in patch)) {
      sh.getRange(r, cols.ultimoContacto + 1).setValue(Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'));
    }
    var row = sh.getRange(r, 1, 1, sh.getLastColumn()).getValues()[0];
    var after = rowToLead_(row, cols, r);
    logChanges_(before, after, patch);
    return after;
  } finally {
    lock.releaseLock();
  }
}

/** Actualiza varios leads a la vez (asignar propietario, mover de etapa). */
function bulkUpdate(ids, patch) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var sh = getSheet_();
    var cols = getColumns_(sh);
    var last = sh.getLastRow();
    if (last < 2) return 0;
    var values = sh.getRange(2, 1, last - 1, sh.getLastColumn()).getValues();
    var pos = {};
    values.forEach(function (v, i) { pos[String(v[cols.id])] = i; });
    var count = 0;
    ids.forEach(function (id) {
      var i = pos[String(id)];
      if (i === undefined) return;
      var r = i + 2;
      var before = rowToLead_(values[i], cols, r);
      var after = JSON.parse(JSON.stringify(before));
      Object.keys(patch).forEach(function (k) {
        if (FIELD_KEYS_.indexOf(k) === -1 || !(k in cols)) return;
        sh.getRange(r, cols[k] + 1).setValue(patch[k]);
        after[k] = patch[k];
      });
      logChanges_(before, after, patch);
      count++;
    });
    return count;
  } finally {
    lock.releaseLock();
  }
}

/** Agrega una nota con fecha y usuario al historial. */
function addNote(id, text, opts) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = getSheet_();
    var cols = getColumns_(sh);
    var r = findRow_(sh, cols, id);
    if (r === -1) throw new Error('Lead no encontrado');
    var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm');
    var line = '[' + stamp + '] ' + userEmail_().split('@')[0] + ': ' + String(text).replace(/\n/g, ' ');
    var cell = sh.getRange(r, cols.historial + 1);
    var prev = String(cell.getValue() || '');
    cell.setValue(prev ? line + '\n' + prev : line);
    sh.getRange(r, cols.ultimoContacto + 1).setValue(Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'));
    var row = sh.getRange(r, 1, 1, sh.getLastColumn()).getValues()[0];
    var lead = rowToLead_(row, cols, r);
    logMany_([[lead.id, lead.nombre, 'Nota', String(text).substring(0, 200)]]);
    return lead;
  } finally {
    lock.releaseLock();
  }
}

function activityText_(tipo, resultado, nota) {
  var res = String(resultado || '').trim();
  var n = String(nota || '').trim().replace(/\n/g, ' ');
  if (!res) res = tipo === 'Llamada' ? 'Llamada realizada' : tipo === 'WhatsApp' ? 'Se envió mensaje de WhatsApp' : 'Se envió email';
  return (n ? res + '. ' + n : res).substring(0, 250);
}

/**
 * Registra una gestión (Llamada, WhatsApp o Email) sobre un lead.
 * extra (opcional): { etapa: 'Por agendar', proximo: '2026-12-10' }
 */
function logActivity(id, tipo, resultado, nota, extra) {
  if (['Llamada', 'WhatsApp', 'Email'].indexOf(tipo) === -1) throw new Error('Tipo de gestión no válido');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = getSheet_();
    var cols = getColumns_(sh);
    var r = findRow_(sh, cols, id);
    if (r === -1) throw new Error('Lead no encontrado');
    var tz = Session.getScriptTimeZone();
    var before = rowToLead_(sh.getRange(r, 1, 1, sh.getLastColumn()).getValues()[0], cols, r);
    var patch = {};
    if (extra && extra.etapa) patch.etapa = extra.etapa;
    if (extra && extra.proximo) patch.proximo = extra.proximo;
    Object.keys(patch).forEach(function (k) { sh.getRange(r, cols[k] + 1).setValue(patch[k]); });
    var texto = activityText_(tipo, resultado, nota);
    var stamp = Utilities.formatDate(new Date(), tz, 'dd/MM/yyyy HH:mm');
    var line = '[' + stamp + '] ' + userEmail_().split('@')[0] + ': ' + tipo + ': ' + texto;
    var cell = sh.getRange(r, cols.historial + 1);
    var prev = String(cell.getValue() || '');
    cell.setValue(prev ? line + '\n' + prev : line);
    sh.getRange(r, cols.ultimoContacto + 1).setValue(Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd'));
    var after = rowToLead_(sh.getRange(r, 1, 1, sh.getLastColumn()).getValues()[0], cols, r);
    logMany_([[after.id, after.nombre, tipo, texto]]);
    logChanges_(before, after, patch);
    return after;
  } finally {
    lock.releaseLock();
  }
}

/** Registra la misma gestión en varios leads (ej. 13 buzones de voz). */
function bulkLog(ids, tipo, resultado) {
  if (['Llamada', 'WhatsApp', 'Email'].indexOf(tipo) === -1) throw new Error('Tipo de gestión no válido');
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var sh = getSheet_();
    var cols = getColumns_(sh);
    var last = sh.getLastRow();
    if (last < 2) return 0;
    var tz = Session.getScriptTimeZone();
    var values = sh.getRange(2, 1, last - 1, sh.getLastColumn()).getValues();
    var pos = {};
    values.forEach(function (v, i) { pos[String(v[cols.id])] = i; });
    var texto = activityText_(tipo, resultado, '');
    var stamp = Utilities.formatDate(new Date(), tz, 'dd/MM/yyyy HH:mm');
    var today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
    var user = userEmail_().split('@')[0];
    var rows = [];
    ids.forEach(function (id) {
      var i = pos[String(id)];
      if (i === undefined) return;
      var r = i + 2;
      sh.getRange(r, cols.ultimoContacto + 1).setValue(today);
      var prev = String(values[i][cols.historial] || '');
      var line = '[' + stamp + '] ' + user + ': ' + tipo + ': ' + texto;
      sh.getRange(r, cols.historial + 1).setValue(prev ? line + '\n' + prev : line);
      rows.push([String(id), fmtCell_(values[i][cols.nombre]), tipo, texto]);
    });
    logMany_(rows);
    return rows.length;
  } finally {
    lock.releaseLock();
  }
}

/** Crea un lead nuevo al final de la hoja. */
function createLead(data) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = getSheet_();
    var cols = getColumns_(sh);
    var width = sh.getLastColumn();
    var row = new Array(width).fill('');
    var now = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'MM/dd/yyyy h:mma').toLowerCase();
    row[cols.fecha] = now;
    row[cols.nombre] = data.nombre || '';
    row[cols.correo] = data.correo || '';
    row[cols.origen] = data.origen || 'Orgánica';
    row[cols.canal] = data.canal || '';
    row[cols.etapa] = STAGES[0];
    row[cols.propietario] = data.propietario || 'Unassigned';
    row[cols.telefono] = data.telefono || '';
    row[cols.whatsapp] = data.whatsapp || '';
    row[cols.prioridad] = data.prioridad || '';
    row[cols.id] = Utilities.getUuid().substring(0, 8);
    sh.appendRow(row);
    var r = sh.getLastRow();
    var lead = rowToLead_(row, cols, r);
    logMany_([[lead.id, lead.nombre, 'Lead creado', lead.canal || '']]);
    return lead;
  } finally {
    lock.releaseLock();
  }
}


// ====== BITÁCORA (registro de actividad) ======
function getLog_() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sh = ss.getSheetByName(LOG_SHEET);
  if (!sh) {
    sh = ss.insertSheet(LOG_SHEET);
    sh.appendRow(['Fecha', 'Usuario', 'CRM ID', 'Lead', 'Acción', 'Detalle']);
    sh.getRange(1, 1, 1, 6).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

/** rows = [[id, nombre, accion, detalle], ...] */
function logMany_(rows) {
  if (!rows.length) return;
  var sh = getLog_();
  var user = userEmail_().split('@')[0];
  var now = new Date();
  var data = rows.map(function (r) { return [now, user, r[0], r[1], r[2], r[3]]; });
  sh.getRange(sh.getLastRow() + 1, 1, data.length, 6).setValues(data);
}

function logChanges_(before, after, patch) {
  var rows = [];
  Object.keys(patch).forEach(function (k) {
    if (FIELD_KEYS_.indexOf(k) === -1 || k === 'ultimoContacto') return;
    var a = String(before[k] || ''), b = String(after[k] || '');
    if (a === b) return;
    var action, detail;
    if (k === 'etapa') { action = 'Cambio de etapa'; detail = (a || STAGES[0]) + ' → ' + b; }
    else if (k === 'propietario') { action = 'Asignación'; detail = (a && a !== 'Unassigned' ? a : 'Sin asignar') + ' → ' + (b && b !== 'Unassigned' ? b : 'Sin asignar'); }
    else if (k === 'proximo') { action = 'Seguimiento'; detail = b || '(quitado)'; }
    else if (k === 'prioridad') { action = 'Prioridad'; detail = b || '(quitada)'; }
    else { action = 'Edición'; detail = k; }
    rows.push([after.id, after.nombre, action, detail]);
  });
  logMany_(rows);
}

// ====== REPORTES ======
var DIAS_ = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
// Orden y nombres con que aparecen las etapas en el reporte
var REPORT_COUNT_LABELS_ = [
  ['Nuevo', 'Nuevos'],
  ['Por agendar', 'Por Agendar'],
  ['Por reagendar', 'Por Reagendar'],
  ['En proceso de documentos', 'En Proceso de Documentos'],
  ['Confirmación de cita', 'Confirmación de cita']
];
var SEC_AGENDAR_ = ['Nuevo', 'Por agendar', 'Por reagendar'];
var SEC_CITAS_ = ['Confirmación de cita'];
var SEC_DOCS_ = ['En proceso de documentos'];

/**
 * Llamada desde la interfaz.
 * tipo: 'inicio' | 'cierre'; dateStr: 'yyyy-MM-dd' (opcional)
 * opts: { asesor: 'Jarod', equipo: 'Stars Team', usuario: 'me' | 'all' }
 */
function getReport(tipo, dateStr, opts) {
  return buildReport_(tipo, dateStr, opts || {});
}

/** Intentos de contacto (Llamada/WhatsApp/Email) acumulados por lead, desde la bitácora. */
function attemptsByLead_() {
  var out = {};
  var ls = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(LOG_SHEET);
  if (ls && ls.getLastRow() > 1) {
    ls.getRange(2, 3, ls.getLastRow() - 1, 3).getValues().forEach(function (r) {
      // columnas: C = CRM ID, D = Lead, E = Acción
      if (r[2] === 'Llamada' || r[2] === 'WhatsApp' || r[2] === 'Email') out[String(r[0])] = (out[String(r[0])] || 0) + 1;
    });
  }
  return out;
}

function newAgg_() { return { intentos: 0, llamadas: 0, whatsapp: 0, emails: 0, leads: {}, contactados: {}, agend: 0 }; }

function addAgg_(a, x) {
  if (x.action === 'Llamada' || x.action === 'WhatsApp' || x.action === 'Email') {
    a.intentos++;
    if (x.action === 'Llamada') a.llamadas++; else if (x.action === 'WhatsApp') a.whatsapp++; else a.emails++;
    a.leads[x.id] = 1;
    if (EFECTIVO_.test(x.detail)) a.contactados[x.id] = 1;
  } else if (x.action === 'Nota') {
    a.leads[x.id] = 1;
  } else if (x.action === 'Cambio de etapa' && /→ Confirmación de cita$/.test(x.detail)) {
    a.agend++;
  }
}

function finAgg_(a) {
  return { intentos: a.intentos, llamadas: a.llamadas, whatsapp: a.whatsapp, emails: a.emails,
    leads: Object.keys(a.leads).length, contactados: Object.keys(a.contactados).length, agend: a.agend };
}

/**
 * Indicadores para el panel "Control del día": hoy y acumulado del mes.
 * usuario: 'me' (solo tu actividad) | 'all'
 */
function getControl(dateStr, usuario) {
  var tz = Session.getScriptTimeZone();
  var now = new Date();
  var today = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
  var day = dateStr || today;
  var month = day.substring(0, 7);
  var me = userEmail_().split('@')[0];
  var hoy = newAgg_(), mes = newAgg_(), dias = {};
  var ls = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(LOG_SHEET);
  if (ls && ls.getLastRow() > 1) {
    ls.getRange(2, 1, ls.getLastRow() - 1, 6).getValues().forEach(function (r) {
      var k = dayKey_(r[0]);
      if (k.substring(0, 7) !== month || k > day) return;
      var x = { user: String(r[1]), id: String(r[2]), action: String(r[4]), detail: String(r[5]) };
      if (usuario !== 'all' && x.user !== me) return;
      addAgg_(mes, x);
      if (x.action === 'Llamada' || x.action === 'WhatsApp' || x.action === 'Email') dias[k] = 1;
      if (k === day) addAgg_(hoy, x);
    });
  }
  var p = day.split('-'), y = +p[0], mo = +p[1] - 1, d = +p[2];
  var dim = new Date(y, mo + 1, 0).getDate(), hab = 0, trans = 0;
  for (var i = 1; i <= dim; i++) {
    if (DIAS_HABILES_.indexOf(new Date(y, mo, i).getDay()) !== -1) { hab++; if (i <= d) trans++; }
  }
  return {
    day: day, esHoy: day === today,
    hora: Number(Utilities.formatDate(now, tz, 'HH')) + Number(Utilities.formatDate(now, tz, 'mm')) / 60,
    inicio: REPORT_START_HOUR, fin: REPORT_END_HOUR,
    hoy: finAgg_(hoy), mes: finAgg_(mes),
    diasActivos: Object.keys(dias).length, habiles: hab, transcurridos: trans
  };
}

function dayKey_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var m = /(\d+)\/(\d+)\/(\d+)/.exec(String(v || ''));
  if (!m) return '';
  return m[3] + '-' + ('0' + m[1]).slice(-2) + '-' + ('0' + m[2]).slice(-2);
}

function addDays_(key, n) {
  var p = key.split('-');
  return Utilities.formatDate(new Date(+p[0], +p[1] - 1, +p[2] + n), Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

function dmy_(key) {
  var p = key.split('-');
  return p[2] + '-' + p[1] + '-' + p[0];
}

function topLines_(arr, fmt, max) {
  var out = arr.slice(0, max).map(fmt);
  if (arr.length > max) out.push('… y ' + (arr.length - max) + ' más');
  return out;
}

function readLeads_() {
  var sh = getSheet_();
  var cols = getColumns_(sh);
  var last = sh.getLastRow();
  var leads = [];
  if (last >= 2) {
    sh.getRange(2, 1, last - 1, sh.getLastColumn()).getValues().forEach(function (v, i) {
      if (!v[cols.nombre] && !v[cols.correo] && !v[cols.telefono] && !v[cols.whatsapp]) return;
      leads.push(rowToLead_(v, cols, i + 2));
    });
  }
  return leads;
}

function readDayLogs_(day) {
  var out = [];
  var ls = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(LOG_SHEET);
  if (ls && ls.getLastRow() > 1) {
    ls.getRange(2, 1, ls.getLastRow() - 1, 6).getValues().forEach(function (r) {
      if (dayKey_(r[0]) === day) out.push({ user: String(r[1]), id: String(r[2]), lead: String(r[3]), action: String(r[4]), detail: String(r[5]) });
    });
  }
  return out;
}

function buildReport_(tipo, dateStr, opts) {
  opts = opts || {};
  var tz = Session.getScriptTimeZone();
  var day = dateStr || Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  var asesor = String(opts.asesor || AGENT_NAME).trim();
  var equipo = String(opts.equipo || TEAM_NAME).trim();
  var leads = readLeads_();
  var leadById = {};
  leads.forEach(function (l) { leadById[l.id] = l; });
  var isOpen = function (l) { return l.etapa !== 'Ganado' && l.etapa !== 'Perdido'; };
  var out = [];

  // ===== INICIO DE GESTIÓN =====
  if (tipo === 'inicio') {
    var stock = {};
    leads.forEach(function (l) { stock[l.etapa] = (stock[l.etapa] || 0) + 1; });
    var dueToday = leads.filter(function (l) { return isOpen(l) && l.proximo === day; });
    var overdue = leads.filter(function (l) { return isOpen(l) && l.proximo && l.proximo < day; });
    var ayer = leads.filter(function (l) { return dayKey_(l.fecha) === addDays_(day, -1); }).length;
    var nombreDe = function (l) { return '* ' + (l.nombre || '(sin nombre)') + '. ' + l.etapa; };

    out.push('☀️ Inicio de gestión | ' + asesor);
    out.push('');
    out.push('Equipo *' + equipo + '*, comparto el plan de hoy ' + dmy_(day));
    out.push('');
    out.push('📊 Leads de campañas por gestionar');
    out.push('');
    REPORT_COUNT_LABELS_.forEach(function (x) { out.push('* ' + x[1] + ': ' + (stock[x[0]] || 0)); });
    out.push('');
    out.push('🆕 Ingresaron ayer: ' + ayer);
    out.push('📅 Seguimientos programados para hoy: ' + dueToday.length);
    out.push('⏰ Seguimientos vencidos: ' + overdue.length);
    if (dueToday.length) {
      out.push('');
      out.push('Seguimientos de hoy:');
      out.push('');
      out = out.concat(topLines_(dueToday, nombreDe, 15));
    }
    if (overdue.length) {
      out.push('');
      out.push('Seguimientos vencidos:');
      out.push('');
      out = out.concat(topLines_(overdue, function (l) { return nombreDe(l) + ' (' + dmy_(l.proximo) + ')'; }, 10));
    }
    return out.join('\n');
  }

  // ===== CIERRE DE GESTIÓN =====
  var all = readDayLogs_(day);
  var me = userEmail_().split('@')[0];
  var mine = opts.usuario === 'all' ? all : all.filter(function (x) { return x.user === me; });
  var TOUCH = { Llamada: 1, WhatsApp: 1, Email: 1, Nota: 1 };

  // etapa con la que cada lead empezó el día (para clasificarlo)
  var startStage = {};
  all.forEach(function (x) {
    if (x.action === 'Cambio de etapa' && !(x.id in startStage)) startStage[x.id] = normStage_(x.detail.split(' → ')[0]);
  });
  var stageOf = function (id) {
    return startStage[id] || (leadById[id] ? leadById[id].etapa : STAGES[0]);
  };

  // leads gestionados hoy, en orden de primera gestión
  var order = [], byLead = {};
  mine.forEach(function (x) {
    if (!TOUCH[x.action]) return;
    if (!byLead[x.id]) { byLead[x.id] = { nombre: x.lead || (leadById[x.id] ? leadById[x.id].nombre : ''), parts: [] }; order.push(x.id); }
    var txt = x.detail.replace(/[.\s]+$/, '');
    if (txt && byLead[x.id].parts.indexOf(txt) === -1) byLead[x.id].parts.push(txt);
  });
  var agend = 0;
  mine.forEach(function (x) {
    if (x.action === 'Cambio de etapa' && /→ Confirmación de cita$/.test(x.detail)) {
      agend++;
      if (byLead[x.id] && byLead[x.id].parts.indexOf('Cita agendada') === -1) byLead[x.id].parts.push('Cita agendada');
    }
  });

  var counts = {};
  order.forEach(function (id) { var s = stageOf(id); counts[s] = (counts[s] || 0) + 1; });
  var nAct = function (a) { return mine.filter(function (x) { return x.action === a; }).length; };

  out.push('🌙 Cierre de gestión | ' + asesor);
  out.push('');
  out.push('Equipo *' + equipo + '*, comparto el resumen de hoy ' + dmy_(day));
  out.push('');
  out.push('📊 Gestión de Leads de campañas');
  out.push('');
  REPORT_COUNT_LABELS_.forEach(function (x) { out.push('* ' + x[1] + ': ' + (counts[x[0]] || 0)); });
  out.push('');
  out.push('📞 Llamadas realizadas: ' + nAct('Llamada'));
  out.push('💬 WhatsApp enviados: ' + nAct('WhatsApp'));
  out.push('📧 Emails enviados: ' + nAct('Email'));
  out.push('📅 Agendamientos: ' + agend);
  if (opts.ext) {
    var intentos = nAct('Llamada') + nAct('WhatsApp') + nAct('Email');
    var cont = {};
    mine.forEach(function (x) {
      if (x.action !== 'Nota' && TOUCH[x.action] && EFECTIVO_.test(x.detail)) cont[x.id] = 1;
    });
    var nCont = Object.keys(cont).length;
    var nowD = new Date();
    var hora = Number(Utilities.formatDate(nowD, tz, 'HH')) + Number(Utilities.formatDate(nowD, tz, 'mm')) / 60;
    var horas = day === Utilities.formatDate(nowD, tz, 'yyyy-MM-dd')
      ? Math.min(Math.max(hora - REPORT_START_HOUR, 1), REPORT_END_HOUR - REPORT_START_HOUR)
      : REPORT_END_HOUR - REPORT_START_HOUR;
    var meta = Number(opts.metaIntentos) || 0;
    out.push('');
    out.push('📈 Indicadores del día');
    out.push('');
    out.push('* Intentos de contacto: ' + intentos + (meta ? ' (meta ' + meta + ', ' + Math.round(intentos / meta * 100) + '%)' : ''));
    out.push('* Leads gestionados: ' + order.length);
    out.push('* Contactados (respondieron): ' + nCont + (order.length ? ' (' + Math.round(nCont / order.length * 100) + '%)' : ''));
    out.push('* Promedio de intentos por lead: ' + (order.length ? (intentos / order.length).toFixed(1) : '0'));
    if (nCont) out.push('* Agendamientos sobre contactados: ' + agend + ' de ' + nCont + ' (' + Math.round(agend / nCont * 100) + '%)');
    out.push('* Ritmo: ' + (intentos / horas).toFixed(1) + ' intentos por hora');
  }
  out.push('');

  var section = function (title, stages, fmt) {
    var ids = order.filter(function (id) { return stages.indexOf(stageOf(id)) !== -1; });
    if (!ids.length) return;
    out.push(title);
    out.push('');
    ids.forEach(function (id) { out.push('* ' + fmt(byLead[id])); });
    out.push('');
  };
  var plain = function (b) { return b.nombre + (b.parts.length ? '. ' + b.parts.join('. ') : ''); };
  var paren = function (b) { return b.nombre + (b.parts.length ? ' (' + b.parts.join('. ') + ')' : ''); };
  section('Leads de seguimiento para agendar y reagendar:', SEC_AGENDAR_, plain);
  section('Gestión de Leads con citas:', SEC_CITAS_, plain);
  section('Gestión de Leads con reunión ejecutada y precualificados:', SEC_DOCS_, paren);

  out.push('Total de contactos: ' + order.length);
  if (!order.length) {
    out.push('');
    out.push('_No hay gestiones registradas hoy en el CRM._');
  }
  return out.join('\n');
}

// ====== ENVÍO AUTOMÁTICO POR CORREO ======
function enviarReporteInicio() { enviarReporte_('inicio'); }
function enviarReporteCierre() { enviarReporte_('cierre'); }

function enviarReporte_(tipo) {
  var texto = buildReport_(tipo, null, { usuario: 'all' });
  var to = Session.getEffectiveUser().getEmail();
  MailApp.sendEmail(to, (tipo === 'inicio' ? 'Reporte de inicio' : 'Reporte de cierre') + ' · CRM Leads', texto);
}

/** Ejecutar UNA vez desde el editor para programar los envíos diarios. */
function instalarTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    var f = t.getHandlerFunction();
    if (f === 'enviarReporteInicio' || f === 'enviarReporteCierre') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('enviarReporteInicio').timeBased().everyDays(1).atHour(REPORT_START_HOUR).create();
  ScriptApp.newTrigger('enviarReporteCierre').timeBased().everyDays(1).atHour(REPORT_END_HOUR).create();
}
