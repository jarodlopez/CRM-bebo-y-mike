import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, setDoc, getDocs, query, where, writeBatch, increment, onSnapshot }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { createApi, segPendiente, tareaViva, citaViva, vencidoDe, topeLlamadas, llamadasSinResp, waPrimero, conWaPrimero, intentosDe, horasLlamada, otraHora, primerContacto, respaldoFilas, FRANJAS } from "./core.js";
import { createSheetSync } from "./sheet.js";
import { SHEET_URL } from "./hoja-url.js";

const firebaseConfig = {
  apiKey: "AIzaSyAiGCI0QpjJn5EB_m2a0Ndzvjwvf8S87Sw",
  authDomain: "crmbeboymike.firebaseapp.com",
  projectId: "crmbeboymike",
  storageBucket: "crmbeboymike.firebasestorage.app",
  messagingSenderId: "827986815532",
  appId: "1:827986815532:web:06277b5717253887ae7f89"
};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const core = createApi({
  fs: { collection, doc, getDocs, query, where, writeBatch, increment, onSnapshot },
  db,
  getEmail: () => (auth.currentUser ? auth.currentUser.email : ''),
  // cambios que hizo otra persona en los leads: la interfaz los recibe sin recargar
  onLive: (cambios) => window.dispatchEvent(new CustomEvent('leadsvivos', { detail: JSON.parse(JSON.stringify(cambios)) }))
});

// Contenido de la guía de llamada: un solo documento kb/guia, guardado como texto JSON
window.kbLoad = async () => { const d = await getDoc(doc(db, 'kb', 'guia')); return d.exists() ? JSON.parse(d.data().json) : null; };
window.kbSave = (k) => setDoc(doc(db, 'kb', 'guia'), { json: JSON.stringify(k), actualizado: new Date().toISOString() });

// Bandeja: leads que manda la hoja (colección bandeja). Se cargan a leads solo los que escojas.
const LEAD_FIELDS = ['fecha', 'nombre', 'correo', 'origen', 'formulario', 'canal', 'etapa', 'propietario', 'etiquetas',
  'telefono', 'telefono2', 'whatsapp', 'prioridad', 'ultimoContacto', 'proximo', 'historial',
  'vehiculo', 'citaFecha', 'proxAccion', 'reactivado', 'asistencia', 'cierre'];
window.bandejaLoad = async (idsConocidos) => { // idsConocidos: ids de leads ya cargados (evita leer de nuevo toda la colección)
  const [b, l] = await Promise.all([getDocs(collection(db, 'bandeja')), idsConocidos ? null : getDocs(collection(db, 'leads'))]);
  const ids = idsConocidos ? new Set(idsConocidos) : new Set(l.docs.map((d) => d.id));
  return b.docs.map((d) => ({ ...d.data(), id: d.id, cargado: ids.has(d.id) }));
};
const hoyKey = () => { const n = new Date(); return n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0') + '-' + String(n.getDate()).padStart(2, '0'); };
window.bandejaCargar = async (items) => {
  const l = await getDocs(collection(db, 'leads'));
  const ids = new Set(l.docs.map((d) => d.id));
  const nuevos = items.filter((x) => !ids.has(x.id)); // los que ya están no se tocan
  for (let i = 0; i < nuevos.length; i += 400) {
    const wb = writeBatch(db);
    nuevos.slice(i, i + 400).forEach((x) => {
      const d = {};
      const ALIAS = { propietario: 'vendedor', formulario: 'fuente', ultimoContacto: 'ultimo', historial: 'notas' };
      LEAD_FIELDS.forEach((k) => { d[k] = String(x[k] || x[ALIAS[k]] || ''); });
      // lo que la hoja trae y el lead no tiene como campo se guarda en el historial para no perder nada
      const SKIP = new Set(['id', 'cargado', 'mes', 'ultimoContacto', 'ultimo', 'notas', 'vendedor', 'fuente', ...LEAD_FIELDS]);
      const extra = Object.keys(x).filter((k) => !SKIP.has(k) && x[k] !== '' && x[k] != null && typeof x[k] !== 'object').map((k) => k + ': ' + x[k]);
      if (extra.length) d.historial = (d.historial ? d.historial + '\n' : '') + 'Datos de la hoja: ' + extra.join(' | ');
      if (!d.etapa || d.etapa === 'Registrado' || d.etapa === 'Lead nuevo') d.etapa = 'Nuevo';
      d.intentos = 0;
      d.cargado = hoyKey(); // día de carga al CRM (la fecha del formulario puede ser mucho más vieja)
      wb.set(doc(db, 'leads', x.id), d);
    });
    await wb.commit();
  }
  return nuevos.length;
};

// ---- Envío a la hoja de Invicta (Apps Script apps-script/Code.gs) ----
const ls = { getItem: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
  setItem: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* bloqueado */ } } };
