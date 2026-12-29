// Prueba de la demostración: con config.js tal como viene en la plantilla (sin Firebase) el CRM abre con leads inventados, sin login y sin hablar con nadie. Uso: node test/demo.mjs
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const ROOT = path.dirname(fileURLToPath(import.meta.url)), PORT = 3119, URL0 = 'http://127.0.0.1:' + PORT + '/';
const srv = spawn('node', [path.join(ROOT, 'serve.js')], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PORT } });
await new Promise((r) => srv.stdout.once('data', r));
const ok = (c, m) => { if (!c) throw new Error('FALLÓ: ' + m); console.log('OK:', m); };
const errs = [], fuera = []; let browser;
async function abrir(opts) {
  const ctx = await browser.newContext(opts), pg = await ctx.newPage(); pg.setDefaultTimeout(8000);
  pg.on('pageerror', (e) => errs.push(String(e))); pg.on('dialog', (d) => d.accept());
  ctx.on('request', (r) => { if (!r.url().startsWith(URL0) && !/^(data|blob):|fonts\.(googleapis|gstatic)\.com/.test(r.url())) fuera.push(r.url()); });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ body: '', contentType: 'text/css' }));
  await pg.goto(URL0, { waitUntil: 'commit' }); await pg.waitForSelector('#loading.hide', { state: 'attached' }); await pg.waitForSelector('#homeBody .kc');
  return pg;
}
const VISTAS = ['home', 'list', 'cola', 'agenda', 'react', 'dash', 'rep', 'guia', 'seq', 'cli'];
const recorre = async (pg, cada) => { for (const v of VISTAS) { await pg.evaluate((x) => document.querySelector('nav [data-v=' + x + ']').click(), v); await pg.waitForTimeout(300); await cada(v); } };
// palabras de un tipo de negocio en particular (o datos sin llenar) que no pueden salir en la plantilla
const PROPIO = /dealer|veh[ií]culo|trade-in|undefined|\bNaN\b|google sheets?|\bhoja de\b|formulario de meta/i;
try {
  browser = await chromium.launch({ args: ['--no-proxy-server'] });
  const pg = await abrir({ viewport: { width: 1440, height: 900 } });
  ok(await pg.isVisible('#demoBar') && await pg.isHidden('#login') && await pg.evaluate(() => S.leads.length) >= 30, 'demostración: abre sin login, con su aviso y con leads de ejemplo');
  ok(await pg.evaluate(() => document.title.includes(NEGOCIO.nombre) && document.querySelector('.brand').innerText.includes(NEGOCIO.nombre)), 'el nombre de config.js sale en la pestaña y en el menú');
  await recorre(pg, async (v) => { const t = await pg.innerText('main, .main, body'); ok(!PROPIO.test(t), 'computadora: ' + v + ' sin textos de otro negocio ' + ((PROPIO.exec(t) || [])[0] || '')); });
  // ficha y nuevo lead: solo campos estándar
  await pg.evaluate(() => openLead(S.leads.find((l) => l.etapa === 'Contactado').id)); await pg.waitForSelector('#att'); await pg.click('#moreBtn');
  const campos = await pg.evaluate(() => [...document.querySelectorAll('#dBody [id^=e_]')].map((x) => x.id.slice(2)).sort());
  ok(!campos.some((c) => /^(origen|formulario|cierre|reactivado|pf)/.test(c)) && ['canal', 'interes', 'etapa', 'propietario', 'asistencia', 'citaFecha'].every((c) => campos.includes(c)), 'ficha: campos estándar ' + campos.join(', '));
  ok(!PROPIO.test(await pg.innerText('#drawer')), 'ficha: sin textos de otro negocio');
  // se puede trabajar de verdad y queda guardado al recargar
  const id = await pg.evaluate(() => S.cur); await pg.click('[data-att=Llamada]'); await pg.click('[data-res="No contestó"]'); await pg.waitForFunction((i) => /No contestó/.test(byId(i).ultResultado), id);
  const n = await pg.evaluate((i) => byId(i).intentos, id); await pg.click('#dClose'); await pg.click('#newBtn');
  const nuevos = await pg.evaluate(() => [...document.querySelectorAll('#dBody [id^=n_]')].map((x) => x.id.slice(2)));
  ok(nuevos.join() === 'nombre,telefono,whatsapp,correo,canal,interes,fecha,propietario,notas', 'nuevo lead: ' + nuevos.join(', '));
  await pg.fill('#n_nombre', 'Lead De Prueba'); await pg.fill('#n_telefono', '7875550188'); await pg.click('.pills[data-for=n_canal] .pill >> text=Referido'); await pg.click('#createBtn'); await pg.waitForFunction(() => S.leads.some((l) => l.nombre === 'Lead De Prueba'));
  await pg.reload(); await pg.waitForSelector('#homeBody .kc');
  ok(await pg.evaluate(([i, n]) => byId(i).intentos === n && S.leads.some((l) => l.nombre === 'Lead De Prueba' && l.canal === 'Referido'), [id, n]), 'demostración: lo que cambias sigue ahí al recargar');
  await pg.click('#demoBtn'); await pg.waitForFunction(() => window.S && window.api && S.leads && S.leads.length && !S.leads.some((l) => l.nombre === 'Lead De Prueba')); ok(true, 'demostración: «Volver a los leads de ejemplo» la deja como al principio');
  // el enlace de la vista compartida también funciona en la demostración
  await pg.waitForSelector('#loading.hide', { state: 'attached' }); await pg.waitForSelector('#homeBody .kc'); await pg.evaluate(() => document.querySelector('nav [data-v=cli]').click()); await pg.waitForFunction(() => /k=[0-9a-f]{32}/.test((document.getElementById('pubUrl') || {}).value || ''));
  await pg.waitForFunction(() => { const k = /k=(\w+)/.exec(document.getElementById('pubUrl').value)[1]; return !!(JSON.parse(localStorage.getItem('crm_demo_1')).publico || {})[k]; });
  { const pub = await pg.context().newPage(); pub.on('pageerror', (e) => errs.push(String(e))); await pub.goto(await pg.inputValue('#pubUrl')); await pub.waitForSelector('.cl-k'); ok(!PROPIO.test(await pub.innerText('body')), 'demostración: el enlace compartido abre'); await pub.close(); }
  await pg.context().close();
  // celular
  const m = await abrir({ ...devices['Pixel 7'] });
  await recorre(m, async (v) => ok(await m.evaluate(() => document.documentElement.scrollWidth <= screen.width), 'celular: ' + v + ' cabe en la pantalla'));
  ok(!fuera.length, 'no se conecta con ningún servicio ' + fuera.slice(0, 3).join(' '));
  ok(!errs.length, 'sin errores de JavaScript ' + JSON.stringify(errs)); console.log('DEMO OK');
} finally { if (browser) await browser.close(); srv.kill(); }
