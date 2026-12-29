// Página pública de solo lectura: lee un resumen sin datos personales (no necesita iniciar sesión).
const N = window.NEGOCIO || {}, FB = N.firebase || {}, VER = 'https://www.gstatic.com/firebasejs/10.14.1/';
let getDoc, doc, db;
async function conecta() {
  if (db) return;
  if (!FB.apiKey || !FB.projectId) { const d = await import('./demo.js'); ({ getDoc, doc, db } = d); return; } // demostración: lee lo publicado en este mismo navegador
  const [A, F] = await Promise.all([import(VER + 'firebase-app.js'), import(VER + 'firebase-firestore.js')]);
  getDoc = F.getDoc; doc = F.doc; db = F.getFirestore(A.initializeApp(FB));
}
const el = document.getElementById('pubBody');
const key = new URLSearchParams(location.search).get('k') || location.hash.replace(/^#k=/, '');
let snap = null, cur = 'mes', tab = 'res', lf = { q: '', e: '', k: '', n: 50, open: {} }, lista = [];

function pinta() {
  const f = new Date(snap.publicado);
  const n = new Date(), hh = (d) => d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
  const nota = 'Datos al ' + f.toLocaleDateString('es') + ' ' + hh(f) + ' · revisado a las ' + hh(n) + ':' + String(n.getSeconds()).padStart(2, '0');
  const tabs = '<div class="pills" style="margin-bottom:14px"><button type="button" class="pill' + (tab === 'res' ? ' on' : '') + '" data-tab="res">Resultados</button><button type="button" class="pill' + (tab === 'leads' ? ' on' : '') + '" data-tab="leads">Leads</button></div>';
  if (tab === 'leads') {
    const L = window.Vista.leadsHtml(snap.leads || [], lf); lista = L.lista;
    el.innerHTML = tabs + '<div class="cl-bar"><span class="sp"></span><span class="user">' + nota + '</span><button class="btn s" id="cliRef">Actualizar</button></div>' + L.html;
    const q = document.getElementById('lfQ'); if (lf.foco) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
  } else el.innerHTML = tabs + window.Vista.bar(cur, nota, true) + window.Vista.html(snap.periodos[cur]);
}
async function copia(txt) {
  try { await navigator.clipboard.writeText(txt); } catch (e) { const t = document.createElement('textarea'); t.value = txt; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); }
  const m = document.createElement('div'); m.className = 'toast'; m.textContent = 'Copiado'; document.body.appendChild(m); setTimeout(() => m.remove(), 1400);
}
async function carga() {
  if (!key) { el.innerHTML = '<div class="load">Falta la clave del enlace. Pide el enlace completo.</div>'; return; }
  try {
    await conecta();
    const d = await getDoc(doc(db, 'publico', key));
    if (!d.exists()) { el.innerHTML = '<div class="load">Este enlace no es válido o todavía no se ha publicado.</div>'; return; }
    snap = JSON.parse(d.data().json); snap.leads = [];
    const partes = await Promise.all(Array.from({ length: snap.trozos || 0 }, (_, i) => getDoc(doc(db, 'publico', key + '_l' + i))));
    partes.forEach((p) => { if (p.exists()) snap.leads = snap.leads.concat(JSON.parse(p.data().json)); });
    snap.leads.forEach((l, i) => { l._i = i; });
    document.getElementById('pubT').textContent = 'Resultados · ' + (snap.cliente || '');
    pinta();
  } catch (e) { el.innerHTML = '<div class="load">No se pudo cargar. Intenta de nuevo en un momento.</div>'; }
}
el.addEventListener('input', (e) => { if (e.target.id === 'lfQ') { lf.q = e.target.value; lf.n = 50; lf.foco = true; pinta(); } });
el.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.tab) { tab = b.dataset.tab; pinta(); }
  else if (b.dataset.k !== undefined) { lf.k = b.dataset.k; lf.n = 50; lf.foco = false; pinta(); }
  else if (b.dataset.e !== undefined) { lf.e = b.dataset.e; lf.n = 50; lf.foco = false; pinta(); }
  else if (b.dataset.h !== undefined) { lf.open[b.dataset.h] = !lf.open[b.dataset.h]; lf.foco = false; pinta(); }
  else if (b.dataset.cp !== undefined) copia(window.Vista.filaTexto(lista[+b.dataset.cp]));
  else if (b.id === 'lfCopyAll') copia(lista.map(window.Vista.filaTexto).join('\n'));
  else if (b.id === 'lfMore') { lf.n += 100; pinta(); }
  else if (b.dataset.p) { cur = b.dataset.p; pinta(); }
  else if (b.id === 'cliRef') { b.disabled = true; b.textContent = 'Actualizando…'; carga(); }
});
carga();
setInterval(() => { if (!document.hidden) carga(); }, 300000);
