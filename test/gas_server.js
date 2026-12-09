// Servidor de pruebas: simula Apps Script (hoja, UrlFetchApp, CacheService, ContentService) y sirve public/.
const fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto');
const pad = (n) => ('0' + n).slice(-2);
function fmt(d, p) { const H = d.getHours(), h12 = H % 12 || 12;
  return p.replace('yyyy', d.getFullYear()).replace('MM', pad(d.getMonth() + 1)).replace('dd', pad(d.getDate())).replace('HH', pad(H)).replace('h', h12).replace('mm', pad(d.getMinutes())).replace('a', H < 12 ? 'AM' : 'PM'); }
function Sheet(name, rows) { this.name = name; this.rows = rows; }
Sheet.prototype.getLastRow = function () { return this.rows.length; };
Sheet.prototype.getLastColumn = function () { return Math.max(...this.rows.map((r) => r.length)); };
Sheet.prototype.getRange = function (r, c, nr = 1, nc = 1) { const s = this; return {
  getValues() { const o = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) { const v = (s.rows[r - 1 + i] || [])[c - 1 + j]; row.push(v === undefined ? '' : v); } o.push(row); } return o; },
  getValue() { return ((s.rows[r - 1] || [])[c - 1]) ?? ''; },
  setValue(v) { while (s.rows.length < r) s.rows.push([]); s.rows[r - 1][c - 1] = v; return this; },
  setValues(vs) { vs.forEach((row, i) => { while (s.rows.length < r + i) s.rows.push([]); row.forEach((v, j) => s.rows[r - 1 + i][c - 1 + j] = v); }); },
  setFontWeight() { return this; } }; };
Sheet.prototype.appendRow = function (r) { this.rows.push(r); };
Sheet.prototype.setFrozenRows = function () {};

const d = new Date(); const mdY = pad(d.getMonth() + 1) + '/' + pad(d.getDate()) + '/' + d.getFullYear();
const hdr = ['Fecha de creación', 'Nombre', 'Correo electrónico', 'Origen', 'Formulario', 'Canal', 'Etapa', 'Propietario', 'Etiquetas', 'Teléfono'];
const rows = [hdr,
  [mdY + ' 9:00am', 'Ana Perez', '', 'Pagada', '', 'Messenger', 'Registrado', 'Unassigned', 'ad_id.1', '+17871111111'],
  [mdY + ' 9:10am', 'Luis Mora', '', 'Pagada', '', 'Messenger', 'Por agendar', 'Mike', '', '+17872222222'],
  [mdY + ' 9:20am', 'Rosa Diaz', '', 'Pagada', '', 'Messenger', 'Nuevo', 'Unassigned', '', '+17873333333']];
const ss = { sheets: [new Sheet('leads (1).csv', rows)], getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null; }, getSheets() { return this.sheets; }, insertSheet(n) { const s = new Sheet(n, []); this.sheets.push(s); return s; } };
const cacheStore = {};
let fetchCount = 0;
Object.assign(global, {
  SpreadsheetApp: { openById: () => ss, flush() {} },
  Session: { getScriptTimeZone: () => 'America/Managua', getActiveUser: () => ({ getEmail: () => 'dueno@gmail.com' }), getEffectiveUser: () => ({ getEmail: () => 'dueno@gmail.com' }) },
  Utilities: { formatDate: (dt, tz, p) => fmt(dt, p), getUuid: () => crypto.randomUUID(),
    base64EncodeWebSafe: (b) => Buffer.from(b).toString('base64url'),
    computeDigest: (alg, s) => crypto.createHash('sha256').update(s).digest(), DigestAlgorithm: { SHA_256: 'sha256' } },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  CacheService: { getScriptCache: () => ({ get: (k) => cacheStore[k] || null, put: (k, v) => { cacheStore[k] = v; } }) },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ s, setMimeType() { return this; }, getContent() { return s; } }) },
  // Firebase accounts:lookup simulado: tokens "tok:correo" son válidos
  UrlFetchApp: { fetch: (url, o) => { fetchCount++; const t = JSON.parse(o.payload).idToken;
    if (!/^tok:/.test(t)) return { getResponseCode: () => 400, getContentText: () => '{}' };
    return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ users: [{ email: t.slice(4) }] }) }; } },
});
const vm = require('vm');
vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Code.gs'), 'utf8'));
global.ALLOWED_EMAILS = ['jarod@gmail.com', 'Bebo@gmail.com'];
const post = (body) => JSON.parse(global.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());

module.exports = { post, ss, fetchCount: () => fetchCount };

if (require.main === module) {
  http.createServer(async (req, res) => {
    res.setHeader('access-control-allow-origin', '*');
    if (req.method === 'POST' && req.url === '/exec') {
      const chunks = []; for await (const c of req) chunks.push(c);
      res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify(post(JSON.parse(Buffer.concat(chunks).toString()))));
    }
    if (req.url === '/' || req.url === '/index.html') {
      res.setHeader('content-type', 'text/html; charset=utf-8');
      return res.end(fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8').replace(/var API_URL='[^']*'/, "var API_URL='/exec'"));
    }
    res.statusCode = 404; res.end('no');
  }).listen(3112, () => console.log('listo'));
}
