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
ok(L.conEtiqueta('ad_id.1', 'Pidió precio') === 'ad_id.1, Pidió precio' && L.conEtiqueta('a, b', 'b') === 'a, b', 'añadir etiqueta sin repetir');
ok(L.sinEtiqueta('a, b, c', 'b') === 'a, c', 'quitar etiqueta');

// 2) navegador: extensión (copia con localhost permitido) + WhatsApp falso + CRM falso con puente.js real
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bmext-'));
fs.cpSync(EXT, tmp, { recursive: true });
const mf = JSON.parse(fs.readFileSync(path.join(tmp, 'manifest.json'), 'utf8'));
mf.host_permissions.push('http://localhost/*'); fs.writeFileSync(path.join(tmp, 'manifest.json'), JSON.stringify(mf));
const calls = [];
const CRM = `<!DOCTYPE html><meta charset=utf-8><title>CRM</title><script>
window.S={leads:[{id:'L1',nombre:'Prueba Meta',telefono:'+1 787-555-0199',etapa:'Nuevo',etiquetas:'ad_id.1',vehiculo:'Outlander',intentos:0,ultimoContacto:'',ultResultado:''}],stages:['Nuevo','Intentando contacto','Contactado','Por agendar'],resultados:{WhatsApp:['Respondió','Sin respuesta']},resAgendar:'Pidió agendar'};
function cp(o){return JSON.parse(JSON.stringify(o))}
window.api={
 registrarIntento:async(id,t,r)=>{window.__c.push(['intento',id,t,r]);const l=S.leads[0];l.intentos++;l.ultResultado=t+': '+r;l.etapa=r==='Respondió'?'Contactado':l.etapa;return cp(l)},
 updateLead:async(id,p)=>{window.__c.push(['upd',id,p]);Object.assign(S.leads[0],p);return cp(S.leads[0])},
 addNote:async(id,t)=>{window.__c.push(['nota',id,t]);return cp(S.leads[0])}};window.__c=[];</script><script src="/puente.js"></script>`;
const WA = `<!DOCTYPE html><meta charset=utf-8><title>WA</title><div id=app><div id=main><header><span title="Prueba Meta">Prueba Meta</span></header><div data-id="false_17875550199@c.us_3EB0AA">hola</div></div></div>`;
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
  await sw.evaluate(async (o) => { try { await chrome.scripting.unregisterContentScripts({ ids: ['bm-puente'] }); } catch (e) {} await chrome.scripting.registerContentScripts([{ id: 'bm-puente', matches: [o + '/*'], js: ['bridge.js'], runAt: 'document_idle' }]); }, 'http://localhost');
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
  const c = await crm.evaluate(() => window.__c);
  ok(JSON.stringify(c[0]) === '["intento","L1","WhatsApp","Respondió"]', 'el CRM recibió el intento de WhatsApp');
  ok(c[1][2].etiquetas === 'ad_id.1, Pidió precio', 'el CRM recibió la etiqueta sin perder las de Meta');
  ok(c[2][2].etapa === 'Por agendar', 'el CRM recibió el cambio de estatus');
  ok(c[3][0] === 'nota' && /Outlander/.test(c[3][2]), 'el CRM recibió la nota');
  // contacto que no está en el CRM
  await wa.evaluate(() => { document.querySelector('[data-id]').setAttribute('data-id', 'false_17870000000@c.us_X'); document.querySelector('header span').setAttribute('title', 'Otro'); });
  await wa.waitForSelector('#bm-panel .vacio:text("no está en el CRM")');
  ok(true, 'avisa cuando el contacto no está en el CRM');
  // CRM cerrado
  await crm.close();
  await wa.evaluate(() => { document.querySelector('[data-id]').setAttribute('data-id', 'false_17875550199@c.us_Y'); });
  await wa.waitForSelector('#bm-panel .vacio:text("Abre el CRM")');
  ok(true, 'avisa cuando la pestaña del CRM no está abierta');
} finally { await ctx.close(); srv.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
console.log('EXTENSIÓN OK');
