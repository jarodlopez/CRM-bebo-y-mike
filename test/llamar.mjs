// Prueba de la llamada con un toque: un Android simulado y una computadora, con datos inventados. Uso: node test/llamar.mjs
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const ROOT = path.dirname(fileURLToPath(import.meta.url)), PORT = 3117, SH = process.env.SHOTS;
const ui = fs.readFileSync(path.join(ROOT, 'ui.mjs'), 'utf8');
const FAKE_AUTH = /const FAKE_AUTH = `([\s\S]*?)`;/.exec(ui)[1];
const FS = fs.readFileSync(path.join(ROOT, 'fake_fs.js'), 'utf8') + '\nexport function getFirestore(){return {}}\nexport const onSnapshot=undefined;\nglobalThis.__fs=store;\nconst zz=sessionStorage.getItem("fs");if(zz)store.data=JSON.parse(zz);\nexport async function getDoc(r){const d=(store.data[r.col]||{})[r.id];return {exists:()=>!!d,data:()=>d}}\nexport async function setDoc(){}\n';
const pr = new Date(), dia = (n) => { const d = new Date(pr); d.setDate(d.getDate() - n); return (d.getMonth() + 1) + '/' + d.getDate() + '/' + d.getFullYear(); };
const CSV = 'Fecha de creación,Nombre,Correo electrónico,Origen,Canal,Etapa,Propietario,Etiquetas,Teléfono,Número de WhatsApp\n' +
  [['Prueba Uno', '(787) 555-0101', 'Facebook'], ['Prueba Dos', '1-787-555-0102', 'Facebook'], ['Prueba Tres', '555-0103', 'Facebook'], ['Prueba Cuatro', '+1 787 555 0104', 'Instagram'], ['Prueba Cinco', '787 555 0105', 'Facebook']]
    .map((x, i) => dia(1) + ' ' + (9 - i) + ':00am,' + x[0] + ',,Meta,' + x[2] + ',Nuevo,Unassigned,,' + x[1] + ',').join('\n') + '\n';
