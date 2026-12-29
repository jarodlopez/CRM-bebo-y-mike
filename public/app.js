// Conexión: Firebase (login y Firestore) con los datos de config.js; si están vacíos, modo demostración (demo.js).
import { createApi, segPendiente, tareaViva, citaViva, vencidoDe, topeLlamadas, llamadasSinResp, waPrimero, conWaPrimero, intentosDe, horasLlamada, otraHora, primerContacto, respaldoFilas, FRANJAS } from './core.js';

const FB = (window.NEGOCIO && window.NEGOCIO.firebase) || {}, DEMO = !FB.apiKey || !FB.projectId;
const VER = 'https://www.gstatic.com/firebasejs/10.14.1/';
const $$ = (id) => document.getElementById(id);
const msg = (t) => { $$('lgErr').textContent = t || ''; };

// las mismas reglas de la cola: qué seguimiento, tarea y cita siguen en pie, cuántas llamadas van sin respuesta y a qué hora conviene llamar
Object.assign(window, { segPend: segPendiente, tareaViva, citaViva, vencidoDe, topeLlamadas, llamadasSinResp, waPrimero, conWaPrimero, intentosDe, horasLlamada, otraHora, primerContacto, respaldoFilas, FRANJAS });

/** La interfaz llama a window.api.<función>(...) y recibe una promesa. fs = las funciones de Firestore, o las del modo demostración. */
function conecta(fs, db, getEmail) {
  const core = createApi({ fs, db, getEmail,
    // cambios que hizo otra persona en los leads: la interfaz los recibe sin recargar
    onLive: (cambios) => window.dispatchEvent(new CustomEvent('leadsvivos', { detail: JSON.parse(JSON.stringify(cambios)) })) });
  // contenido de la guía de llamada: un solo documento kb/guia, guardado como texto JSON
  window.kbLoad = async () => { const d = await fs.getDoc(fs.doc(db, 'kb', 'guia')); return d.exists() ? JSON.parse(d.data().json) : null; };
  window.kbSave = (k) => fs.setDoc(fs.doc(db, 'kb', 'guia'), { json: JSON.stringify(k), actualizado: new Date().toISOString() });
  const CAMBIAN = ['updateLead', 'addNote', 'logActivity', 'registrarIntento', 'createLead', 'bulkUpdate', 'bulkLog', 'importCsv', 'deleteLeads', 'reactivarLeads'];
  window.api = {};
  Object.keys(core).forEach((k) => {
    window.api[k] = async (...args) => {
      try {
        const r = await core[k](...args);
        if (CAMBIAN.indexOf(k) !== -1) window.dispatchEvent(new Event('datoscambiaron'));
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
}

async function demostracion() {
  const d = await import('./demo.js');
  conecta(d, d.db, () => 'demo');
  document.documentElement.classList.add('demo');
  $$('demoBar').classList.remove('hide'); $$('logoutBtn').classList.add('hide');
  $$('demoBtn').addEventListener('click', () => {
    if (!confirm('¿Volver a los leads de ejemplo? Se borra lo que hayas cambiado en la demostración.')) return;
    d.reinicia(); location.reload();
  });
  $$('login').classList.add('hide');
  window.load();
}

const FRIENDLY = {
  'auth/invalid-credential': 'Correo o contraseña incorrectos',
  'auth/wrong-password': 'Correo o contraseña incorrectos',
  'auth/user-not-found': 'Correo o contraseña incorrectos',
  'auth/invalid-email': 'Correo no válido',
  'auth/too-many-requests': 'Demasiados intentos. Espera unos minutos',
  'auth/network-request-failed': 'Sin conexión. Revisa tu internet'
};
async function conFirebase() {
  const [{ initializeApp }, A, F] = await Promise.all([import(VER + 'firebase-app.js'), import(VER + 'firebase-auth.js'), import(VER + 'firebase-firestore.js')]);
  const app = initializeApp(FB), auth = A.getAuth(app);
  conecta(F, F.getFirestore(app), () => (auth.currentUser ? auth.currentUser.email : ''));
  let started = false;
  A.onAuthStateChanged(auth, (u) => {
    if (u) {
      $$('login').classList.add('hide');
      if (!started) { started = true; window.load(); }
    } else {
      started = false;
      $$('login').classList.remove('hide');
    }
  });
  $$('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    msg(''); $$('lgBtn').disabled = true; $$('lgBtn').textContent = 'Entrando…';
    try {
      await A.signInWithEmailAndPassword(auth, $$('lgEmail').value.trim(), $$('lgPass').value);
      $$('lgPass').value = '';
    } catch (err) {
      msg(FRIENDLY[err.code] || 'No se pudo iniciar sesión');
    }
    $$('lgBtn').disabled = false; $$('lgBtn').textContent = 'Entrar';
  });
  $$('lgReset').addEventListener('click', async () => {
    const em = $$('lgEmail').value.trim();
    if (!em) { msg('Escribe tu correo arriba y vuelve a pulsar'); return; }
    try { await A.sendPasswordResetEmail(auth, em); msg('Te enviamos un correo para restablecer la contraseña'); }
    catch (err) { msg(FRIENDLY[err.code] || 'No se pudo enviar el correo'); }
  });
  $$('logoutBtn').addEventListener('click', () => A.signOut(auth));
  window.addEventListener('authfail', async (e) => { await A.signOut(auth); msg(e.detail); });
}
(DEMO ? demostracion() : conFirebase()).catch((e) => { console.error(e); msg(DEMO ? 'No se pudo abrir la demostración. Recarga la página.' : 'No se pudo conectar. Revisa tu internet y recarga la página.'); });
