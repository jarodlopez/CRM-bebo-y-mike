// Página pública de solo lectura: lee un resumen sin datos personales (no necesita iniciar sesión).
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getFirestore, doc, getDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const db = getFirestore(initializeApp({
  apiKey: "AIzaSyAiGCI0QpjJn5EB_m2a0Ndzvjwvf8S87Sw",
  authDomain: "crmbeboymike.firebaseapp.com",
  projectId: "crmbeboymike",
  storageBucket: "crmbeboymike.firebasestorage.app",
  messagingSenderId: "827986815532",
  appId: "1:827986815532:web:06277b5717253887ae7f89"
}));
const el = document.getElementById('pubBody');
const key = new URLSearchParams(location.search).get('k') || location.hash.replace(/^#k=/, '');
let snap = null, cur = 'mes';

function pinta() {
  const f = new Date(snap.publicado);
  const n = new Date(), hh = (d) => d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
  const nota = 'Datos al ' + f.toLocaleDateString('es') + ' ' + hh(f) + ' · revisado a las ' + hh(n) + ':' + String(n.getSeconds()).padStart(2, '0');
  el.innerHTML = window.Vista.bar(cur, nota, true) + window.Vista.html(snap.periodos[cur]);
}
async function carga() {
  if (!key) { el.innerHTML = '<div class="load">Falta la clave del enlace. Pide el enlace completo.</div>'; return; }
  try {
    const d = await getDoc(doc(db, 'publico', key));
    if (!d.exists()) { el.innerHTML = '<div class="load">Este enlace no es válido o todavía no se ha publicado.</div>'; return; }
    snap = JSON.parse(d.data().json);
    document.getElementById('pubT').textContent = 'Operación · ' + (snap.cliente || '');
    pinta();
  } catch (e) { el.innerHTML = '<div class="load">No se pudo cargar. Intenta de nuevo en un momento.</div>'; }
}
el.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.p) { cur = b.dataset.p; pinta(); }
  else if (b.id === 'cliRef') { b.disabled = true; b.textContent = 'Actualizando…'; carga(); }
});
carga();
setInterval(() => { if (!document.hidden) carga(); }, 300000);