const sheetUrl = () => SHEET_URL || ls.getItem('sheetUrl') || '';
const SHEET_LABEL = { off: 'Hoja: conectar', pending: 'Hoja: pendiente…', sync: 'Hoja: enviando…', ok: 'Hoja: al día', error: 'Hoja: error' };
const sheet = createSheetSync({
  getUrl: sheetUrl, getToken: () => auth.currentUser.getIdToken(), api: core, storage: ls,
  onStatus: (state, text, n) => {
    const b = document.getElementById('sheetBtn'); if (!b) return;
    b.textContent = SHEET_LABEL[state] + (state === 'ok' && text ? ' ' + text : '') + (state === 'error' && n ? ' (' + n + ')' : '');
    b.title = state === 'error' ? text + ' · pulsa para reintentar' : 'Envía a la hoja de Invicta los leads agendados y el Reporte FDL';
    b.classList.toggle('p', state === 'error');
  }
});
window.sheetSync = async () => {
  if (!sheetUrl()) {
    const u = prompt('Pega la URL de la aplicación web de Apps Script (termina en /exec):');
    if (!u || !/^https:\/\/script\.google\.com\/.+\/exec$/.test(u.trim())) { if (u) alert('La URL no es válida'); return; }
    ls.setItem('sheetUrl', u.trim());
  }
  try {
    const r = await sheet.flush(true);
    if (r) alert('Hoja actualizada: ' + r.nuevos + ' nuevos, ' + r.actualizados + ' actualizados, ' + r.dias + ' días del FDL');
  } catch (e) { alert('No se pudo actualizar la hoja: ' + e.message); }
};
// La interfaz también llama a estas dos: traer filas de la hoja y publicar el Reporte FDL
core.traerHoja = () => sheet.traer();
core.publicarInvicta = (mes) => sheet.publicar(mes);
core.moverReactivacion = (dry) => sheet.moverReactivacion(dry);
// Citas del dealer: la clave de su enlace (nueva = la anterior deja de funcionar) y lo que haya marcado desde ahí
core.claveCitas = async (nueva) => (await sheet.accion('claveCitas', { nueva: !!nueva })).clave;
core.traerMarcas = async () => core.aplicarMarcas((await sheet.accion('marcas')).marcas);
// Respaldo automático: el script dice si ya hay uno de hoy; si no, se le mandan todos los leads (los que ya están en pantalla)
core.respaldar = async (leads) => { const e = await sheet.accion('respaldoEstado'); return e.dia === e.hoy ? e : sheet.accion('respaldo', { filas: respaldoFilas(leads) }); };
// Leads de Meta: el script lee la hoja donde Meta los escribe y recuerda qué filas ya se recogieron
core.metaConectar = (url) => sheet.accion('metaConectar', { url: url || '' });
core.metaListo = (ks, activar) => sheet.accion('metaListo', { ks, activar: !!activar });
core.traerMeta = async () => {
  const m = await sheet.accion('metaLeads'), x = m.activa && m.tablas.length ? await core.importDeMeta(m.tablas) : { ids: [], nombres: [], leads: [], vuelven: [], vistas: [], sinColumnas: [] };
  if (x.vistas.length) await core.metaListo(x.vistas).catch(() => {}); // si falla, la próxima vez se reconocen por su ID
  return Object.assign({}, m, x, { tablas: null });
};
// Asistente de la ficha (api/asistente.mjs): solo lee lo que se le manda y contesta; no guarda nada
core.asistente = async (pedido) => {
  const r = await fetch('/api/asistente', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (await auth.currentUser.getIdToken()) }, body: JSON.stringify(pedido) })
    .catch(() => { throw new Error('Sin conexión. Revisa tu internet'); });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || 'El asistente no contestó (' + r.status + ')');
  return j;
};
// Cada cambio marca los leads afectados para mandarlos a la hoja unos segundos después
const MARCA = { updateLead: (r) => [r.id], addNote: (r) => [r.id], logActivity: (r) => [r.id], registrarIntento: (r) => [r.id], createLead: (r) => [r.id],
  bulkUpdate: (r, a) => a[0], bulkLog: (r, a) => a[0], traerMarcas: (r) => r.map((l) => l.id),
  importDeMeta: (r, a) => (a[1] && a[1].probar ? [] : r.ids), traerMeta: (r) => r.ids.concat(r.vuelven.map((l) => l.id)) };

