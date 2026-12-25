// Prueba de punta a punta: CRM (Firestore en memoria) -> sheet.js -> apps-script/Code.gs sobre una hoja simulada.
import assert from 'node:assert';
import fsm from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as fs from './fake_fs.js';
import { createApi, respaldoFilas } from '../public/core.js';
import { createSheetSync } from '../public/sheet.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
const pad = (n) => ('0' + n).slice(-2);

// ---- hoja simulada (solo lo que usa Code.gs) ----
class Sheet {
  constructor(name, ss, rows = 60, cols = 28) { this.name = name; this.ss = ss; this.g = Array.from({ length: rows }, () => Array(cols).fill('')); this.dv = {}; }
  getName() { return this.name; } setName(n) { this.name = n; return this; }
  getMaxRows() { return this.g.length; } getMaxColumns() { return this.g[0].length; }
  getLastRow() { return this.g.reduce((n, r, i) => (r.some((v) => v !== '') ? i + 1 : n), 0); } getLastColumn() { return this.g.reduce((n, r) => Math.max(n, r.reduce((m, v, j) => (v !== '' ? j + 1 : m), 0)), 0); }
  insertRowsAfter(_, n) { for (let i = 0; i < n; i++) this.g.push(Array(this.getMaxColumns()).fill('')); }
  insertColumnsAfter(_, n) { this.g.forEach((r) => { for (let i = 0; i < n; i++) r.push(''); }); }
  hideColumns() {} setFrozenRows() {}
  clear() { this.g = this.g.map((r) => r.map(() => '')); return this; }
  copyTo(ss) { const s = new Sheet('Copia de ' + this.name, ss, this.g.length, this.getMaxColumns()); s.g = this.g.map((r) => r.slice()); s.dv = this.dv; s.strict = this.strict ? Object.assign({}, this.strict) : null; ss.sheets.push(s); return s; }
  getRange(r, c, nr = 1, nc = 1) {
    const s = this, cell = (i, j) => { while (s.g.length < r + i) s.g.push(Array(s.getMaxColumns()).fill('')); return [r - 1 + i, c - 1 + j]; };
    const self = {
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => { const [a, b] = cell(i, j); return s.g[a][b]; })),
      getValue: () => s.g[r - 1][c - 1],
      setValues: (vs) => { if (s.strict) vs.forEach((row) => row.forEach((v, j) => { const col = c - 1 + j, ok = s.strict[col]; if (ok && String(v).trim() && ok.indexOf(v) === -1) throw new Error('The data you entered in cell violates the data validation rules'); })); vs.forEach((row, i) => row.forEach((v, j) => { const [a, b] = cell(i, j); s.g[a][b] = escrito(v); })); return self; },
      setValue: (v) => { s.g[r - 1][c - 1] = v; return self; },
      setFormula: (f) => { s.g[r - 1][c - 1] = f; return self; },
      clearDataValidations: () => { s.strict = null; return self; }, setFontWeight: () => self, setNumberFormat: () => self, copyTo: () => self,
      getDataValidations: () => [Array.from({ length: nc }, (_, j) => s.dv[c + j] || null)]
    };
    return self;
  }
}
// como Sheets: un texto que empieza por = se vuelve fórmula, salvo que lleve un apóstrofo delante (que no se guarda)
const escrito = (v) => (typeof v !== 'string' ? v : v[0] === "'" ? v.slice(1) : v[0] === '=' ? '#FÓRMULA ' + v : v);
const archivos = {}; // los que crea el script (el respaldo)
const creaArchivo = (nombre) => { const id = 'arch' + (Object.keys(archivos).length + 1), a = { sheets: [], nombre, getId: () => id, getUrl: () => 'https://docs.google.com/spreadsheets/d/' + id + '/edit', getSheets() { return this.sheets.slice(); }, getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null; },
  insertSheet(n, i) { if (this.getSheetByName(n)) throw new Error('Ya existe'); const s = new Sheet(n, this, 1000, 26); this.sheets.splice(i, 0, s); return s; }, deleteSheet(s) { if (this.sheets.length < 2) throw new Error('No se puede borrar la única hoja'); this.sheets.splice(this.sheets.indexOf(s), 1); } }; a.sheets.push(new Sheet('Hoja 1', a, 1000, 26)); return (archivos[id] = a); };
const ss = { sheets: [], getName: () => 'Reporte Invicta', getSheets() { return this.sheets; }, getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null; } };
const mk = (n) => { const s = new Sheet(n, ss); ss.sheets.push(s); return s; };
const meses = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const now = new Date(), mesActual = meses[now.getMonth()];
const plantilla = mk('Agendamientos Plantilla Base');
const lista = (arr) => ({ getCriteriaType: () => 'LIST', getCriteriaValues: () => [arr] });
plantilla.dv[3] = lista(['Campañas Meta', 'Facebook', 'Email']); plantilla.dv[4] = lista(['Form', 'DM']);
for (let r = 8; r < 60; r++) plantilla.g[r][7] = 'Bebo'; // vendedor por defecto en las filas en blanco
plantilla.strict = { 7: ['Ricardo', 'Tricia', 'Juan Barcelo', 'otro', 'Bebo'] }; // desplegable estricto de Vendedor (como en las pestañas de Reactivación)
mk('Plantilla Base'); for (let r = 0; r < 8; r++) ss.sheets[1].g[r] = Array(30).fill('');
const tab = mk('Agendamientos ' + mesActual); tab.g = plantilla.g.map((r) => r.slice());
for (let r = 8; r < 60; r++) tab.g[r][7] = 'Bebo';
// Ya hay 2 filas escritas por el dealer (una con Asistencia/Cierre)
tab.g[8][1] = 'Dealer Uno'; tab.g[8][4] = 'SI ✅'; tab.g[8][5] = 'SI ✅'; tab.g[8][6] = 'SI ✅'; tab.g[8][7] = 'Mike';
tab.g[9][1] = 'Juan Pérez'; tab.g[9][4] = 'SI ✅'; tab.g[9][7] = 'Mike';

// ---- Apps Script simulado ----
const fmt = (d, p) => p.replace('h:mma', (d.getHours() % 12 || 12) + ':' + pad(d.getMinutes()) + (d.getHours() < 12 ? 'AM' : 'PM'))
  .replace('yyyy', d.getFullYear()).replace('MM', pad(d.getMonth() + 1)).replace('dd', pad(d.getDate()))
  .replace("'T'", 'T').replace('HH', pad(d.getHours())).replace('mm', pad(d.getMinutes()));
