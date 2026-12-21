// Prueba de la extensión: lógica pura + navegador real con una «WhatsApp» y un «CRM» de mentira. Uso: node test/extension.mjs
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const L = require('../extension/lib.js');
const { chromium } = require('playwright');
const ROOT = path.dirname(fileURLToPath(import.meta.url)), EXT = path.join(ROOT, '..', 'extension'), PUB = path.join(ROOT, '..', 'public');
const ok = (c, m) => { if (!c) throw new Error('FALLÓ: ' + m); console.log('OK:', m); };

// 1) lógica pura
ok(L.telDeDataId('false_17875550199@c.us_3EB0AB') === '17875550199', 'teléfono desde data-id');
ok(L.telDeDataId('true_120363000000@g.us_AAA') === '', 'los grupos no tienen teléfono');
ok(L.telDeDataId('false_1234567890123@lid_AAA') === '', 'los chats @lid no inventan teléfono');
ok(L.telDeTitulo('+1 787-555-0199') === '17875550199', 'teléfono desde el título');
ok(L.telDeTitulo('Prueba Meta') === '', 'un nombre no es teléfono');
ok(L.telDeTitulo('\u202A+1 (787) 555\u20110199\u202C') === '17875550199', 'teléfono con los caracteres invisibles y guiones de WhatsApp');
ok(L.norm('~\u00a0José  Pérez') === 'jose perez', 'nombre sin tildes, espacios raros ni la ~ de WhatsApp');
ok(L.conEtiqueta('ad_id.1', 'Pidió precio') === 'ad_id.1, Pidió precio' && L.conEtiqueta('a, b', 'b') === 'a, b', 'añadir etiqueta sin repetir');
ok(L.sinEtiqueta('a, b, c', 'b') === 'a, c', 'quitar etiqueta');

// 1b) lectura del chat con distintas estructuras de página (datos inventados)
const FIX = {
  telefono: '<div id=app><div id=main><header><span title="Ana Prueba">Ana</span></header><div data-id="false_17875550123@c.us_AB12"></div></div></div>',
  soloTituloNumero: '<div id=app><div id=main><header><span title="+1 787-555-0123">x</span></header></div></div>',
  grupo: '<div id=app><div id=main><header><span title="Grupo X">x</span></header><div data-id="false_120363000000@g.us_A_B"></div></div></div>',
  lid: '<div id=app><div id=main><header><span title="Cliente Lid">x</span></header><div data-id="false_9988776655443@lid_AAAA"></div></div></div>',
  tituloOtraEtiqueta: '<div id=app><div id=main><header><div data-testid="conversation-info-header-chat-title">Beto Prueba</div></header></div></div>',
  ilegible: '<div id=app><div id=main><div>nada reconocible</div></div></div>',
  sinChat: '<div id=app><div>lista de chats</div></div>'
};
{
  const b0 = await chromium.launch(), pg = await b0.newPage();
  await pg.addScriptTag({ content: fs.readFileSync(path.join(EXT, 'lib.js'), 'utf8') });
  const leer = async (h) => pg.evaluate((h) => { document.body.innerHTML = h; return BMLib.leerChat(document); }, h);
  let r = await leer(FIX.telefono); ok(r.estado === 'ok' && r.tel === '17875550123', 'fixture: chat con teléfono en data-id');
  r = await leer(FIX.soloTituloNumero); ok(r.tel === '17875550123', 'fixture: teléfono solo en el título');
  r = await leer(FIX.grupo); ok(r.estado === 'ok' && !r.tel && r.nombre === 'Grupo X', 'fixture: grupo sin teléfono');
  r = await leer(FIX.lid); ok(!r.tel && r.nombre === 'Cliente Lid', 'fixture: chat @lid cae al nombre');
  r = await leer(FIX.tituloOtraEtiqueta); ok(r.nombre === 'Beto Prueba', 'fixture: título por selector de respaldo');
  r = await leer(FIX.ilegible); ok(r.estado === 'ilegible', 'fixture: página irreconocible se marca ilegible');
  r = await leer(FIX.sinChat); ok(r.estado === 'sin-chat', 'fixture: sin chat abierto');
  const dg = await pg.evaluate((h) => { document.body.innerHTML = h; return JSON.stringify(BMLib.diagnostico(document, '9.9')); }, FIX.telefono);
  ok(!/\d{7,}/.test(dg) && /NNNN/.test(dg), 'el diagnóstico enmascara los números');
  ok(L.ymdMas(new Date(2026, 11, 30), 3) === '2027-01-02', 'fecha de la tarea cruza el año');
  await b0.close();
}