// La interfaz llama a window.api.<función>(...) y recibe una promesa
window.api = {};
// las mismas reglas de la cola: qué seguimiento, tarea y cita siguen en pie, cuántas llamadas van sin respuesta y a qué hora conviene llamar
Object.assign(window, { segPend: segPendiente, tareaViva, citaViva, vencidoDe, topeLlamadas, llamadasSinResp, waPrimero, conWaPrimero, intentosDe, horasLlamada, otraHora, primerContacto, respaldoFilas, FRANJAS });
Object.keys(core).forEach((k) => {
  window.api[k] = async (...args) => {
    try {
      const r = await core[k](...args);
      const ids = MARCA[k] ? MARCA[k](r, args) : [];
      if (ids.length) sheet.mark(ids);
      if (k === 'deleteLeads') sheet.borrar(r.ids);
      // la interfaz recibe copias: si modificara los objetos de la caché de core.js, updateLead no vería el cambio de estatus y no lo registraría
      return r && typeof r === 'object' ? JSON.parse(JSON.stringify(r)) : r;
    } catch (e) {
      if (e && e.code === 'permission-denied') {
        window.dispatchEvent(new CustomEvent('authfail', { detail: 'Tu correo no tiene acceso a este CRM' }));
        throw new Error('Tu correo no tiene acceso a este CRM');
      }
      throw e;
    }
  };
});

const $$ = (id) => document.getElementById(id);
const msg = (t) => { $$('lgErr').textContent = t || ''; };
const FRIENDLY = {
  'auth/invalid-credential': 'Correo o contraseña incorrectos',
  'auth/wrong-password': 'Correo o contraseña incorrectos',
  'auth/user-not-found': 'Correo o contraseña incorrectos',
  'auth/invalid-email': 'Correo no válido',
  'auth/too-many-requests': 'Demasiados intentos. Espera unos minutos',
  'auth/network-request-failed': 'Sin conexión. Revisa tu internet'
};

let started = false;
onAuthStateChanged(auth, (u) => {
  if (u) {
    $$('login').classList.add('hide');
    if (!started) { started = true; window.load(); sheet.start(); }
  } else {
    started = false;
    $$('login').classList.remove('hide');
  }
});

$$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  msg(''); $$('lgBtn').disabled = true; $$('lgBtn').textContent = 'Entrando…';
  try {
    await signInWithEmailAndPassword(auth, $$('lgEmail').value.trim(), $$('lgPass').value);
    $$('lgPass').value = '';
  } catch (err) {
    msg(FRIENDLY[err.code] || 'No se pudo iniciar sesión');
  }
  $$('lgBtn').disabled = false; $$('lgBtn').textContent = 'Entrar';
});
$$('lgReset').addEventListener('click', async () => {
  const em = $$('lgEmail').value.trim();
  if (!em) { msg('Escribe tu correo arriba y vuelve a pulsar'); return; }
  try { await sendPasswordResetEmail(auth, em); msg('Te enviamos un correo para restablecer la contraseña'); }
  catch (err) { msg(FRIENDLY[err.code] || 'No se pudo enviar el correo'); }
});
$$('sheetBtn').addEventListener('click', () => window.sheetSync());
$$('logoutBtn').addEventListener('click', () => signOut(auth));
window.addEventListener('authfail', async (e) => { await signOut(auth); msg(e.detail); });