let fetchCalls = 0;
const TURNOS = {}; // caché del script: las filas de Meta que ya se llevó un dispositivo
const PROPS = {}; // propiedades del script: la clave del enlace del dealer y lo que ha marcado
Object.assign(globalThis, {
  SpreadsheetApp: { openById: (id) => { if (id === INVICTA_ID) return ss; if (!archivos[id]) throw new Error('Falta el documento ' + id); return archivos[id]; }, create: creaArchivo, DataValidationCriteria: { VALUE_IN_LIST: 'LIST', VALUE_IN_RANGE: 'RANGE' }, CopyPasteType: { PASTE_FORMAT: 1 } },
  Session: { getScriptTimeZone: () => 'America/Managua' },
  Utilities: { formatDate: (d, tz, p) => fmt(d, p), base64EncodeWebSafe: (b) => Buffer.from(b).toString('base64url'),
    computeDigest: (a, s) => crypto.createHash('sha256').update(s).digest(), DigestAlgorithm: { SHA_256: 1 }, getUuid: () => crypto.randomUUID() },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in PROPS ? PROPS[k] : null), getProperties: () => Object.assign({}, PROPS), setProperty: (k, v) => { PROPS[k] = String(v); }, deleteProperty: (k) => { delete PROPS[k]; } }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  CacheService: { getScriptCache: () => ({ get: () => null, put() {}, getAll: (ks) => Object.fromEntries(ks.filter((k) => k in TURNOS).map((k) => [k, TURNOS[k]])), putAll: (o) => { Object.assign(TURNOS, o); } }) },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ s, setMimeType() { return this; }, getContent: () => s }) },
  UrlFetchApp: { fetch: (u, o) => { fetchCalls++; const t = JSON.parse(o.payload).idToken;
    return /^tok:/.test(t) ? { getResponseCode: () => 200, getContentText: () => JSON.stringify({ users: [{ email: t.slice(4) }] }) } : { getResponseCode: () => 400, getContentText: () => '{}' }; } }
});
vm.runInThisContext(fsm.readFileSync(path.join(dir, '..', 'apps-script', 'Code.gs'), 'utf8'));
const post = (body) => JSON.parse(doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
const fakeFetch = async (url, o) => ({ json: async () => post(JSON.parse(o.body)) });

// ---- seguridad ----
assert.strictEqual(post({ token: 'malo', action: 'ping' }).ok, false);
assert.match(post({ token: 'tok:otro@x.com', action: 'ping' }).error, /acceso/);
assert.strictEqual(post({ token: 'tok:jlopez@invictabp.com', action: 'borrarTodo' }).ok, false);
assert.strictEqual(post({ token: 'tok:jlopez@invictabp.com', action: 'ping' }).ok, true);

// ---- CRM real con Firestore en memoria ----
const api = createApi({ fs, db: {}, getEmail: () => 'jarod@gmail.com' });
const store = {}; const storage = { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } };
const estados = [];
const sync = createSheetSync({ getUrl: () => 'https://x/exec', getToken: async () => 'tok:jlopez@invictabp.com', api, storage, fetchFn: fakeFetch,
  onStatus: (s) => estados.push(s), delay: 5 });
const ana = await api.createLead({ nombre: 'Ana Gómez', whatsapp: '505111', correo: 'ana@x.com', canal: 'Facebook', propietario: 'Noel Ramos' });
const luis = await api.createLead({ nombre: 'Luis Mora', whatsapp: '505222' });
await api.updateLead(ana.id, { etapa: 'Confirmación de cita' });
await api.logActivity(luis.id, 'Llamada', 'Responde llamada', 'quiere cita', { etapa: 'Por agendar' });
sync.mark([ana.id, luis.id]);
assert.strictEqual(sync.pending(), 2);
let r = await sync.flush(false);
assert.deepStrictEqual([r.nuevos, r.actualizados, r.omitidos], [2, 0, 0]); // todos los leads van a la hoja, agendados o no
assert.strictEqual(sync.pending(), 0);
// Ana cae en la PRIMERA fila libre (fila 11: filas 9 y 10 ya tienen prospectos), con el formato de Invicta
const fila = tab.g[10];
assert.deepStrictEqual(fila.slice(1, 9), ['Ana Gómez', 'Facebook', 'Form', 'SI ✅', '', '', 'Noel Ramos', fila[8]]);
assert.strictEqual(fila[9], 'Confirmación de cita'); assert.strictEqual(fila[10], '505111'); assert.strictEqual(fila[11], 'ana@x.com');
assert.ok(fila[16].length > 0, 'CRM ID');
assert.deepStrictEqual([tab.g[11][1], tab.g[11][4], tab.g[11][9]], ['Luis Mora', '', 'Por agendar']); // Luis (no agendado) en la fila siguiente
assert.strictEqual(tab.g[11][7], 'Bebo'); assert.strictEqual(tab.g[12][1], ''); assert.strictEqual(tab.g[12][7], 'Bebo'); // vendedor por defecto de las filas libres
assert.strictEqual(tab.g[8][5], 'SI ✅'); assert.strictEqual(tab.g[8][6], 'SI ✅'); // lo del dealer no se toca
console.log('envío de leads OK');

