// Página del dealer: ve las citas y marca quién asistió y quién compró, sin iniciar sesión y sin abrir la hoja.
// Se entra con la clave del enlace (…/citas.html?k=<clave>). Abrirla solo lee; únicamente los botones escriben (en Asistencia y Cierre - Pago).
import { SHEET_URL } from './hoja-url.js';

const el = document.getElementById('citas'), clave = new URLSearchParams(location.search).get('k') || '';
const IC = { si: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>', no: '<circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/>',
  compro: '<path d="M3 13l2-6h14l2 6v5h-3M6 18H3v-5h18"/><circle cx="7.5" cy="18" r="1.8"/><circle cx="16.5" cy="18" r="1.8"/>', ref: '<path d="M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16M3 21v-5h5"/>' };
const OP = [['si', 'Asistió'], ['compro', 'Compró'], ['no', 'No asistió']], TXT = { si: 'Asistió', compro: 'Asistió y compró', no: 'No asistió' };
const DIA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'], MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const ic = (n) => '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + IC[n] + '</svg>';
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let D = null, cambia = '', guarda = {}, falla = {}, leida = null; // cambia = cita que se está corrigiendo · guarda/falla = citas que se están enviando o dieron error

async function pide(action, mas) {
  const r = await fetch(SHEET_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ action, clave }, mas)) });
  const j = await r.json(); if (!j.ok) throw Object.assign(new Error(j.error), { deLaHoja: true });
  return j.result;
}
function cuando(c) {
  const p = c.split(/[-T:]/).map(Number), d = new Date(p[0], p[1] - 1, p[2]), dif = Math.round((d - new Date(...D.hoy.split('-').map((x, i) => (i === 1 ? x - 1 : +x)))) / 864e5);
  const dia = dif === 0 ? 'Hoy' : dif === 1 ? 'Mañana' : dif === -1 ? 'Ayer' : DIA[d.getDay()] + ' ' + p[2] + ' ' + MES[p[1] - 1];
  return dia + (p.length > 3 ? ' · ' + (p[3] % 12 || 12) + ':' + String(p[4]).padStart(2, '0') + (p[3] < 12 ? ' am' : ' pm') : '');
}
function tarjeta(c) {
  const futura = c.cita.substring(0, 10) > D.hoy, bot = !futura && (!c.estado || cambia === c.id);
  return '<div class="ci-c' + (c.estado ? ' ' + c.estado : '') + '" data-id="' + esc(c.id) + '"><div class="ci-h"><b>' + esc(c.nombre) + '</b><span>' + cuando(c.cita) + '</span></div>' +
    '<small>' + esc([c.vehiculo, c.vendedor && 'con ' + c.vendedor].filter(Boolean).join(' · ') || 'Sin vehículo anotado') + '</small>' +
    (guarda[c.id] ? '<div class="ci-g">Guardando…</div>' : bot ? '<div class="ci-b">' + OP.map((o) => '<button type="button" class="' + o[0] + (c.estado === o[0] ? ' on' : '') + '" data-v="' + o[0] + '">' + ic(o[0]) + o[1] + '</button>').join('') + '</div>'
      : c.estado ? '<div class="ci-e">' + ic(c.estado) + '<b>' + TXT[c.estado] + '</b><button type="button" class="lnk" data-cambia="1">Cambiar</button></div>' : '') +
    (falla[c.id] ? '<div class="ci-x" role="alert">' + esc(falla[c.id]) + '</div>' : '') + '</div>';
}
function pinta() {
  const L = D.citas, dia = (c) => c.cita.substring(0, 10), faltan = L.filter((c) => dia(c) <= D.hoy && !c.estado).sort((a, b) => (dia(a) === D.hoy) - (dia(b) === D.hoy) || 0);
  const G = [['Citas de hoy', faltan.filter((c) => dia(c) === D.hoy)], ['Días anteriores, por marcar', faltan.filter((c) => dia(c) < D.hoy).reverse()], ['Próximas', L.filter((c) => dia(c) > D.hoy)], ['Ya marcadas', L.filter((c) => dia(c) <= D.hoy && c.estado).reverse()]];
  el.innerHTML = '<div class="ci-t"><p>' + (faltan.length ? '<b>' + faltan.length + (faltan.length === 1 ? ' cita' : ' citas') + ' por marcar.</b> Toca lo que pasó con cada una.' : 'No hay citas por marcar.') + '</p><button type="button" class="btn s" id="ciRef">' + ic('ref') + 'Actualizar</button></div>' +
    G.map((g) => (g[1].length ? '<h2>' + g[0] + ' <em>' + g[1].length + '</em></h2>' + g[1].map(tarjeta).join('') : '')).join('');
}
async function carga() {
  if (!clave) { el.innerHTML = '<div class="load">Falta la clave del enlace. Pide el enlace completo.</div>'; return; }
  try { D = await pide('citas'); leida = Date.now(); pinta(); }
  catch (e) {
    if (D) return; // ya hay citas en pantalla: se dejan
    el.innerHTML = '<div class="load">' + (e.deLaHoja ? (/iniciar? sesi[oó]n|Inicia sesi/i.test(e.message) ? 'Este enlace todavía no está activo.' : esc(e.message)) : 'No se pudieron cargar las citas. Revisa tu conexión.') + '<br><button type="button" class="btn" id="ciRef">Intentar de nuevo</button></div>';
  }
}
el.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'ciRef') { b.disabled = true; b.textContent = 'Actualizando…'; await carga(); if (D) pinta(); return; }
  const c = D.citas.find((x) => x.id === b.closest('.ci-c').dataset.id);
  if (b.dataset.cambia) { cambia = c.id; pinta(); return; }
  guarda[c.id] = 1; delete falla[c.id]; pinta();
  try { c.estado = (await pide('marcarCita', { id: c.id, valor: b.dataset.v })).estado; cambia = ''; }
  catch (x) { falla[c.id] = x.deLaHoja ? x.message : 'No se guardó. Revisa tu conexión e intenta otra vez.'; }
  delete guarda[c.id]; pinta();
});
carga();
const alDia = () => { if (!document.hidden && !cambia && !Object.keys(guarda).length && Date.now() - leida > 240000) carga(); };
setInterval(alDia, 60000); document.addEventListener('visibilitychange', alDia);