// 2) navegador: extensión (copia con localhost permitido) + WhatsApp falso + CRM falso con puente.js real
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bmext-'));
fs.cpSync(EXT, tmp, { recursive: true });
const mf = JSON.parse(fs.readFileSync(path.join(tmp, 'manifest.json'), 'utf8'));
mf.host_permissions.push('http://localhost/*'); fs.writeFileSync(path.join(tmp, 'manifest.json'), JSON.stringify(mf));
const calls = [];
const MAN2 = (() => { const d = new Date(); d.setDate(d.getDate() + 2); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })();
const CRM = `<!DOCTYPE html><meta charset=utf-8><title>CRM</title><script>
const MAN=(()=>{const d=new Date();d.setDate(d.getDate()+1);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')})();
window.S={leads:[{id:'L1',nombre:'Prueba Meta',telefono:'+1 787-555-0199',etapa:'Nuevo',etiquetas:'ad_id.1',vehiculo:'Outlander',intentos:0,ultimoContacto:'',ultResultado:'',historial:'[21/12/2026] Mike: Lead creado'},
 {id:'L4',nombre:'Carmen Rivera Prueba',telefono:'+17875550144',etapa:'Contactado',etiquetas:'',intentos:1,ultimoContacto:'',ultResultado:''},
 {id:'L3',nombre:'Luis Ejemplo',telefono:'+17875550123',etapa:'Por agendar',etiquetas:'',intentos:2,citaFecha:MAN+'T11:00',ultimoContacto:'',ultResultado:''}],stages:['Nuevo','Intentando contacto','Contactado','Por agendar'],resultados:{WhatsApp:['Respondió','Sin respuesta']},resAgendar:'Pidió agendar'};
function cp(o){return JSON.parse(JSON.stringify(o))}
window.api={
 registrarIntento:async(id,t,r)=>{window.__c.push(['intento',id,t,r]);const l=S.leads.find(x=>x.id===id);l.intentos++;l.ultResultado=t+': '+r;l.etapa=r==='Respondió'?'Contactado':l.etapa;return cp(l)},
 updateLead:async(id,p)=>{window.__c.push(['upd',id,p]);const l=S.leads.find(x=>x.id===id);Object.assign(l,p);return cp(l)},
 getCola:async()=>({cuenta:{},items:[{id:'L1',nombre:'Prueba Meta',etapa:'Nuevo',telefono:'+17875550199',paso:'Día 0',grupo:'pendiente'},{id:'L3',nombre:'Luis Ejemplo',etapa:'Por agendar',telefono:'+17875550123',paso:'Recordatorio: cita mañana',grupo:'pendiente',cita:true}]}),
 addNote:async(id,t)=>{window.__c.push(['nota',id,t]);return cp(S.leads.find(x=>x.id===id))}};window.__c=[];
api.createLead=async(d)=>{window.__c.push(['crear',d]);return {id:'L2',nombre:d.nombre,telefono:d.telefono,whatsapp:d.whatsapp,etapa:'Nuevo',etiquetas:'',intentos:0,fecha:''}};
api.addTarea=async(id,t)=>{window.__c.push(['tarea',id,t]);const l=S.leads.find(x=>x.id===id);l.tareas=(l.tareas||[]).concat([{tipo:t.tipo,fecha:t.fecha,nota:t.nota,hecha:false}]);return cp(l)};</script><script src="/puente.js"></script>`;
const WA = `<!DOCTYPE html><meta charset=utf-8><title>WA</title><div id=app><div id=side><div contenteditable=true id=sb></div><div class=col><div id=pane-side>
<div role=listitem><span title="\u202A+1 787\u2011555\u20110199\u202C">a</span></div><div role=listitem><span title="Luis Ejemplo">b</span></div><div role=listitem><span title="Desconocido">c</span></div></div></div></div>
<div id=main><header><span title="Prueba Meta">Prueba Meta</span></header><div data-id="false_17875550199@c.us_3EB0AA">hola</div></div></div>
<script>document.addEventListener('click',e=>{const r=e.target.closest('[role=listitem]');if(!r)return;const t=r.querySelector('span[title]').title;
document.querySelector('#main').innerHTML='<header><span title="'+t+'">x</span></header>'+(t==='Luis Ejemplo'?'<div data-id="false_17875550123@c.us_Z"></div>':'')})</script>`;
const srv = http.createServer((q, s) => {
  if (q.url === '/puente.js') { s.setHeader('content-type', 'text/javascript'); return s.end(fs.readFileSync(path.join(PUB, 'puente.js'))); }
  s.setHeader('content-type', 'text/html'); s.end(CRM);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const port = srv.address().port;
const ctx = await chromium.launchPersistentContext(path.join(tmp, 'perfil'), { headless: false, args: ['--headless=new', '--disable-extensions-except=' + tmp, '--load-extension=' + tmp, '--no-sandbox'] });
try {
  let sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  await sw.evaluate((u) => chrome.storage.local.set({ crmUrl: u, etiquetas: [] }), 'http://localhost:' + port);
  for (let i = 0; i < 30 && !(await sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).length)); i++) await new Promise((r) => setTimeout(r, 200));
  ok(await sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).length === 1), 'el puente queda registrado en la dirección del CRM');
  const crm = await ctx.newPage(); await crm.goto('http://localhost:' + port + '/');
  const wa = await ctx.newPage();
  await wa.route('https://web.whatsapp.com/**', (r) => r.fulfill({ contentType: 'text/html', body: WA }));
  await wa.goto('https://web.whatsapp.com/');
  await wa.waitForSelector('#bm-panel h3', { timeout: 15000 });
  ok((await wa.textContent('#bm-panel h3')) === 'Prueba Meta', 'el panel encuentra el lead por el teléfono del chat');
  ok((await wa.textContent('#bm-panel .st')) === 'Nuevo', 'muestra el estatus');
  await wa.click('#bm-panel .btn:text("Respondió")');
  await wa.waitForSelector('#bm-panel .msg:text("Registrado")');
  ok((await wa.textContent('#bm-panel .st')) === 'Contactado', 'registrar «Respondió» actualiza el estatus mostrado');
  await wa.click('#bm-panel .tg:text("Pidió precio")');
  await wa.waitForSelector('#bm-panel .tg.on:text("Pidió precio")');
  await wa.selectOption('#bm-panel select', 'Por agendar');
  await wa.waitForSelector('#bm-panel .msg:text("Estatus: Por agendar")');
  await wa.fill('#bm-panel textarea', 'Quiere ver la Outlander el sábado');
  await wa.click('#bm-panel .btn:text("Guardar nota")');
  await wa.waitForSelector('#bm-panel .msg:text("Nota guardada")');
  await wa.click('#bm-panel .btn:text("En 3 días")');
  await wa.waitForSelector('#bm-panel .msg:text("Tarea creada")');
  await wa.waitForSelector('#bm-panel .s:text("Desde WhatsApp")');
  // insignias, barra, filtro, agenda, cola, encabezado, pipeline
  await wa.waitForSelector('#pane-side [role=listitem]:nth-child(2) .bm-b');
  ok((await wa.textContent('#pane-side [role=listitem]:nth-child(2) .bm-b')) === 'Por agendar', 'insignia por nombre en la lista de chats');
  ok((await wa.textContent('#pane-side [role=listitem]:nth-child(1) .bm-b')) !== '', 'insignia por número en la lista de chats');
  ok((await wa.$$('#pane-side [role=listitem]:nth-child(3) .bm-b')).length === 0, 'sin insignia si no está en el CRM');
  ok(await wa.isVisible('#bm-bar .bc:text("Citas mañana")'), 'barra de estatus con contadores');
  ok((await wa.textContent('#bm-hd .st')) !== '', 'estatus en el encabezado del chat');
  await wa.click('#bm-bar .bc:text("Citas mañana")');
  await wa.waitForSelector('#pane-side [role=listitem]:nth-child(3).bm-dim');
  ok(!(await wa.$eval('#pane-side [role=listitem]:nth-child(2)', (e) => e.classList.contains('bm-dim'))), 'el filtro resalta los chats del estatus y atenúa el resto');
  ok(/Luis Ejemplo/.test(await wa.textContent('#bm-panel .b')), 'el filtro lista los leads en el panel');
  await wa.click('#bm-bar .bc:text("Todos")');
  await wa.click('#bm-rail .rb[data-t=agenda]');
  await wa.waitForSelector('#bm-panel .dia:text("Mañana")');
  ok(true, 'agenda con las citas de mañana');
  await wa.click('#bm-rail .rb[data-t=cola]');
  await wa.waitForSelector('#bm-panel .q:has-text("Luis Ejemplo")');
  await wa.click('#bm-panel .q:has-text("Luis Ejemplo")');
  await wa.waitForFunction(() => document.querySelector('#bm-panel h3') && document.querySelector('#bm-panel h3').textContent === 'Luis Ejemplo');
  ok((await wa.textContent('#sb')).includes('17875550123'), 'abrir chat desde la cola usa la búsqueda de WhatsApp (sin escribir en el chat)');
  await wa.waitForSelector('#bm-cita');
  if (process.env.SHOTS) { await wa.setViewportSize({ width: 1400, height: 860 }); await wa.waitForTimeout(300); await wa.screenshot({ path: path.join(process.env.SHOTS, 'ext-wa.png') }); }
  await wa.fill('#bm-cita', MAN2 + 'T15:30');
  await wa.click('#bm-panel .btn:text("Se agendó")');
  await wa.waitForSelector('#bm-panel .msg:text("Cita guardada")');
  await wa.click('#bm-hd .hb:text("Siguiente")');
  await wa.waitForFunction(() => document.querySelector('#bm-panel h3') && document.querySelector('#bm-panel h3').textContent === 'Prueba Meta');
  ok(true, 'botón Siguiente abre el próximo lead de la cola');
  await wa.click('#bm-rail .rb[data-t=pipe]');
  await wa.waitForSelector('#bm-pipe .pc:has-text("Luis Ejemplo")');
  if (process.env.SHOTS) await wa.screenshot({ path: path.join(process.env.SHOTS, 'ext-pipe.png') });
  await wa.dragAndDrop('#bm-pipe .pc:has-text("Luis Ejemplo")', '#bm-pipe .pcol[data-e="Contactado"]');
  await wa.waitForSelector('#bm-pipe .pcol[data-e="Contactado"] .pc:has-text("Luis Ejemplo")');
  await wa.click('#bm-pipe .px');
  await wa.click('#bm-rail .rb[data-t=min]');
  ok(!(await wa.isVisible('#bm-panel')) && await wa.isVisible('#bm-rail'), 'el panel se esconde y queda el riel');
  await wa.click('#bm-rail .rb[data-t=lead]');
  const c = await crm.evaluate(() => window.__c);
  ok(c.some((x) => x[0] === 'upd' && x[1] === 'L3' && x[2].citaFecha === MAN2 + 'T15:30' && x[2].etapa === 'Confirmación de cita'), 'agendar guarda la cita y pasa a Confirmación de cita');
  await new Promise((r) => setTimeout(r, 600));
  ok((await crm.evaluate(() => window.__c)).some((x) => x[0] === 'upd' && x[1] === 'L3' && x[2].etapa === 'Contactado'), 'arrastrar en el pipeline cambia el estatus en el CRM');
  ok(c.find((x) => x[0] === 'tarea')[2].tipo === 'Llamada' && /^\d{4}-\d{2}-\d{2}$/.test(c.find((x) => x[0] === 'tarea')[2].fecha), 'el CRM recibió la tarea con fecha');
  ok(JSON.stringify(c[0]) === '["intento","L1","WhatsApp","Respondió"]', 'el CRM recibió el intento de WhatsApp');
  ok(c[1][2].etiquetas === 'ad_id.1, Pidió precio', 'el CRM recibió la etiqueta sin perder las de Meta');
  ok(c[2][2].etapa === 'Por agendar', 'el CRM recibió el cambio de estatus');
  ok(c.find((x) => x[0] === 'nota' && /Outlander/.test(x[2])), 'el CRM recibió la nota');
  // contacto que no está en el CRM
  await wa.evaluate(() => { document.querySelector('#main').innerHTML = '<header><span title="Otro">x</span></header><div data-id="false_17870000000@c.us_X"></div>'; });
  await wa.waitForSelector('#bm-panel .vacio:text("No encontré este chat")');
  ok(true, 'avisa cuando el contacto no está en el CRM');
  await wa.fill('#bm-panel input[placeholder^="Nombre"]', 'Luis');
  await wa.waitForSelector('#bm-panel .q:has-text("Luis Ejemplo") .btn');
  ok(true, 'buscar el lead a mano desde el panel');
  // chat sin número (@lid) con un nombre parecido: sugiere y se vincula en este equipo
  await wa.evaluate(() => { document.querySelector('#main').innerHTML = '<header><span title="Carmen Rivera">x</span></header><div data-id="false_9988776655443@lid_A"></div>'; });
  await wa.waitForSelector('#bm-panel .q:has-text("Carmen Rivera Prueba") .btn');
  await wa.click('#bm-panel .q:has-text("Carmen Rivera Prueba") .btn');
  await wa.waitForSelector('#bm-panel .msg:text("Vinculado en este equipo")');
  ok((await wa.textContent('#bm-panel h3')) === 'Carmen Rivera Prueba', 'vincular un chat sin número a su lead');
  await wa.evaluate(() => { document.querySelector('#main').innerHTML = '<header><span title="Otra">x</span></header>'; });
  await wa.waitForSelector('#bm-panel .vacio:text("No encontré este chat")');
  await wa.evaluate(() => { document.querySelector('#main').innerHTML = '<header><span title="Carmen Rivera">x</span></header>'; });
  await wa.waitForFunction(() => document.querySelector('#bm-panel h3') && document.querySelector('#bm-panel h3').textContent === 'Carmen Rivera Prueba');
  ok(true, 'el vínculo se recuerda al volver a ese chat');
  // chat con número que no está en el CRM: vincular guarda el número como WhatsApp del lead
  await wa.evaluate(() => { document.querySelector('#main').innerHTML = '<header><span title="Otro">x</span></header><div data-id="false_17870000000@c.us_X"></div>'; });
  await wa.waitForSelector('#bm-panel .vacio:text("No encontré este chat")');
  await wa.click('#bm-panel .btn:text("Crear lead con este chat")');
  await wa.waitForSelector('#bm-panel .msg:text("Lead creado")');
  const cr = (await crm.evaluate(() => window.__c)).find((x) => x[0] === 'crear')[1];
  ok(cr.telefono === '+17870000000' && cr.canal === 'WhatsApp', 'crear lead desde el chat con el teléfono del chat');
  ok(await crm.evaluate(() => S.leads.length === 4), 'el lead nuevo queda en la lista del CRM');
  // vincular un chat con número a un lead existente: el número queda como su WhatsApp
  await wa.evaluate(() => { document.querySelector('#main').innerHTML = '<header><span title="Alguien">x</span></header><div data-id="false_17879990000@c.us_Q"></div>'; });
  await wa.waitForSelector('#bm-panel .vacio:text("No encontré este chat")');
  await wa.fill('#bm-panel input[placeholder^="Nombre"]', 'Luis');
  await wa.click('#bm-panel .q:has-text("Luis Ejemplo") .btn');
  await wa.waitForSelector('#bm-panel .msg:text("número quedó como WhatsApp")');
  ok((await crm.evaluate(() => window.__c)).some((x) => x[0] === 'upd' && x[1] === 'L3' && x[2].whatsapp === '+17879990000'), 'vincular por número guarda el WhatsApp del lead en el CRM');
  // página irreconocible
  await wa.evaluate(() => { document.querySelector('#main').innerHTML = '<div>raro</div>'; });
  await wa.waitForSelector('#bm-panel .pie.mal');
  ok(true, 'avisa cuando no puede leer el chat y ofrece el diagnóstico');
  // CRM cerrado
  await crm.close();
  await wa.evaluate(() => { document.querySelector('#main').innerHTML = '<header><span title="Prueba Meta">x</span></header><div data-id="false_17875550199@c.us_Y"></div>'; });
  await wa.waitForSelector('#bm-panel .vacio:text("Abre el CRM")');
  ok(true, 'avisa cuando la pestaña del CRM no está abierta');
} finally { await ctx.close(); srv.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
console.log('EXTENSIÓN OK');
