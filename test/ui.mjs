// Prueba de interfaz: navegador real + Firebase simulado (login) + Firestore en memoria. Uso: node test/ui.mjs
import { fijaEnPagina } from './fecha.mjs';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const FAKE_APP = 'export function initializeApp(c){return {c}}';
const FAKE_AUTH = `
let user=null, ls=[];
const auth={ get currentUser(){return user} };
export function getAuth(){ return auth }
export function onAuthStateChanged(a,f){ ls.push(f); setTimeout(()=>f(user),0) }
export async function signInWithEmailAndPassword(a,email,pass){
  if(pass!=='clave123'){ const e=new Error('x'); e.code='auth/invalid-credential'; throw e }
  user={email,getIdToken:async()=>'tok'}; ls.forEach(f=>f(user)); return {user}
}
export async function signOut(){ user=null; ls.forEach(f=>f(null)) }
export async function sendPasswordResetEmail(){}
`;
const FS = fs.readFileSync(path.join(ROOT, 'fake_fs.js'), 'utf8') + '\nexport function getFirestore(){return {}}\nexport const onSnapshot=undefined;\nglobalThis.__fs=store;\nexport async function getDoc(r){const d=(store.data[r.col]||{})[r.id];return {exists:()=>!!d,data:()=>d}}\nexport async function setDoc(){}\n';
const CSV = 'Fecha de creación,Nombre,Correo electrónico,Origen,Canal,Etapa,Propietario,Etiquetas,Teléfono,Número de WhatsApp\n' +
  '12/08/2026 1:14am,Ana Pérez,ana@x.com,Meta,Facebook,Registrado,Unassigned,ad_id.1,505111,505111\n' +
  '12/07/2026 3:00pm,Luis Gómez,,Orgánica,,Por agendar,Mike,,505222,\n';