const srv = spawn('node', [path.join(ROOT, 'serve.js')], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PORT } });
await new Promise((r) => srv.stdout.once('data', r));
const ok = (c, m) => { if (!c) throw new Error('FALLÓ: ' + m); console.log('OK:', m); };
const errs = []; let browser;
async function entrar(opts) {
  const ctx = await browser.newContext(opts), pg = await ctx.newPage(); pg.setDefaultTimeout(8000);
  pg.on('pageerror', (e) => errs.push(String(e))); pg.on('dialog', (d) => d.accept());
  for (const [n, body] of [['firebase-app.js', 'export function initializeApp(c){return {c}}'], ['firebase-auth.js', FAKE_AUTH], ['firebase-firestore.js', FS]]) await pg.route('**/' + n, (r) => r.fulfill({ body, contentType: 'text/javascript' }));
  await pg.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ body: '', contentType: 'text/css' }));
  await pg.route('**/script.google.com/**', (r) => r.fulfill({ body: '{"ok":true,"result":{}}', contentType: 'application/json', headers: { 'access-control-allow-origin': '*' } }));
  // el enlace tel: abre otra app; aquí solo se anota a dónde iba
  await pg.addInitScript(() => { window.__tel = []; window.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[href^="tel:"]'); if (a) { window.__tel.push(a.getAttribute('href')); e.preventDefault(); } }, true); });
  await login(pg);
  await pg.setInputFiles('#impFile', [{ name: 'leads.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) }]);
  await pg.waitForFunction(() => window.S && S.leads.length === 5, null, { timeout: 8000 });
  return pg;
}
async function login(pg) {
  await pg.goto('http://127.0.0.1:' + PORT + '/', { waitUntil: 'commit' });
  await pg.waitForSelector('#login:not(.hide)'); await pg.fill('#lgEmail', 'jarod@gmail.com'); await pg.fill('#lgPass', 'clave123'); await pg.click('#lgBtn');
  await pg.waitForSelector('#loading.hide', { state: 'attached', timeout: 8000 });
}
const ir = (pg, v) => pg.evaluate((x) => document.querySelector('nav [data-v=' + x + ']').click(), v);
const lead = (pg, n) => pg.evaluate((x) => { const l = S.leads.find((y) => y.nombre === x); return { ll: l.llamadas, it: l.intentos, ult: l.ultResultado, et: l.etapa, dia: l.intentosDia }; }, n);
// salir a Phone.com y volver
const salirYVolver = (pg) => pg.evaluate(async () => { const set = (h) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }; await new Promise((r) => setTimeout(r, 450)); set(true); const vio = !!document.querySelector('.ll-p:not(.hide)'); set(false); return vio; });
const fila = (n) => '#tbl tr.row:has-text("' + n + '")';
try {
  browser = await chromium.launch({ args: ['--no-proxy-server'] });

  // ---------- computadora: nada nuevo a la vista ----------
  const pc = await entrar({ viewport: { width: 1400, height: 900 } });
  for (const v of ['list', 'cola', 'agenda', 'react']) { await ir(pc, v); await pc.waitForTimeout(250); ok(await pc.locator('.ll-b,.ll-n,.ll-c').count() === 0, 'computadora: sin botón «Llamar» en ' + v); }
  await ir(pc, 'list'); await pc.waitForSelector('tr.row'); await pc.setViewportSize({ width: 500, height: 800 }); await pc.evaluate(() => render());
  ok(await pc.locator('.ll-b').count() === 0, 'computadora con la ventana pequeña: tampoco sale'); await pc.setViewportSize({ width: 1400, height: 900 });
  await pc.click('tr.row td:nth-child(3)'); await pc.waitForSelector('#drawer.open #att');
  ok(await pc.locator('.ll-bar,.ll-b').count() === 0 && await pc.locator('#dBody a[href^="tel:"]').evaluateAll((a) => a.every((x) => !x.offsetParent)), 'computadora: la ficha no muestra el botón');
  // la ficha empieza arriba en cada lead y «Contacto hoy» se ve sin bajar
  await pc.click('#dClose'); await pc.setViewportSize({ width: 1400, height: 760 }); await ir(pc, 'cola'); await pc.click('#cqStart'); await pc.waitForSelector('#drawer.open #att'); await pc.waitForTimeout(300);
  const baja = () => pc.evaluate(() => { const d = document.getElementById('dBody'); d.scrollTop = 600; return d.scrollTop; }), donde = () => pc.evaluate(() => document.getElementById('dBody').scrollTop);
  const visto = () => pc.evaluate(() => { const r = document.querySelector('#att .row2').getBoundingClientRect(); return r.top > 0 && r.bottom <= innerHeight && document.querySelector('#att').getBoundingClientRect().bottom <= document.querySelector('#dBody .hl').getBoundingClientRect().top; });
  ok(await visto() && await pc.locator('#att').count() === 1, 'ficha: «Llamé / Envié WhatsApp / Envié email» se ven sin bajar, encima de los datos de contacto');
  const uno = await pc.innerText('#dName'); await pc.click('[data-att=Llamada]'); await pc.click('[data-res="Buzón de voz"]'); await pc.waitForSelector('[data-fup=sig]');
  ok(await baja() > 300 && await pc.evaluate(() => { openLead(S.cur); return document.getElementById('dBody').scrollTop > 300; }), 'ficha: al refrescar el mismo lead no se mueve');
  await pc.evaluate(() => fupOffer(byId(S.cur))); await pc.evaluate(() => document.querySelector('[data-fup=sig]').click()); await pc.waitForFunction((n) => document.getElementById('dName').textContent !== n, uno);
  ok(await donde() === 0 && await visto(), 'ficha: «Siguiente lead» abre el otro lead desde arriba');
  await baja(); await pc.click('#cqSkip'); ok(await donde() === 0, 'ficha: «Omitir» también empieza arriba');
  // cuando el lead responde sale la nota de lo que dijo
  const hist = (g, n) => g.evaluate((x) => { const l = S.leads.find((y) => y.nombre === x); return { it: l.intentos, h: l.historial.split('\n').map((t) => t.replace(/^\[[^\]]*\] \S+ /, '')), nota: Object.values(__fs.data.log).filter((e) => e.id === l.id && e.action === 'Nota').map((e) => e.detail) }; }, n);
  const quien = await pc.innerText('#dName'); await pc.click('[data-att=WhatsApp]'); await pc.click('[data-res="Respondió"]'); await pc.waitForSelector('#attRes .nr textarea');
  ok(await pc.evaluate(() => document.activeElement === document.querySelector('#attRes .nr textarea')), 'nota: al marcar «Respondió» sale «¿Qué dijo?» lista para escribir'); await pc.waitForTimeout(150);
  ok(await pc.evaluate(() => { const r = document.querySelector('#attRes [data-nrok]').getBoundingClientRect(); return r.top > 0 && r.bottom <= innerHeight; }), 'nota: la caja y su botón se ven completos sin bajar'); if (SH) await pc.screenshot({ path: path.join(SH, 'nota-pc.png') });
  await pc.click('[data-nrok]'); ok((await hist(pc, quien)).nota.length === 0, 'nota: vacía no se guarda');
  await pc.fill('.nr textarea', 'Quiere la Outlander roja');
  await pc.evaluate(() => { window.__an = api.addNote; api.addNote = () => Promise.reject(new Error('sin red')); }); await pc.click('[data-nrok]'); await pc.waitForTimeout(150);
  ok(await pc.inputValue('.nr textarea') === 'Quiere la Outlander roja' && await pc.locator('[data-nrok]').isEnabled(), 'nota: si falla al guardar, el texto sigue ahí para reintentar'); await pc.evaluate(() => { api.addNote = window.__an; });
  await pc.click('[data-nrok]'); await pc.waitForFunction(() => /Nota guardada/.test(document.getElementById('attRes').textContent));
  let hh = await hist(pc, quien); ok(hh.it === 1 && hh.nota.join() === 'Quiere la Outlander roja' && hh.h[0] === 'Quiere la Outlander roja' && /WhatsApp: Respondió/.test(hh.h[1]) && /Outlander roja/.test(await pc.textContent('#hist')), 'nota: queda en el historial sin sumar otro intento ' + JSON.stringify(hh));
  await pc.click('#attRes [data-fup=sig]'); await pc.waitForFunction((n) => document.getElementById('dName').textContent !== n, quien);
  const otro = await pc.innerText('#dName'); await pc.click('[data-att=Llamada]'); await pc.click('[data-res="Contestó"]'); await pc.waitForSelector('#attRes .nr textarea'); await pc.fill('.nr textarea', 'Llamar el lunes a las 5'); await pc.click('#cqNext'); await pc.waitForTimeout(200);
  hh = await hist(pc, otro); ok(hh.nota.join() === 'Llamar el lunes a las 5' && hh.it === 1 && (await pc.innerText('#dName')) !== otro, 'nota: si pasas al siguiente sin pulsar «Guardar», se guarda igual en el lead correcto');
  const buz = await pc.innerText('#dName'); await pc.click('[data-att=Llamada]'); await pc.click('[data-res="No contestó"]'); await pc.waitForSelector('[data-fup="1"]'); ok(await pc.locator('.nr').count() === 0, 'nota: si no contestó, no sale');
  await pc.click('#cqExit'); await pc.waitForTimeout(250);
  const fc = pc.locator('#colaBody .qr[data-id]').filter({ has: pc.locator('[data-qa=WhatsApp]') }).last(), idc = await fc.getAttribute('data-id'), nc = await pc.evaluate((i) => byId(i).nombre, idc);
  await pc.evaluate((i) => qaRes(i, 'WhatsApp'), idc); await pc.click('[data-qres="Respondió"]'); await pc.waitForSelector('.qres .nr textarea'); if (SH) await pc.screenshot({ path: path.join(SH, 'nota-cola.png') });
  await pc.fill('.qres textarea', 'Pasa el sábado'); await pc.click('.qres [data-nrok]'); await pc.waitForFunction(() => !document.querySelector('.qres') && document.querySelector('#colaBody .qr'));
  ok((await hist(pc, nc)).nota.includes('Pasa el sábado'), 'nota: también desde la fila de la cola');
  await pc.evaluate((i) => qaRes(i, 'WhatsApp'), idc); await pc.click('[data-qres="Respondió"]'); await pc.waitForSelector('.qres .nr'); const nn = (await hist(pc, nc)).nota.length; await pc.click('[data-nrno]'); await pc.waitForFunction(() => !document.querySelector('.qres')); ok((await hist(pc, nc)).nota.length === nn, 'nota: «Sin nota» sigue sin guardar nada');
  { const r = await pc.evaluate(() => api.getReport('cierre', '', {})); ok(new RegExp(otro + ': Contestó la llamada.*Comentario: Llamar el lunes a las 5').test(r), 'nota: sale en el cierre como «Comentario», el formato de siempre'); }
  await pc.context().close();

  // ---------- celular ----------
  const pg = await entrar({ ...devices['Pixel 5'] });
  ok(JSON.stringify(await pg.evaluate(() => ['(787) 555-0199', '787-555-0199', '1 787 555 0199', '+1 (787) 555-0199', '555-0199', '27875550199', '17875550199 ext 2', '', null].map(Llamar.normaliza))) ===
    JSON.stringify(['+17875550199', '+17875550199', '+17875550199', '+17875550199', '', '', '', '', '']), 'número: quita espacios, guiones y paréntesis; 10 dígitos +1; 11 con 1 +; lo demás no es válido');
  await ir(pg, 'list'); await pg.waitForSelector('#tbl .ll-b');
  ok(await pg.locator('#tbl a.ll-b').count() === 4 && (await pg.locator(fila('Prueba Uno') + ' a.ll-b').getAttribute('href')) === 'tel:+17875550101' && (await pg.innerText(fila('Prueba Uno') + ' .ll-b')) === 'Llamar' && await pg.locator(fila('Prueba Uno') + ' .ll-b svg.ic').count() === 1, 'celular: cada lead tiene «Llamar» con su icono y tel:+1');
  ok(await pg.locator(fila('Prueba Tres') + ' button.ll-b').isDisabled() && /Número inválido/.test(await pg.innerText(fila('Prueba Tres'))), 'celular: número inválido, botón deshabilitado y aviso');
  if (SH) await pg.screenshot({ path: path.join(SH, 'll-leads.png') });

  // filtro por canal y orden por nombre Z-A: Uno, Tres, Dos, Cinco (Cuatro es de Instagram)
  await pg.evaluate(() => { S.fl.canal = 'Facebook'; S.fl.etapa = 'Nuevo'; S.sort = { k: 'nombre', d: -1 }; render(); });
  ok((await pg.locator('#tbl tr.row b').allInnerTexts()).join() === 'Prueba Uno,Prueba Tres,Prueba Dos,Prueba Cinco', 'lista filtrada y ordenada para la prueba');
  const antes = await lead(pg, 'Prueba Uno');
  await pg.tap(fila('Prueba Uno') + ' a.ll-b');
  ok((await pg.evaluate(() => __tel.join())) === 'tel:+17875550101' && !(await pg.evaluate(() => document.getElementById('drawer').classList.contains('open'))), 'tocar «Llamar» abre el teléfono y no abre la ficha');
  ok(JSON.stringify(await lead(pg, 'Prueba Uno')) === JSON.stringify(antes), 'tocar «Llamar» no registra nada');
  ok(!(await salirYVolver(pg)), 'mientras estás en la llamada no hay panel'); await pg.waitForSelector('.ll-p:not(.hide)');
  ok((await pg.locator('#llPanel .ll-g button').allInnerTexts()).join() === 'Contestó,No contestó,Buzón,Número equivocado', 'al volver: Contestó, No contestó, Buzón, Número equivocado');
  if (SH) await pg.screenshot({ path: path.join(SH, 'll-panel.png') });
  await pg.tap('[data-llno]'); ok(JSON.stringify(await lead(pg, 'Prueba Uno')) === JSON.stringify(antes) && !(await pg.evaluate(() => Llamar.pendiente())), 'cerrar sin elegir no registra nada');

  await pg.tap(fila('Prueba Uno') + ' a.ll-b'); await salirYVolver(pg); await pg.tap('[data-llres="Buzón de voz"]'); await pg.waitForSelector('.ll-go');
  let l = await lead(pg, 'Prueba Uno'); ok(l.ll === 1 && l.it === 1 && l.dia === 1 && l.ult === 'Llamada: Buzón de voz' && l.et === 'Intentando contacto', '«Buzón» registra 1 llamada en los campos de siempre ' + JSON.stringify(l));
  ok(await pg.locator(fila('Prueba Uno')).count() === 0 && (await pg.innerText('.ll-go')) === 'Siguiente lead: Prueba Tres', 'el lead salió del filtro y el siguiente sigue siendo el que tocaba');
  if (SH) await pg.screenshot({ path: path.join(SH, 'll-listo.png') });
  await pg.tap('.ll-go'); await pg.waitForSelector('#drawer.open .ll-bar');
  ok((await pg.innerText('#dName')) === 'Prueba Tres' && /Número inválido/.test(await pg.innerText('.ll-bar')), '«Siguiente lead» abre la ficha del siguiente, aunque su número no sirva');
  if (SH) { await pg.waitForTimeout(350); await pg.screenshot({ path: path.join(SH, 'll-ficha-invalido.png') }); }
  await pg.tap('.ll-bar .ll-s'); ok((await pg.innerText('#dName')) === 'Prueba Dos', 'desde la ficha también pasa al siguiente');
  if (SH) { await pg.waitForTimeout(350); await pg.screenshot({ path: path.join(SH, 'll-ficha.png') }); }
  await pg.tap('.ll-bar a.ll-b'); await salirYVolver(pg); await pg.tap('[data-llres="Número equivocado"]'); await pg.waitForSelector('.ll-go');
  l = await lead(pg, 'Prueba Dos'); ok(l.ll === 1 && l.ult === 'Llamada: Número equivocado', 'desde la ficha: «Número equivocado» queda registrado');
  await pg.tap('.ll-go'); ok((await pg.innerText('#dName')) === 'Prueba Cinco' && await pg.locator('.ll-bar .ll-s').isDisabled(), 'el último de la lista lo dice y no salta el filtro (Instagram no sale)');

  // Android cierra la pestaña durante la llamada: al recargar vuelve la pregunta
  await pg.tap('.ll-bar a.ll-b'); const g = { p: await pg.evaluate(() => localStorage.getItem('llamada_pendiente')) };
  const gk = JSON.parse(g.p), idsL = await pg.evaluate(() => S.leads.map((x) => x.id));
  ok(Object.keys(gk).join() === 'id,t,sig' && typeof gk.t === 'number' && [gk.id].concat(gk.sig).every((x) => idsL.includes(x)), 'lo que se guarda para retomar son solo códigos de lead y la hora, sin nombre ni teléfono ' + g.p);
  await pg.evaluate(() => sessionStorage.setItem('fs', JSON.stringify(__fs.data))); await login(pg); await pg.waitForSelector('.ll-p:not(.hide)');
  ok(/Prueba Cinco/.test(await pg.innerText('#llPanel')) && (await lead(pg, 'Prueba Cinco')).ll === 0, 'si la página se recarga en medio de la llamada, la pregunta vuelve a salir y no hay nada registrado');
  await pg.tap('[data-llres="No contestó"]'); await pg.waitForSelector('.ll-go'); await pg.tap('#llPanel [data-llno]');
  ok((await pg.innerText('#dName')) === 'Prueba Cinco' && await pg.evaluate(() => S.view === 'list' && S.fl.canal === 'Facebook'), 'al recargar sigue abierta la misma ficha, con la lista y su filtro');
  await pg.tap('#dClose'); await pg.evaluate(() => { S.fl.canal = ''; buildFilters(); });

  // error al guardar: no se pierde la llamada
  await pg.evaluate(() => { S.view = 'list'; S.lmode = 'tabla'; render(); window.__ri = api.registrarIntento; api.registrarIntento = () => Promise.reject(new Error('sin red')); });
  await pg.tap(fila('Prueba Cuatro') + ' a.ll-b'); await salirYVolver(pg); await pg.tap('[data-llres="Contestó"]'); await pg.waitForTimeout(200);
  ok(await pg.evaluate(() => Llamar.pendiente()) && await pg.locator('[data-llres="Contestó"]').isEnabled(), 'si falla al guardar, el panel sigue ahí para reintentar');
  await pg.evaluate(() => { api.registrarIntento = window.__ri; }); await pg.tap('[data-llres="Contestó"]'); await pg.waitForSelector('.ll-go');
  l = await lead(pg, 'Prueba Cuatro'); ok(l.ll === 1 && l.ult === 'Llamada: Contestó' && l.et === 'Contactado', '«Contestó» registra una sola llamada'); if (SH) await pg.screenshot({ path: path.join(SH, 'nota-cel.png') });
  await pg.fill('#llPanel .nr textarea', 'Quiere cita el viernes'); await pg.tap('#llPanel [data-llno]'); await pg.waitForTimeout(200);
  l = await pg.evaluate(() => { const x = S.leads.find((y) => y.nombre === 'Prueba Cuatro'); return { h: x.historial.split('\n')[0], ll: x.llamadas, n: Object.values(__fs.data.log).filter((e) => e.id === x.id && e.action === 'Nota').length }; }); ok(/Quiere cita el viernes$/.test(l.h) && l.ll === 1 && l.n === 1, 'celular: la nota del panel se guarda una sola vez, también al cerrar');

  // pipeline, cola, reactivación y agenda
  const cabe = async (v) => ok(await pg.evaluate(() => innerWidth === screen.width), v + ': la página no se sale de la pantalla');
  await pg.waitForTimeout(SH ? 2600 : 0);
  await pg.evaluate(() => { S.lmode = 'pipe'; render(); }); ok(await pg.locator('#kanban .k .ll-b').count() === 5, 'pipeline: botón en cada tarjeta'); await cabe('pipeline'); if (SH) await pg.screenshot({ path: path.join(SH, 'll-pipe.png') });
  const col = await pg.locator('#kanban .col[data-stage="Intentando contacto"] .k > b').allInnerTexts();
  await pg.evaluate((n) => openLead(S.leads.find((x) => x.nombre === n).id), col[0]); await pg.tap('.ll-bar .ll-s'); ok((await pg.innerText('#dName')) === col[1], 'pipeline: el siguiente es el de abajo en la misma columna'); await pg.tap('#dClose');
  await pg.evaluate(() => { S.lmode = 'tabla'; const c = (n, x) => Object.assign(S.leads.find((l) => l.nombre === n), x); c('Prueba Tres', { etapa: 'Nuevo' }); });
  await ir(pg, 'cola'); await pg.waitForSelector('#colaBody .qr'); await pg.waitForTimeout(300);
  ok(await pg.locator('#colaBody .qr').count() === await pg.locator('#colaBody .qr .cqa [data-llamar],#colaBody .qr .cqa .qb[disabled]').count() && await pg.locator('#colaBody [data-qa=Llamada]').count() === 0 && /Número inválido/.test(await pg.innerText('#colaBody .qr:has-text("Prueba Tres")')), 'cola: un solo botón de llamar por lead'); await cabe('cola'); if (SH) await pg.screenshot({ path: path.join(SH, 'll-cola.png'), fullPage: true });
  ok(await pg.evaluate(() => { const c = [...document.querySelectorAll('#colaBody .ll-x')].map((e) => getComputedStyle(e).color); return c.length && c.every((x) => x !== 'rgb(81, 111, 144)' && /^rgb\((1[5-9]\d|2\d\d), /.test(x)); }), 'cola: «Número inválido» en rojo');
  // los enlaces de WhatsApp llevan el 1 y ninguna pantalla usa emojis en los botones
  ok(JSON.stringify(await pg.evaluate(() => ['(787) 555-0199', '1-787-555-0199', '+1 787 555 0199', '+34 600 555 019', ''].map(telUrl))) === JSON.stringify(['17875550199', '17875550199', '17875550199', '34600555019', '']), 'WhatsApp: con 10 dígitos agrega el 1; los demás quedan igual');
  ok(await pg.evaluate(() => { const l = S.leads.find((x) => x.nombre === 'Prueba Uno'), d = document.createElement('div'); d.innerHTML = qaCell({ id: l.id, grupo: 'pendiente', telefono: l.telefono }); return d.querySelector('.qb.wa').getAttribute('href').indexOf('https://wa.me/17875550101?text=') === 0; }), 'cola: el enlace de WhatsApp sale con el 1');
  await pg.evaluate(() => openLead(S.leads.find((x) => x.nombre === 'Prueba Uno').id)); ok((await pg.getAttribute('#waLink', 'href')).startsWith('https://wa.me/17875550101?text='), 'ficha: el enlace de WhatsApp sale con el 1'); await pg.tap('#dClose');
  await pg.evaluate(() => { S.leads[0].etapa = 'Reactivación'; S.leads[1].etapa = 'Confirmación de cita'; S.leads[1].citaFecha = today() + 'T10:00'; });
  await ir(pg, 'react'); await pg.waitForSelector('#reactBody tr.row'); ok(await pg.locator('#reactBody tr.row .ll-b').count() === 1, 'reactivación: botón en la fila'); await cabe('reactivación');
  await pg.tap('#reactBody a.ll-b'); await salirYVolver(pg); ok(await pg.evaluate(() => [...document.querySelectorAll('#llPanel button')].every((b) => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= screen.width && r.bottom <= innerHeight; })), 'reactivación: el panel cabe entero en la pantalla'); await pg.tap('[data-llno]'); if (SH) await pg.screenshot({ path: path.join(SH, 'll-react.png') });
  await ir(pg, 'agenda'); await pg.waitForSelector('.ag-c'); ok(await pg.locator('.ag-c .ll-b').count() === 1, 'agenda: botón en la cita'); await cabe('agenda'); if (SH) await pg.waitForTimeout(300); if (SH) await pg.screenshot({ path: path.join(SH, 'll-agenda.png') });
  ok(!errs.length, 'sin errores de JavaScript ' + JSON.stringify(errs));
  console.log('LLAMADA OK');
} catch (e) { console.error(e); process.exitCode = 1; } finally { if (browser) await browser.close(); srv.kill(); }