// Reenviar no duplica; un cambio actualiza la misma fila y no pisa Asistencia/Cierre
tab.g[10][5] = 'SI ✅'; tab.g[10][6] = 'En proceso'; // el dealer llena asistencia y cierre
await api.updateLead(ana.id, { etapa: 'En proceso de documentos', propietario: 'Mike' });
sync.mark([ana.id]); r = await sync.flush(false);
assert.deepStrictEqual([r.nuevos, r.actualizados], [0, 1]);
assert.strictEqual(tab.g[10][9], 'En proceso de documentos'); assert.strictEqual(tab.g[10][7], 'Mike');
assert.strictEqual(tab.g[10][5], 'SI ✅'); assert.strictEqual(tab.g[10][6], 'En proceso'); assert.strictEqual(tab.g[12][1], '');
r = await sync.flush(true); // sincronización completa tampoco duplica
assert.deepStrictEqual([r.nuevos, r.actualizados], [0, 2]);
// Luis pasa a agendado: se actualiza su fila; la fila "Juan Pérez" sin ID se adopta sin duplicar
const juan = await api.createLead({ nombre: 'juan perez', whatsapp: '505333' });
await api.updateLead(juan.id, { etapa: 'Ganado' }); await api.updateLead(luis.id, { etapa: 'Confirmación de cita' });
sync.mark([juan.id, luis.id]); r = await sync.flush(false);
assert.deepStrictEqual([r.nuevos, r.actualizados], [0, 2]);
assert.strictEqual(tab.g[9][16], juan.id); assert.strictEqual(tab.g[9][9], 'Ganado'); assert.strictEqual(tab.g[9][4], 'SI ✅');
assert.strictEqual(tab.g[11][1], 'Luis Mora'); assert.strictEqual(tab.g[11][4], 'SI ✅'); assert.strictEqual(tab.g[12][1], '');
// un lead nuevo sin agendar también se agrega, en la siguiente fila libre
const carla = await api.createLead({ nombre: 'Carla' }); sync.mark([carla.id]); r = await sync.flush(false);
assert.strictEqual(r.nuevos, 1); assert.strictEqual(tab.g[12][1], 'Carla'); assert.strictEqual(tab.g[12][4], ''); assert.strictEqual(tab.g[13][1], '');
console.log('actualizaciones y filas en blanco OK');

// ---- hoja -> CRM: lo que agrega el dealer entra al CRM, y vuelve a la hoja con su CRM ID (sin duplicar filas)
tab.g[8][16] = ''; // "Dealer Uno" (fila 9) no tiene CRM ID
tab.g[8][22] = 'RAV4'; tab.g[8][23] = new Date(2026, 11, 20, 15, 30); // vehículo y cita (Sheets la guarda como fecha)
const pull = post({ token: 'tok:jlopez@invictabp.com', action: 'pullLeads' }).result.filas;
const dealer = pull.find((x) => x.nombre === 'Dealer Uno');
assert.deepStrictEqual([dealer.id, dealer.etapa, dealer.asistencia, dealer.vehiculo, dealer.citaFecha], ['', 'Ganado', 'SI ✅', 'RAV4', '2026-12-20T15:30']);
assert.ok(pull.find((x) => x.nombre === 'Ana Gómez').id, 'las filas del CRM traen su ID');
const filasAntes = tab.g.filter((r) => String(r[1]).trim()).length;
const t = await sync.traer();
assert.strictEqual(t.importados, 1); assert.strictEqual(t.ids.length, 1);
const du = (await api.getBootstrap()).leads.find((x) => x.nombre === 'Dealer Uno');
assert.deepStrictEqual([du.asistencia, du.cierre, du.vehiculo, du.propietario, du.canal], ['SI ✅', 'SI ✅', 'RAV4', 'Mike', '']);
assert.strictEqual(sync.pending(), 1);
await sync.flush(false); // el lead creado desde la hoja se empareja por nombre y la fila recibe su CRM ID
assert.strictEqual(tab.g[8][16], du.id);
assert.strictEqual(tab.g.filter((r) => String(r[1]).trim()).length, filasAntes); // no se duplicó la fila
assert.strictEqual(tab.g[8][5], 'SI ✅'); assert.strictEqual(tab.g[8][6], 'SI ✅'); // asistencia/cierre del dealer intactos
assert.strictEqual((await sync.traer()).importados, 0); // volver a traer no repite
// Asistencia puesta desde el CRM sí se escribe
await api.updateLead(du.id, { asistencia: 'Reagendar', proxAccion: 'llamar jueves', vehiculo: 'Corolla' });
sync.mark([du.id]); await sync.flush(false);
assert.deepStrictEqual([tab.g[8][5], tab.g[8][22], tab.g[8][24]], ['Reagendar', 'Corolla', 'llamar jueves']);
console.log('hoja -> CRM OK');

