import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, setDoc, getDocs, query, where, writeBatch, increment }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { createApi } from "./core.js";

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
  fs: { collection, doc, getDocs, query, where, writeBatch, increment },
  db,
  getEmail: () => (auth.currentUser ? auth.currentUser.email : '')
});

// Contenido de la guía de llamada: un solo documento kb/guia, guardado como texto JSON
window.kbLoad = async () => { const d = await getDoc(doc(db, 'kb', 'guia')); return d.exists() ? JSON.parse(d.data().json) : null; };
window.kbSave = (k) => setDoc(doc(db, 'kb', 'guia'), { json: JSON.stringify(k), actualizado: new Date().toISOString() });

// Bandeja: leads que manda la hoja (colección bandeja). Se cargan a leads solo los que escojas.
const LEAD_FIELDS = ['fecha', 'nombre', 'correo', 'origen', 'formulario', 'canal', 'etapa', 'propietario', 'etiquetas',
  'telefono', 'telefono2', 'whatsapp', 'prioridad', 'ultimoContacto', 'proximo', 'historial'];
window.bandejaLoad = async () => {
  const [b, l] = await Promise.all([getDocs(collection(db, 'bandeja')), getDocs(collection(db, 'leads'))]);
  const ids = new Set(l.docs.map((d) => d.id));
  return b.docs.map((d) => ({ ...d.data(), id: d.id, cargado: ids.has(d.id) }));
};
window.bandejaCargar = async (items) => {
  const l = await getDocs(collection(db, 'leads'));
  const ids = new Set(l.docs.map((d) => d.id));
  const nuevos = items.filter((x) => !ids.has(x.id)); // los que ya están no se tocan
  for (let i = 0; i < nuevos.length; i += 400) {
    const wb = writeBatch(db);
    nuevos.slice(i, i + 400).forEach((x) => {
      const d = {};
      LEAD_FIELDS.forEach((k) => { d[k] = String(x[k] || ''); });
      if (!d.etapa || d.etapa === 'Registrado' || d.etapa === 'Lead nuevo') d.etapa = 'Nuevo';
      d.intentos = 0;
      wb.set(doc(db, 'leads', x.id), d);
    });
    await wb.commit();
  }
  return nuevos.length;
};

// La interfaz llama a window.api.<función>(...) y recibe una promesa
window.api = {};
Object.keys(core).forEach((k) => {
  window.api[k] = async (...args) => {
    try { return await core[k](...args); }
    catch (e) {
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
$$('logoutBtn').addEventListener('click', () => signOut(auth));
window.addEventListener('authfail', async (e) => { await signOut(auth); msg(e.detail); });
