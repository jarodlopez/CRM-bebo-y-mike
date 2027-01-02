// Prueba del marco nuevo: buscador, campana, cuenta, tarjeta de la cola, gráficas del Inicio y comparación del Resumen, en computadora y celular, con datos inventados. Uso: node test/marco.mjs
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const ROOT = path.dirname(fileURLToPath(import.meta.url)), PORT = 3118, SH = process.env.SHOTS;
const FAKE_AUTH = /const FAKE_AUTH = `([\s\S]*?)`;/.exec(fs.readFileSync(path.join(ROOT, 'ui.mjs'), 'utf8'))[1];
const FS = fs.readFileSync(path.join(ROOT, 'fake_fs.js'), 'utf8') + '\nexport function getFirestore(){return {}}\nexport const onSnapshot=undefined;\nglobalThis.__fs=store;\nconst zz=sessionStorage.getItem("fs");if(zz)store.data=JSON.parse(zz);\nexport async function getDoc(r){const d=(store.data[r.col]||{})[r.id];return {exists:()=>!!d,data:()=>d}}\nexport async function setDoc(){}\n';

// ---------- datos: 6 leads con algo que contar y 14 de relleno, más la bitácora de las últimas dos semanas ----------
const p2 = (n) => String(n).padStart(2, '0'), D = (n, h) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h == null ? 9 : h, 0, 0, 0); return d; };
const k = (n) => { const d = D(n); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }, us = (n) => { const d = D(n); return p2(d.getMonth() + 1) + '/' + p2(d.getDate()) + '/' + d.getFullYear() + ' 9:00am'; };
const st = (n, h) => { const d = D(n, h); return '[' + p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + p2(d.getHours()) + ':00]'; };
const leads = {}, log = {}; let q = 0;
const lead = (id, nombre, dias, campos) => { leads[id] = Object.assign({ nombre, telefono: '(787) 555-01' + p2(Object.keys(leads).length + 1), whatsapp: '', correo: '', etapa: 'Nuevo', etapaDesde: k(dias), canal: 'Facebook', origen: 'Campañas Meta', propietario: 'Mike', etiquetas: '', fecha: us(dias), cargado: k(dias), historial: '', intentos: 0, ultimoContacto: '', proximo: '', citaFecha: '', asistencia: '', cierre: '', vehiculo: '', tareas: [] }, campos); };
const gest = (id, n, canal, res) => { log['g' + ++q] = { ts: D(n, 0).getTime() + q, day: k(n), user: 'asesor@example.com', id, lead: leads[id].nombre, action: canal, detail: res }; leads[id].historial = st(n, 0) + ' asesor@example.com: ' + canal + ': ' + res + (leads[id].historial ? '\n' + leads[id].historial : ''); leads[id].intentos++; };
lead('u1', 'Prueba Úrsula Núñez', 0, { correo: 'ursula@example.com' });
lead('u2', 'Prueba Dos', -9, { etapa: 'Contactado', proximo: k(-1), ultimoContacto: k(-3) });
lead('u3', 'Luis Ejemplo', -9, { etapa: 'Por agendar', proximo: k(-2), ultimoContacto: k(-4) });
lead('u4', 'Carmen Ejemplo', -9, { etapa: 'Confirmación de cita', citaFecha: k(1) + 'T10:00', ultimoContacto: k(-2) });
lead('u5', 'Prueba Cinco', -1, {});
lead('u6', 'Prueba Seis', -9, { etapa: 'Por agendar', proximo: k(4), ultimoContacto: k(-2), historial: st(-2) + ' asesor@example.com: Nota: busca una guagua familiar' });
for (let i = 0; i < 14; i++) lead('r' + i, 'Relleno ' + String.fromCharCode(65 + i), -10 - i, { etapa: i % 2 ? 'Ganado' : 'Perdido', ultimoContacto: k(-9) });
// esta semana (últimos 7 días): 3 gestiones; los 7 anteriores: 1
gest('u3', -8, 'Llamada', 'Buzón de voz'); gest('u3', -4, 'Llamada', 'Contestó'); gest('u2', -3, 'WhatsApp', 'Sin respuesta'); gest('u4', -2, 'Llamada', 'Contestó');
const DATOS = JSON.stringify({ leads, log });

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
  await pg.addInitScript((d) => { if (!sessionStorage.getItem('fs')) sessionStorage.setItem('fs', d); }, DATOS);
  await pg.goto('http://127.0.0.1:' + PORT + '/', { waitUntil: 'commit' });
  await pg.waitForSelector('#login:not(.hide)'); await pg.fill('#lgEmail', 'asesor@example.com'); await pg.fill('#lgPass', 'clave123'); await pg.click('#lgBtn');
  await pg.waitForSelector('#loading.hide', { state: 'attached' }); await pg.waitForSelector('#homeBody .kc');
  return pg;
}
const ir = async (pg, v) => { await pg.evaluate((x) => document.querySelector('nav [data-v=' + x + ']').click(), v); await pg.waitForTimeout(200); };
const lecturas = (pg) => pg.evaluate(() => __fs.reads);
try {
  browser = await chromium.launch({ args: ['--no-proxy-server'] });
  const pg = await entrar({ viewport: { width: 1440, height: 900 } });

  // ---------- Inicio ----------
  const kc = async (t) => (await pg.innerText('#homeBody .kc:has-text("' + t + '") .kc-n')).trim();
  ok(await kc('Por contactar hoy') === '5' && await kc('Citas de hoy') === '0' && await kc('Leads nuevos') === '2' && /1 cita más en los próximos 7 días/.test(await pg.innerText('#homeBody .kg')), 'Inicio: las tarjetas salen de los leads que ya están cargados');
  // al deslizar rápido, una computadora lenta aún no ha pintado el fondo de la página: el menú y el borde no pueden depender de él
  { const st = await pg.addStyleTag({ content: 'html,body{background:#fff!important}' }), b64 = (await pg.screenshot()).toString('base64');
    const px = await pg.evaluate(async (b) => { const i = new Image(); i.src = 'data:image/png;base64,' + b; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return [[4, 300], [4, i.height - 4], [4, i.height / 2], [i.width - 4, 400], [i.width - 4, i.height - 4], [i.width / 2, i.height - 4]].map((p) => x.getImageData(p[0], p[1], 1, 1).data[0]); }, b64);
    ok(px.every((v) => v < 60), 'marco: el menú y los bordes siguen oscuros aunque falte el fondo de la página: ' + px); await st.evaluate((e) => e.remove()); }
  ok(/^4 gestiones en 14 días/.test(await pg.innerText('#actP')) && await pg.locator('#gAct svg path').count() >= 3, 'Inicio: actividad de los últimos 14 días');
  { let r0 = await lecturas(pg); await pg.click('#actSeg [data-act=r]'); ok(/^2 respuestas/.test(await pg.innerText('#actP')) && await pg.getAttribute('#actSeg [data-act=r]', 'aria-pressed') === 'true', 'Inicio: la gráfica cambia a respuestas');
    await pg.click('#actSeg [data-act=n]'); ok(/^\d+ leads? nuevos?/.test(await pg.innerText('#actP')) && await lecturas(pg) === r0, 'Inicio: cambia a leads nuevos sin leer la base'); await pg.click('#actSeg [data-act=g]');
    const b = await pg.locator('#gAct').boundingBox(); await pg.mouse.move(b.x + b.width - 6, b.y + b.height / 2); await pg.waitForSelector('#gAct.on');
    ok(/^Hoy, hasta ahora/.test(await pg.innerText('#gAct .gt-p')), 'gráfica: al pasar el mouse dice el día y su dato'); await pg.focus('#gAct'); await pg.keyboard.press('ArrowLeft'); await pg.keyboard.press('ArrowLeft');
    ok(/1 gestión/.test(await pg.innerText('#gAct .gt-p')) && /Llamadas\s*1/.test(await pg.innerText('#gAct .gt-p')), 'gráfica: también se recorre con las flechas'); await pg.keyboard.press('Escape'); ok(await pg.locator('#gAct.on').count() === 0, 'gráfica: Esc cierra el dato'); await pg.mouse.move(5, 5); }
  await pg.focus('.kc:has-text("Leads nuevos")'); await pg.keyboard.press('Enter'); await pg.waitForFunction(() => S.view === 'list');
  ok(await pg.locator('#tbl tr.row').count() === 2 && (await pg.innerText('#vTitle')) === 'Leads' && /^20 leads · 6 en gestión$/.test(await pg.innerText('#vSub')), 'Inicio: «Leads nuevos» abre la lista con esos mismos leads');
  await pg.click('#lvBar .fa [data-clear]'); await ir(pg, 'home'); await pg.waitForSelector('#homeBody .kc');
  // alertas: en computadora caben en una línea y el resto queda detrás de un botón
  { const n = await pg.evaluate(() => S.alertas.length); ok(n >= 4 && await pg.innerText('#belN') === String(n), 'campana: cuenta los tipos de alerta del Inicio (' + n + ')');
    await pg.setViewportSize({ width: 860, height: 900 }); await pg.waitForSelector('.al-m'); const f = await pg.evaluate(() => { const v = [...document.querySelectorAll('.al-f>*')].filter((x) => !x.hidden); return { una: v.every((x) => x.offsetTop === v[0].offsetTop), oc: document.querySelectorAll('.al-i[hidden]').length, t: document.querySelector('.al-m').textContent }; });
    ok(f.una && f.oc > 0 && f.t === '+' + f.oc + ' más', 'Inicio: las alertas van en una sola línea ' + JSON.stringify(f)); await pg.click('.al-m'); ok(await pg.locator('.al-i[hidden]').count() === 0 && await pg.locator('.al-m').count() === 0, 'Inicio: «+N más» las muestra todas');
    await pg.setViewportSize({ width: 1440, height: 900 }); }

  // ---------- campana desde otra vista ----------
  const venc = async () => { await pg.click('#belBtn'); const t = await pg.locator('#belPop [data-bel=ve] b').innerText().catch(() => '0'); await pg.keyboard.press('Escape'); return t; };
  const v0 = await venc(); await ir(pg, 'agenda'); ok(v0 === '2' && await venc() === v0, 'campana: los vencidos son los mismos en el Inicio y en cualquier vista');
  await pg.click('#belBtn'); await pg.click('#belPop [data-bel=ve]'); await pg.waitForSelector('.al-l');
  ok(await pg.evaluate(() => S.view) === 'home' && /2 leads con seguimiento vencido/.test(await pg.innerText('.al-h')) && /Luis Ejemplo/.test(await pg.innerText('.al-l')), 'campana: tocar una alerta lleva al Inicio con su lista abierta'); await pg.click('.al-l [data-alv]');

  // ---------- menús ----------
  await pg.click('#mmBtn'); await pg.click('#meBtn'); ok(await pg.isHidden('#mmPop') && await pg.isVisible('#mePop #logoutBtn') && await pg.getAttribute('#meBtn', 'aria-expanded') === 'true', 'menús: se abre uno a la vez; la cuenta tiene «Cerrar sesión»');
  await pg.keyboard.press('Escape'); ok(await pg.isHidden('#mePop') && await pg.evaluate(() => document.activeElement.id) === 'meBtn', 'menús: Esc cierra y devuelve el foco');
  await ir(pg, 'rep'); await pg.fill('#repName', 'Ana Prueba'); await pg.dispatchEvent('#repName', 'change'); ok((await pg.innerText('#meN')) === 'Ana Prueba' && (await pg.innerText('#meAv')) === 'AP', 'cuenta: muestra el mismo nombre del reporte');

  // ---------- buscador ----------
  await pg.click('#vTitle'); await pg.keyboard.press('/'); await pg.keyboard.type('ursula nu'); await pg.waitForSelector('#gsP .gs-r');
  ok(await pg.locator('#gsP .gs-r').count() === 1 && /Prueba Úrsula Núñez/.test(await pg.innerText('#gsP .gs-r')) && await pg.getAttribute('#gsQ', 'aria-activedescendant') === 'gsr0', 'buscador: «/» lo abre y encuentra sin acentos');
  if (SH) await pg.screenshot({ path: path.join(SH, 'marco-buscar.png') });
  await pg.keyboard.press('Enter'); await pg.waitForSelector('#drawer.open'); ok((await pg.innerText('#dName')) === 'Prueba Úrsula Núñez' && await pg.inputValue('#gsQ') === '', 'buscador: Enter abre la ficha'); await pg.click('#dClose');
  await pg.fill('#gsQ', '787-555-0103'); await pg.waitForSelector('#gsP .gs-r'); ok(/Luis Ejemplo/.test(await pg.innerText('#gsP .gs-r.on')) && await pg.locator('#gsP .gs-r').count() === 1, 'buscador: por teléfono, con guiones o sin ellos');
  await pg.fill('#gsQ', 'ejemplo'); ok(await pg.locator('#gsP .gs-r').count() === 2, 'buscador: por apellido'); await pg.focus('#gsQ'); await pg.keyboard.press('Escape'); ok(await pg.isHidden('#gsP') && await pg.inputValue('#gsQ') === '', 'buscador: Esc lo limpia');
  await pg.fill('#gsQ', 'guagua familiar'); ok(/Ningún lead tiene/.test(await pg.innerText('#gsP')), 'buscador: dice cuando nadie coincide'); await pg.click('[data-gsall]'); await pg.waitForFunction(() => S.view === 'list');
  ok(await pg.locator('#tbl tr.row').count() === 1 && /Prueba Seis/.test(await pg.innerText('#tbl')) && await pg.inputValue('#listFilters input[type=search]') === 'guagua familiar', 'buscador: sigue la búsqueda en Leads y en las notas');
  for (const t of ['URSULA', '787-555-0101', '7875550101']) { await pg.fill('#listFilters input[type=search]', t); await pg.waitForTimeout(350); ok(await pg.locator('#tbl tr.row').count() === 1 && /Úrsula/.test(await pg.innerText('#tbl')), 'Leads: el filtro encuentra «' + t + '»'); }
  await pg.click('#lvBar .fa [data-clear]');

  // ---------- la vista empieza arriba y no salta al refrescar ----------
  await pg.setViewportSize({ width: 1440, height: 560 }); await pg.evaluate(() => scrollTo(0, 400)); ok(await pg.evaluate(() => { render(); return scrollY; }) > 300, 'al refrescar la misma vista no se mueve');
  await ir(pg, 'cola'); await pg.waitForSelector('#colaBody .qr'); ok(await pg.evaluate(() => scrollY) === 0, 'al cambiar de vista empieza arriba'); await pg.setViewportSize({ width: 1440, height: 900 });

  // ---------- tarjeta «Cola de hoy»: descuenta lo trabajado sin volver a leer ----------
  ok(/^Cola de hoy\s+0\s*de 5 hechos/.test(await pg.innerText('#sDia')) && (await pg.innerText('nav [data-nb=cola]')) === '5', 'menú: cómo va la cola de hoy');
  await ir(pg, 'list'); { const r0 = await lecturas(pg);
    await pg.evaluate(async () => { const n = await api.registrarIntento('u3', 'Llamada', 'Buzón de voz'); replaceLead(n); }); await pg.waitForFunction(() => /^Cola de hoy\s+1\s*de 5/.test(document.getElementById('sDia').innerText));
    ok(await lecturas(pg) === r0 && (await pg.innerText('nav [data-nb=cola]')) === '4', 'menú: al trabajar un lead la cuenta baja sin leer la base'); }
  ok(await venc() === '1', 'campana: el vencido que ya se trabajó deja de contar');
  await pg.click('#sIni'); await pg.waitForSelector('#drawer.open'); ok(await pg.evaluate(() => S.view === 'cola' && !!S.cq), 'menú: «Iniciar la cola» abre el primer lead'); await pg.click('#dClose');
  await pg.evaluate(() => pintaDia()); ok(/Continuar la cola/.test(await pg.innerText('#sDia')), 'menú: con una cola en curso ofrece seguirla');
  await pg.evaluate(() => { S.cq = null; cqSave(); pintaDia(); });

  // ---------- Resumen: contra el periodo anterior ----------
  await ir(pg, 'dash'); await pg.click('#dashFilters [data-preset="7"]'); await pg.waitForFunction(() => /hasta esta misma hora$/.test((document.querySelector('#rsBoard .rs-bar span') || {}).textContent || '')); await pg.waitForTimeout(900);
  { const c = await pg.evaluate(() => { const K = (x) => { const e = document.querySelector('#rsBoard em[data-k=' + x + ']').closest('.kc'), d = e.querySelector('.dl'); return [e.querySelector('em').textContent, d.textContent, d.className, d.title]; }; return { g: K('g'), p: K('p'), barras: document.querySelectorAll('#gDias .gb').length }; });
    ok(c.g[0] === '4' && c.g[1] === '+3' && /up/.test(c.g[2]) && /^Antes: 1 /.test(c.g[3]) && c.p[1] === 'Igual' && c.barras === 7, 'Resumen: cada número dice cuánto cambió contra los 7 días anteriores ' + JSON.stringify(c));
    ok(await pg.evaluate(() => [Graf.cambio(3, 1, { mal: 1 }), Graf.cambio(1, 3), Graf.cambio(30, 20), Graf.cambio(55, 40, { pts: 1 }), Graf.cambio(5, null)].map((h) => { const d = document.createElement('div'); d.innerHTML = h; const s = d.firstChild; return s ? s.className.trim() + s.textContent : ''; }).join('|')) === 'dl dn+2|dl dn−2|dl up+50%|dl up+15 pts|', 'cambios: en rojo lo que empeora; con pocos casos, la diferencia y no un porcentaje'); }
  { const r0 = await lecturas(pg); await pg.click('#dashFilters [data-preset="30"]'); await pg.waitForFunction(() => S.rsData && S.rsData.dias.length === 30); await pg.waitForTimeout(400); const n = await lecturas(pg) - r0; ok(n <= 3 && await pg.locator('#gDias .gb').count() === 0 && await pg.locator('#gDias svg path').count() >= 3, 'Resumen: 30 días se dibujan como curva, con ' + n + ' lecturas'); }
  ok(await pg.evaluate(() => { const v = Array.from({ length: 30 }, (x, i) => i % 5), d = document.createElement('div'); d.innerHTML = Graf.chispa(v); const c = (d.querySelectorAll('path')[1].getAttribute('d').match(/C/g) || []).length; return c === 9; }), 'línea pequeña: 30 días se juntan en 10 puntos');
  if (SH) await pg.screenshot({ path: path.join(SH, 'marco-resumen.png') });
  // ---------- agendar desde la ruta de la ficha o el pipeline: la misma ventana ----------
  { await pg.evaluate(() => openLead('u6')); await pg.waitForSelector('#drawer.open'); await pg.click('#dBody [data-ruta="Confirmación de cita"]'); await pg.waitForSelector('#ciModal:not(.hide)');
    ok(await pg.evaluate(() => byId('u6').etapa) === 'Por agendar', 'ruta: «Cita» pregunta la fecha antes de mover'); await pg.click('#ciCancel'); await pg.click('#dClose');
    await pg.evaluate(() => { window._r = saveLead('u5', { etapa: 'Confirmación de cita' }); }); await pg.click('#ciCancel'); ok(await pg.evaluate(() => _r) === false && await pg.evaluate(() => byId('u5').etapa) === 'Nuevo', 'pipeline: cancelar deja la tarjeta donde estaba');
    await pg.evaluate(() => { window._r = saveLead('u4', { etapa: 'Confirmación de cita' }); }); ok(await pg.evaluate(() => _r) === true && await pg.isHidden('#ciModal'), 'con la cita ya puesta no vuelve a preguntar'); }
  // ---------- lead sin nombre: el saludo no dice «Hola Sin» y editarlo no rompe la plantilla ----------
  { const r = await pg.evaluate(() => { const s = { nombre: 'Sin nombre' }, c = { nombre: 'Carmen Ejemplo' }, t = ['Hola {nombre} 👋 Soy yo.', 'Saludos, {nombre}. Espero.', 'Saludos, ¿hablo con {nombre}? Soy yo.']; return t.map((x) => [waTexto(x, s), waPlantilla(waTexto(x, s), s) === x, waTexto(x, c).includes('Carmen')]); });
    ok(JSON.stringify(r.map((x) => x[0])) === JSON.stringify(['Hola 👋 Soy yo.', 'Saludos. Espero.', 'Saludos, ¿con quién tengo el gusto? Soy yo.']) && r.every((x) => x[1] && x[2]), 'sin nombre: saludo sin «Sin» y la plantilla conserva {nombre} ' + JSON.stringify(r)); }
  await pg.context().close();

  // ---------- refrescar con una cola en curso: sigue donde estaba hasta que se termina o se cancela ----------
  { const q = await entrar({ viewport: { width: 1440, height: 900 } });
    const recarga = async () => { await q.evaluate(() => sessionStorage.setItem('fs', JSON.stringify(__fs.data))); await q.reload({ waitUntil: 'commit' }); await q.waitForSelector('#login:not(.hide)'); await q.fill('#lgEmail', 'asesor@example.com'); await q.fill('#lgPass', 'clave123'); await q.click('#lgBtn'); await q.waitForSelector('#loading.hide', { state: 'attached' }); };
    const cq = () => q.evaluate(() => S.cq && { ids: S.cq.ids.join(), i: S.cq.i, d: Object.keys(S.cq.done).join(), c: !!S.cq.custom });
    await ir(q, 'cola'); await q.click('#cqStart'); await q.waitForSelector('#dTask:not(.hide)'); await q.click('#cqNext'); await q.waitForFunction(() => /TAREA 2 DE/.test(document.getElementById('dTask').innerText));
    await q.fill('#noteTxt', 'nota a medias'); const a = await cq(), n = await q.innerText('#dName');
    await recarga(); await q.waitForSelector('#drawer.open');
    ok(JSON.stringify(await cq()) === JSON.stringify(a) && !a.c && a.d && (await q.innerText('#dName')) === n && /TAREA 2 DE \d+\s+1 completadas/.test(await q.innerText('#dTask')) && await q.inputValue('#noteTxt') === 'nota a medias' && await q.evaluate(() => S.view) === 'cola', 'refrescar: la cola del día sigue en la misma tarea, con lo completado y la nota sin guardar');
    await q.click('#cqExit'); await recarga(); await q.waitForSelector('#cqCont'); ok(!(await q.locator('#drawer.open').count()), 'refrescar: si saliste de la ficha no se vuelve a abrir, y la cola ofrece «Continuar»');
    await q.evaluate(() => { const r = JSON.parse(localStorage.getItem('cc_queue')); r.day = agMas(today(), -1); localStorage.setItem('cc_queue', JSON.stringify(r)); sessionStorage.removeItem('crm_pos'); });
    await q.evaluate(() => { posHecho = false; }); await recarga(); ok(JSON.stringify((await cq()).ids) === JSON.stringify(a.ids), 'refrescar: la cola no vence al cambiar el día'); await ir(q, 'cola'); await q.waitForSelector('#cqStop'); ok(/iniciada el /.test(await q.innerText('.cq-run')), 'cola de otro día: dice cuándo se inició');
    await q.click('#cqStop'); await q.waitForSelector('#cqStart'); await recarga(); await q.waitForSelector('#cqStart'); ok(!(await cq()), 'refrescar: una cola cancelada no vuelve');
    await q.evaluate(() => localStorage.setItem('cc_queue', JSON.stringify({ day: '2020-01-01', ids: [S.leads[0].id], done: {}, i: 0, label: 'vieja' }))); await recarga(); ok(!(await cq()), 'una cola vieja guardada antes de este cambio no reaparece');
    await q.context().close(); }

  // ---------- celular ----------
  const m = await entrar({ ...devices['Pixel 7'] });
  const cabe = async (v) => ok(await m.evaluate(() => innerWidth === screen.width && document.documentElement.scrollWidth <= screen.width), 'celular: ' + v + ' cabe en la pantalla');
  for (const v of ['home', 'list', 'cola', 'agenda', 'react', 'dash', 'rep', 'inv', 'autos', 'guia', 'seq']) { await ir(m, v); await m.waitForTimeout(v === 'dash' ? 900 : 250); if (v === 'dash') await m.evaluate(() => document.querySelectorAll('.pl:not([open])>summary').forEach((s) => s.click())); await cabe(v); }
  await ir(m, 'home'); await m.waitForSelector('#homeBody .kc'); await m.tap('#belBtn');
  ok(await m.evaluate(() => { const r = document.getElementById('belPop').getBoundingClientRect(); return r.left >= 0 && r.right <= screen.width && r.bottom <= innerHeight; }), 'celular: la lista de alertas cabe'); await m.tap('#belBtn'); ok(await m.isHidden('#belPop'), 'celular: tocar otra vez la campana la cierra');
  await m.tap('#gs'); await m.keyboard.type('carmen'); await m.waitForSelector('#gsP .gs-r'); ok(await m.evaluate(() => { const r = document.getElementById('gsP').getBoundingClientRect(); return r.left >= 0 && r.right <= screen.width; }), 'celular: el buscador cabe');
  if (SH) await m.screenshot({ path: path.join(SH, 'marco-buscar-cel.png') });
  await m.tap('#gsP .gs-r'); await m.waitForSelector('#drawer.open'); ok((await m.innerText('#dName')) === 'Carmen Ejemplo' && await m.evaluate(() => { const d = document.getElementById('dBody'); return d.scrollWidth <= d.clientWidth + 1; }), 'celular: abre la ficha y nada se sale de ella');
  await m.evaluate(() => { document.getElementById('moreBtn').click(); }); ok(await m.evaluate(() => [...document.querySelectorAll('#dBody .f input,#dBody .f select,#moreBtn')].filter((x) => x.offsetParent).every((x) => { const c = x.closest('.sec').getBoundingClientRect(), r = x.getBoundingClientRect(); return r.right <= c.right && r.left >= c.left; })), 'celular: los campos quedan dentro de su tarjeta');
  ok(!errs.length, 'sin errores de JavaScript ' + JSON.stringify(errs));
  console.log('MARCO OK');
} catch (e) { console.error(e); process.exitCode = 1; } finally { if (browser) await browser.close(); srv.kill(); }