// ---- Reporte FDL ----
const fdl = ss.getSheetByName('Reporte FDL ' + mesActual);
assert.ok(fdl, 'se creó el FDL desde la plantilla');
const hoy = fmt(now, 'yyyy-MM-dd'), f = await api.getFdl(), c = f.dias[hoy];
// Ana, Luis y Juan: 3 nuevos contactos (primera gestión hoy); propuestas: Ana y Luis; agendadas: Ana (sigue agendada) y Luis; Juan fue a Ganado
assert.deepStrictEqual(c, { nuevos: 3, seg: 0, prop: 2, agend: 2 });
const dow = now.getDay();
if (dow >= 1 && dow <= 5) { // ese día cae en una columna L-V: las 4 filas del FDL traen sus conteos
  const total = [0, 1, 2, 3].map((k) => fdl.g[2 + k].slice(2).filter((v) => typeof v === 'number').reduce((a, b) => a + b, 0));
  assert.deepStrictEqual(total, [3, 0, 2, 2]);
}
assert.match(fdl.g[2].find((v) => typeof v === 'string' && v.startsWith('=sum')), /^=sum\(C3:/);
assert.strictEqual(fdl.g[1][1], 'Reporte FDL ' + mesActual.toUpperCase());
console.log('Reporte FDL OK');

// ---- eliminar leads: se vacía su fila en la hoja (se conserva el vendedor de la plantilla) ----
const filaJuan = tab.g.findIndex((r) => r[16] === juan.id);
assert.ok(filaJuan >= 0, 'juan está en la hoja');
const vend = tab.g[filaJuan][7];
const bor = post({ token: 'tok:jlopez@invictabp.com', action: 'borrarLeads', ids: [juan.id, 'no-existe'] });
assert.strictEqual(bor.result.borrados, 1);
assert.strictEqual(tab.g[filaJuan][1], ''); assert.strictEqual(tab.g[filaJuan][16], ''); assert.strictEqual(tab.g[filaJuan][7], vend);
console.log('eliminar en la hoja OK');

// ---- Reactivación del mes: lo que no es del mes va a "Reactivación Leads <Mes>" ----
{
  const viejo = await api.createLead({ nombre: 'Lead Viejo Octubre', whatsapp: '505444' });
  fs.store.data.leads[viejo.id].fecha = '10/05/2026 9:00am'; await api.getBootstrap(); // se registró en octubre, se carga ahora
  sync.mark([viejo.id]); const rr = await sync.flush(false);
  assert.strictEqual(rr.nuevos, 1);
  const re = ss.getSheetByName('Reactivación Leads ' + mesActual);
  assert.ok(re, 'se crea la pestaña de Reactivación del mes');
  assert.strictEqual(re.g[8][1], 'Lead Viejo Octubre'); assert.strictEqual(re.g[8][16], viejo.id);
  assert.ok(!tab.g.some((r) => r[1] === 'Lead Viejo Octubre'), 'no queda en Agendamientos');
  // lo del mes sigue yendo a Agendamientos
  const nuevoMes = await api.createLead({ nombre: 'Lead De Este Mes' }); sync.mark([nuevoMes.id]); await sync.flush(false);
  assert.ok(tab.g.some((r) => r[1] === 'Lead De Este Mes'));
  // un cambio posterior actualiza la fila en Reactivación (no la duplica)
  await api.updateLead(viejo.id, { etapa: 'Por agendar' }); sync.mark([viejo.id]); { const x = await sync.flush(false); assert.deepStrictEqual([x.nuevos, x.actualizados], [0, 1]); }
  assert.strictEqual(re.g[8][9], 'Por agendar');
  // pestañas con otro formato de nombre y filas antiguas sin ID (las de Reactivación se respetan y no se importan al CRM)
  re.g[9][1] = 'Fila Manual Antigua'; re.g[9][4] = 'SI ✅';
  const pullRe = post({ token: 'tok:jlopez@invictabp.com', action: 'pullLeads' }).result.filas;
  assert.ok(!pullRe.some((x) => x.nombre === 'Fila Manual Antigua') && pullRe.some((x) => x.nombre === 'Lead Viejo Octubre'));
  console.log('reactivación del mes OK');

  // mover lo que ya estaba en Agendamientos con fecha de otro mes
  re.g[10][1] = 'Viejo Uno'; re.g[10][4] = 'SI ✅'; // fila escrita a medias por un intento anterior: se completa, no se duplica
  const lugar = tab.g.findIndex((r) => !String(r[1]).trim() && r[7] === 'Bebo');
  const poner = (i, n, f) => { tab.g[i][1] = n; tab.g[i][12] = f; tab.g[i][7] = 'Mike'; };
  const pre = tab.g.filter((r) => String(r[1]).trim()).length;
  poner(lugar, 'Viejo Uno', '11/20/2026 8:00 AM'); poner(lugar + 1, 'Nuevo Del Mes', mesActual && (now.getMonth() + 1) + '/2/' + now.getFullYear() + ' 8:00 AM'); poner(lugar + 2, 'Viejo Dos', new Date(now.getFullYear(), now.getMonth() - 1, 3)); poner(lugar + 3, 'Sin Fecha', '');
  const seco = post({ token: 'tok:jlopez@invictabp.com', action: 'moverReactivacion', dryRun: true }).result;
  assert.deepStrictEqual([seco.mover, seco.movidos, seco.dryRun], [2, 0, true]); assert.ok(seco.sinFecha.includes('Sin Fecha'));
  assert.strictEqual(tab.g[lugar][1], 'Viejo Uno', 'el ensayo no escribe');
  const mv = post({ token: 'tok:jlopez@invictabp.com', action: 'moverReactivacion' }).result;
  assert.strictEqual(mv.movidos, 2);
  const nombresRe = re.g.map((r) => r[1]);
  assert.ok(nombresRe.includes('Viejo Uno') && nombresRe.includes('Viejo Dos'));
  assert.strictEqual(nombresRe.filter((x) => x === 'Viejo Uno').length, 1, 'no se duplica la fila a medias');
  assert.strictEqual(re.g[10][7], 'Mike', 'se completó con el vendedor aunque no esté en el desplegable');
  const nombresAg = tab.g.map((r) => r[1]);
  assert.ok(!nombresAg.includes('Viejo Uno') && !nombresAg.includes('Viejo Dos') && nombresAg.includes('Nuevo Del Mes') && nombresAg.includes('Sin Fecha'));
  assert.strictEqual(tab.g.filter((r) => String(r[1]).trim()).length, pre + 2, 'quedan sin huecos');
  const ultimo = tab.g.map((r) => String(r[1]).trim()).lastIndexOf(tab.g.map((r) => String(r[1]).trim()).filter(Boolean).pop());
  assert.ok(tab.g.slice(lugar, ultimo + 1).every((r) => String(r[1]).trim()), 'la tabla quedó compacta');
  assert.strictEqual(tab.g[ultimo + 1][7], 'Bebo');
  console.log('mover a Reactivación OK');
}

// ---- dos clientes con el mismo nombre: cada uno en su fila ----
{
  const con = (n) => tab.g.filter((r) => String(r[1]).trim() === n), libre = () => tab.g.findIndex((r, i) => i >= 8 && !String(r[1]).trim());
  const crear = (nombre, whatsapp, correo) => api.createLead({ nombre, whatsapp, correo: correo || '' });
  await sync.traer(); await sync.flush(true); // lo que dejaron las pruebas de arriba queda al día
  const p1 = await crear('Pedro Prueba', '(787) 555-0111'), p2 = await crear('Pedro Prueba', '+1 787 555 0122');
  sync.mark([p1.id, p2.id]); let x = await sync.flush(false);
  assert.deepStrictEqual([x.nuevos, x.actualizados], [2, 0]);
  assert.deepStrictEqual(con('Pedro Prueba').map((r) => [r[16], r[10]]), [[p1.id, '(787) 555-0111'], [p2.id, '+1 787 555 0122']]);
  // cada cambio va a la fila de su lead
  await api.updateLead(p2.id, { etapa: 'Por agendar' }); sync.mark([p2.id]); x = await sync.flush(false);
  assert.deepStrictEqual([x.nuevos, x.actualizados], [0, 1]); assert.deepStrictEqual(con('Pedro Prueba').map((r) => r[9]), ['Nuevo', 'Por agendar']);
  // si antes uno pisó al otro (una sola fila para los dos), el que falta vuelve a la hoja en su propia fila al sincronizar todo
  { const i = tab.g.findIndex((r) => r[16] === p1.id); tab.g[i] = tab.g[i].map((v, k) => (k === 7 ? v : '')); assert.strictEqual(con('Pedro Prueba').length, 1); }
  x = await sync.flush(true); assert.strictEqual(x.nuevos, 1); assert.deepStrictEqual(con('Pedro Prueba').map((r) => r[16]).sort(), [p1.id, p2.id].sort());
  // una fila del dealer sin CRM ID la toma solo uno de los dos
  let i = libre(); tab.g[i][1] = 'Marta Prueba'; tab.g[i][5] = 'SI ✅';
  const m1 = await crear('Marta Prueba', '7875550133'), m2 = await crear('marta prueba', '7875550144');
  sync.mark([m1.id, m2.id]); x = await sync.flush(false); assert.deepStrictEqual([x.nuevos, x.actualizados], [1, 1]);
  assert.deepStrictEqual([tab.g[i][16], tab.g[i][5]], [m1.id, 'SI ✅']); assert.strictEqual(tab.g.filter((r) => r[16] === m2.id).length, 1);
  // si la fila del dealer trae teléfono o correo, la toma el lead que coincide aunque no sea el primero
  i = libre(); tab.g[i][1] = 'Nora Prueba'; tab.g[i][11] = 'NORA2@example.com';
  const n1 = await crear('Nora Prueba', '', 'nora1@example.com'), n2 = await crear('Nora Prueba', '7875550155', 'nora2@example.com');
  sync.mark([n1.id, n2.id]); await sync.flush(false); assert.strictEqual(tab.g[i][16], n2.id); assert.strictEqual(tab.g.filter((r) => r[16] === n1.id).length, 1);
  // un ID de la primera versión del CRM se reemplaza, como antes, si nada dice que es otra persona
  i = libre(); tab.g[i][1] = 'Olga Prueba'; tab.g[i][16] = 'a1b2c3d4'; tab.g[i][10] = '787-555-0166';
  const o1 = await crear('Olga Prueba', '7875550166'); sync.mark([o1.id]); x = await sync.flush(false);
  assert.deepStrictEqual([x.nuevos, x.actualizados, tab.g[i][16]], [0, 1, o1.id]);
  // el dealer apunta a otra persona que se llama igual: no se pisa, y entra al CRM como otro lead
  i = libre(); tab.g[i][1] = 'Olga Prueba'; tab.g[i][10] = '7875550177';
  sync.mark([o1.id]); await sync.flush(false); assert.deepStrictEqual([tab.g[i][10], tab.g[i][16]], ['7875550177', '']);
  const tr = await sync.traer(); assert.strictEqual(tr.importados, 1); await sync.flush(false);
  const olgas = (await api.getBootstrap()).leads.filter((l) => l.nombre === 'Olga Prueba'); assert.strictEqual(olgas.length, 2);
  assert.strictEqual(tab.g[i][16], olgas.find((l) => l.id !== o1.id).id); assert.strictEqual((await sync.traer()).importados, 0); assert.strictEqual(con('Olga Prueba').length, 2);
  console.log('dos clientes con el mismo nombre OK');
}

// ---- un lead eliminado deja de contar en el Reporte FDL, también si fue lo único de ese día ----
{
  const antes = (await api.getFdl()).dias[hoy], quita = await api.createLead({ nombre: 'Quita Prueba', whatsapp: '7875550188' }); await api.registrarIntento(quita.id, 'Llamada', 'Contestó');
  assert.deepStrictEqual((await api.getFdl()).dias[hoy], Object.assign({}, antes, { nuevos: antes.nuevos + 1 }));
  await api.deleteLeads([quita.id]); assert.deepStrictEqual((await api.getFdl()).dias[hoy], antes);
  // un día que quedó sin leads: el script pone cero en vez de dejar el número viejo; un día sin gestiones no se toca
  const lun = new Date(now); lun.setDate(now.getDate() - ((now.getDay() + 6) % 7)); const dk = fmt(lun, 'yyyy-MM-dd');
  if (lun.getMonth() === now.getMonth()) {
    const manda = (c) => post({ token: 'tok:jlopez@invictabp.com', action: 'publicarFdl', mes: dk.substring(0, 7), dias: { [dk]: c } }).result;
    // la columna de ese lunes: la primera L de la semana que le toca
    const sem = Math.floor((lun.getDate() + ((new Date(lun.getFullYear(), lun.getMonth(), 1).getDay() + 6) % 7) - 1) / 7) - (new Date(lun.getFullYear(), lun.getMonth(), 1).getDay() % 6 ? 0 : 1);
    const celda = () => [0, 1, 2, 3].map((k) => fdl.g[2 + k][2 + 5 * sem]);
    manda({ nuevos: 7, seg: 6, prop: 5, agend: 4 }); assert.deepStrictEqual(celda(), [7, 6, 5, 4]);
    manda({ nuevos: 0, seg: 0, prop: 0, agend: 0 }); assert.deepStrictEqual(celda(), [7, 6, 5, 4], 'sin la marca no se toca');
    manda({ nuevos: 0, seg: 0, prop: 0, agend: 0, cero: true }); assert.deepStrictEqual(celda(), [0, 0, 0, 0], 'con la marca queda en cero');
  }
  console.log('eliminados fuera del FDL OK');
}

// ---- enlace del dealer: ve las citas y marca quién asistió, sin iniciar sesión ----
{
  const tok = 'tok:jlopez@invictabp.com', dia = (n) => { const d = new Date(now); d.setDate(d.getDate() + n); return fmt(d, 'yyyy-MM-dd'); };
  let clave;
  const pagina = (action, mas) => post(Object.assign({ action, clave }, mas)), fila = (id) => tab.g.find((r) => r[16] === id), marcas = () => post({ token: tok, action: 'marcas' }).result.marcas;
  const envejece = (id, min) => { const m = JSON.parse(PROPS['M_' + id]); m.t = new Date(Date.parse(m.t) - min * 60000).toISOString(); PROPS['M_' + id] = JSON.stringify(m); };
  assert.strictEqual(pagina('citas').auth, true, 'mientras no se cree el enlace no entra nadie');
  assert.strictEqual(post({ action: 'claveCitas' }).auth, true, 'la clave solo se pide con sesión');
  clave = post({ token: tok, action: 'claveCitas' }).result.clave; assert.match(clave, /^[0-9a-f]{64}$/);
  assert.strictEqual(post({ token: tok, action: 'claveCitas' }).result.clave, clave, 'el enlace es siempre el mismo');
  // la clave no abre nada más, y sin ella no se ven las citas
  for (const a of ['ping', 'pullLeads', 'syncLeads', 'borrarLeads', 'marcas', 'claveCitas', 'moverReactivacion']) assert.strictEqual(pagina(a).auth, true, a + ' no se puede usar con la clave del enlace');
  for (const c of ['', 'otra', undefined]) assert.match(post({ token: tok, action: 'citas', clave: c }).error, /ya no funciona/);
  const nuevo = async (nombre, tel, campos) => { const l = await api.createLead({ nombre, whatsapp: tel, correo: tel.slice(-4) + '@example.com' }); await api.updateLead(l.id, campos); return l.id; }, CC = 'Confirmación de cita';
  const ayer = await nuevo('Carmen Rivera Prueba', '7875550211', { etapa: CC, citaFecha: dia(-1) + 'T10:30', vehiculo: 'Outlander', propietario: 'Tricia' }), deHoy = await nuevo('luis ejemplo', '7875550212', { etapa: CC, citaFecha: dia(0) + 'T16:00', asistencia: 'SI ✅' }),
    futura = await nuevo('Futura Prueba', '7875550213', { etapa: CC, citaFecha: dia(2) + 'T09:00' }), vieja = await nuevo('Vieja Prueba', '7875550214', { etapa: CC, citaFecha: dia(-20) + 'T09:00' }), perdida = await nuevo('Perdida Prueba', '7875550215', { etapa: 'Perdido', citaFecha: dia(-1) + 'T09:00' }),
    ganada = await nuevo('Ganada Prueba', '7875550216', { etapa: 'Ganado', citaFecha: dia(-2) + 'T09:00' }), ids = [ayer, deHoy, futura, vieja, perdida, ganada];
  sync.mark(ids); await sync.flush(false);
  const ve = () => { const o = {}; pagina('citas').result.citas.forEach((c) => { if (ids.includes(c.id)) o[c.id] = c; }); return o; };
  let v = ve(); assert.deepStrictEqual(Object.keys(v).sort(), [ayer, deHoy, futura, ganada].sort(), 'solo las citas recientes y las que vienen');
  assert.deepStrictEqual(v[ayer], { id: ayer, nombre: 'Carmen R.', cita: dia(-1) + 'T10:30', vehiculo: 'Outlander', vendedor: 'Tricia', estado: '' });
  assert.deepStrictEqual([v[deHoy].nombre, v[deHoy].estado, v[ganada].estado], ['luis E.', 'si', 'compro']); assert.ok(!/555|@/.test(JSON.stringify(v)), 'sin teléfonos ni correos');
  // marcar escribe solo Asistencia y Cierre - Pago de esa fila
  const antes = fila(ayer).slice(), otras = JSON.stringify(tab.g.filter((r) => r[16] !== ayer));
  assert.strictEqual(pagina('marcarCita', { id: ayer, valor: 'compro' }).result.estado, 'compro'); assert.deepStrictEqual([fila(ayer)[5], fila(ayer)[6]], ['SI ✅', 'SI ✅']);
  assert.strictEqual(ve()[ayer].estado, 'compro');
  pagina('marcarCita', { id: ayer, valor: 'no' }); assert.deepStrictEqual([fila(ayer)[5], fila(ayer)[6]], ['NO 🚫', ''], 'al corregir «Compró» se quita el cierre');
  const igual = fila(ayer).slice(); igual[5] = antes[5]; igual[6] = antes[6]; assert.deepStrictEqual(igual, antes); assert.strictEqual(JSON.stringify(tab.g.filter((r) => r[16] !== ayer)), otras);
  // lo que no se puede
  const foto = JSON.stringify(tab.g);
  assert.match(pagina('marcarCita', { id: futura, valor: 'si' }).error, /todavía no ha llegado/); assert.match(pagina('marcarCita', { id: 'nadie', valor: 'si' }).error, /No encuentro/);
  for (const x of ['', 'SI ✅', 'toString', '=1+1']) assert.match(pagina('marcarCita', { id: ayer, valor: x }).error, /no válida/);
  assert.strictEqual(post({ action: 'marcarCita', clave: 'otra', id: ayer, valor: 'si' }).auth, true); assert.strictEqual(JSON.stringify(tab.g), foto, 'nada de eso escribe');
  // el CRM todavía no sabe que el dealer marcó: al sincronizar no pisa lo que marcó
  pagina('marcarCita', { id: deHoy, valor: 'no' }); await api.updateLead(deHoy, { vehiculo: 'Mirage' }); sync.mark([ayer, deHoy]); await sync.flush(false);
  assert.deepStrictEqual([fila(deHoy)[5], fila(deHoy)[22], fila(ayer)[5], fila(ayer)[6]], ['NO 🚫', 'Mirage', 'NO 🚫', '']);
  // el CRM las recoge al minuto (por si el dealer se equivocó de botón) y una sola vez
  assert.ok(!marcas()[ayer] && !marcas()[deHoy]); envejece(ayer, 3); envejece(deHoy, 3);
  let h = await api.aplicarMarcas(marcas()); assert.deepStrictEqual(h.map((l) => [l.id, l.etapa, l.asistencia]).sort(), [[ayer, 'Por reagendar', 'NO 🚫'], [deHoy, 'Por reagendar', 'NO 🚫']].sort()); assert.strictEqual((await api.aplicarMarcas(marcas())).length, 0);
  // después manda lo que se corrija en el CRM
  await api.updateLead(deHoy, { asistencia: 'SI ✅' }); sync.mark([ayer, deHoy]); await sync.flush(false); assert.deepStrictEqual([fila(deHoy)[5], fila(deHoy)[9], fila(ayer)[9]], ['SI ✅', CC, 'Por reagendar']); assert.strictEqual(fila(ayer)[8], 'No asistió a la cita');
  // se reagendó: la marca era de la cita anterior. El día de la nueva se vuelve a preguntar, aunque la hoja conserve el «NO»
  await api.updateLead(ayer, { etapa: CC, citaFecha: dia(3) + 'T11:00' }); sync.mark([ayer]); await sync.flush(false); assert.strictEqual(ve()[ayer].estado, ''); assert.strictEqual((await api.aplicarMarcas(marcas())).length, 0);
  { const real = globalThis.todayKey_; globalThis.todayKey_ = () => dia(3); try { assert.strictEqual(ve()[ayer].estado, ''); assert.strictEqual(ve()[ayer].cita, dia(3) + 'T11:00'); } finally { globalThis.todayKey_ = real; } }
  // las marcas de hace más de 60 días se limpian solas
  PROPS.M_viejo = JSON.stringify({ v: 'si', t: new Date(Date.now() - 70 * 864e5).toISOString() }); pagina('marcarCita', { id: deHoy, valor: 'si' }); assert.ok(!PROPS.M_viejo && PROPS['M_' + deHoy] && PROPS['M_' + ayer]);
  // cambiar el enlace: el anterior deja de funcionar
  const vieja0 = clave; clave = post({ token: tok, action: 'claveCitas', nueva: true }).result.clave; assert.notStrictEqual(clave, vieja0); assert.ok(pagina('citas').ok); assert.match(post({ action: 'citas', clave: vieja0 }).error, /ya no funciona/);
  console.log('enlace del dealer OK');
}

// ---- respaldo: una copia diaria en un archivo aparte ----
{
  const pide = (action, mas) => post(Object.assign({ token: 'tok:jlopez@invictabp.com', action }, mas)), leads = (await api.getBootstrap()).leads, filas = respaldoFilas(leads), n = filas[0].length, foto = JSON.stringify(ss.sheets.map((s) => [s.name, s.g]));
  const lee = (s) => s.g.filter((r) => r.some((v) => v !== '')).map((r) => r.slice(0, n)), pestanas = (id) => archivos[id].sheets.map((s) => s.name);
  assert.deepStrictEqual(pide('respaldoEstado').result, { hoy }); for (const a of ['respaldo', 'respaldoEstado']) assert.strictEqual(post({ action: a, filas, clave: JSON.parse(JSON.stringify(PROPS)).CLAVE_CITAS }).auth, true, 'sin sesión no se ve ni se guarda');
  assert.match(pide('respaldo', { filas: filas.slice(0, 1) }).error, /No hay leads/); assert.strictEqual(Object.keys(archivos).length, 0);
  let r = pide('respaldo', { filas }).result; assert.deepStrictEqual([r.dia, r.filas, r.url], [hoy, leads.length, 'https://docs.google.com/spreadsheets/d/' + r.id + '/edit']); assert.strictEqual(archivos[r.id].nombre, 'Respaldo CRM Bebo y Mike');
  assert.deepStrictEqual(pestanas(r.id), [hoy], 'sin la hoja en blanco del principio'); assert.deepStrictEqual(lee(archivos[r.id].sheets[0]), filas); assert.strictEqual(pide('respaldoEstado').result.dia, hoy);
  // el mismo día reemplaza la copia (sin dejar filas de la anterior); un texto enorme se recorta y uno que parece fórmula queda como texto
  const raro = filas[1].slice(); raro[1] = '=IMPORTXML("https://x.example","//a")'; raro[2] = 'x'.repeat(60000); raro[3] = "'Tito'";
  assert.strictEqual(pide('respaldo', { filas: [filas[0], raro] }).result.id, r.id); const l = lee(archivos[r.id].sheets[0]); assert.strictEqual(l.length, 2); assert.deepStrictEqual([l[1][1], l[1][3]], [raro[1], raro[3]]); assert.ok(l[1][2].length < 50000 && /recortado\)$/.test(l[1][2]));
  // conserva los últimos 20 días y no toca otras pestañas que alguien haya agregado
  archivos[r.id].insertSheet('Mis notas', 0); const real = globalThis.todayKey_;
  try { for (let i = 1; i <= 24; i++) { const k = '2027-03-' + pad(i); globalThis.todayKey_ = () => k; pide('respaldo', { filas }); } } finally { globalThis.todayKey_ = real; }
  const p = pestanas(r.id); assert.ok(p.length === 21 && p.includes('Mis notas') && p[0] === '2027-03-24' && p.includes('2027-03-05') && !p.includes('2027-03-04') && !p.includes(hoy));
  // si borran el archivo, crea otro
  delete archivos[r.id]; const r2 = pide('respaldo', { filas }).result; assert.ok(archivos[r2.id] && pestanas(r2.id).join() === hoy);
  assert.strictEqual(JSON.stringify(ss.sheets.map((s) => [s.name, s.g])), foto, 'el archivo de Invicta no cambia');
  // un nombre escrito como fórmula tampoco se ejecuta en la hoja de Invicta
  const f = await api.createLead({ nombre: '=HYPERLINK("https://x.example","Premio")', whatsapp: '7875550199' }); sync.mark([f.id]); await sync.flush(false); assert.strictEqual(tab.g.find((x) => x[16] === f.id)[1], f.nombre);
  console.log('respaldo OK');
}