const SHEET_OK = '{"ok":true,"result":{"nuevos":0,"actualizados":0,"omitidos":0,"diasEscritos":0,"filas":[]}}';
const srv = spawn('node', [path.join(ROOT, 'serve.js')], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r) => srv.stdout.once('data', r));
const hoja = {}, pedidos = []; // hoja.<acción> = (cuerpo) => resultado, para simular el Apps Script · pedidos = lo que se le mandó
const responde = (r) => { const b = JSON.parse(r.request().postData() || '{}'); pedidos.push(b); let body = SHEET_OK;
  if (hoja[b.action]) { try { body = JSON.stringify({ ok: true, result: hoja[b.action](b) }); } catch (e) { body = JSON.stringify({ ok: false, error: e.message }); } }
  return r.fulfill({ body, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' } }); };
let reportePdfHtmlT;
const ok = (c, m) => { if (!c) throw new Error('FALLÓ: ' + m); console.log('OK:', m); };
let browser;
try {
  browser = await chromium.launch({ args: ['--no-proxy-server'] });
  const pg = await fijaEnPagina(await browser.newPage({ viewport: { width: 1400, height: 900 } }));
  const errs = []; pg.on('pageerror', (e) => errs.push(String(e)));
  pg.on('dialog', (d) => { console.log('dialog:', d.message().replace(/\n/g, ' | ')); const r = pg.__resp; pg.__resp = undefined; d.accept(r); });
  for (const [n, body] of [['firebase-app.js', FAKE_APP], ['firebase-auth.js', FAKE_AUTH], ['firebase-firestore.js', FS]])
    await pg.route('**/' + n, (r) => r.fulfill({ body, contentType: 'text/javascript' }));
  await pg.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ body: '', contentType: 'text/css' }));
  await pg.route('**/script.google.com/**', responde);
  await pg.goto('http://127.0.0.1:3113/', { waitUntil: 'commit' });
  await pg.waitForSelector('#login:not(.hide)');
  await pg.fill('#lgEmail', 'jarod@gmail.com'); await pg.fill('#lgPass', 'mala'); await pg.click('#lgBtn');
  await pg.waitForFunction("document.getElementById('lgErr').textContent.length>0");
  await pg.fill('#lgPass', 'clave123'); await pg.click('#lgBtn');
  await pg.waitForSelector('#loading.hide', { state: 'attached', timeout: 8000 });
  await pg.setInputFiles('#impFile', [{ name: 'leads.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) }]);
  await pg.waitForSelector('#homeBody .kc', { timeout: 8000 }); await pg.waitForSelector('.hm-board', { timeout: 8000 });
  ok((await pg.locator('#homeBody .kc-l').allInnerTexts()).join('|') === 'Por contactar hoy|Llamadas hoy|Citas de hoy|Leads nuevos' && (await pg.locator('#homeBody .kc.dk').count()) === 1 && /requieren atención/i.test(await pg.innerText('#homeBody')), 'Inicio: 4 tarjetas de números, una destacada, y tablero de atención');
  { const hb = await pg.innerText('#homeBody'); ok((await pg.innerText('#homeBody .kc.dk .kc-n')) === '2' && /0 de 2 ya hechos/.test(hb) && !/Buen[oa]s (días|tardes|noches)|Tu foco|Día \d/.test(hb) && /Nunca contactado/.test(hb), 'Inicio: dice cuántos leads hay por contactar, sin relleno'); }
  // Resumen: lo esencial a la vista y el resto plegado, con su dato principal; se recuerda lo que se abre
  await pg.click('nav [data-v=dash]'); await pg.waitForSelector('#rsBoard .rs-k', { timeout: 8000 }); await pg.waitForFunction(() => /llamadas hoy/.test(document.querySelector('[data-pl=metas] .pl-s').textContent), null, { timeout: 8000 });
  ok((await pg.locator('#dashBody .pl').count()) === 5 && (await pg.locator('#dashBody .pl[open]').count()) === 0 && await pg.isHidden('#ctl') && await pg.isHidden('.rs-camp') && await pg.isVisible('.rs-vel'), 'Resumen: cinco secciones plegadas y arriba solo lo esencial');
  ok(/^0 de 30 llamadas hoy · 0 de 150 puntos$/.test(await pg.innerText('[data-pl=metas] .pl-s')) && /leads? en el periodo|No entraron leads/.test(await pg.innerText('[data-pl=camp] .pl-s')) && /^2 leads · 0 con cita · 0 ventas$/.test(await pg.innerText('[data-pl=embudo] .pl-s')), 'Resumen: cada sección plegada dice su dato principal');
  for (const k of ['camp', 'contacto', 'detalle', 'metas', 'embudo']) await pg.click('[data-pl=' + k + ']>summary');
  await pg.evaluate(() => render()); await pg.waitForSelector('#ctl .prog', { timeout: 8000 }); await pg.waitForSelector('#rsBoard .pl');
  ok((await pg.locator('#dashBody .pl[open]').count()) === 5, 'Resumen: las secciones que abres siguen abiertas al volver');
  ok(await pg.evaluate(() => [...document.querySelectorAll('.pl>summary .ic')].every((x) => x.getBoundingClientRect().width < 20)), 'Resumen: la flecha de cada sección es pequeña');
  ok(/0\s*\/ 30 llamadas del día/.test(await pg.innerText('#kpiLlam')), 'KPI de llamadas: 0 / 30 al día');
  await pg.waitForSelector('#rsBoard .rs-k', { timeout: 8000 }); await pg.waitForTimeout(1300);
  ok((await pg.locator('#rsBoard .rs-k').count()) === 6 && (await pg.locator('#rsBoard .rs-c').count()) === 9 && /Gestiones por día/i.test(await pg.innerText('#rsBoard')), 'Resumen: tablero con 6 indicadores y 9 tarjetas');
  ok(await pg.evaluate(() => { const g = S.leads, L = (h) => ({ historial: h, fecha: '12/01/2026 9:00am', etapa: 'Contactado' }), hoy = today(), d = (n) => { const x = agMas(hoy, n).split('-'); return x[2] + '/' + x[1] + '/' + x[0]; };
    S.leads = [].concat(Array.from({ length: 22 }, (x, i) => L('[' + d(-20) + ' 12:1' + i % 10 + '] a@b: ' + (i < 11 ? 'WhatsApp: Respondió' : 'WhatsApp: Sin respuesta'))), Array.from({ length: 25 }, (x, i) => L('[' + d(-20) + ' 09:10] a@b: Llamada: ' + (i < 5 ? 'Contestó' : 'No contestó'))), Array.from({ length: 20 }, (x, i) => Object.assign(L('[' + d(-19) + ' 12:30] a@b: Llamada: ' + (i < 10 ? 'Contestó' : 'No contestó')), {}))); S.leads.forEach((l) => { l.fecha = d(-20).replace(/^(..)\/(..)/, '$2/$1') + ' 9:00am'; });
    const t = document.createElement('div'); t.innerHTML = contactoHtml(); const s = contactoSub(); S.leads = g; S._hl = null; const f = [...t.querySelectorAll('.rs-pc tbody tr')].map((r) => r.innerText || r.textContent);
    return /WhatsApp.*22.*50%.*11 de 22/.test(f[0]) && /Llamada.*45.*33%.*15 de 45/.test(f[1]) && t.querySelectorAll('.hr-b.m').length === 1 && /11 am a 2 pm.*50%.*10 de 20/.test(t.querySelector('.hr-b.m').textContent) && /Contestan más al mediodía/.test(t.textContent) && s === 'Responden 50% con WhatsApp primero y 33% con llamada · contestan más al mediodía'; }), 'Resumen: compara WhatsApp o llamada primero y a qué hora contestan');
  ok(/Velocidad de respuesta/i.test(await pg.innerText('#rsBoard .rs-vel')), 'Resumen: tarjeta de velocidad de respuesta');
  ok(await pg.locator('#rsBoard .rs-camp').count() === 1, 'Resumen: reporte de campañas');
  ok(await pg.evaluate(() => [...document.querySelectorAll('#rsBoard em[data-n]')].every((e) => e.textContent === e.dataset.n + (e.dataset.s || ''))), 'Resumen: los números animados terminan en su valor real');
  ok(await pg.evaluate(() => [...document.querySelectorAll('#rsBoard .rs-k,#rsBoard .rs-c')].every((e) => getComputedStyle(e).backgroundImage === 'none')) && !/Tablero de gestión|Run rate|Buen cierre|Ritmo actual/i.test(await pg.innerText('#v-dash')), 'Resumen: tarjetas sobrias y en palabras sencillas');
  await pg.click('#dashFilters [data-preset=month]'); await pg.waitForFunction("/^Del 1 |^1 /.test(document.querySelector('#rsBoard .rs-bar b').textContent)"); await pg.waitForTimeout(1200);
  { const n = new Date(), mes = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][n.getMonth()];
    ok((await pg.innerText('#rsBoard .rs-bar b')) === (n.getDate() === 1 ? '1 ' + mes : 'Del 1 ' + mes + ' al ' + n.getDate() + ' ' + mes) && /^Comparado con el /.test(await pg.innerText('#rsBoard .rs-bar span')), 'Resumen: el filtro «Este mes» cambia el tablero y dice con qué se compara'); }
  if (process.env.SHOTS) { const sp = (n) => pg.screenshot({ path: path.join(process.env.SHOTS, n + '.png') }); await sp('pc-resumen'); await pg.setViewportSize({ width: 390, height: 900 }); await pg.waitForTimeout(1300); await sp('movil-resumen'); await pg.setViewportSize({ width: 1400, height: 900 }); }
  await pg.click('#dashFilters [data-clear]'); await pg.waitForTimeout(400);
  ok(/0\s*\/ 150 puntos del día/.test(await pg.innerText('#ctl')), 'KPI de puntos: 0 / 150 (30 llamadas × 5)');
  const SH = process.env.SHOTS; // SHOTS=carpeta → guarda capturas de las vistas
  const shot = async (n) => { if (SH) await pg.screenshot({ path: path.join(SH, n + '.png') }); };
  if (SH) { for (const [w, h, t] of [[1400, 860, 'pc'], [420, 900, 'movil']]) { await pg.setViewportSize({ width: w, height: h });
    for (const v of ['home', 'dash', 'list', 'cola', 'rep', 'inv', 'bandeja', 'guia']) { await pg.evaluate((s) => document.querySelector(s).click(), v === 'bandeja' ? '#bkBtn' : 'nav [data-v=' + v + ']'); await pg.waitForTimeout(250); await shot(t + '-' + v); }
    await pg.evaluate(() => document.querySelector('nav [data-v=list]').click()); await pg.waitForSelector('tr.row'); await pg.click('tr.row td:nth-child(2)'); await pg.waitForTimeout(300); await shot(t + '-lead'); await pg.click('#dClose'); await pg.evaluate(() => document.querySelector('nav [data-v=dash]').click()); }
    await pg.setViewportSize({ width: 1400, height: 900 }); }
  // móvil: barra de pestañas abajo, botón flotante, hoja «Más» y PWA
  await pg.setViewportSize({ width: 390, height: 800 }); await pg.waitForTimeout(300);
  const bar = await pg.evaluate(() => { const r = document.querySelector('.side').getBoundingClientRect(); return { bottom: Math.round(r.bottom), h: innerHeight, vis: [...document.querySelectorAll('nav button')].filter((b) => b.offsetParent).length }; });
  ok(bar.bottom === bar.h && bar.vis === 4, 'móvil: barra de pestañas abajo con 4 accesos + Más ' + JSON.stringify(bar));
  const fab = await pg.evaluate(() => { const r = document.getElementById('newBtn').getBoundingClientRect(); return Math.round(r.width) === 56 && r.bottom < document.querySelector('.side').getBoundingClientRect().top; });
  ok(fab, 'móvil: «Nuevo lead» es un botón flotante sobre la barra');
  await pg.click('#tabMore'); await pg.waitForSelector('#sheet:not(.hide) .sh-in');
  ok(/Resumen/.test(await pg.innerText('#sheet')) && /Secuencias/.test(await pg.innerText('#sheet')) && !/Vista c/.test(await pg.innerText('#sheet')) && /Cerrar sesión/.test(await pg.innerText('#sheet')), 'móvil: la hoja «Más» reúne Resumen, Secuencias, Guía y Cerrar sesión');
  await pg.click('#sheet [data-go=dash]'); await pg.waitForTimeout(300);
  ok(/Resumen/.test(await pg.innerText('#tTitle')) && await pg.isHidden('#sheet'), 'móvil: elegir una opción de «Más» cambia de vista y cierra la hoja');
  await pg.click('nav [data-v=list]'); await pg.waitForSelector('tr.row');
  ok(await pg.isHidden('#listFilters select') && await pg.isVisible('#fTog'), 'móvil: filtros plegados detrás de «Filtros»');
  ok(await pg.evaluate(() => { const c = [...document.querySelectorAll('#lvBar .lv-c')].map((x) => Math.round(x.getBoundingClientRect().top)); return c.length > 4 && c.every((t) => t === c[0]) && document.documentElement.scrollWidth <= innerWidth; }), 'móvil: las vistas van en una sola fila que se desliza');
  await pg.click('#fTog'); ok(await pg.isVisible('#listFilters select'), 'móvil: «Filtros» los despliega');
  await pg.setViewportSize({ width: 1400, height: 900 }); await pg.click('#fTog');
  ok(await pg.isHidden('#listFilters select') && await pg.isVisible('#listFilters input[type=search]') && await pg.evaluate(() => { const y = (s) => Math.round(document.querySelector(s).getBoundingClientRect().top + document.querySelector(s).getBoundingClientRect().height / 2), a = [y('#vmode'), y('#listFilters input[type=search]'), y('#fTog')]; return Math.max(...a) - Math.min(...a) <= 3; }), 'Leads en computadora: búsqueda y «Filtros» en una sola línea');
  await pg.click('#fTog'); await pg.selectOption('#listFilters [data-f=tipo]', 'nuevo'); await pg.fill('#listFilters [data-f=from]', '2026-12-01'); await pg.dispatchEvent('#listFilters [data-f=from]', 'input');
  ok((await pg.innerText('#fTog')).trim() === 'Filtros (2)' && await pg.isVisible('#listFilters select'), 'Leads: el botón dice cuántos filtros hay puestos'); await pg.click('#lvBar .fa [data-clear]');
  ok((await pg.innerText('#fTog')).trim() === 'Filtros', 'Leads: al quitar los filtros la cuenta se borra'); await pg.click('#fTog'); await pg.setViewportSize({ width: 390, height: 844 }); await pg.waitForTimeout(150);
  const mf = await pg.evaluate(async () => { const m = await (await fetch('manifest.webmanifest')).json(); return { n: m.display, i: m.icons.length, ok: (await Promise.all(m.icons.map((x) => fetch(x.src).then((r) => r.ok)))).every(Boolean) }; });
  ok(mf.n === 'standalone' && mf.i === 3 && mf.ok, 'PWA: manifiesto instalable con íconos');
  ok((await pg.evaluate(() => fetch('sw.js').then((r) => r.ok))), 'PWA: service worker disponible');
  await shot('movil-final'); await pg.evaluate(() => document.querySelector('nav [data-v=dash]').click()); await pg.setViewportSize({ width: 1400, height: 900 });

  await pg.click('#v-dash [data-go=cola]'); await pg.waitForSelector('.qr');
  ok((await pg.locator('#colaFilters [data-ct]').count()) === 3, 'cola: filtros Todos / Leads nuevos del mes / Reactivación');
  const totQ = await pg.locator('.qr').count();
  await pg.click('#colaFilters [data-ct=reactivacion]'); await pg.waitForTimeout(400);
  const reQ = await pg.locator('.qr').count(); await pg.click('#colaFilters [data-ct=nuevo]'); await pg.waitForTimeout(400);
  const nuQ = await pg.locator('.qr').count(); await pg.click('#colaFilters [data-ct=""]'); await pg.waitForSelector('.qr');
  ok(reQ + nuQ === totQ && (await pg.locator('.qr').count()) === totQ, 'cola: nuevos (' + nuQ + ') + reactivación (' + reQ + ') = ' + totQ);
  ok((await pg.locator('.qr .cq-n b').allInnerTexts()).length === 2, 'cola del día con 2 leads · ' + (await pg.locator('.qh').allInnerTexts()).join(' / '));
  { const sc = await pg.locator('.qr .cq-n .sc').allInnerTexts(); ok(sc.length === 2 && +sc[0] >= +sc[1], 'la cola va por prioridad (mayor puntuación primero): ' + sc.join(' > ')); }
  { const mo = await pg.locator('.qr .mo').allInnerTexts(); ok(mo.length === 2 && mo.every((t) => t.trim().length > 2), 'cada fila de la cola dice por qué está: ' + mo.join(' / ')); }
  ok((await pg.locator('.qr .cq-c').allInnerTexts()).some((x) => x.includes('8 dic')), 'la cola muestra la fecha de creación');
  ok(/último contacto/i.test(await pg.locator('.cq-h').first().innerText()) && (await pg.locator('.qr .cq-u').count()) === totQ, 'la cola tiene la columna Último contacto');
  ok((await pg.locator('.qr .cq-u .chip.nt').count()) >= 1, 'los leads que nunca se han gestionado salen como «Nunca contactado»');
  await pg.click('#colaFilters [data-sin]'); await pg.waitForTimeout(300);
  const solo = await pg.locator('.qr').count(); ok(solo >= 1 && solo <= totQ && (await pg.locator('.qr .cq-u .chip.nt').count()) === solo, 'filtro «Nunca contactados» deja solo los no gestionados');
  await pg.click('#colaFilters [data-sin]'); await pg.waitForTimeout(300);
  // cola personalizada: filtrar por mes de creación y cargar esos leads a la cola
  await pg.click('#ccTog'); await pg.waitForSelector('.cc-p');
  const meses = await pg.$$eval('[data-cc=mes] option', (o) => o.map((x) => x.textContent));
  ok(meses.some((x) => /Diciembre 2026 \(2\)/.test(x)), 'cola personalizada lista los meses de creación con su cantidad: ' + meses.join(' / '));
  await pg.selectOption('[data-cc=mes]', '2026-12');
  ok(/^2\s+leads/.test((await pg.innerText('.cc-pkh')).trim()), 'la cola personalizada cuenta los leads del filtro');
  await pg.selectOption('[data-cc=tipo]', 'reactivacion');
  ok(/^0\s+leads/.test((await pg.innerText('.cc-pkh')).trim()) && await pg.isDisabled('#ccLoad'), 'filtro sin resultados desactiva el botón');
  await pg.selectOption('[data-cc=tipo]', '');
  if (SH) { await pg.setViewportSize({ width: 1400, height: 900 }); await pg.evaluate(() => window.scrollTo(0, 0)); await shot('pc-cola-filtros'); }
  await pg.click('#ccLoad'); await pg.waitForSelector('#dTask:not(.hide)');
  ok(/TAREA 1 DE 2/.test(await pg.innerText('#dTask')), 'cargar a la cola abre la primera tarea de la cola personalizada');
  await pg.click('#cqExit'); await pg.waitForSelector('#colaBody .cq-sec .qh');
  await shot('pc-cola-personalizada');
  ok((await pg.innerText('#colaBody')).includes('Cola personalizada · Diciembre 2026') && (await pg.innerText('.cq-run')).includes('Diciembre 2026'), 'la cola personalizada se ve en la lista y en el banner');
  ok(/Diciembre 2026/.test(await pg.evaluate(() => localStorage.getItem('cc_queue') || '')), 'la cola personalizada se guarda en el navegador');
  await pg.evaluate(() => { window.S && (window.S.cq = null); });
  // elegir leads a mano: marcar 1, crear la cola y luego agregar otro a la cola en curso
  await pg.evaluate(() => { lsSet('cc_queue', ''); S.cc.sel = {}; S.cc.mes = '2026-12'; S.cc.tipo = ''; S.cc.open = true; renderCC(); });
  await pg.waitForSelector('.cc-r input[data-ccid]');
  await pg.fill('[data-ccn]', '1'); await pg.dispatchEvent('[data-ccn]', 'change'); await pg.click('#ccTop');
  ok((await pg.innerText('#ccSelN')).startsWith('1') && (await pg.innerText('#ccLoad')) === 'Crear cola con los marcados', 'marcar los primeros N leads del filtro');
  await pg.click('#ccLoad'); await pg.waitForSelector('#dTask:not(.hide)');
  ok(/TAREA 1 DE 1/.test(await pg.innerText('#dTask')), 'la cola se crea solo con los marcados');
  await pg.click('#cqExit'); await pg.waitForSelector('#colaBody .cq-sec .qh');
  await pg.click('#ccTog'); await pg.waitForSelector('.cc-r');
  ok((await pg.$$('.cc-r.in')).length === 1, 'los que ya están en la cola salen como «Ya en la cola»');
  await pg.check('.cc-r:not(.in) input[data-ccid]');
  ok(!(await pg.isDisabled('#ccAdd')), 'se habilita «Agregar a la cola en curso»');
  await pg.click('#ccAdd'); await pg.waitForSelector('#colaBody .cq-sec .qh');
  ok(await pg.evaluate(() => S.cq.ids.length === 2 && /\(1\) \+ Diciembre 2026 \(1\)/.test(S.cq.label) && JSON.parse(localStorage.getItem('cc_queue')).ids.length === 2), 'agregar leads de otro filtro a la cola ya creada: ' + await pg.evaluate(() => S.cq.label));
  await pg.evaluate(() => { window.S && (window.S.cq = null); });
  await pg.click('nav [data-v=dash]'); await pg.click('nav [data-v=cola]'); await pg.waitForSelector('.cq-run', { timeout: 8000 });
  ok((await pg.innerText('.cq-run')).includes('Diciembre 2026'), 'la cola personalizada se retoma si se pierde el estado (recarga)');
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('#mmBtn').then(() => pg.click('#bkpBtn'))]);
  const bk = fs.readFileSync(await dl.path(), 'utf8');
  ok(/^\ufeffFecha de creación,Nombre,/.test(bk) && /,Datos del CRM\r\n/.test(bk) && /Respaldo leads Bebo y Mike \d{4}-\d{2}-\d{2}\.csv/.test(dl.suggestedFilename()) && bk.split('\r\n').length > 2, 'respaldo CSV descargado con encabezados y leads');
  await pg.click('#cqStop'); await pg.waitForTimeout(300);
  await pg.click('#cqStart'); await pg.waitForSelector('#dTask:not(.hide)');
  ok((await pg.innerText('#dTask')).includes('TAREA 1 DE 2'), 'iniciar cola abre la tarea 1 de 2');
  await pg.click('#cqSkip'); await pg.waitForFunction("document.querySelector('#dTask').textContent.includes('TAREA 2 DE 2')");
  ok(true, 'omitir pasa a la tarea 2');
  if (SH) await shot('tarea');
  await pg.click('[data-att=Llamada]'); await pg.click('[data-res="Buzón de voz"]');
  await pg.waitForFunction("document.querySelector('#cqNext') && document.querySelector('#cqNext').textContent.includes('Siguiente lead')", null, { timeout: 8000 });
  ok((await pg.innerText('#dTask')).includes('1 completadas') && (await pg.innerText('#dTask')).includes('TAREA 2 DE 2'), 'al registrar el intento aparece el botón «Siguiente lead» (sin saltar solo)');
  await pg.click('#cqNext'); await pg.waitForFunction("document.querySelector('#dTask').textContent.includes('TAREA 1 DE 2')", null, { timeout: 8000 });
  ok(true, 'el botón lleva al siguiente lead de la cola');
  await pg.click('#cqStop').catch(() => {}); await pg.click('#cqExit'); await pg.evaluate(() => { S.cq = null; renderCola(); }); await pg.waitForSelector('.qr');
  await pg.locator('.qr').first().click(); await pg.waitForSelector('#att');
  ok((await pg.innerText('#att .att-n')).includes('0 intentos') && (await pg.innerText('#att')).includes('Hoy toca:'), 'contacto hoy: 0 intentos y muestra solo lo que toca hoy');
  await pg.click('[data-copy="tplTxt"]'); await pg.waitForFunction("document.getElementById('toast').textContent.includes('Mensaje copiado')", null, { timeout: 4000 }); ok(true, 'botón «Copiar mensaje» de la ficha del lead');
  await pg.evaluate(() => openLead(S.leads.find((l) => l.nombre === 'Ana Pérez').id)); await pg.waitForSelector('[data-cpv][data-cpm="Correo copiado"]');
  await pg.click('[data-cpv][data-cpm="Correo copiado"]'); await pg.waitForFunction("document.getElementById('toast').textContent.includes('Correo copiado')", null, { timeout: 4000 }); ok(!!(await pg.$('[data-cpm="Nombre copiado"]')) && !!(await pg.$('[data-cpm="Teléfono copiado"]')), 'copiar nombre, teléfono y correo del lead');
  { const hl = await pg.innerText('.hl'); ok(/CREADO\s*\n?\s*\d{1,2} [a-z]{3} \d{4}/i.test(hl) && /CARGADO AL CRM/i.test(hl), 'la ficha del lead muestra cuándo se creó y cuándo se cargó: ' + hl.replace(/\n/g, ' | ').slice(-80)); }
  await pg.click('#tkAdd'); await pg.fill('#tkNota', 'mandar fotos'); await pg.selectOption('#tkTipo', 'WhatsApp'); await pg.click('#tkSave'); await pg.waitForSelector('.tk-i'); ok((await pg.innerText('#tkBox')).includes('mandar fotos') && (await pg.innerText('#tkBox')).includes('Hoy'), 'tareas: añadir WhatsApp para hoy en la ficha del lead');
  await pg.check('[data-tkdone]'); await pg.waitForSelector('.tk-i.done'); await pg.click('[data-tkdel]'); await pg.waitForSelector('.tk-e'); ok(true, 'tareas: marcar hecha y quitar');
  const wa = decodeURIComponent((await pg.getAttribute('#waLink', 'href')).split('text=')[1]);
  { const dos = await pg.evaluate(() => { const l = Object.assign({}, byId(S.cur), { id: 'sin-cola', etapa: 'Nuevo', llamadas: 0, historial: '' }); return [[waKey(l), waTexto(waActual(l), l)], ((x) => [waKey(x), waTexto(waActual(x), x)])(Object.assign({}, l, { llamadas: 1 }))]; });
    const limpio = (t) => !/Stars|Hilux/.test(t) && !/[{}\[\]]/.test(t), ini = '^Hola \\w+ 👋 Soy Jarod, de Bebo & Mike Mitsubishi en Toa Baja\\. ';
    const sinLlamar = (t) => limpio(t) && new RegExp(ini + 'Te escribo por la info de las guaguas que pediste\\.\n\n¿Te la envío por aquí\\? Respóndeme \\*SÍ\\* 👇$').test(t);
    const trasLlamar = (t) => limpio(t) && new RegExp(ini + 'Te llamé por la información de guaguas que solicitaste, pero no logramos hablar\\.\n\n¿Cómo prefieres[^]*\n1\\. Llámame en la mañana\n2\\. Llámame en la tarde\n3\\. Por este chat$').test(t);
    ok(dos[0][0] === 'wa_primero' && sinLlamar(dos[0][1]) && dos[1][0] === 'wa_tpl' && trasLlamar(dos[1][1]), 'primer WhatsApp: dice «Te llamé» solo si de verdad se le llamó');
    const llamado = await pg.evaluate(() => !!byId(S.cur).llamadas); ok((llamado ? trasLlamar : sinLlamar)(wa), 'mensaje del botón de WhatsApp (con nombre y asesor): ' + wa.slice(0, 90)); }
  { // lo que Meta pide para aprobar una plantilla, en los mensajes de llamada sin respuesta y de seguimiento
    const T = await pg.evaluate(() => [WA_DEF, WA_E['Intentando contacto'], WA_D3].concat(Object.values(WA_R))), todos = await pg.evaluate(() => [WA_DEF, WA_D3].concat(Object.values(WA_X), Object.values(WA_E), Object.values(WA_R))), v = /\{\w+\}/g;
    ok(T.every((t) => t.length <= 1024 && !/^\s*\{|\}\s*$/.test(t) && !/\}\s*\{/.test(t) && !/\n{3}| {4}/.test(t) && t.split(/\s+/).length > 8 * t.match(v).length && t.match(/\n\d\. .+/g).every((x) => x.slice(4).length <= 25)), 'formato de Meta: variables con texto alrededor, pocas para el largo y opciones que caben en un botón');
    ok(todos.length > 10 && todos.every((t) => !/detalle|oferta|gratis|descuento|regalo|🎁|\{mes\}/i.test(t)), 'ningún mensaje de fábrica lleva promoción'); }
  ok(await pg.evaluate(() => { const a = localStorage.getItem('wa_tpl'); const r = Object.keys(WA_PREV).every((k) => WA_PREV[k].length && WA_PREV[k].every((t) => { const x = localStorage.getItem(k); localStorage.setItem(k, t); const b = waGet(k) === waDef(k); if (x === null) localStorage.removeItem(k); else localStorage.setItem(k, x); return b; })); if (a === null) localStorage.removeItem('wa_tpl'); else localStorage.setItem('wa_tpl', a); return r; }), 'si quedó guardado el mensaje de fábrica anterior, se usa el nuevo');
  { const lk = await pg.innerText('#dBody .lk'); ok(/(en|entró a) (Nuevo|Intentando contacto|Por agendar)/.test(lk) && /intentos?/.test(lk) && /seguidos sin respuesta/.test(lk) && /lead (nuevo|reciente|viejo)/.test(lk) && /(último contacto|sin contacto)/.test(lk), 'la ficha resume el lead en números: ' + lk.replace(/\n/g, ' ')); }
  ok(await pg.evaluate(() => { const l = { historial: '[22/12/2026 10:00am] a@b: Llamada: Buzón de voz\n[21/12/2026 9:00am] a@b: WhatsApp: Sin respuesta\n[20/12/2026 9:00am] a@b: Llamada: Contestó\n[19/12/2026 9:00am] a@b: Llamada: No contestó', intentos: 4 }; const n = leadNums(l); return n.intentos === 4 && n.positivos === 1 && n.sinResp === 2; }), 'cuenta los intentos sin respuesta desde la última respuesta');
  ok(await pg.evaluate(() => !!WA_E['Intentando contacto'] && !!WA_E['Contactado'] && !!CALL_E['Intentando contacto'] && !!CALL_E['Contactado'] && waKey({ id: 'x', etapa: 'Contactado' }) === 'wa_e_Contactado' && !/Stars|Hilux/.test(WA_E['Contactado'] + WA_E['Intentando contacto'])), 'mensajes y guiones nuevos para Intentando contacto y Contactado');
  { // el mensaje sigue a lo último que se marcó, no solo a la etapa
    const K = await pg.evaluate(() => {
      const D = (n) => ymd(new Date(Date.now() - n * 864e5)), H = (a) => a.map(([n, t]) => { const d = D(n).split('-'); return '[' + d[2] + '/' + d[1] + '/' + d[0] + ' 10:00] a@b: ' + t; }).join('\n');
      const RD = Date, hora = (h, f) => { const o = RD.prototype.getHours; RD.prototype.getHours = () => h; try { return f(); } finally { RD.prototype.getHours = o; } };
      const k = (etapa, desde, hist, h, plan, x) => { const id = 'prueba', ant = S.colaItems; S.colaItems = plan ? [Object.assign({ id, plantilla: plan }, x)] : []; try { return hora(h || 10, () => waKey({ id, nombre: 'Ana', etapa, etapaDesde: D(desde), llamadas: 1, historial: H(hist) })); } finally { S.colaItems = ant; } };
      const NC = 'Llamada: No contestó', SI = 'Llamada: Contestó', WS = 'WhatsApp: Sin respuesta', C = 'Contactado';
      return {
        contesto: k(C, 1, [[1, SI]]), noDespues: k(C, 1, [[0, NC], [1, SI]]), buzonTarde: k(C, 1, [[0, 'Llamada: Buzón de voz'], [1, SI]], 16), mismoDia: k(C, 0, [[0, NC], [0, SI]]),
        aMano: k(C, 1, [[1, NC], [2, WS]]), aManoLuego: k(C, 1, [[0, NC], [1, NC]]), escribio: k(C, 1, [[0, WS], [1, SI]]), respWa: k(C, 0, [[0, 'WhatsApp: Respondió'], [1, WS]]),
        cuatro: k(C, 5, [[0, NC], [1, WS], [2, NC], [3, WS], [5, SI]]), equivocado: k(C, 1, [[0, 'Llamada: Número equivocado'], [1, SI]]), agendar: k('Por agendar', 1, [[0, NC], [1, 'Llamada: Pidió agendar']]),
        cita: k(C, 1, [[0, NC], [1, SI]], 10, 'wa_recordatorio', { cita: true }), noAsistio: k('Por reagendar', 1, [[0, NC], [1, SI]], 10, 'wa_noasistio'),
        primera: k('Intentando contacto', 0, [[0, NC]], 10, 'wa_tpl'), tercera: k('Intentando contacto', 5, [[0, NC], [2, WS], [5, NC]], 10, 'wa_tpl3'), dia3: k('Intentando contacto', 3, [[2, NC], [3, WS]], 10, 'wa_tpl3'), cierre: k('Intentando contacto', 7, [[0, 'Llamada: Buzón de voz'], [4, WS]], 10, 'wa_cierre'), cierreSinLlamar: k('Intentando contacto', 7, [[2, NC], [4, WS]], 10, 'wa_cierre'),
        soloLlamadas: k('Intentando contacto', 3, [[0, 'Llamada: Buzón de voz'], [3, NC]], 10, 'wa_tpl'), react: k('Reactivación', 9, [[0, 'Llamada: Buzón de voz'], [9, NC]]), reactSinLlamar: k('Reactivación', 9, [[9, NC]])
      };
    });
    const E = { contesto: 'wa_e_Contactado', noDespues: 'wa_r_llamada', buzonTarde: 'wa_r_llamada_tarde', mismoDia: 'wa_r_llamada', aMano: 'wa_e_Contactado', aManoLuego: 'wa_r_llamada', escribio: 'wa_r_mensaje', respWa: 'wa_r_chat', cuatro: 'wa_r_cierre', equivocado: 'wa_e_Contactado', agendar: 'wa_r_cita',
      cita: 'wa_recordatorio', noAsistio: 'wa_noasistio', primera: 'wa_tpl', tercera: 'wa_r_llamada', dia3: 'wa_tpl3', cierre: 'wa_r_llamada', cierreSinLlamar: 'wa_cierre', soloLlamadas: 'wa_r_llamada', react: 'wa_r_llamada', reactSinLlamar: 'wa_e_Reactivación' };
    const mal = Object.keys(E).filter((x) => K[x] !== E[x]).map((x) => x + ': ' + K[x]);
    ok(!mal.length, 'el mensaje de WhatsApp sigue al último resultado marcado (' + Object.keys(E).length + ' casos) ' + mal.join(', ')); }
  const area = await pg.inputValue('#tplTxt');
  ok(/^Hola \w+ 👋 Soy Jarod, de Bebo & Mike Mitsubishi en Toa Baja\./.test(area) && !/[{}]/.test(area) && !/Hilux|Stars/.test(area), 'la plantilla de la tarjeta ya sale con el nombre del lead y Bebo & Mike');
  const t3 = await pg.evaluate(() => { const id = S.cur, l = byId(id), ant = S.colaItems; S.colaItems = [{ id, paso: 'Día 3: WhatsApp de seguimiento', plantilla: 'wa_tpl3' }]; const r = waTexto(waActual(l), l); S.colaItems = ant; return r; });
  ok(/dar seguimiento a la información de guaguas que solicitaste/.test(t3) && /3\. Por ahora no$/.test(t3) && !/[{}]/.test(t3), 'el lead en día 3 usa el mensaje de seguimiento del día 3');
  const porEtapa = await pg.evaluate(() => { const l = byId(S.cur), e0 = l.etapa, c0 = l.citaFecha; const r = {};
    [['Confirmación de cita', '2026-12-20T15:00'], ['Por reagendar', ''], ['Reactivación', '']].forEach((x) => { l.etapa = x[0]; l.citaFecha = x[1]; openLead(S.cur); r[x[0]] = [document.querySelector('#tplTxt').value, document.querySelector('#callTxt').value, decodeURIComponent(document.querySelector('#waLink').href.split('text=')[1])]; });
    l.etapa = e0; l.citaFecha = c0; openLead(S.cur); return r; });
  const ce = porEtapa['Confirmación de cita'];
  ok(/confirmar tu cita del 20\/12 a las 3:00 pm/.test(ce[0]) && /confirmar tu cita del 20\/12/.test(ce[1]) && ce[2] === ce[0] && !/[{}]/.test(ce[0] + ce[1]), 'plantilla y guion de «Confirmación de cita» (WhatsApp y llamada) con la fecha de la cita');
  ok(/reagendar/.test(porEtapa['Por reagendar'][0]) && /Sigues interesado|¿Sigues interesado/.test(porEtapa['Reactivación'][0]), 'cada estatus tiene su propio mensaje');
  { const n0 = parseInt(await pg.innerText('#att .att-n'), 10) || 0;
    await pg.click('[data-att=Llamada]'); await pg.click('[data-res="Buzón de voz"]');
    await pg.waitForFunction((n) => parseInt(document.querySelector('#att .att-n').textContent, 10) === n + 1, n0);
    ok(true, 'intento registrado → ' + (n0 + 1) + ' intentos');
    // un solo paso: el botón de WhatsApp abre el chat y pregunta cómo salió
    await pg.context().route('https://wa.me/**', (r) => r.fulfill({ body: '<title>wa</title>', contentType: 'text/html' }));
    ok((await pg.locator('#dBody a[href^="https://wa.me/"]').count()) === 1 && (await pg.locator('#att [data-copy=tplTxt]').count()) === 1 && (await pg.locator('#dBody > .acts [data-copy=tplTxt]').count()) === 0, 'ficha: un solo botón de WhatsApp y uno de copiar, sin repetirse más abajo');
    const [chat] = await Promise.all([pg.waitForEvent('popup'), pg.click('#waLink')]); const url = chat.url(); await chat.close();
    ok(/^https:\/\/wa\.me\/\d+\?text=/.test(url) && (await pg.locator('#attRes [data-res]').allInnerTexts()).join() === 'Respondió,Enviado, sin respuesta aún,Pidió agendar,Sin dato' && await pg.evaluate(() => $('waLink').classList.contains('on')), 'ficha: «WhatsApp» abre el chat y enseguida pregunta cómo salió');
    const reg = () => pg.evaluate(() => { const l = __fs.data.leads[S.cur]; return [l.intentos, l.whatsapps || 0, l.ultResultado]; }), r0 = await reg();
    await pg.click('[data-res="Sin respuesta"]'); await pg.waitForSelector('#attRes [data-fup="1"]'); const r1 = await reg();
    ok(r1[0] === r0[0] + 1 && r1[1] === r0[1] + 1 && r1[2] === 'WhatsApp: Sin respuesta', 'ficha: se registra una sola vez y con el resultado de siempre ' + JSON.stringify([r0, r1]));
    await pg.click('#att [data-copy=tplTxt]'); ok(await pg.isVisible('#attRes [data-res="Sin respuesta"]') && JSON.stringify(await reg()) === JSON.stringify(r1), 'ficha: «Copiar mensaje» también pregunta y no registra nada hasta que elijas');
    { let abiertas = 0; const cuenta = () => abiertas++; pg.on('popup', cuenta); await pg.evaluate(() => { $('attRes').innerHTML = ''; }); await pg.click('#att button[data-att=WhatsApp]'); await pg.waitForTimeout(400); pg.off('popup', cuenta); ok(!abiertas && await pg.isVisible('#attRes [data-res="Respondió"]') && await pg.locator('#att a.btn').count() === 0, 'ficha: «Envié WhatsApp» anota la gestión sin abrir el chat'); } await pg.evaluate(() => { $('attRes').innerHTML = ''; }); }
  { await pg.waitForSelector('#dBody .rt .rt-s.cur');
    ok(await pg.isVisible('#dBody .rt-s.cur') && /\d+/.test(await pg.innerText('#dBody .sc-row .sc')), 'la ficha muestra la ruta de etapas y la puntuación del lead');
    ok((await pg.$$('#hist .tl-i')).length >= 1 && /Llamada/.test(await pg.innerText('#hist .tl')), 'el historial se ve como línea de tiempo');
    ok(await pg.evaluate(() => { const t = today(), base = { id: 'z', nombre: 'Prueba', historial: '', intentos: 0 };
      const a = nbaDe(Object.assign({}, base, { etapa: 'Nuevo', _t: Date.now() })), b = nbaDe(Object.assign({}, base, { etapa: 'Confirmación de cita', citaFecha: t + 'T10:30' })),
        c = nbaDe(Object.assign({}, base, { etapa: 'Por agendar', ultimoContacto: t })), g = nbaDe(Object.assign({}, base, { etapa: 'Ganado' }));
      const tel = Object.assign({}, base, { etapa: 'Nuevo', _t: Date.now(), whatsapp: '+17875550170' }), w = nbaDe(tel), rg = S.seq.reglas; rg.waPrimero = false; const ll = nbaDe(tel); rg.waPrimero = true;
      const h = (n) => Array.from({ length: n }, (x, i) => '[2' + i + '/12/2026 09:0' + i + '] a@b: WhatsApp: Sin respuesta\n[2' + i + '/12/2026 09:0' + i + '] a@b: Llamada: No contestó').join('\n'), lt = (n) => nbaDe(Object.assign({}, base, { etapa: 'Intentando contacto', ultimoContacto: t, whatsapp: '+17875550170', historial: h(n), llamadas: n }));
      if (!/Escribirle por WhatsApp ahora/.test(w.t) || w.b[0][0] !== 'wa' || !/Llamar ahora/.test(ll.t) || ll.b[0][0] !== 'call') return false;
      if (lt(3).t !== 'Seguir por WhatsApp' || !/Van 3 llamadas seguidas sin respuesta/.test(lt(3).d) || lt(3).b[0][0] !== 'wa' || !/^Llamar al mediodía$/.test(lt(2).t) || !/Ya probaste en la mañana/.test(lt(2).d)) return false;
      return /Llamar ahora/.test(a.t) && /Cita hoy a las 10:30 am/.test(b.t) && /fecha de la cita/.test(c.t) && g === null; }), 'la siguiente mejor acción cambia según la situación del lead');
    ok(await pg.evaluate(() => { const hot = leadScore({ etapa: 'Confirmación de cita', historial: '[1/1/2026 10:00] a: Llamada: Contestó', ultRespuesta: today(), _t: Date.now(), citaFecha: today() + 'T10:00', vehiculo: 'SUV' }),
      cold = leadScore({ etapa: 'Intentando contacto', historial: '[1/1/2026 10:00] a: Llamada: No contestó\n[1/1/2026 10:00] a: Llamada: No contestó\n[1/1/2026 10:00] a: Llamada: No contestó\n[1/1/2026 10:00] a: Llamada: No contestó', _t: Date.now() - 60 * 864e5 });
      return hot.nivel === 'Caliente' && cold.nivel === 'Frío' && hot.v > cold.v; }), 'la puntuación separa leads calientes de fríos');
    if (SH) { await pg.setViewportSize({ width: 1400, height: 1000 }); await pg.evaluate(() => document.querySelector('#dBody').scrollTop = 0); await shot('pc-ficha-360');
      await pg.evaluate(() => document.querySelector('#hist').scrollIntoView({ block: 'center' })); await shot('pc-ficha-timeline'); }
  }
  ok((await pg.locator('#dBody select:visible').count()) === 0, 'el panel no tiene desplegables visibles');
  ok(await pg.isHidden('#moreOpts') && await pg.isHidden('.pills[data-for=e_etapa]') && await pg.isVisible('#e_proximo') && await pg.isHidden('#e_nombre') && await pg.isHidden('#e_correo'), 'la ficha oculta estado, propietario, prioridad, etc. y deja visible el próximo seguimiento');
  if (SH) { await pg.setViewportSize({ width: 1400, height: 1000 }); await pg.evaluate(() => document.querySelector('#e_proximo').scrollIntoView({ block: 'center' })); await shot('pc-ficha-cerrada'); }
  await pg.click('#moreBtn'); ok(await pg.isVisible('.pills[data-for=e_etapa]') && await pg.isVisible('.pills[data-for=e_cierre]'), 'el botón «Más opciones» muestra las opciones ocultas');
  if (SH) { await pg.evaluate(() => document.querySelector('#moreOpts').scrollIntoView({ block: 'center' })); await shot('pc-ficha-abierta'); }
  await pg.click('.pills[data-for=e_prioridad] .pill >> text=Alta'); await pg.click('.pills[data-for=e_prioridad] .pill >> text=Alta');
  ok((await pg.inputValue('#e_prioridad')) === '', 'tocar de nuevo un botón activo lo quita');
  await pg.click('.pills[data-for=e_prioridad] .pill >> text=Alta');
  ok((await pg.inputValue('#e_prioridad')) === 'Alta', 'botón de prioridad elige el valor');
  await pg.click('.qd .pill >> text=Mañana'); ok((await pg.inputValue('#e_proximo')).length === 10, 'botón de próximo seguimiento: mañana');
  await pg.fill('#e_vehiculo', 'Hilux'); await pg.fill('#e_citaFecha', '2026-12-20T15:30'); await pg.click('#saveBtn');
  await pg.waitForFunction("document.querySelector('#e_vehiculo') && document.querySelector('#e_vehiculo').value==='Hilux'");
  await pg.waitForFunction("document.getElementById('toast').textContent==='Guardado'");
  // al agendar se pide la fecha en el mismo paso y se guarda junto (la cita anterior ya pasó, así que pregunta)
  { const id = await pg.evaluate(() => S.cur), de = () => pg.evaluate((id) => { const l = __fs.data.leads[id]; return [l.etapa, l.citaFecha, l.vehiculo]; }, id), antes = await de();
    await pg.click('[data-ag="Confirmación de cita"]'); await pg.waitForSelector('#ciModal:not(.hide)');
    ok(await pg.isDisabled('#ciOk') && await pg.inputValue('#ciVeh') === 'Hilux', 'agendar: pide fecha y trae el vehículo');
    await pg.keyboard.press('Escape'); await pg.waitForSelector('#ciModal', { state: 'hidden' }); await pg.waitForTimeout(150);
    ok(JSON.stringify(await de()) === JSON.stringify(antes) && await pg.locator('#drawer.open').count() === 1, 'agendar: Esc cancela y no cambia nada');
    await pg.click('[data-ag="Confirmación de cita"]'); await pg.click('#ciDias .pill >> text=Mañana');
    ok(/T10:00$/.test(await pg.inputValue('#ciFecha')), 'agendar: «Mañana» pone el día');
    const cita = '2026-12-20T15:45'; await pg.fill('#ciFecha', cita); await pg.fill('#ciVeh', 'Outlander'); await shot('pc-cita');
    await pg.click('#ciOk'); await pg.waitForFunction((id) => __fs.data.leads[id].etapa === 'Confirmación de cita', id);
    ok(JSON.stringify(await de()) === JSON.stringify(['Confirmación de cita', cita, 'Outlander']), 'agendar: la etapa, la fecha y el vehículo se guardan juntos'); }
  await pg.waitForFunction("document.querySelector('#e_etapa').value==='Confirmación de cita' && document.querySelector('#e_citaFecha').value");
  // la ficha guarda solo lo que se cambió en ella: la etapa que movió el CRM no se devuelve, y lo escrito sin guardar no se pierde
  { const id = await pg.evaluate(async () => { const n = await api.createLead({ nombre: 'Etapa Prueba', telefono: '7875550160' }); n._t = Date.now(); S.leads.unshift(n); openLead(n.id); return n.id; });
    const en = () => pg.evaluate((id) => { const l = __fs.data.leads[id]; return { et: l.etapa, ve: l.vehiculo || '', pa: l.proxAccion || '', se: l.secuencia || '', f: [$('e_etapa').value, $('e_vehiculo').value, $('e_proxAccion').value, $('noteTxt').value] }; }, id);
    await pg.fill('#e_vehiculo', 'Outlander'); await pg.fill('#noteTxt', 'nota a medias');
    await pg.click('[data-att=WhatsApp]'); await pg.click('[data-res="Respondió"]'); await pg.waitForFunction((id) => __fs.data.leads[id].etapa === 'Contactado', id); await pg.waitForSelector('#attRes .nr');
    let x = await en(); ok(x.et === 'Contactado' && x.f.join() === 'Contactado,Outlander,,nota a medias', 'ficha: al responder pasa a Contactado y lo que estabas escribiendo sigue ahí ' + JSON.stringify(x));
    await pg.click('#saveBtn'); await pg.waitForFunction((id) => __fs.data.leads[id].vehiculo === 'Outlander', id); await pg.waitForTimeout(150);
    x = await en(); ok(x.et === 'Contactado' && x.f[0] === 'Contactado' && x.f[3] === 'nota a medias' && x.se === '', 'ficha: «Guardar cambios» no devuelve la etapa a Nuevo ' + JSON.stringify(x));
    await pg.fill('#e_proxAccion', 'enviar números'); await pg.click('[data-ag="Confirmación de cita"]'); await pg.click('#ciSin'); await pg.waitForFunction((id) => __fs.data.leads[id].etapa === 'Confirmación de cita', id); await pg.waitForTimeout(150);
    x = await en(); ok(x.f[2] === 'enviar números' && x.pa === '' && x.f[0] === 'Confirmación de cita', 'ficha: un botón rápido no borra lo que falta por guardar');
    await pg.click('#noteBtn'); await pg.waitForFunction((id) => /nota a medias/.test(__fs.data.leads[id].historial), id); await pg.waitForTimeout(150);
    x = await en(); ok(x.f[3] === '' && x.f[2] === 'enviar números', 'ficha: guardar la nota la limpia y conserva lo demás');
    const w0 = await pg.evaluate(() => { window.__ul = api.updateLead; window.__p = null; api.updateLead = (id, p) => { window.__p = p; return window.__ul(id, p); }; }); void w0;
    await pg.click('#saveBtn'); await pg.waitForFunction((id) => __fs.data.leads[id].proxAccion === 'enviar números', id);
    ok(JSON.stringify(await pg.evaluate(() => { api.updateLead = window.__ul; return window.__p; })) === '{"proxAccion":"enviar números"}', 'ficha: al guardar solo viaja lo que cambió');
    await pg.waitForTimeout(150); await pg.evaluate(async (id) => { await api.deleteLeads([id]); S.leads = S.leads.filter((l) => l.id !== id); }, id); await pg.evaluate(() => openLead(S.leads[0].id)); }
  await pg.click('#dClose');

  await pg.click('#newBtn');
  await pg.fill('#pasteBox', '¿Qué tipo de vehículo estás buscando?\nUsado\nFirst name\nLuz\nLast name\nCosme\nPhone number\np:+1787555\nEmail\nluz@x.com');
  await pg.click('#pasteGo');
  ok((await pg.inputValue('#n_nombre')) === 'Luz Cosme' && (await pg.inputValue('#n_telefono')) === '+1787555' && (await pg.inputValue('#n_vehiculo')) === 'Usado', 'pegar formulario detecta nombre, teléfono y vehículo');
  await pg.click('#createBtn'); await pg.waitForSelector('#toast.show'); await pg.click('#dClose');
  // formulario de Meta con fecha de envío: el lead queda con esa fecha de creación (no la de cuando se pega)
  await pg.click('#newBtn');
  await pg.fill('#pasteBox', 'Identificador del formulario para clientes potenciales 1000000000000001\nEnviado el sábado, 19 de diciembre de 2026 14:37.\n¿Qué tipo de vehículo estás buscando?\nUsado\n¿Cuándo tienes pensado adquirir tu próximo vehículo?\nLo antes posible\n¿Cómo prefieres que nuestro equipo se comunique contigo?\nCorreo electrónico\nFirst name\nPrueba\nLast name\nMeta\nPhone number\n+17875550199\nEmail\nprueba.meta@example.com');
  await pg.click('#pasteGo');
  ok((await pg.inputValue('#n_fecha')) === '2026-12-19T14:37' && (await pg.inputValue('#n_nombre')) === 'Prueba Meta', 'pegar formulario de Meta detecta la fecha y hora de envío');
  const nt = await pg.inputValue('#n_notas');
  ok(/ID del lead en Meta: 1000000000000001/.test(nt) && /Compra: Lo antes posible/.test(nt) && !/Enviado|14:37/.test(nt), 'el ID de Meta va a las notas y la fecha no ensucia las notas: ' + nt);
  await pg.click('#createBtn'); await pg.waitForSelector('#toast.show');
  ok(await pg.evaluate(() => S.leads.some((l) => l.nombre === 'Prueba Meta' && l.fecha === '12/19/2026 2:37pm')), 'el lead queda creado el 12/19/2026 2:37pm (hora de Meta)');
  await pg.click('#dClose');
  await pg.evaluate(async () => { const l = S.leads.find((x) => x.nombre === 'Prueba Meta'); await api.deleteLeads([l.id]); S.leads = S.leads.filter((x) => x.id !== l.id); });

  await pg.click('nav [data-v=dash]'); await pg.waitForTimeout(1200); ok(/^45\s*\/ 150 puntos del día/.test(await pg.innerText('.pts')), '3 intentos (15) + 1 agendamiento (30) = 45 puntos');
  ok(/2\s*\/ 30 llamadas del día/.test(await pg.innerText('#kpiLlam')) || /1\s*\/ 30 llamadas del día/.test(await pg.innerText('#kpiLlam')), 'KPI de llamadas cuenta las llamadas registradas');
  await pg.click('nav [data-v=inv]'); await pg.click('#invGen'); await pg.waitForSelector('table.inv');
  ok((await pg.innerText('#invBody')).includes('Nuevos contactos'), 'Reporte Invicta muestra la tabla FDL');
  await pg.click('nav [data-v=rep]'); await pg.selectOption('#repType', 'cierre'); await pg.selectOption('#repWho', 'all'); await pg.click('#repGen');
  await pg.waitForFunction("document.getElementById('repTxt').value.length>50");
  const t = await pg.inputValue('#repTxt');
  ok(t.includes('AGENDAMIENTOS DEL DÍA') && t.includes('Outlander') && t.includes('20-12-2026 3:45 PM'), 'cierre de gestión con agendamiento, vehículo y fecha de cita');
  const pdfH = await pg.evaluate((x) => reportePdfHtml(x, 'Reporte'), t);
  ok(/Bebo &amp; Mike/.test(pdfH) && pdfH.includes('logo-bm.png') && pdfH.includes('#E10600') && !/kodialabs/i.test(pdfH) && !!(await pg.$('#repPdf')), 'PDF del reporte: logo de Bebo y Mike, rojo y negro, sin Kodialabs');
  ok(!/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}]/u.test(pdfH.replace(/<style>[\s\S]*?<\/style>/, '')), 'el PDF no lleva emojis');
  ok(!/<h2><svg/.test(pdfH) && /class="(li|ln) z"/.test(reportePdfHtmlT = await pg.evaluate(() => reportePdfHtml('x *T*\n*s*\n\n\ud83d\udcca *Resumen*\n- Llamadas: 0 · WhatsApp: 0\n- Citas: 2\n- Ana: Seguimiento: 24-12-2026', 'R'))) && /<div class="li">Ana: Seguimiento/.test(reportePdfHtmlT) && /<div class="li">Citas: 2/.test(reportePdfHtmlT), 'PDF limpio: títulos sin icono repetido y líneas en cero en gris');
  if (SH) { const c2 = await pg.context().browser().newContext({ viewport: { width: 800, height: 1000 } }); const p2 = await c2.newPage(); await p2.setContent(pdfH); await p2.screenshot({ path: process.env.SHOTS + '/pdf-cierre.png', fullPage: true }); await c2.close(); }
  // el botón PDF real debe llevar la tabla de detalle (datos que vienen de window.api, no de core directo)
  await pg.click('#repPdf'); await pg.waitForSelector('iframe', { state: 'attached' }); await pg.waitForTimeout(500);
  const ifr = await pg.evaluate(() => { const f = document.querySelector('iframe'); return f.contentDocument.documentElement.outerHTML; });
  ok(/Negocios perdidos|Leads que respondieron|Sin respuesta/.test(ifr) && /Canal: /.test(ifr) && /Ingresó: /.test(ifr) && /Leads del /.test(ifr), 'el botón PDF genera la tabla de detalle por fecha con canal');
  ok(/<title>Cierre de gestión \d{2}-\d{2}-\d{4}<\/title>/.test(ifr), 'el PDF se llama «Cierre de gestión» con la fecha');
  await pg.evaluate(() => { document.querySelectorAll('iframe').forEach((f) => f.remove()); });
  await pg.selectOption('#repType', 'semanal'); await pg.click('#repGen'); await pg.waitForFunction("document.getElementById('repTxt').value.includes('REPORTE SEMANAL')");
  const sem = await pg.inputValue('#repTxt');
  ok(/Total de gestiones: \d+/.test(sem) && /Perdidos totales en el CRM: \d+/.test(sem) && /Leads trabajados por fecha de ingreso/.test(sem), 'reporte semanal: solo números (gestiones, leads, perdidos, fechas de ingreso)');
  await pg.waitForSelector('#repDash .pb-k'); ok((await pg.locator('#repDash .pb-k').count()) === 4 && /ventas? · \d+ perdidos? en la semana/.test(await pg.innerText('#repDash .pb-k >> nth=3')) && (await pg.locator('#repDash svg').count()) >= 2 && await pg.isHidden('#repTxt') && /Gestiones por día/i.test(await pg.innerText('#repDash')) && /Detalle por día/i.test(await pg.innerText('#repDash')), 'reporte semanal tipo tablero: 6 indicadores, gráficas y tabla por día');
  if (SH) { await shot('pc-semanal'); await pg.setViewportSize({ width: 390, height: 800 }); await pg.waitForTimeout(200); await shot('movil-semanal'); await pg.setViewportSize({ width: 1400, height: 900 }); }
  const [dlp] = await Promise.all([pg.waitForEvent('download', { timeout: 20000 }), pg.click('#repPdf')]);
  const pdfB = fs.readFileSync(await dlp.path());
  ok(/^Reporte semanal \d{2}-\d{2}-\d{4}\.pdf$/.test(dlp.suggestedFilename()) && pdfB.slice(0, 5).toString() === '%PDF-' && pdfB.length > 20000, 'el reporte semanal se DESCARGA como archivo PDF real: ' + dlp.suggestedFilename() + ' (' + pdfB.length + ' bytes)');
  if (SH) fs.writeFileSync(path.join(SH, 'semanal.pdf'), pdfB);
  await pg.fill('#repDate', '2026-12-10'); await pg.fill('#repDate2', '2026-12-18'); await pg.click('#repGen'); await pg.waitForFunction("document.querySelector('#repDash h2') && /Reporte de gestión/.test(document.querySelector('#repDash h2').textContent)");
  ok(/10-12-2026 al 18-12-2026/.test(await pg.innerText('#repDash .rg')) && (await pg.locator('#repDash tbody tr').count()) === 9, 'rango de fechas libre (10 al 18 de diciembre): 9 días en el detalle');
  await pg.fill('#repDate2', '');
  await pg.selectOption('#repType', 'cierre');
  const det = { day: '2026-12-16', filas: [
    { f: '2026-11-02', fecha: '02/11/2026', fechaHora: '11/02/2026 5:55pm', origen: 'Pagada', canal: 'Correo electrónico', nombre: 'Ana Vieja', tipo: 'Reactivación', gestion: 'Llamada, WhatsApp', respondio: true, etapa: 'Perdido', perdido: true, motivo: 'Compró en otro dealer', comentario: '', proximo: '', proxAccion: '' },
    { f: '2026-12-15', fecha: '15/12/2026', nombre: 'Luis Nuevo', tipo: 'Nuevo', nuevoHoy: true, gestion: 'Buzón de voz', respondio: false, etapa: 'Nuevo', perdido: false, motivo: '', comentario: '', proximo: '17/12/2026', proxAccion: 'Llamar' }] };
  const pdfD = await pg.evaluate(([x, d]) => reportePdfHtml(x, 'Reporte', d), ['\ud83c\udf19 *CIERRE DE GESTIÓN | JAROD*\n*Bebo & Mike – 16/12/2026*\n\n\u274c *NEGOCIOS PERDIDOS* (1)\n\n- Ana Vieja: texto largo.\n\n\u2705 *LEADS QUE RESPONDIERON* (0)\n\nNinguno hoy.\n\n\ud83d\udcc6 *Acumulado del mes*\n- Leads gestionados: 40\n\n\ud83d\udcc8 *Resultados*\n- Total: 1', det]);
  ok(pdfD.indexOf('Leads nuevos de hoy') > 0 && pdfD.indexOf('Luis Nuevo') < pdfD.indexOf('Negocios perdidos</h2>') + 9999 && pdfD.search(/Leads nuevos de hoy[^]*Negocios perdidos/) > 0 && pdfD.indexOf('Luis Nuevo') < pdfD.indexOf('Ana Vieja') && /Negocios perdidos/.test(pdfD) && /Sin respuesta/.test(pdfD) && /Compró en otro dealer/.test(pdfD) && /Reactivación/.test(pdfD) && /Negocio perdido/.test(pdfD) && !/texto largo/.test(pdfD) && /Canal: Pagada · Correo electrónico/.test(pdfD) && /Ingresó: 11\/02\/2026 5:55pm/.test(pdfD) && /Leads del 02\/11\/2026/.test(pdfD) && /<tr class="nw">/.test(pdfD) && /Nuevo de hoy/.test(pdfD) && /Resultados/.test(pdfD), 'PDF: leads clasificados en perdidos / respondieron / sin respuesta y agrupados por fecha de ingreso');
  ok((pdfD.match(/Acumulado del mes/g) || []).length === 1 && /<div class="rsm"><b>Acumulado del mes<\/b> · Leads gestionados: 40/.test(pdfD) && pdfD.indexOf('Acumulado del mes') < pdfD.indexOf('Resultados') && !/<h2>[^]*Acumulado del mes/.test(pdfD.split('<table')[pdfD.split('<table').length - 1].split('Resultados')[0].replace(/[^]*<\/table>/, '')), 'el PDF muestra el acumulado del mes en una sola línea');
  await pg.click('#mmBtn').then(() => pg.click('#pullBtn')); await pg.waitForFunction("document.getElementById('toast').textContent.includes('al día')");
  ok((await pg.innerText('#toast')).includes('al día'), 'Traer de Invicta responde: ' + await pg.innerText('#toast'));
  await pg.waitForTimeout(5000);
  ok((await pg.innerText('#sheetBtn')).startsWith('Hoja: al día'), 'envío automático a la hoja: ' + await pg.innerText('#sheetBtn'));
  await pg.click('nav [data-v=react]'); await pg.waitForSelector('#reactBody .cq-kpi');
  ok((await pg.innerText('#reactBody')).includes('En cola de reactivación'), 'vista Reactivación');
  await pg.evaluate(() => { // leads de ejemplo en la cola de reactivación (solo en pantalla)
    const base = { etapa: 'Reactivación', fecha: '12/01/2026 9:00am', cargado: '2026-12-02', reactivacionFecha: '2026-12-10', intentos: 2, propietario: 'Mike', _t: 0 };
    S.leads.push(Object.assign({ id: 'rx1', nombre: 'Rx Cita', reactivacionMotivo: 'Cita', citaFecha: '2026-12-05T10:00', ultResultado: 'Llamada: Contestó', ultIntento: '2026-12-04' }, base),
      Object.assign({ id: 'rx2', nombre: 'Rx Nada', reactivacionMotivo: 'No contacto', ultResultado: 'Llamada: Buzón de voz' }, base));
    S.rf = { m: '', q: '' }; render();
  });
  await pg.click('nav [data-v=react]'); await pg.waitForSelector('#reactBody tr.row');
  ok((await pg.locator('#reactBody tr.row').count()) === 2, 'cola de reactivación lista los leads con su leyenda');
  { const sc = await pg.locator('#reactBody tr.row .sc').allInnerTexts(); ok(sc.length === 2 && parseInt(sc[0]) > parseInt(sc[1]) && /Tibio|Frío|Caliente/.test(sc[0]) && /Rx Cita/.test(await pg.innerText('#reactBody tr.row >> nth=0')), 'Reactivación: ordenada por puntuación (el que tuvo cita primero): ' + sc.join(' > ')); }
  await pg.selectOption('#rfO', 'gold'); await pg.waitForFunction(() => /Rx Nada/.test(document.querySelector('#reactBody tr.row').innerText));
  ok(/Nunca/.test(await pg.innerText('#reactBody tr.row >> nth=0')) && /Hace \d+ días/.test(await pg.innerText('#reactBody tr.row >> nth=1')), 'Reactivación: ordenar por última gestión más vieja (nunca contactados primero) y «Hace N días» en la lista');
  await pg.click('#reactBody th[data-ro=gnew]'); await pg.waitForFunction(() => /Rx Cita/.test(document.querySelector('#reactBody tr.row').innerText));
  await pg.selectOption('#rfN', 'Caliente'); await pg.waitForSelector('#reactBody .cq-empty');
  await pg.selectOption('#rfN', 'Frío'); await pg.waitForFunction(() => document.querySelectorAll('#reactBody tr.row').length === 2);
  ok(/Frío \(2\)/.test(await pg.innerText('#rfN')), 'Reactivación: clic en «Última gestión» ordena y el filtro por puntuación (Caliente / Tibio / Frío) funciona');
  if (SH) { await pg.selectOption('#rfN', ''); await shot('pc-react'); }
  await pg.evaluate(() => { S.rf.n = ''; S.rf.o = 'score'; lsSet('rf_o', ''); renderReact(); });
  await pg.click('nav [data-v=list]'); await pg.click('#vmode [data-lm=tabla]'); await pg.click('#lvBar [data-lv=react]'); await pg.waitForSelector('#lvBar [data-lv=react].on');
  { const rs = await pg.locator('#tbl tr.row').allInnerTexts(); ok(rs.length === 2 && /Rx Cita/.test(rs[0]) && /Rx Nada/.test(rs[1]), 'Leads: vista «Reactivación» ordenada por puntuación'); }
  await pg.click('#tbl th[data-sort=ult]'); await pg.waitForFunction(() => /Rx Nada/.test(document.querySelector('#tbl tr.row').innerText));
  ok(/Nunca/.test(await pg.innerText('#tbl tr.row >> nth=0')), 'Leads: columna «Última gestión» ordenable (más vieja primero)');
  await pg.click('#vmode [data-lm=pipe]'); await pg.waitForSelector('.col[data-stage="Reactivación"] .k');
  ok((await pg.locator('.col[data-stage="Reactivación"] .k').count()) === 2, 'Pipeline: con la vista Reactivación aparece su columna');
  if (SH) await shot('pc-pipe-react');
  await pg.evaluate(() => aplicarVista({})); await pg.click('#vmode [data-lm=tabla]');
  await pg.click('nav [data-v=react]'); await pg.waitForSelector('#reactBody tr.row');
  await pg.selectOption('#rfM', 'Cita');
  ok((await pg.locator('#reactBody tr.row').count()) === 1 && (await pg.innerText('#reactBody tr.row')).includes('Cita'), 'filtro por leyenda Cita');
  await pg.fill('#rfQ', 'buz'); ok((await pg.locator('#reactBody tr.row').count()) === 0, 'búsqueda por última gestión');
  await pg.fill('#rfQ', ''); await pg.selectOption('#rfM', '');
  await pg.evaluate(() => { S.leads = S.leads.filter((l) => !/^rx/.test(l.id)); render(); });
  { // ---- Reactivación → cola: rango de fechas y un solo paso (leads inventados, guardados en la base simulada) ----
    const antes = await pg.evaluate(async () => { const cq = localStorage.getItem('cc_queue') || ''; S.cq = null; lsSet('cc_queue', ''); const ids = [];
      for (let m = 8; m <= 10; m++) for (let i = 0; i < 3; i++) ids.push((await api.createLead({ nombre: 'Rango Ejemplo ' + m + i, whatsapp: '(787) 555-01' + m % 10 + i, fecha: '2026-' + ('0' + m).slice(-2) + '-1' + i + 'T10:00' })).id);
      await api.bulkUpdate(ids, { etapa: 'Reactivación' }); await load(true); window.__rg = ids; return cq; });
    await pg.click('nav [data-v=list]'); await pg.click('nav [data-v=react]'); await pg.waitForFunction(() => document.querySelectorAll('#reactBody tr.row').length === 9);
    const teclea = async (s, v) => { await pg.click(s, { position: { x: 14, y: 12 } }); await pg.keyboard.type(v); };
    await teclea('#rfFrom', '09012026'); await teclea('#rfTo', '09302026');
    ok(await pg.evaluate(() => S.rf.from === '2026-09-01' && S.rf.to === '2026-09-30' && document.querySelectorAll('#reactBody tr.row').length === 3 && /Agregar los 3 a la cola/.test($('rfCola').textContent)), 'Reactivación: rango de fechas escrito con el teclado deja solo los de ese rango');
    await pg.selectOption('#rfC', 'carg'); ok(await pg.locator('#reactBody tr.row').count() === 0 && await pg.isDisabled('#rfCola'), 'Reactivación: se puede filtrar por otra fecha (cargado); sin leads no hay botón'); await pg.selectOption('#rfC', 'creado');
    await pg.click('#rfCola'); await pg.waitForFunction(() => S.cq && S.cq.ids.length === 3);
    ok(await pg.evaluate(async () => { const b = (await api.getBootstrap()).leads; return S.cq.ids.every((i) => byId(i).etapa === 'Nuevo' && b.find((l) => l.id === i).etapa === 'Nuevo' && /Ejemplo 9/.test(byId(i).nombre)) && /^Reactivación · creado 1 sep a 30 sep \(3\)$/.test(S.cq.label) && JSON.parse(lsGet('cc_queue')).ids.length === 3 && S.leads.filter((l) => l.etapa === REACT).length === 6; }), 'Reactivación → cola en un paso: entran los del rango, reactivados, y los demás no se tocan');
    ok(await pg.evaluate(() => S.cq.ids.every((i) => (colaDe(i) || {}).sugerencia)), 'los reactivados entran con lo que toca hacer hoy');
    // marcar los primeros N y trabajarlos: se suman a la cola guardada aunque se haya recargado la página, y se abre el primero nuevo
    await pg.click('#rfNoF'); await pg.fill('#rfTop', '2'); await pg.dispatchEvent('#rfTop', 'change'); await pg.click('#rfTopB');
    const marc = await pg.evaluate(() => Object.keys(S.rsel)); ok(marc.length === 2 && /Agregar 2 a la cola/.test(await pg.innerText('#rfCola')), 'Reactivación: «Marcar los primeros» marca esa cantidad');
    await pg.evaluate(() => { S.cq = null; }); await pg.click('#rfYa'); await pg.waitForSelector('#dTask:not(.hide)');
    ok(await pg.evaluate((m) => S.cq.ids.length === 5 && m.includes(S.cur) && S.cq.i === 3, marc), '«Trabajarlos ahora» conserva la cola que ya había y abre el primero de los nuevos'); await pg.click('#cqExit');
    // el mismo rango en «Crear cola con filtros»
    await pg.waitForSelector('#ccTog'); if (!(await pg.locator('.cc-p').count())) await pg.click('#ccTog'); await pg.selectOption('[data-cc=ges]', ''); await pg.selectOption('[data-cc=mes]', ''); await pg.selectOption('[data-cc=tipo]', ''); await pg.selectOption('[data-cc=etapa]', 'Reactivación');
    await teclea('[data-cc=from]', '08012026'); await teclea('[data-cc=to]', '10312026');
    ok(/^4\s+leads/.test((await pg.innerText('.cc-pkh')).trim()) && /Reactivar los 4/.test(await pg.innerText('#ccRx')) && await pg.isChecked('[data-ccrx]'), 'cola con filtros: rango de fechas y aviso de que se reactivan');
    await pg.fill('[data-ccn]', '10'); await pg.dispatchEvent('[data-ccn]', 'change'); await pg.click('#ccTop'); await pg.click('#ccAdd'); await pg.waitForFunction(() => S.cq.ids.length === 9); ok(await pg.evaluate(() => !S.leads.some((l) => l.etapa === REACT)), 'cola con filtros: los de Reactivación entran reactivados');
    await pg.evaluate(async (cq) => { await api.deleteLeads(window.__rg); S.cq = null; lsSet('cc_queue', cq); S.rf = null; S.cc.sel = {}; S.cc.from = S.cc.to = S.cc.etapa = ''; S.cc.ges = 'libre'; S.cc.rx = null; S.cc.open = false; await load(true); $('reactBody').innerHTML = ''; }, antes);
    // más de 50: se pide confirmar; si se cancela, no se reactiva ni se encola nadie (leads solo en pantalla)
    ok(await pg.evaluate(async () => { const c = window.confirm, cq = lsGet('cc_queue'); lsSet('cc_queue', ''); S.cq = null; let msg = ''; window.confirm = (m) => { msg = m; return false; };
      const ids = []; for (let i = 0; i < 51; i++) { ids.push('cf' + i); S.leads.push({ id: 'cf' + i, nombre: 'Cancela Ejemplo ' + i, etapa: REACT, fecha: '10/01/2026 9:00am', _t: 0, historial: '', tareas: [] }); }
      const r = await aCola(ids, 'Reactivación', false, { react: true, orden: true }), bien = r === false && /reactivar 51 leads/.test(msg) && !S.cq && ids.every((i) => byId(i).etapa === REACT);
      window.confirm = c; S.leads = S.leads.filter((l) => !/^cf/.test(l.id)); lsSet('cc_queue', cq || ''); return bien; }), 'más de 50 a la vez: pide confirmar y, si se cancela, no cambia nada');
    // Leads: la fecha también se puede escribir (antes el año se quedaba en 0002)
    await pg.click('nav [data-v=list]'); if (!(await pg.isVisible('#listFilters [data-f=from]'))) await pg.click('#fTog'); await teclea('#listFilters [data-f=from]', '12012026');
    ok(await pg.evaluate(() => S.fl.from === '2026-12-01' && document.activeElement.dataset.f === 'from'), 'Leads: la fecha escrita con el teclado queda completa'); await pg.evaluate(() => { aplicarVista({}); });
  }
  // ---- prioridad, alertas de escalamiento, embudo, previsión, vistas guardadas y menú ----
  ok(await pg.evaluate(() => ['seq'].every((v) => getComputedStyle(document.querySelector('nav [data-v=' + v + ']')).display === 'none') && getComputedStyle(document.querySelector('nav [data-v=guia]')).display !== 'none' && document.querySelectorAll('#mmPop [data-mgo]').length === 1 && !document.querySelector('[data-v=cli],#v-cli')), 'Secuencias queda en «Más» y la vista pública ya no está; la Guía (con el inventario) sigue en el menú lateral');
  await pg.evaluate(() => { const t = today(), hace = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };
    S.leads.push(
      { id: 'zz1', nombre: 'Carmen Rivera Prueba', etapa: 'Confirmación de cita', citaFecha: t + 'T15:00', ultRespuesta: hace(5), ultimoContacto: hace(4), vehiculo: 'SUV', historial: '[1/12/2026 10:00] a: Llamada: Contestó', intentos: 1, cargado: hace(6), etapaDesde: hace(4), fecha: '12/01/2026 9:00am', _t: Date.now() - 6 * 864e5, propietario: 'Mike', tareas: [] },
      { id: 'zz2', nombre: 'Luis Ejemplo', etapa: 'En proceso de documentos', etapaDesde: hace(9), ultRespuesta: hace(9), ultimoContacto: hace(9), cargado: hace(20), historial: '', intentos: 2, fecha: '12/01/2026 9:00am', _t: Date.now() - 20 * 864e5, propietario: 'Mike', tareas: [], asistencia: 'SI ✅' },
      { id: 'zz3', nombre: 'Prueba Meta', etapa: 'Contactado', ultRespuesta: hace(4), ultimoContacto: hace(3), cargado: hace(8), historial: '[1/12/2026 10:00] a: WhatsApp: Respondió', intentos: 1, fecha: '12/01/2026 9:00am', _t: Date.now() - 8 * 864e5, propietario: 'Mike', tareas: [] },
      { id: 'zz4', nombre: 'Perdido Prueba', etapa: 'Perdido', historial: '[1/12/2026 10:00] a: Motivo de pérdida: Compró en otro dealer', cargado: hace(10), fecha: '12/01/2026 9:00am', _t: Date.now() - 10 * 864e5, tareas: [] },
      { id: 'zz5', nombre: 'Ganado Prueba', etapa: 'Ganado', etapaDesde: t, cierre: 'SI', asistencia: 'SI ✅', citaFecha: hace(2) + 'T10:00', cargado: hace(12), historial: '', fecha: '12/01/2026 9:00am', _t: Date.now() - 12 * 864e5, tareas: [] });
  });
  ok(await pg.evaluate(() => { const A = alertasExtra(), k = A.map((a) => a.k); return k.includes('hot') && k.includes('resp') && k.includes('atas') && A.find((a) => a.k === 'atas').L.some((l) => l.id === 'zz2'); }), 'alertas: calientes sin contacto, respondieron sin siguiente paso y atascados');
  ok(await pg.evaluate(() => { const e = enEtapa(byId('zz2')); return e.exacto && e.d === 9 && e.tarde; }), 'tiempo en etapa: 9 días en Documentos pasa el límite');
  ok(await pg.evaluate(() => smartOk(byId('zz1'), 'hot') && smartOk(byId('zz3'), 'resp') && !smartOk(byId('zz4'), 'resp') && smartOk(byId('zz1'), 'cita7')), 'vistas inteligentes: calientes, respondieron sin cita y citas de la semana');
  await pg.click('nav [data-v=dash]'); await pg.waitForSelector('#dashBody .fn');
  { const d = await pg.innerText('#dashBody'); ok(/Embudo de conversión/.test(d) && /Previsión de ventas del mes/.test(d) && /Tiempo en cada etapa/.test(d) && /Por qué se pierden/.test(d) && /Compró en otro dealer/.test(d), 'Resumen: embudo, previsión, tiempo en etapa y motivos de pérdida');
    const h3 = await pg.locator('#dashBody .card h3').allInnerTexts();
    ok(!h3.some((t) => /^(Por canal|Por anuncio \(ad id\)|Por propietario|Leads por día|Seguimientos pendientes)/.test(t)), 'Resumen: se quitaron los gráficos que hacían ruido'); }
  if (SH) { await pg.setViewportSize({ width: 1400, height: 1000 }); await pg.evaluate(() => document.querySelector('#dashBody .fn').scrollIntoView({ block: 'start' })); await shot('pc-embudo'); }
  await pg.click('nav [data-v=list]'); await pg.click('#vmode [data-lm=tabla]'); await pg.waitForSelector('#lvBar .lv');
  await pg.click('#lvBar [data-lv=hot]'); await pg.waitForSelector('#lvBar [data-lv=hot].on');
  { const rs = await pg.locator('#tbl tr.row').allInnerTexts(); ok(rs.length === 2 && rs.some((t) => /Carmen Rivera Prueba/.test(t)) && rs.some((t) => /Luis Ejemplo/.test(t)), 'vista «Calientes» filtra la lista: ' + rs.length + ' leads'); }
  pg.__resp = 'Mis calientes';
  await pg.click('#lvBar [data-lvs]'); await pg.waitForSelector('#lvBar .lv-c.mia');
  ok(/Mis calientes/.test(await pg.innerText('#lvBar')) && /Mis calientes/.test(await pg.evaluate(() => localStorage.getItem('lviews'))), 'guardar la vista actual con nombre');
  await pg.click('#lvBar [data-lv=hot]'); await pg.waitForFunction(() => !S.fl.smart);
  await pg.click('#lvBar [data-lvm="0"]'); await pg.waitForFunction(() => S.fl.smart === 'hot'); ok(true, 'abrir una vista guardada');
  await pg.evaluate(() => { localStorage.removeItem('lviews'); S.fl.smart = ''; buildFilters(); render(); });
  await pg.click('#vmode [data-lm=pipe]'); await pg.waitForSelector('.k[data-id=zz2] .k-t.r'); ok(true, 'pipeline: tiempo en etapa en rojo cuando pasa el límite');
  if (SH) await shot('pc-pipeline-tiempo');
  await pg.click('#vmode [data-lm=tabla]');
  await pg.evaluate(() => { const id = S.leads.find((l) => l.nombre === 'Ana Pérez').id; openLead(id); fupOffer({ id, ultResultado: 'Llamada: Buzón de voz' }); });
  await pg.click('#attRes [data-fup="3"]'); await pg.waitForFunction(() => S.leads.find((l) => l.nombre === 'Ana Pérez').proximo === dMas(3), null, { timeout: 8000 }); ok(true, 'después de un intento sin éxito: programar el seguimiento en un toque');
  await pg.evaluate(() => { $('drawer').classList.remove('open'); S.cur = null; S.leads = S.leads.filter((l) => !/^zz/.test(l.id)); render(); });
  ok((await pg.locator('nav [data-v=pipe]').count()) === 0, 'el menú ya no tiene Pipeline aparte');
  ok((await pg.locator('nav [data-v=bandeja]').count()) === 0 && /Respaldo de la hoja/.test(await pg.innerText('#bkBtn')), 'la Bandeja ya no está en el menú: ahora es «Respaldo de la hoja», discreta al pie');
  await pg.click('#bkBtn'); await pg.waitForSelector('#v-bandeja:not(.hide)'); ok((await pg.innerText('#vTitle')).includes('Respaldo de la hoja'), 'el respaldo de la hoja abre su pantalla');
  await pg.click('nav [data-v=list]');
  await pg.click('nav [data-v=list]'); await pg.click('#vmode [data-lm=pipe]'); await pg.waitForSelector('.col');
  ok(!(await pg.locator('.col h4').allInnerTexts()).some((t) => t.includes('Reactivación')), 'el pipeline no muestra la columna Reactivación');
  await pg.evaluate(() => { for (let k = 0; k < 45; k++) S.leads.push({ id: 'pp' + k, nombre: 'Prueba Pipe ' + k, etapa: 'Intentando contacto', fecha: '12/01/2026 9:00am', _t: Date.now() - k * 1000, propietario: 'Unassigned', historial: '', tareas: [], intentos: 1 }); renderPipe(); });
  { const col = pg.locator('.col[data-stage="Intentando contacto"]');
    ok((await col.locator('.k').count()) === 40 && /faltan 5/.test(await col.locator('[data-kmore]').innerText()), 'pipeline: muestra 40 y avisa cuántos faltan');
    await col.locator('[data-kmore]').click(); await pg.waitForFunction(() => document.querySelectorAll('.col[data-stage="Intentando contacto"] .k').length === 45);
    ok(true, 'pipeline: «Ver más» muestra el resto de la columna'); }
  await pg.evaluate(() => { S.fl.from = today(); S.fl.to = today(); render(); });
  ok(/Mostrando \d+ de \d+ leads · filtros: Creados del/.test(await pg.innerText('#lvBar .fa')), 'aviso visible cuando un filtro de fechas recorta el pipeline');
  await pg.click('#lvBar .fa [data-clear]'); await pg.waitForFunction(() => !document.querySelector('#lvBar .fa') && !S.fl.from);
  ok(true, '«Quitar filtros» vuelve a mostrar todos');
  await pg.evaluate(() => { S.leads = S.leads.filter((l) => !/^pp/.test(l.id)); S.pipeN = {}; render(); });
  // mensaje para el grupo (Por agendar / Confirmación de cita)
  await pg.evaluate(() => { S.leads.push({ id: 'gp1', nombre: 'Carmen Rivera Prueba', etapa: 'Confirmación de cita', telefono: '+17875550199', propietario: 'Mike', citaFecha: '2026-12-28T15:30', fecha: '12/01/2026 9:00am', _t: Date.now(), historial: '[23/12/2026 10:05] a: Viene con su esposo, busca financiamiento\n[23/12/2026 10:00] a: Llamada: Contestó', tareas: [], intentos: 1 }); render(); });
  await pg.click('#vmode [data-lm=pipe]'); await pg.waitForSelector('.k[data-id=gp1] [data-grp]');
  await pg.click('.k[data-id=gp1] [data-grp]'); await pg.waitForFunction(() => /Mensaje para el grupo copiado/.test(document.getElementById('toast').textContent));
  ok(await pg.evaluate(() => !document.getElementById('drawer').classList.contains('open')), 'Pipeline: el icono de copiar de la tarjeta copia el mensaje para el grupo sin abrir el lead');
  await pg.evaluate(() => openLead('gp1')); await pg.waitForSelector('#grpTxt');
  { const g = await pg.inputValue('#grpTxt'); ok(/Lead agendado/.test(g) && /\*Cliente:\* Carmen Rivera Prueba/.test(g) && /\*Teléfono:\* \+17875550199/.test(g) && /\*Responsable:\* Mike/.test(g) && /\*Fecha de la cita:\* 28-12-2026 3:30 PM/.test(g) && /\*Comentario:\* Viene con su esposo/.test(g), 'Ficha: mensaje para el grupo con cliente, teléfono, responsable, fecha de la cita y comentario'); }
  await pg.fill('#grpTxt', (await pg.inputValue('#grpTxt')) + ' (editado)');
  ok(/editado/.test(decodeURIComponent(await pg.getAttribute('#grpWa', 'href'))) && (await pg.locator('#dBody > .acts [data-copy=grpTxt]').count()) === 1, 'el mensaje se puede editar y el botón «Mensaje al grupo» está arriba en la ficha');
  if (SH) { await pg.waitForTimeout(600); await pg.locator('#grpTxt').scrollIntoViewIfNeeded(); await shot('pc-grupo'); }
  await pg.evaluate(() => { const l = byId('gp1'); l.etapa = 'Por agendar'; l.citaFecha = ''; openLead('gp1'); }); await pg.waitForSelector('#grpTxt');
  ok(/Lead por agendar/.test(await pg.inputValue('#grpTxt')) && /Fecha de la cita:\* Por definir/.test(await pg.inputValue('#grpTxt')), 'Por agendar: «Lead por agendar» con fecha por definir');
  await pg.evaluate(() => { const l = byId('gp1'); l.etapa = 'Contactado'; openLead('gp1'); }); await pg.waitForSelector('#dBody .hl');
  ok((await pg.locator('#grpTxt').count()) === 0, 'en otras etapas no sale el mensaje para el grupo');
  await pg.evaluate(() => { $('drawer').classList.remove('open'); S.cur = null; S.leads = S.leads.filter((l) => l.id !== 'gp1'); render(); });
  // aviso de leads sin tocar 3+ días y envío a la cola por prioridad
  await pg.evaluate(() => { const hace = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };
    S.cq = null; lsSet('cc_queue', ''); S.fl.smart = '';
    S.leads.push({ id: 'st1', nombre: 'Prueba Frio Uno', etapa: 'Intentando contacto', ultimoContacto: hace(5), cargado: hace(9), fecha: '12/01/2026 9:00am', _t: Date.now() - 9 * 864e5, propietario: 'Unassigned', historial: '[1/12/2026 10:00] a: Llamada: No contestó', tareas: [], intentos: 1 },
      { id: 'st2', nombre: 'Prueba Frio Dos', etapa: 'Por agendar', ultimoContacto: hace(8), cargado: hace(12), fecha: '12/01/2026 9:00am', _t: Date.now() - 12 * 864e5, propietario: 'Unassigned', historial: '', tareas: [], intentos: 1, ultRespuesta: hace(8) },
      { id: 'st3', nombre: 'Prueba Programado', etapa: 'Contactado', ultimoContacto: hace(6), proximo: hace(-2), cargado: hace(10), fecha: '12/01/2026 9:00am', _t: Date.now() - 10 * 864e5, propietario: 'Unassigned', historial: '', tareas: [], intentos: 1 });
    render(); });
  await pg.click('#vmode [data-lm=tabla]'); await pg.waitForSelector('#lvBar .st-al');
  ok(/más de 3 días sin tocar/.test(await pg.innerText('#lvBar .st-al')) && await pg.evaluate(() => sinTocar(byId('st1')) && sinTocar(byId('st2')) && !sinTocar(byId('st3'))), 'Leads: aviso de leads sin tocar 3+ días (respeta el seguimiento programado): ' + (await pg.innerText('#lvBar .st-al b')));
  ok(/\d+d sin tocar/.test(await pg.innerText('#tbl tr.row[data-id=st2]')), 'la tabla marca cuántos días lleva sin tocar');
  await pg.click('#lvBar [data-st=ver]'); await pg.waitForFunction(() => S.fl.smart === 'sint');
  ok((await pg.locator('#tbl tr.row[data-id=st3]').count()) === 0 && (await pg.locator('#tbl tr.row[data-id=st1]').count()) === 1, '«Ver solo estos» filtra la lista');
  await pg.click('#lvBar [data-st=cola]'); await pg.waitForFunction(() => S.cq && S.cq.ids.includes('st1') && S.cq.ids.includes('st2'), null, { timeout: 8000 });
  ok(await pg.evaluate(() => S.cq.custom && S.cq.ids.indexOf('st2') < S.cq.ids.indexOf('st1') && /Sin tocar 3\+ días/.test(S.cq.label) && !S.cq.ids.includes('st3')), 'agregar a la cola en orden de prioridad (Por agendar antes que Intentando contacto): ' + await pg.evaluate(() => S.cq.label));
  await pg.evaluate(() => { aplicarVista({}); S.sel = { st3: 1 }; render(); }); await pg.waitForSelector('#bulk.on');
  await pg.click('#bulkCola'); await pg.waitForFunction(() => S.cq.ids.includes('st3'));
  ok(await pg.evaluate(() => /\+ Selección \(1\)/.test(S.cq.label) && !Object.keys(S.sel).length), 'seleccionados → «Agregar a la cola» los suma a la cola en curso');
  await pg.evaluate(() => { S.cq = null; render(); });
  await pg.click('#lvBar [data-st=ya]'); await pg.waitForSelector('#dTask:not(.hide)', { timeout: 8000 });
  ok(/TAREA 1 DE/.test(await pg.innerText('#dTask')) && (await pg.innerText('#dName')) === 'Prueba Frio Dos', '«Trabajarlos ahora» abre la cola en el lead de mayor prioridad');
  if (SH) { await pg.click('#cqExit'); await pg.click('nav [data-v=list]'); await pg.waitForSelector('#lvBar .st-al'); await shot('pc-sin-tocar'); }
  await pg.evaluate(() => { $('drawer').classList.remove('open'); S.cur = null; S.cq = null; lsSet('cc_queue', ''); S.leads = S.leads.filter((l) => !/^st\d/.test(l.id)); render(); });
  await pg.click('nav [data-v=list]'); await pg.click('#vmode [data-lm=pipe]'); await pg.waitForSelector('.col');
  ok(await pg.isHidden('#tbl') && await pg.isVisible('#kanban'), 'Leads: el modo Pipeline de trabajo oculta la tabla');
  // edición masiva desde el pipeline
  const kids = await pg.$$eval('.k', (els) => els.slice(0, 2).map((e) => e.dataset.id));
  ok(kids.length === 2, 'hay tarjetas para seleccionar');
  for (const id of kids) await pg.locator('.k[data-id="' + id + '"] .kcb').check();
  await pg.waitForSelector('#bulk.on');
  ok((await pg.innerText('#bulkN')) === '2', 'seleccionar tarjetas del pipeline activa la barra masiva');
  await shot('pc-pipeline'); await pg.click('#bulkEdit'); await pg.waitForSelector('#beModal:not(.hide)'); await shot('pc-masiva');
  const campos = await pg.$$eval('#beGrid select', (e) => e.map((x) => x.dataset.k));
  ok(['etapa', 'propietario', 'prioridad', 'canal', 'formulario', 'asistencia', 'cierre', 'reactivado'].every((k) => campos.includes(k)), 'edición masiva ofrece todos los campos de selección');
  await pg.selectOption('#beGrid [data-k=prioridad]', { index: 1 }); await pg.selectOption('#beGrid [data-k=asistencia]', { index: 1 });
  const pv = await pg.$eval('#beGrid [data-k=prioridad]', (e) => e.value), av = await pg.$eval('#beGrid [data-k=asistencia]', (e) => e.value);
  await pg.click('#beOk'); await pg.waitForSelector('#beModal.hide', { state: 'attached' });
  const post = await pg.evaluate((ids) => ids.map((i) => { const l = byId(i); return [l.prioridad, l.asistencia]; }), kids);
  ok(post.every((x) => x[0] === pv && x[1] === av), 'edición masiva aplica varios campos a los seleccionados');
  await pg.evaluate(() => { document.getElementById('bulkClear').click(); });
  await pg.click('#vmode [data-lm=tabla]'); await pg.waitForSelector('tr.row');
  ok(await pg.isVisible('#tbl') && await pg.isHidden('#kanban'), 'Leads: volver a modo Tabla');
  // pegar datos masivos y eliminar
  await pg.click('nav [data-v=list]'); await pg.waitForSelector('tr.row');
  const nAntes = await pg.locator('tr.row').count();
  await pg.click('#mmBtn').then(() => pg.click('#pasteBtn')); await pg.waitForSelector('#pasteModal:not(.hide)');
  await pg.fill('#pasteData', 'Fecha de creación\tNombre\tCorreo electrónico\tOrigen\tFormulario\tCanal\tEtapa\tPropietario\tEtiquetas\tTeléfono\n' +
    '12/14/2026 7:54am\tPegado Uno\tp1@x.com\tPagada\tFormulario Octubre IBP opt\tCorreo electrónico\tRegistrado\tUnassigned\t\t17874750001\n' +
    '12/13/2026 5:32am\tPegado Dos\t\tPagada\t\tMessenger\tRegistrado\tUnassigned\tIntake,messenger_ads\t\n');
  await pg.click('#pasteOk'); await pg.waitForSelector('#pasteModal.hide', { state: 'attached', timeout: 8000 });
  await pg.waitForFunction((n) => document.querySelectorAll('tr.row').length === n + 2, nAntes, { timeout: 8000 });
  ok(true, 'pegar datos agrega 2 leads');
  ok((await pg.locator('tr.row', { hasText: 'Pegado Uno' }).innerText()).includes('14 dic · 7:54 am'), 'la fecha de creación queda en su casilla');
  await pg.locator('tr.row', { hasText: 'Pegado Uno' }).locator('.cb').check(); await pg.locator('tr.row', { hasText: 'Pegado Dos' }).locator('.cb').check();
  await pg.click('#bulkDel'); await pg.waitForFunction((n) => document.querySelectorAll('tr.row').length === n, nAntes, { timeout: 8000 });
  ok(true, 'eliminar en lote');
  await pg.locator('tr.row').first().click(); await pg.waitForSelector('#delBtn');
  await pg.click('#delBtn'); await pg.waitForFunction((n) => document.querySelectorAll('tr.row').length === n - 1, nAntes, { timeout: 8000 });
  ok(true, 'eliminar desde el panel del lead');
  // ---- contacto en un toque, velocidad, alertas, agenda, campañas, duplicados y cambios en vivo ----
  await pg.evaluate(async () => { const n = await api.createLead({ nombre: 'Rápido Hoy', telefono: '+1787444' }); n._t = Date.now(); S.leads.unshift(n); });
  await pg.click('nav [data-v=cola]'); await pg.waitForSelector('#colaBody .qr .qb', { timeout: 8000 });
  ok(await pg.locator('#colaBody .qr', { hasText: 'Rápido Hoy' }).locator('.urg').count() === 1, 'cola: el lead que entró hoy sin contacto muestra cuánto lleva esperando');
  ok(await pg.evaluate(() => !!document.querySelector('#colaBody .cq-sec .qr .urg') && document.querySelector('#colaBody .cq-sec .qr').contains(document.querySelector('#colaBody .cq-sec .qr .urg'))), 'cola: los recién entrados sin contacto van primero');
  if (SH) { await shot('pc-cola-toque'); await pg.setViewportSize({ width: 390, height: 844 }); await pg.waitForTimeout(300); await shot('movil-cola-toque'); await pg.setViewportSize({ width: 1400, height: 900 }); await pg.waitForTimeout(200); }
  const qid = await pg.evaluate(() => { const b = document.querySelector('#colaBody .qr .qb[data-qa=Llamada]'); b.addEventListener('click', (e) => e.preventDefault()); b.click(); return b.closest('.qr').dataset.id; });
  await pg.waitForSelector('.qres [data-qres]');
  const h0 = await pg.evaluate((id) => byId(id).historial, qid);
  await pg.locator('.qres [data-qres]').first().click();
  await pg.waitForFunction((a) => byId(a[0]).historial !== a[1], [qid, h0], { timeout: 8000 });
  ok(/Llamada/.test(await pg.evaluate((id) => byId(id).historial.split('\n')[0], qid)), 'cola: llamar en un toque y anotar cómo salió registra el intento');
  ok(await pg.evaluate((id) => byId(id).etapa, qid) === 'Contactado', 'estatus automático: «Contestó» pasa el lead de Nuevo a Contactado');
  ok((await pg.evaluate(() => S.stages)).slice(0, 3).join('|') === 'Nuevo|Intentando contacto|Contactado', 'los estatus nuevos están en el orden del embudo');
  await pg.click('nav [data-v=home]'); await pg.waitForSelector('#homeBody .al, #homeBody .al-ok', { timeout: 8000 });
  await pg.evaluate(() => { localStorage.removeItem('bkp_last'); }); await pg.click('nav [data-v=list]'); await pg.click('nav [data-v=home]');
  await pg.waitForSelector('.al-i[data-al=bk]', { timeout: 8000 }); ok(true, 'Inicio: alerta de respaldo pendiente');
  { const r = await pg.evaluate(() => { const h = (n) => agMas(today(), n), l = { id: 'al2', nombre: 'Prueba Tarea', etapa: 'Contactado', propietario: 'Mike', proximo: h(5), ultimoContacto: h(-6), tareas: [{ id: 't', tipo: 'Llamada', fecha: h(-1), hora: '', nota: '', hecha: false, por: 'x' }], historial: '', fecha: '', _t: Date.now() };
      const ab = S.alAb, A = S.alertas, d = document.createElement('div'), q = document.createElement('div'); S.leads.push(l); S.alAb = 've'; d.innerHTML = alertas([{ id: 'al2' }]); q.innerHTML = qrRow({ id: 'al2', nombre: l.nombre, etapa: l.etapa, grupo: 'pendiente', vencido: true, vence: vencidoDe(l), tarde: 1, atraso: 4, proximo: l.proximo }, ''); S.leads.pop(); S.alAb = ab; S.alertas = A;
      return [d.querySelector('.al-l').textContent, q.textContent]; });
    ok(/1 lead con seguimiento vencido/.test(r[0]) && /· tarea ayer/.test(r[0]) && !/seguimiento \d/.test(r[0]) && /Tarea: Ayer/.test(r[1]) && /Atrasado 1 día/.test(r[1]) && !/Seguimiento:/.test(r[1]), 'Inicio y cola: lo vencido muestra qué se pasó y su fecha'); }
  { await pg.evaluate(() => { const h = (n) => agMas(today(), n); S.leads.push({ id: 'al1', nombre: 'Prueba Alerta', etapa: 'Contactado', ultimoContacto: h(-6), ultRespuesta: h(-6), cargado: h(-9), fecha: '12/01/2026 9:00am', _t: Date.now() - 9 * 864e5, propietario: 'Mike', historial: '', intentos: 1 }); renderHome(); }); await pg.waitForSelector('.al-f [data-alv=st]');
    const una = await pg.evaluate(() => { const b = [...document.querySelectorAll('.al-f .al-i')], h = document.querySelector('.al').getBoundingClientRect().height; return { n: b.length, alto: Math.round(h), orden: b.map((x) => 'rab'.indexOf(x.className.replace(/al-i|on/g, '').trim())) }; });
    ok(una.n >= 3 && una.alto < 110 && una.orden.join() === una.orden.slice().sort().join(), 'Inicio: las alertas van en una sola franja, lo urgente primero ' + JSON.stringify(una));
    await pg.click('.al-f [data-alv=st]'); ok(/más de 3 días sin tocar/.test(await pg.innerText('.al-l .al-h')) && /Prueba Alerta/.test(await pg.innerText('.al-l')), 'Inicio: tocar una alerta abre su lista debajo');
    await pg.evaluate(() => renderHome()); await pg.waitForTimeout(300); ok(await pg.isVisible('.al-l'), 'Inicio: la lista sigue abierta cuando la pantalla se actualiza');
    await pg.click('.al-l [data-alv=st]'); ok((await pg.locator('.al-l').count()) === 0, 'Inicio: la lista se cierra'); await pg.evaluate(() => { S.leads = S.leads.filter((l) => l.id !== 'al1'); renderHome(); }); await pg.waitForTimeout(300); }
  if (SH) { await shot('pc-alertas'); await pg.setViewportSize({ width: 390, height: 844 }); await pg.waitForTimeout(300); await shot('movil-alertas'); await pg.setViewportSize({ width: 1400, height: 900 }); await pg.waitForTimeout(200); }
  const [dl2] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-albk]')]);
  ok(/Respaldo leads/.test(dl2.suggestedFilename()) && await pg.locator('.al-i[data-al=bk]').count() === 0, 'Inicio: descargar el respaldo desde la alerta la quita');
  // respaldo automático: una vez al día, sin pedir nada; mientras funcione, no se pide descargar el archivo
  { const uno = (a) => pedidos.filter((x) => x.action === a).length, auto = () => pg.evaluate(() => { S.sinResp = false; localStorage.removeItem('bkp_auto'); respaldoAuto(); });
    await pg.evaluate(() => { localStorage.removeItem('bkp_last'); renderHome(); }); await pg.waitForSelector('.al-i[data-al=bk]', { timeout: 8000 }); ok(await pg.locator('#bkpAuto.hide').count() === 1, 'respaldo automático: sin uno hecho, no hay enlace');
    hoja.respaldoEstado = () => { throw new Error('Acción no permitida'); }; pedidos.length = 0; await auto(); await pg.waitForFunction(() => S.sinResp, null, { timeout: 8000 }); await pg.evaluate(() => respaldoAuto()); await pg.waitForTimeout(150);
    ok(uno('respaldoEstado') === 1 && uno('respaldo') === 0 && await pg.isVisible('.al-i[data-al=bk]'), 'respaldo automático: con el Apps Script sin actualizar no insiste y se sigue pidiendo descargarlo');
    let hecho = null; hoja.respaldoEstado = () => hecho || { hoy: 'H' }; hoja.respaldo = () => (hecho = { hoy: 'H', dia: 'H', url: 'https://docs.google.com/spreadsheets/d/x/edit' }); pedidos.length = 0; await auto(); await pg.waitForSelector('#bkpAuto:not(.hide)', { state: 'attached', timeout: 8000 });
    const f = pedidos.find((x) => x.action === 'respaldo').filas; ok(f.length === (await pg.evaluate(() => S.leads.length)) + 1 && f[0][0] === 'Fecha de creación' && f[0].slice(-1)[0] === 'Datos del CRM' && await pg.locator('.al-i[data-al=bk]').count() === 0, 'respaldo automático: manda todos los leads y quita el aviso del Inicio');
    await pg.evaluate(() => respaldoAuto()); await pg.waitForTimeout(150); ok(uno('respaldo') === 1 && uno('respaldoEstado') === 1, 'respaldo automático: una vez al día'); await auto(); await pg.waitForFunction(() => localStorage.getItem('bkp_auto'), null, { timeout: 8000 }); ok(uno('respaldo') === 1, 'respaldo automático: si otro dispositivo ya lo hizo hoy, no se repite');
    await pg.click('#mmBtn'); ok(/Ver respaldo automático · hoy/.test(await pg.innerText('#mmPop')) && /^https:\/\/docs\.google/.test(await pg.getAttribute('#bkpAuto', 'href')), 'menú «Más»: enlace al respaldo automático'); if (SH) await shot('pc-menu-mas'); await pg.click('#vTitle'); }
  // leads de Meta: se conecta la hoja donde Meta los escribe y los nuevos entran solos
  { const URLM = 'https://docs.google.com/spreadsheets/d/hojaDePrueba000000000001/edit', cab = ['id', 'created_time', 'form_name', 'platform', 'full_name', 'phone_number', 'email'], fm = (k, nombre, tel, correo) => ({ k, v: [k, new Date().toISOString(), 'Formulario Enero', 'fb', nombre, 'p:' + tel, correo || ''] });
    const est = (activa, filas) => ({ conectada: true, activa, nombre: 'Leads de Meta (prueba)', url: URLM, desde: '2026-01-01', tablas: filas.length ? [{ cab, filas }] : [] }), cuantos = () => pg.evaluate(() => S.leads.length), txt = () => pg.innerText('#mtModal'), de = (a) => pedidos.filter((x) => x.action === a);
    const cerrar = async () => { await pg.click('[data-mt=cierra]'); ok(await pg.isHidden('#mtModal'), 'Leads de Meta: la ventana se cierra'); }, abrir = async () => { await pg.click('#mmBtn'); await pg.click('#metaBtn'); await pg.waitForSelector('#mtModal:not(.hide)', { timeout: 8000 }); };
    // con el Apps Script sin actualizar: no insiste solo y, si lo abres, dice qué hacer
    hoja.metaLeads = () => { throw new Error('Acción no permitida'); }; await pg.evaluate(() => { S.metaNo = false; return metaTrae(); }); pedidos.length = 0; await pg.evaluate(() => metaTrae()); ok(de('metaLeads').length === 0 && await pg.evaluate(() => S.metaVieja), 'Leads de Meta: con el Apps Script sin actualizar no insiste');
    await abrir(); ok(/editar → nueva versión/.test(await txt()) && await pg.locator('#mtUrl').count() === 0, 'Leads de Meta: explica cómo actualizar el script'); await cerrar();
    // sin conectar: pregunta una vez y no vuelve a preguntar
    hoja.metaLeads = () => ({ conectada: false }); await pg.evaluate(() => { S.metaVieja = false; S.metaNo = false; S.meta = null; return metaTrae(); }); pedidos.length = 0; await pg.evaluate(() => metaTrae()); ok(de('metaLeads').length === 0, 'Leads de Meta: sin conectar no se gastan consultas');
    await abrir(); ok(/CRM Setup/.test(await txt()) && await pg.isVisible('#mtUrl'), 'Leads de Meta: pasos y casilla para el enlace'); if (SH) await shot('pc-meta-conectar');
    await pg.click('[data-mt=con]'); ok(/Pega primero el enlace/.test(await txt()), 'Leads de Meta: sin enlace, lo pide');
    hoja.metaConectar = () => { throw new Error('No puedo abrir la hoja de Meta. Tiene que estar en la cuenta de Google que implementó el Apps Script, o compartida con ella.'); };
    await pg.fill('#mtUrl', URLM); await pg.click('[data-mt=con]'); await pg.waitForSelector('#mtModal .mt-x:has-text("compartida")', { timeout: 8000 }); ok(await pg.inputValue('#mtUrl') === URLM && await pg.isEnabled('[data-mt=con]'), 'Leads de Meta: si no abre dice por qué y el enlace sigue escrito');
    // una hoja que no es de leads no se queda conectada
    hoja.metaConectar = (b) => (b.url ? { conectada: true, activa: false, nombre: 'Otra', url: URLM, tablas: [{ cab: ['Producto', 'Celular vendido'], filas: [{ k: 'z', v: ['a', 'b'] }] }] } : { conectada: false });
    await pg.click('[data-mt=con]'); await pg.waitForSelector('#mtModal .mt-x:has-text("No reconozco")', { timeout: 8000 }); ok(de('metaConectar').slice(-1)[0].url === '' && await pg.isVisible('#mtUrl'), 'Leads de Meta: una hoja que no es de leads no se queda conectada');
    // primera vez: dice cuántos faltan y no entra ninguno hasta que decidas
    const n0 = await cuantos(), viejo = await pg.evaluate(() => { const l = S.leads.find((x) => /\d{10}/.test(String(x.telefono || x.whatsapp).replace(/\D/g, ''))); return l ? l.telefono || l.whatsapp : ''; });
    hoja.metaConectar = (b) => (b.url ? est(false, [fm('l1', 'Meta Uno Prueba', '+17875550601'), fm('l2', 'Meta Dos Prueba', '+17875550602')].concat(viejo ? [fm('l3', 'Ya Estaba', viejo)] : [])) : { conectada: false }); hoja.metaListo = (b) => ({ vistas: b.ks.length, activa: true });
    pedidos.length = 0; await pg.click('[data-mt=con]'); await pg.waitForSelector('[data-mt=todos]', { timeout: 8000 }); ok(/Ya tiene 2 leads que no están en el CRM/.test(await txt()) && (!viejo || /1 que sí está/.test(await txt())) && await cuantos() === n0 && !de('metaListo').length, 'Leads de Meta: al conectar cuenta lo que falta y no agrega nada solo'); if (SH) await shot('pc-meta-primera');
    hoja.metaLeads = () => est(true, []); await pg.click('[data-mt=todos]'); await pg.waitForSelector('[data-mt=ya]', { timeout: 8000 }); await pg.waitForFunction((n) => S.leads.length === n, n0 + 2, { timeout: 8000 });
    ok(de('metaListo').length === 1 && de('metaListo')[0].activar === true && de('metaListo')[0].ks.length === (viejo ? 3 : 2) && await pg.evaluate(() => { const l = S.leads.find((x) => x.nombre === 'Meta Uno Prueba'); return l.etapa === 'Nuevo' && l.formulario === 'Formulario Enero' && l.telefono === '+17875550601'; }), 'Leads de Meta: agrega los que faltan y queda activo');
    // después entran solos: uno nuevo, con su aviso; y se le dice al script cuáles ya se recogieron
    hoja.metaLeads = () => est(true, [fm('l4', 'Meta Cuatro Prueba', '+17875550604')]); pedidos.length = 0; await pg.click('[data-mt=ya]'); await pg.waitForFunction(() => S.leads.some((l) => l.nombre === 'Meta Cuatro Prueba'), null, { timeout: 8000 }); await pg.waitForFunction(() => /entró Meta Cuatro Prueba/.test(document.getElementById('toast').textContent), null, { timeout: 8000 });
    await pg.waitForSelector('[data-mt=ya]:enabled', { timeout: 8000 }); ok(de('metaListo').length === 1 && de('metaListo')[0].ks.join() === 'l4' && /Último que entró así: hoy/.test(await txt()) && await pg.getAttribute('#mtModal a.btn', 'href') === URLM, 'Leads de Meta: los nuevos entran solos y se avisa'); if (SH) await shot('pc-meta-conectado');
    pedidos.length = 0; await pg.evaluate(() => metaTrae()); ok(await cuantos() === n0 + 3, 'Leads de Meta: la misma fila dos veces no repite el lead'); await cerrar();
    pedidos.length = 0; await pg.evaluate(() => { S.meta = null; return load(); }); await pg.waitForFunction(() => S.meta && S.meta.activa, null, { timeout: 8000 }); ok(de('metaLeads').length === 1, 'Leads de Meta: se revisa solo al abrir el CRM'); await pg.waitForFunction(() => !document.querySelector('#loading:not(.hide)'), null, { timeout: 8000 });
    ok(/Leads de Meta: conectado/.test(await pg.textContent('#metaBtn')), 'menú «Más»: dice que está conectado');
    // si la hoja deja de abrir, el Inicio lo avisa y lleva a la ventana
    hoja.metaLeads = () => { throw new Error('No puedo abrir la hoja de Meta. Tiene que estar en la cuenta de Google que implementó el Apps Script, o compartida con ella.'); }; await pg.evaluate(async () => { S.meta = null; await metaTrae(); renderHome(); });
    await pg.waitForSelector('[data-almt]', { timeout: 8000 }); await pg.click('[data-almt]'); await pg.waitForSelector('#mtModal:not(.hide) .mt-x', { timeout: 8000 }); ok(/compartida con ella/.test(await txt()) && await pg.isVisible('[data-mt=quita]'), 'Inicio: avisa si los leads de Meta dejaron de entrar');
    if (SH) { await pg.setViewportSize({ width: 390, height: 844 }); await pg.waitForTimeout(200); await shot('movil-meta-error'); await pg.setViewportSize({ width: 1400, height: 900 }); }
    hoja.metaConectar = () => ({ conectada: false }); await pg.click('[data-mt=quita]'); await pg.waitForSelector('#mtUrl', { timeout: 8000 }); ok(de('metaConectar').slice(-1)[0].url === '' && await cuantos() === n0 + 3, 'Leads de Meta: desconectar no quita los que ya entraron');
    if (SH) { await pg.setViewportSize({ width: 390, height: 844 }); await pg.waitForTimeout(200); await shot('movil-meta-conectar'); await pg.setViewportSize({ width: 1400, height: 900 }); }
    await cerrar(); ['metaLeads', 'metaConectar', 'metaListo'].forEach((k) => delete hoja[k]); await pg.evaluate(async () => { const ids = S.leads.filter((l) => /^meta-/.test(l.id)).map((l) => l.id); await api.deleteLeads(ids); S.leads = S.leads.filter((l) => ids.indexOf(l.id) === -1); S.colaItems = null; renderHome(); }); await pg.waitForTimeout(300); }
  const aid = await pg.evaluate(async () => { const l = S.leads.find((x) => x.etapa !== 'Perdido'); const n = await api.updateLead(l.id, { citaFecha: today() + 'T10:30', asistencia: '' }); replaceLead(n); return l.id; });
  await pg.click('nav [data-v=agenda]'); await pg.waitForSelector('.ag-c[data-id="' + aid + '"]', { timeout: 8000 });
  ok(/10:30 am/.test(await pg.innerText('.ag-c[data-id="' + aid + '"]')) && await pg.locator('.ag-d.hoy .ag-c').count() >= 1, 'Agenda: la cita sale en el día de hoy con su hora');
  await pg.click('.ag-c[data-id="' + aid + '"] [data-asis="SI ✅"]');
  await pg.waitForSelector('.ag-c.as[data-id="' + aid + '"]', { timeout: 8000 });
  ok(await pg.evaluate((id) => /^SI/.test(byId(id).asistencia), aid), 'Agenda: marcar Asistió guarda la asistencia');
  if (SH) { await shot('pc-agenda'); await pg.setViewportSize({ width: 390, height: 844 }); await pg.waitForTimeout(300); await shot('movil-agenda'); await pg.setViewportSize({ width: 1400, height: 900 }); await pg.waitForTimeout(200); }
  // enlace del dealer: si el Apps Script no está actualizado, dice qué hacer; si lo está, da el enlace
  hoja.claveCitas = () => { throw new Error('Acción no permitida'); };
  await pg.click('[data-cit=ver]'); await pg.waitForFunction(() => /editar → nueva versión/.test(document.getElementById('citBox').textContent), null, { timeout: 8000 });
  ok((await pg.locator('#citBox input').count()) === 0, 'Agenda: con el Apps Script sin actualizar, el enlace del dealer explica qué hacer'); await pg.click('[data-cit=ver]'); ok((await pg.locator('#citBox').count()) === 0, 'Agenda: el recuadro del enlace se cierra');
  hoja.claveCitas = (b) => ({ clave: (b.nueva ? 'b' : 'a').repeat(64) }); await pg.click('[data-cit=ver]'); await pg.waitForSelector('#citBox [data-cit=copia]', { timeout: 8000 });
  ok(/\/citas\.html\?k=a{64}$/.test(await pg.inputValue('#citBox input')), 'Agenda: enlace para el dealer');
  if (SH) { await shot('pc-agenda-enlace'); await pg.setViewportSize({ width: 390, height: 844 }); await pg.waitForTimeout(300); await shot('movil-agenda-enlace'); await pg.setViewportSize({ width: 1400, height: 900 }); await pg.waitForTimeout(200); }
  await pg.click('[data-cit=nueva]'); await pg.waitForFunction(() => /k=b{64}$/.test((document.querySelector('#citBox input') || {}).value || ''), null, { timeout: 8000 }); ok(true, 'Agenda: «Cambiar enlace» crea otro');
  // la página del dealer
  { const cit = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SH ? 2 : 1 }); await fijaEnPagina(cit); cit.on('pageerror', (e) => errs.push('citas: ' + e));
    await cit.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ body: '', contentType: 'text/css' })); await cit.route('**/script.google.com/**', responde);
    const k = await pg.evaluate(() => [-3, -1, 0, 1].map((n) => agMas(today(), n))), C = (id, nombre, cita, estado, vehiculo, vendedor) => ({ id, nombre, cita, estado, vehiculo: vehiculo || '', vendedor: vendedor || '' });
    const L = [C('c1', 'Prueba <b>U.', k[0] + 'T11:00', 'si', 'Mirage', 'Tricia'), C('c2', 'Luis E.', k[1] + 'T16:00', ''), C('c3', 'Carmen R.', k[2] + 'T00:30', '', 'Outlander Sport', 'Ricardo'), C('c4', 'Prueba D.', k[2] + 'T15:00', '', 'Eclipse Cross'), C('c5', 'Prueba T.', k[3], '', 'Outlander')];
    hoja.citas = () => { throw new Error('Este enlace ya no funciona. Pide uno nuevo.'); };
    await cit.goto('http://127.0.0.1:3113/citas.html?k=viejo', { waitUntil: 'commit' }); await cit.waitForSelector('#ciRef', { timeout: 8000 }); ok(/ya no funciona/.test(await cit.innerText('#citas')), 'página del dealer: un enlace cambiado lo dice');
    hoja.citas = () => ({ hoy: k[2], citas: L }); pedidos.length = 0; await cit.goto('http://127.0.0.1:3113/citas.html?k=' + 'b'.repeat(64), { waitUntil: 'commit' }); await cit.waitForSelector('.ci-c', { timeout: 8000 });
    ok((await cit.locator('.ci h2').allInnerTexts()).join('|') === 'Citas de hoy 2|Días anteriores, por marcar 1|Próximas 1|Ya marcadas 1' && /3 citas por marcar/.test(await cit.innerText('.ci-t')), 'página del dealer: citas de hoy, anteriores, próximas y ya marcadas');
    ok(/Hoy · 12:30 am/.test(await cit.innerText('[data-id=c3]')) && /Outlander Sport · con Ricardo/.test(await cit.innerText('[data-id=c3]')) && /Ayer · 4:00 pm/.test(await cit.innerText('[data-id=c2]')) && /^Prueba T\.\s+Mañana\s/.test(await cit.innerText('[data-id=c5]')) && (await cit.locator('[data-id=c5] button').count()) === 0, 'página del dealer: día y hora de cada cita; las que vienen no se pueden marcar');
    ok(/Prueba <b>U\./.test(await cit.innerText('[data-id=c1]')) && pedidos.length === 1 && pedidos[0].action === 'citas' && pedidos[0].clave === 'b'.repeat(64) && !pedidos[0].token, 'página del dealer: abrirla solo lee, con la clave y sin sesión');
    if (SH) await cit.screenshot({ path: path.join(SH, 'dealer-citas.png'), fullPage: true });
    ok(await cit.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.ci-b button')].every((b) => b.getBoundingClientRect().height >= 44)), 'página del dealer: cabe en el celular y los botones son grandes');
    hoja.marcarCita = () => { throw new Error('No encuentro esa cita. Actualiza la página.'); }; await cit.click('[data-id=c3] [data-v=si]'); await cit.waitForSelector('[data-id=c3] .ci-x', { timeout: 8000 });
    ok(/No encuentro esa cita/.test(await cit.innerText('[data-id=c3]')) && (await cit.locator('[data-id=c3] [data-v]').count()) === 3, 'página del dealer: si no se guarda lo dice y deja intentarlo otra vez');
    hoja.marcarCita = (b) => { L.find((x) => x.id === b.id).estado = b.valor; return { estado: b.valor }; }; await cit.click('[data-id=c3] [data-v=compro]'); await cit.waitForSelector('[data-id=c3] .ci-e', { timeout: 8000 });
    const p = pedidos[pedidos.length - 1]; ok(p.action === 'marcarCita' && p.id === 'c3' && p.valor === 'compro' && /Asistió y compró/.test(await cit.innerText('[data-id=c3]')) && /2 citas por marcar/.test(await cit.innerText('.ci-t')) && /Ya marcadas 2/.test(await cit.innerText('#citas')), 'página del dealer: marcar «Compró»');
    await cit.click('[data-id=c3] [data-cambia]'); await cit.click('[data-id=c3] [data-v=no]'); await cit.waitForFunction(() => /No asistió/.test((document.querySelector('[data-id=c3] .ci-e') || {}).textContent || ''), null, { timeout: 8000 }); ok(true, 'página del dealer: «Cambiar» corrige lo marcado');
    if (SH) await cit.screenshot({ path: path.join(SH, 'dealer-citas-2.png'), fullPage: true });
    await cit.goto('http://127.0.0.1:3113/citas.html', { waitUntil: 'commit' }); await cit.waitForFunction(() => /Falta la clave/.test(document.getElementById('citas').textContent), null, { timeout: 8000 }); ok(true, 'página del dealer: sin clave no carga nada'); await cit.close(); await pg.bringToFront(); }
  // lo que marcó el dealer llega solo al CRM
  hoja.marcas = () => ({ marcas: { [aid]: { v: 'compro', t: new Date().toISOString() } } }); await pg.evaluate(() => marcasDealer());
  await pg.waitForFunction((id) => /^SI/.test(byId(id).cierre) && /El dealer marcó la cita de .*: asistió y compró/.test(document.getElementById('toast').textContent), aid, { timeout: 8000 });
  ok(await pg.evaluate((id) => /Dealer: Asistió y compró/.test(byId(id).historial) && JSON.parse(localStorage.getItem('sheetDirty') || '[]').includes(id) && nbaDe(byId(id)).t === 'Compró: pasarlo a Ganado' && alertasExtra().some((x) => x.k === 'comp' && x.L[0].id === id), aid), 'CRM: lo que marcó el dealer llega solo, queda en el historial y sugiere pasarlo a Ganado');
  hoja.marcas = () => { throw new Error('Acción no permitida'); }; await pg.evaluate(() => marcasDealer()); await pg.waitForFunction(() => S.sinMarcas, null, { timeout: 8000 }); pedidos.length = 0; await pg.evaluate(() => marcasDealer()); await pg.waitForTimeout(200);
  ok(!pedidos.some((x) => x.action === 'marcas'), 'CRM: con el Apps Script sin actualizar no insiste ni molesta'); await pg.evaluate(async (id) => { replaceLead(await api.updateLead(id, { cierre: '' })); renderAgenda(); }, aid);
  await pg.click('[data-cit=ver]');
  await pg.click('[data-ag="7"]'); ok(await pg.locator('.ag-c[data-id="' + aid + '"]').count() === 0, 'Agenda: pasar a la semana siguiente');
  await pg.click('[data-ag=hoy]'); await pg.waitForSelector('.ag-c[data-id="' + aid + '"]');
  await pg.click('nav [data-v=dash]'); await pg.waitForSelector('#rsBoard .rs-camp', { timeout: 8000 });
  await pg.click('[data-camp=canal]'); await pg.waitForFunction(() => /Canal/.test((document.querySelector('.rs-camp th') || {}).textContent || ''));
  ok(true, 'Resumen: campañas por canal');
  await pg.click('[data-camp=ad]'); await pg.waitForFunction(() => /Anuncio/.test((document.querySelector('.rs-camp th') || {}).textContent || ''));
  if (SH) { await pg.locator('.rs-vel').scrollIntoViewIfNeeded(); await shot('pc-campanas'); }
  // gasto por anuncio y metas: compartidos por el equipo (config/ajustes)
  await pg.evaluate(() => localStorage.setItem('cc_gastos', JSON.stringify({ 777001: 80 })));
  await pg.click('#dashFilters [data-preset=month]'); await pg.waitForSelector('.camp-g', { timeout: 8000 }); await pg.fill('.camp-g', '50'); await pg.dispatchEvent('.camp-g', 'change');
  const aj = () => pg.evaluate(() => JSON.parse(((__fs.data.config || {}).ajustes || { json: '{}' }).json));
  await pg.waitForFunction(() => /Gasto guardado/.test(document.getElementById('toast').textContent), null, { timeout: 8000 });
  ok(Object.values((await aj()).gastos)[0] === 50 && /\$\d+\.\d{2}/.test(await pg.innerText('.rs-camp')), 'Resumen: el gasto por anuncio se guarda para todo el equipo y calcula el costo');
  await pg.click('[data-gshare]'); await pg.waitForFunction(() => !document.querySelector('[data-gshare]') && localStorage.getItem('cc_gastos') === '{}', null, { timeout: 8000 });
  ok((await aj()).gastos[777001] === 80 && Object.keys((await aj()).gastos).length === 2, 'Resumen: lo que solo estaba en este dispositivo se comparte sin borrar lo demás');
  await pg.click('nav [data-v=home]'); await pg.waitForSelector('[data-metall]'); pg.__resp = '45'; await pg.click('[data-metall]');
  await pg.waitForFunction(() => /\/ 45/.test(document.getElementById('homeBody').innerText), null, { timeout: 8000 });
  ok((await aj()).metas.llam === 45 && Object.keys((await aj()).gastos).length === 2, 'Inicio: la meta de llamadas se cambia ahí mismo y queda para todo el equipo'); await pg.evaluate(() => setMeta('llam', 30));
  // perfil de compra y motivo de pérdida
  const pf = await pg.evaluate(async () => { const out = []; for (const [nombre, etapa] of [['Perfil Prueba', 'Contactado'], ['Lote Prueba A', 'Nuevo'], ['Lote Prueba B', 'Nuevo']]) { let l = await api.createLead({ nombre, whatsapp: '+1787555' + (1000 + out.length) }); l = await api.updateLead(l.id, { etapa, ...(out.length ? {} : { etiquetas: 'VIP,ad_id.99887766' }) }); l._t = Date.now(); l.intentos = 0; S.leads.unshift(l); out.push(l.id); } openLead(out[0]); return out; });
  await pg.waitForSelector('#pfSec details[open] .pills[data-for=e_pfCuando]');
  ok(/Falta saber: cuándo compra, forma de pago, crédito/.test(await pg.innerText('.nba')) && /0 de 6/.test(await pg.innerText('#pfSec')), 'Ficha: en Contactado dice qué falta saber del comprador');
  ok(await pg.isVisible('.raw summary') && !(await pg.isVisible('.raw .chip')) && /VIP/.test(await pg.innerText('#dBody')), 'Ficha: los códigos de Meta quedan plegados y las etiquetas a la vista');
  if (SH) { await pg.waitForTimeout(400); await shot('pc-ficha-perfil'); await pg.setViewportSize({ width: 420, height: 900 }); await pg.evaluate(() => document.getElementById('pfSec').scrollIntoView()); await shot('movil-perfil'); await pg.setViewportSize({ width: 1400, height: 900 }); }
  await pg.click('.pills[data-for=e_pfCuando] .pill >> text=Este mes'); await pg.click('.pills[data-for=e_pfPago] .pill >> text=Financiado'); await pg.fill('#e_pfPronto', '$2,000'); await pg.fill('#e_proxAccion', 'llamar el jueves'); await pg.click('#perfBtn');
  await pg.waitForFunction((id) => __fs.data.leads[id].pfCuando === 'Este mes', pf[0], { timeout: 8000 }); await pg.waitForFunction(() => /3 de 6/.test((document.getElementById('pfSec') || {}).innerText || ''));
  const pl = await pg.evaluate((id) => __fs.data.leads[id], pf[0]);
  ok(pl.pfPago === 'Financiado' && pl.pfPronto === '$2,000' && !pl.pfCredito && pl.proxAccion === 'llamar el jueves' && /\+12 Compra este mes/.test(await pg.innerText('.sc-row')) && /\+5 Tiene pronto/.test(await pg.innerText('.sc-row')), 'Ficha: el perfil se guarda (sin perder lo demás) y suma a la puntuación');
  ok(await pg.evaluate(() => { const v = (x) => leadScore(Object.assign({ id: 'q' + Math.random(), etapa: 'Contactado', historial: '' }, x)).v, b = v({}); return v({ pfTrade: 'Nova 1998' }) === b + 3 && v({ pfTrade: 'No tiene' }) === b && v({ pfPronto: '$0' }) === b && v({ pfPronto: '0 ' }) === b && v({ pfPronto: '500' }) === b + 5 && v({ pfCuando: 'Solo mirando' }) === b - 10; }), 'puntuación: «No tiene» y «$0» no suman');
  await pg.click('[data-ag="Perdido"]'); await pg.waitForSelector('#mpModal:not(.hide)'); ok(await pg.isDisabled('#mpOk') && (await pg.locator('#mpOps .pill').count()) === 6, 'Motivo de pérdida: lista fija de 6 opciones'); await shot('pc-motivo');
  await pg.keyboard.press('Escape'); await pg.waitForSelector('#mpModal.hide', { state: 'attached' }); ok(await pg.evaluate((id) => byId(id).etapa === 'Contactado' && __fs.data.leads[id].etapa === 'Contactado' && document.getElementById('drawer').classList.contains('open'), pf[0]), 'Motivo de pérdida: cancelar deja el lead como estaba y la ficha abierta');
  await pg.click('[data-ag="Perdido"]'); await pg.click('#mpOps [data-mp="Crédito no aprobado"]'); await pg.fill('#mpDet', 'dos bancos'); await pg.click('#mpOk');
  await pg.waitForFunction((id) => __fs.data.leads[id].etapa === 'Perdido', pf[0], { timeout: 8000 }); ok(/: Motivo de pérdida: Crédito no aprobado \(dos bancos\)/.test(await pg.evaluate((id) => __fs.data.leads[id].historial, pf[0])), 'Motivo de pérdida: queda en el historial con su detalle');
  await pg.click('#dClose'); await pg.click('nav [data-v=list]'); await pg.click('#vmode [data-lm=tabla]'); await pg.evaluate(() => aplicarVista({})); await pg.waitForSelector('tr.row');
  await pg.evaluate((ids) => { S.sel = {}; ids.forEach((i) => { S.sel[i] = 1; }); updBulk(); }, pf.slice(1)); await pg.selectOption('#bulkStage', 'Perdido'); await pg.click('#bulkApply');
  await pg.waitForSelector('#mpModal:not(.hide)'); await pg.click('#mpOps [data-mp="Precio o mensualidad"]'); await pg.click('#mpOk'); await pg.waitForFunction((ids) => ids.every((i) => __fs.data.leads[i].etapa === 'Perdido'), pf.slice(1), { timeout: 8000 });
  ok(await pg.evaluate((ids) => ids.every((i) => /: Motivo de pérdida: Precio o mensualidad$/.test(__fs.data.leads[i].historial) && /Precio o mensualidad/.test(byId(i).historial)), pf.slice(1)), 'Motivo de pérdida: también se anota al mover varios a la vez');
  { const g = await pg.evaluate(() => { const d = document.createElement('div'); d.innerHTML = perdidasHtml(S.leads); return [...d.querySelectorAll('.fn-r')].map((e) => e.textContent); }); ok(g.includes('Precio o mensualidad2') && g.includes('Crédito no aprobado1'), 'Resumen: los motivos se agrupan aunque lleven detalle: ' + g.join(' / ')); }
  // por pasar a Reactivación: la misma regla que el paso automático
  await pg.evaluate(() => { const h = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); }, b = { etapa: 'Nuevo', fecha: '12/01/2026 9:00am', _t: Date.now(), historial: '', propietario: 'Mike', tareas: [], intentos: 0 }; S.leads.push(Object.assign({ id: 'pp1', nombre: 'Por Pasar', cargado: h(7) }, b), Object.assign({ id: 'pp2', nombre: 'Con Seguimiento', cargado: h(7), proximo: h(-2) }, b)); });
  await pg.click('nav [data-v=react]'); await pg.waitForSelector('#rfPasan'); await pg.click('#rfPasan'); await pg.waitForFunction(() => S.view === 'list' && S.fl.smart === 'pasan');
  { const tx = await pg.innerText('#tbl'); ok(/Por Pasar/.test(tx) && !/Con Seguimiento/.test(tx), 'Reactivación: «por pasar» abre la lista y respeta lo que tiene seguimiento'); }
  await pg.evaluate(async (ids) => { await api.deleteLeads(ids); S.leads = S.leads.filter((l) => ids.indexOf(l.id) < 0 && !/^pp\d$/.test(l.id)); aplicarVista({}); }, pf);
  // la cola no pide de más: con cita por delante no sale, y lo completado o contactado desaparece de «Por contactar hoy»
  { const cl = await pg.evaluate(async () => {
      const d = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return ymd(x); }, mk = (nombre, tel) => api.createLead({ nombre, whatsapp: tel });
      const a = await mk('Cola Con Cita', '+17875550301'), b = await mk('Cola Completar', '+17875550302'), c = await mk('Cola Llamado', '+17875550303'), e = await mk('Cola En Fila', '+17875550304');
      S.leads.push(await api.updateLead(a.id, { etapa: 'Por agendar', citaFecha: d(5) + 'T10:00' }), b, c, e);
      S.cq = null; S.colaTipo = ''; S.colaSin = false; return [a.id, b.id, c.id, e.id]; });
    const sec = (id) => pg.evaluate((id) => { const q = document.querySelector('#colaBody .qr[data-id="' + id + '"]'); return q ? q.closest('.cq-sec').querySelector('.qh').textContent : ''; }, id);
    const pinta = async () => { await pg.evaluate(() => renderCola()); await pg.waitForSelector('#colaBody .qr'); };
    await pg.click('nav [data-v=cola]'); await pinta();
    ok(/^(Sin tarea|Listos por) hoy/.test(await sec(cl[0])) && /^Por contactar hoy/.test(await sec(cl[1])), 'Cola: el que tiene una cita más adelante no sale por contactar');
    ok(/Tiene cita el/.test(await pg.innerText('.qr[data-id="' + cl[0] + '"]')), 'Cola: dice que ya tiene cita');
    const n0 = await pg.evaluate(() => cqPendientes().length);
    await pg.click('.qr[data-id="' + cl[1] + '"] [data-qlisto]'); await pg.waitForFunction((n) => cqPendientes().length === n, n0 - 1);
    await pg.waitForFunction((id) => { const q = document.querySelector('#colaBody .qr[data-id="' + id + '"]'); return q && /^Listos por hoy/.test(q.closest('.cq-sec').querySelector('.qh').textContent); }, cl[1]);
    ok(await pg.evaluate((id) => byId(id).intentos === 0 && byId(id).colaHecha === today(), cl[1]), 'Cola: completar desde la lista lo saca de hoy sin contar un intento');
    await pg.evaluate((id) => openLead(id), cl[2]); await pg.waitForSelector('#att'); await pg.click('[data-att=Llamada]'); await pg.click('[data-res="Buzón de voz"]'); await pg.waitForFunction(() => /1 intento/.test(document.querySelector('#att .att-n').textContent));
    ok(!/Hoy toca:/.test(await pg.innerText('#att')), 'Ficha: después de llamar ya no dice «Hoy toca»'); await pg.click('#dClose'); await pinta();
    ok(/falta un paso/.test(await sec(cl[2])) && await pg.evaluate((id) => cqPendientes().indexOf(id) < 0, cl[2]), 'Cola: el que ya se llamó hoy pasa a su propia sección y no vuelve a la fila');
    await shot('pc-cola-secciones');
    // cola en curso: «Completar y siguiente» queda guardado en el lead
    await pg.evaluate((id) => { S.cq = { ids: [id], i: 0, done: {} }; cqOpen(); }, cl[3]); await pg.waitForSelector('#dTask:not(.hide)');
    ok(/Completar y siguiente/.test(await pg.innerText('#cqNext')), 'Cola: botón completar y siguiente'); await pg.click('#cqNext'); await pg.waitForFunction(() => !S.cq); await pinta();
    ok(/^Listos por hoy/.test(await sec(cl[3])), 'Cola: «Completar y siguiente» lo deja completado aunque la cola termine');
    // crear cola con filtros: por defecto deja fuera los ocupados
    ok(await pg.evaluate((ids) => { const f = Object.assign({}, S.cc); S.cc.mes = S.cc.tipo = S.cc.etapa = S.cc.owner = ''; S.cc.ges = 'libre'; const a = ccLeads().map((l) => l.id); S.cc.ges = ''; const b = ccLeads().map((l) => l.id); Object.assign(S.cc, f); return ids.every((x) => a.indexOf(x) < 0 && b.indexOf(x) >= 0); }, cl), 'Crear cola: «Por contactar» deja fuera citas futuras y trabajados hoy; «Todos» los incluye');
    ok(await pg.evaluate((id) => { const l = Object.assign({}, byId(id), { cargado: '2026-01-01', ultimoContacto: '2026-01-02', ultIntento: '', colaHecha: '' }), n = nbaDe(l); return !sinTocar(l) && sinTocar(Object.assign({}, l, { citaFecha: '' })) && /^Tiene cita el/.test(n.t); }, cl[0]), 'Con cita por delante no sale como «sin tocar» y la ficha lo explica');
    await pg.evaluate(async (ids) => { await api.deleteLeads(ids); S.leads = S.leads.filter((l) => ids.indexOf(l.id) < 0); S.cq = null; }, cl); }
  // formulario de Meta: «¿cuándo compra?» pasa al perfil solo si se entiende
  ok(await pg.evaluate(() => [cuandoDe('Este mes'), cuandoDe('En 1 a 3 meses'), cuandoDe('Más de 3 meses'), cuandoDe('Solo estoy mirando'), cuandoDe('El próximo año'), cuandoDe('Lo más temprano posible'), cuandoDe('depende')].join('|')) === 'Este mes|1 a 3 meses|Más adelante|Solo mirando|Más adelante|Este mes|', 'Lead nuevo: entiende cuándo piensa comprar');
  // inventario del website: Guía → Inventario y vehículo de interés
  { const U = (v, m, y, p, n, x) => Object.assign({ v, mk: 'Mitsubishi', m, y, p, n, mi: n ? null : 21000, c: 'Rojo', u: 'https://www.beboymike.com/inventario/' + v }, x);
    let modo = 'ok', pedidos = 0; const inv = { ok: true, leido: new Date().toISOString(), unidades: [U('VINPRUEBA0000001', 'Outlander', 2027, 42000, true), U('VINPRUEBA0000002', 'Outlander', 2027, 43500, true), U('VINPRUEBA0000003', 'Outlander Sport', 2027, 28000, true), U('VINPRUEBA0000004', 'Outlander', 2022, 21000, false), U('VINPRUEBA0000005', 'Corolla Cross', 2023, 0, false, { mk: 'Toyota' }), U('VINPRUEBA0000006', 'Eclipse Cross', 2026, 33000, true), U('VINPRUEBA0000007', 'Outlander Plug-In Hybrid', 2026, 58000, true)] };
    await pg.route('**/api/inventario*', (r) => { pedidos++; return modo === 'ok' ? r.fulfill({ json: inv }) : r.fulfill({ status: 502, json: { ok: false, error: 'el website no respondió' } }); });
    await pg.click('nav [data-v=guia]'); await pg.click('[data-kb=inv]'); await pg.waitForSelector('.inv-t', { timeout: 8000 });
    const tx = await pg.innerText('#kbBody'); ok(/Todos \(7\)/.test(tx) && /Nuevos \(5\)/.test(tx) && /Usados \(2\)/.test(tx) && /\$42,000 a \$43,500/.test(tx) && /Toyota Corolla Cross/.test(tx) && /Sin precio/.test(tx) && /Leído del website: Hoy/.test(tx), 'Inventario: agrupa por modelo y año, con precio y unidades');
    await pg.click('[data-invf=usados]'); ok((await pg.locator('.inv-t tbody tr').count()) === 2, 'Inventario: filtro de usados'); await pg.click('[data-invf=todos]');
    ok(await pg.isHidden('#kbN') && /VIN/.test(await pg.getAttribute('#kbQ', 'placeholder')), 'Inventario: solo queda el buscador que hace falta'); await pg.fill('#kbQ', 'prueba0000003'); ok((await pg.locator('.inv-t tbody tr').count()) === 1 && /Outlander Sport/.test(await pg.innerText('.inv-t tbody')), 'Inventario: buscar por VIN'); await pg.fill('#kbQ', ''); await shot('pc-inventario');
    ok(await pg.evaluate(() => { const n = (t) => { const r = Inv.buscar(t); return r.u.length + ':' + (r.anio || ''); }; return [n('Outlander 2027'), n('una outlander sport'), n('Outlander 2025'), n('Toyota Corolla Cross 2023'), n('Hilux'), n(''), n('eclipse 2026'), n('Outlander PHEV'), n('outlander plug-in hybrid 2026')].join(' '); }) === '2: 1: 3:2025 1: 0: 0: 1: 1: 1:', 'Inventario: reconoce lo que pide el cliente, y avisa si no hay de ese año');
    await pg.evaluate(() => openLead(S.leads.find((l) => l.nombre === 'Luis Gómez').id)); await pg.waitForSelector('#e_vehiculo[list=invDl]'); await pg.fill('#e_vehiculo', 'Outlander 2027');
    ok(/2 en inventario \(2027\)/.test(await pg.innerText('.inv-h')) && (await pg.locator('#invDl option').count()) === 6, 'Ficha: el vehículo de interés se escoge del inventario y dice cuántos hay');
    await pg.evaluate(() => document.querySelector('.inv-h').scrollIntoView({ block: 'center' })); await shot('pc-ficha-inventario');
    await pg.click('[data-invver]'); await pg.waitForFunction(() => S.view === 'autos' && document.getElementById('auQ').value === 'Outlander'); ok((await pg.locator('.au').count()) === 4, 'Ficha: «en inventario» abre las tarjetas ya filtradas');
    { const px = await pg.evaluate(() => { const c = document.createElement('canvas'); c.width = 60; c.height = 40; c.getContext('2d').fillRect(0, 0, 60, 40); return c.toDataURL('image/jpeg').split(',')[1]; }), A = 'https://assets.dealerappcenter.com/x/';
      const foto = (r) => r.fulfill({ body: Buffer.from(px, 'base64'), contentType: 'image/jpeg', headers: { 'access-control-allow-origin': '*' } }); await pg.route('https://assets.dealerappcenter.com/**', foto); await pg.route('https://www.beboymike.com/_next/image*', (r) => (/2\.jpg/.test(r.request().url()) ? r.fulfill({ status: 500, body: '' }) : foto(r))); await pg.route('**/api/foto*', foto); await pg.context().grantPermissions(['clipboard-read', 'clipboard-write']);
      await pg.evaluate((a) => { const u = Inv.datos().u; Object.assign(u[0], { t: 'SE FWD', mo: '1.5L Turbo', c: 'Gris' }); Object.assign(u[1], { t: 'SE FWD', co: 'Gasolina', mc: 26, mh: 31, f: [a + '1.jpg', a + '2.jpg'] }); Object.assign(u[3], { t: 'SEL', f: ['http://media.chromedata.com/autoBuilderData/stockPhotos/1.jpg'] }); render(); }, A);
      const nueva = pg.locator('.au', { hasText: 'Mitsubishi Outlander SE FWD 2027' }), usada = pg.locator('.au', { hasText: 'Mitsubishi Outlander SEL 2022' });
      ok(await pg.locator('.au').count() === 4 && /2 unidades/.test(await nueva.innerText()) && /21,000 millas/.test(await usada.innerText()) && /Foto de catálogo/.test(await usada.innerText()) && !/\$|42,000|43,500/.test(await pg.innerText('#v-autos')), 'Inventario: los nuevos iguales van juntos, el usado con sus millas, y ningún precio a la vista');
      await nueva.locator('[data-auf="1"]').click(); ok(/2 de 2/.test(await nueva.innerText()) && await pg.waitForFunction(() => [...document.querySelectorAll('.au img')].some((i) => /^https:\/\/assets\.dealerappcenter\.com.*2\.jpg$/.test(i.src) && i.naturalWidth)), 'Inventario: se pasan las fotos, y si falla la pequeña sale la original');
      ok(/_next\/image\?url=.*1\.jpg&w=640/.test(await pg.evaluate(() => { document.querySelector('.au [data-auf="-1"]').click(); return document.querySelector('.au img').src; })) && /\d+ vehículos en 4 tarjetas/.test(await pg.innerText('#auI')), 'Inventario: fotos livianas en las tarjetas y el total a la vista');
      const lee = () => pg.evaluate(() => navigator.clipboard.readText());
      await nueva.locator('[data-auc=msg]').click(); const mN = await lee(); await usada.locator('[data-auc=msg]').click(); const mU = await lee();
      ok(mN === '🚗 *Mitsubishi Outlander SE FWD 2027*\n\n• Condición: Nuevo\n• Motor: 1.5L Turbo\n• Combustible: Gasolina\n• Consumo: 26 MPG ciudad / 31 MPG autopista\n• Colores: Gris, Rojo\n\n¿Te gustaría verlo en persona? Estamos en Toa Baja. ¿Qué día te queda mejor?' && /• Condición: Usado\n• Millaje: 21,000 millas/.test(mU) && !/\$|VIN|http|precio/i.test(mN + mU), 'Inventario: el mensaje sale listo para pegar, sin precio, VIN ni enlace');
      await nueva.locator('[data-auc=foto]').click(); await pg.waitForFunction(() => /Foto copiada/.test(document.getElementById('toast').textContent)); ok(await pg.evaluate(async () => (await navigator.clipboard.read())[0].types.includes('image/png')), 'Inventario: la foto se copia para pegarla en el chat');
      await pg.click('[data-aun=usados]'); ok(await pg.locator('.au').count() === 1, 'Inventario: filtro de usados'); await pg.selectOption('#auMk', 'Toyota'); await pg.fill('#auQ', ''); ok(await pg.locator('.au').count() === 1 && /Corolla Cross/.test(await pg.innerText('.au')), 'Inventario: filtro por marca'); await shot('pc-autos'); }
    await pg.click('nav [data-v=guia]'); await pg.click('[data-kb=inv]'); await pg.fill('#kbQ', 'Outlander');
    ok(pedidos === 1, 'Inventario: se pide una sola vez al website');
    ok(await pg.evaluate(() => { const h = Date.UTC(2026, 11, 24, 12), d = (u) => ({ leido: new Date(u).toISOString(), t: u }); return Inv.alDia(d(Date.UTC(2026, 11, 24, 8, 1)), h) && Inv.alDia(d(Date.UTC(2026, 11, 24, 8, 1)), Date.UTC(2026, 11, 25, 7, 59)) && !Inv.alDia(d(Date.UTC(2026, 11, 24, 7, 50)), h) && !Inv.alDia(d(Date.UTC(2026, 11, 24, 8, 1)), Date.UTC(2026, 11, 25, 8, 1) + 36e5) && !Inv.alDia(null, h); }), 'Inventario: una lectura al día, desde las 4:00 am'); modo = 'mal'; await pg.click('[data-invya]'); await pg.waitForSelector('#kbBody .kb-warn'); ok(/última lista guardada/.test(await pg.innerText('#kbBody')) && (await pg.locator('.inv-t tbody tr').count()) === 4, 'Inventario: si el website falla se queda la última lista buena');
    await pg.setViewportSize({ width: 420, height: 900 }); await pg.fill('#kbQ', ''); await shot('movil-inventario'); await pg.setViewportSize({ width: 1400, height: 900 }); }
  // un solo formato de fecha
  ok(await pg.evaluate(() => { const y = new Date().getFullYear(); return [fCorta('12/08/' + y + ' 1:14am'), fCorta(y + '-12-20T15:30'), fCorta('2020-02-05'), fSeg(today()), fSeg(dMas(1)), fechaCreado('')].join('|'); }) === '8 dic · 1:14 am|20 dic · 3:30 pm|5 feb 2020|Hoy|Mañana|—', 'fechas: un solo formato');
  { const vis = await pg.evaluate(async () => { const out = {}; for (const v of ['home', 'list', 'cola', 'agenda', 'react', 'dash']) { document.querySelector('nav [data-v=' + v + ']').click(); await new Promise((r) => setTimeout(r, 500)); const m = (document.querySelector('main').innerText.match(/\d{4}-\d{2}-\d{2}|\b\d{1,2}\/\d{1,2}\/\d{4}/g) || []); if (m.length) out[v] = m; } return out; }); ok(!Object.keys(vis).length, 'ninguna pantalla enseña fechas crudas: ' + JSON.stringify(vis)); }
  await pg.click('#newBtn'); await pg.fill('#n_telefono', '+1787444'); await pg.click('#createBtn');
  await pg.waitForSelector('#dupBox'); ok(/Rápido Hoy/.test(await pg.innerText('#dupBox')), 'crear lead: avisa que ya existe uno con ese teléfono');
  if (SH) await shot('pc-duplicado');
  await pg.fill('#n_telefono', '+1787999'); ok(await pg.locator('#dupBox').count() === 0, 'crear lead: cambiar el teléfono quita el aviso');
  await pg.click('#dClose');
  await pg.click('nav [data-v=list]'); await pg.waitForSelector('tr.row');
  const orig = await pg.evaluate(() => { const l = JSON.parse(JSON.stringify(S.leads[0])), o = l.nombre; l.nombre = 'Cambiado En Vivo'; window.dispatchEvent(new CustomEvent('leadsvivos', { detail: [{ tipo: 'modified', id: l.id, lead: l }] })); return [l.id, o]; });
  await pg.waitForSelector('tr.row:has-text("Cambiado En Vivo")', { timeout: 5000 }); ok(true, 'cambios en vivo de otra persona se ven en Leads sin recargar');
  await pg.evaluate((a) => { const l = JSON.parse(JSON.stringify(byId(a[0]))); l.nombre = a[1]; window.dispatchEvent(new CustomEvent('leadsvivos', { detail: [{ tipo: 'modified', id: l.id, lead: l }] })); }, orig);
  await pg.click('nav [data-v=home]'); await pg.evaluate(() => { const l = JSON.parse(JSON.stringify(S.leads[0])); window.dispatchEvent(new CustomEvent('leadsvivos', { detail: [{ tipo: 'modified', id: l.id, lead: l }] })); });
  await pg.waitForSelector('#liveBar', { timeout: 5000 }); await pg.click('#liveBar'); ok(await pg.locator('#liveBar').count() === 0, 'Inicio: aviso de cambios en vivo para actualizar cuando quieras');
  // ---- secuencias: editor compartido, email como sugerencia y reglas ----
  await pg.click('#mmBtn'); await pg.click('[data-mgo=seq]'); await pg.waitForSelector('.sq-tl .sq-dd', { timeout: 8000 });
  ok(/Día 0/.test(await pg.innerText('.sq-tl')) && /opcional/.test(await pg.innerText('.sq-tl')), 'Secuencias: línea de tiempo con el email como opcional');
  ok(/no frena los demás pasos/.test(await pg.innerText('table.sq-t')), 'Secuencias: el paso de email dice que es sugerencia');
  ok(await pg.isDisabled('#sqSave'), 'Secuencias: Guardar inactivo sin cambios');
  ok(await pg.isChecked('[data-rg=topeLlamadas]') && await pg.isChecked('[data-rg=waPrimero]') && /Día 0 les va al revés/.test(await pg.innerText('.sq-wa')) && (await pg.locator('[data-pl=wa_primero]').inputValue()).includes('Te escribo por la info'), 'Secuencias: tope de llamadas, «WhatsApp primero» y su mensaje se pueden cambiar');
  ok(await pg.locator('[data-pl^=wa_r_]').count() === 6, 'Secuencias: los mensajes según el último resultado se pueden editar');
  await pg.uncheck('[data-rg=waPrimero]');
  await pg.click('#sqAdd'); await pg.locator('table.sq-t tbody tr').last().locator('[data-sf=t]').fill('Llamada de rescate');
  await pg.locator('table.sq-t tbody tr').last().locator('[data-sf=dia]').fill('10'); await pg.locator('table.sq-t tbody tr').last().locator('[data-sf=dia]').dispatchEvent('change');
  ok(/Día 10/.test(await pg.innerText('.sq-tl')) && !(await pg.isDisabled('#sqSave')), 'Secuencias: añadir un paso lo muestra en la línea de tiempo');
  await pg.fill('[data-pl=wa_recordatorio]', 'Hola {nombre}, te espero mañana{cita}. ¿Confirmas?');
  if (SH) { await pg.evaluate(() => scrollTo(0, 0)); await shot('pc-secuencias'); await pg.setViewportSize({ width: 390, height: 844 }); await pg.waitForTimeout(300); await shot('movil-secuencias'); await pg.setViewportSize({ width: 1400, height: 900 }); await pg.waitForTimeout(200); }
  await pg.click('#sqSave'); await pg.waitForFunction(() => /guardadas/.test(document.getElementById('toast').textContent), null, { timeout: 8000 });
  const guardado = await pg.evaluate(() => JSON.parse(globalThis.__fs.data.config.secuencias.json));
  ok(guardado.secuencias[0].pasos.some((x) => x.t === 'Llamada de rescate' && x.dia === 10) && /te espero mañana/.test(guardado.plantillas.wa_recordatorio) && guardado.reglas.waPrimero === false && guardado.reglas.topeLlamadas === true && await pg.locator('.sq-wa').count() === 0, 'Secuencias: se guarda para todo el equipo en config/secuencias');
  await pg.click('[data-sqnew]'); await pg.fill('#sqNom', 'Rápida'); await pg.dispatchEvent('#sqNom', 'change'); await pg.click('#sqSave');
  await pg.waitForFunction(() => S.seq && S.seq.secuencias.length === 2, null, { timeout: 8000 });
  const rid = await pg.evaluate(async () => { const l = S.leads.find((x) => x.etapa !== 'Perdido' && x.etapa !== 'Ganado'); const n = await api.updateLead(l.id, { etapa: 'Confirmación de cita', citaFecha: ymd(new Date(Date.now() + 864e5)) + 'T09:15', asistencia: '' }); replaceLead(n); return l.id; });
  await pg.click('nav [data-v=cola]'); await pg.waitForSelector('#colaBody .qr[data-id="' + rid + '"] .chip.cm', { timeout: 8000 });
  const rwa = await pg.evaluate((id) => decodeURIComponent(document.querySelector('.qr[data-id="' + id + '"] .qb.wa').href.split('text=')[1]), rid);
  ok(/te espero mañana del \d{2}\/\d{2} a las 9:15 am/.test(rwa), 'regla: la cita de mañana sale en la cola con el recordatorio del equipo: ' + rwa);
  ok(await pg.locator('[data-ct=cita]').count() === 1, 'cola: filtro «Citas de mañana»');
  if (SH) await shot('pc-cola-reglas');
  await pg.evaluate((id) => openLead(id), rid); await pg.waitForSelector('#e_secuencia', { state: 'attached' }); ok(true, 'el lead permite elegir su secuencia');
  await pg.click('#dClose');
  const na = await pg.evaluate(async (id) => { const n = await api.updateLead(id, { asistencia: 'NO 🚫' }); replaceLead(n); return [n.etapa, (n.tareas || []).length]; }, rid);
  ok(na[0] === 'Por reagendar' && na[1] >= 1, 'regla: «No asistió» pasa a Por reagendar con tarea de llamada');
  await pg.click('#mmBtn'); await pg.click('[data-mgo=seq]'); await pg.waitForSelector('#sqFab'); await pg.click('#sqFab');
  await pg.waitForFunction(() => S.seq && S.seq.secuencias.length === 1 && !S.seq.plantillas.wa_recordatorio, null, { timeout: 8000 }); ok(true, 'Secuencias: volver a la de fábrica');
  // la copia pública que hubiera quedado de la vista anterior se borra sola al cargar, y los leads siguen igual
  const nl = await pg.evaluate(() => { const D = globalThis.__fs.data; D.publico = { k1: { json: '{}' }, k1_l0: { json: '[]' } }; return Object.keys(D.leads).length; });
  await pg.evaluate(() => load(true)); await pg.waitForFunction(() => !Object.keys(globalThis.__fs.data.publico || {}).length, null, { timeout: 8000 });
  await pg.waitForFunction(() => /Vista pública eliminada/.test(document.body.innerText)); ok(await pg.evaluate((n) => Object.keys(globalThis.__fs.data.leads).length === n, nl), 'la copia pública que quedara de antes se borra al abrir y avisa; los leads no cambian');
  ok((await Promise.all(['operacion.html', 'operacion.js', 'vista.js'].map((f) => pg.evaluate((u) => fetch(u, { cache: 'no-store' }).then((r) => r.status), 'http://127.0.0.1:3113/' + f)))).every((s) => s === 404), 'la página pública ya no existe');
  await pg.click('#meBtn'); await pg.click('#logoutBtn'); await pg.waitForSelector('#login:not(.hide)'); ok(await pg.isVisible('#lgEmail'), 'cuenta: «Cerrar sesión» vuelve a la entrada');
  ok(errs.length === 0, 'sin errores de JavaScript ' + JSON.stringify(errs));
} finally { if (browser) await browser.close(); srv.kill(); }