// ---- leads de Meta: la hoja aparte donde Meta escribe cada lead de los formularios ----
{
  const pide = (action, mas) => post(Object.assign({ token: 'tok:jlopez@invictabp.com', action }, mas)), foto = JSON.stringify(ss.sheets.map((s) => [s.name, s.g])), min = (n) => new Date(Date.now() - n * 6e4);
  const id = 'hojaDeMetaDePrueba0000001', url = 'https://docs.google.com/spreadsheets/d/' + id + '/edit#gid=0', meta = archivos[id] = Object.assign(archivos[creaArchivo('Leads de Meta').getId()], { getId: () => id, getUrl: () => url, getName: () => 'Leads de Meta' });
  const CAB = ['id', 'created_time', 'ad_id', 'ad_name', 'form_name', 'is_organic', 'platform', '¿qué_modelo_te_interesa?', 'full_name', 'phone_number', 'email', 'lead_status'], h = meta.sheets[0], agrega = (...f) => f.forEach((x) => { h.g[h.getLastRow()] = x.concat(Array(26 - x.length).fill('')); });
  const lead = (n, cuando, nombre) => ['l:90000000000' + n, cuando, 'ag:12020000001', 'Anuncio A', 'Formulario Enero', 'false', 'fb', 'outlander_sport', nombre, 'p:+178755502' + n, 'meta' + n + '@example.com', 'CREATED'];
  agrega(CAB, ['l:900', '2026-12-01T10:00:00-0400', 'ag:1', 'x', 'x', 'false', 'fb', '<test lead: dummy data for modelo>', '<test lead: dummy data for full_name>', 'p:<test lead: dummy data for phone_number>', 'test@meta.com', 'CREATED'], lead('01', min(9000).toISOString(), 'Meta Uno Prueba'), lead('02', min(8000), 'Meta Dos Prueba'));
  const claves = (r) => r.tablas.reduce((a, t) => a.concat(t.filas.map((f) => f.k)), []);
  // conectar: solo con sesión, solo un enlace que se pueda abrir y nunca la hoja de Invicta. Si falla, no queda nada conectado
  for (const a of ['metaConectar', 'metaLeads', 'metaListo']) assert.strictEqual(post({ action: a, url, clave: PROPS.CLAVE_CITAS }).auth, true, a + ' pide sesión');
  assert.match(pide('metaConectar', { url: 'https://example.com/hoja' }).error, /enlace completo/); assert.match(pide('metaConectar', { url: 'https://docs.google.com/spreadsheets/d/' + INVICTA_ID + '/edit' }).error, /hoja de Invicta/);
  assert.match(pide('metaConectar', { url: url.replace('0000001', '0000009') }).error, /No puedo abrir la hoja de Meta/); assert.deepStrictEqual(pide('metaLeads').result, { conectada: false }); assert.ok(!PROPS.META);
  let r = pide('metaConectar', { url }).result; assert.deepStrictEqual([r.conectada, r.activa, r.nombre, r.url, r.tablas.length], [true, false, 'Leads de Meta', url, 1]); assert.deepStrictEqual(r.tablas[0].cab, CAB);
  assert.deepStrictEqual(claves(r), ['l900', 'l9000000000001', 'l9000000000002']); assert.match(r.tablas[0].filas[2].v[1], /^\d{4}-\d\d-\d\dT.*Z$/, 'una fecha de la hoja viaja completa'); assert.deepStrictEqual(claves(pide('metaLeads').result), claves(r), 'mientras no se decida qué hacer con ellas, no se apartan');
  // «solo los que lleguen desde ahora»: esas quedan vistas y no entra ninguna
  const sinLeads = (await api.getBootstrap()).leads.length; assert.deepStrictEqual(pide('metaListo', { ks: claves(r), activar: true }).result, { vistas: 3, activa: true }); r = pide('metaLeads').result; assert.deepStrictEqual([r.activa, r.tablas.length], [true, 0]);
  // llega uno: se lo lleva un solo dispositivo. Si ese no lo pudo guardar, al rato vuelve a salir; guardado y marcado, no vuelve
  agrega(lead('03', min(5).toISOString(), 'Meta Tres Prueba')); r = pide('metaLeads').result; assert.deepStrictEqual(claves(r), ['l9000000000003']); assert.strictEqual(pide('metaLeads').result.tablas.length, 0, 'otro dispositivo a la vez no se lo lleva');
  for (const k in TURNOS) delete TURNOS[k]; r = pide('metaLeads').result; assert.deepStrictEqual(claves(r), ['l9000000000003']);
  const x = await api.importDeMeta(r.tablas); assert.deepStrictEqual([x.ids, x.nombres, x.vistas], [['meta-l9000000000003'], ['Meta Tres Prueba'], ['l9000000000003']]); pide('metaListo', { ks: x.vistas });
  await api.deleteLeads(x.ids); for (const k in TURNOS) delete TURNOS[k]; assert.strictEqual(pide('metaLeads').result.tablas.length, 0, 'uno que borraste en el CRM no vuelve a entrar'); assert.strictEqual((await api.getBootstrap()).leads.length, sinLeads);
  // filas sin ID de texto: la clave sale del contenido. Otras pestañas y filas en blanco no cuentan
  h.g[h.getLastRow() + 1] = lead('04', min(3).toISOString(), 'Meta Cuatro Prueba').concat(Array(14).fill('')); h.g[h.getLastRow() - 1][0] = 9000000000004; meta.insertSheet('Notas', 0).g[0] = ['Presupuesto', 'Mes'].concat(Array(24).fill(''));
  r = pide('metaLeads').result; assert.strictEqual(r.tablas.length, 1); const [k4] = claves(r); assert.match(k4, /^h[\w-]{24}$/); pide('metaListo', { ks: [k4] }); for (const k in TURNOS) delete TURNOS[k]; assert.strictEqual(pide('metaLeads').result.tablas.length, 0);
  // solo mira las más recientes, y muchas claves se guardan por partes (una propiedad no admite más de 9 KB)
  for (let i = 0; i < 520; i++) agrega(['l:7' + i, min(2).toISOString(), '', '', 'F', 'true', 'ig', '', 'Persona ' + i, '', 'p' + i + '@example.com', '']);
  r = pide('metaLeads').result; assert.strictEqual(claves(r).length, 500); assert.ok(claves(r).includes('l7519') && !claves(r).includes('l719')); pide('metaListo', { ks: claves(r) }); assert.ok(Object.values(PROPS).every((v) => v.length < 9000)); for (const k in TURNOS) delete TURNOS[k]; assert.strictEqual(pide('metaLeads').result.tablas.length, 0);
  // si la hoja deja de abrir se dice; desconectar no borra lo ya visto
  delete archivos[id]; assert.match(pide('metaLeads').error, /No puedo abrir la hoja de Meta/); archivos[id] = meta; assert.deepStrictEqual(pide('metaConectar', { url: '' }).result, { conectada: false }); assert.deepStrictEqual(pide('metaLeads').result, { conectada: false });
  assert.strictEqual(pide('metaConectar', { url }).result.tablas.length, 0); pide('metaConectar', { url: '' }); assert.strictEqual(JSON.stringify(ss.sheets.map((s) => [s.name, s.g])), foto, 'el archivo de Invicta no cambia');
  console.log('leads de Meta OK');
}

// ---- falla de red / estado pendiente se conserva ----
const roto = createSheetSync({ getUrl: () => 'https://x/exec', getToken: async () => 'tok:jlopez@invictabp.com', api, storage, fetchFn: async () => { throw new Error('sin conexión'); }, onStatus() {}, delay: 5 });
roto.mark([ana.id]);
await assert.rejects(roto.flush(false), /sin conexión/);
assert.strictEqual(roto.pending(), 1);
assert.deepStrictEqual(JSON.parse(storage.getItem('sheetDirty')), [ana.id]); // sobrevive a cerrar la pestaña
const sin = createSheetSync({ getUrl: () => '', getToken: async () => '', api, storage: { getItem: () => null, setItem() {} }, fetchFn: async () => { throw new Error('no debe llamar'); }, onStatus() {} });
sin.mark([ana.id]); assert.strictEqual(await sin.flush(true), null); // sin URL configurada no hace nada
console.log('reintentos OK | TODO OK');
