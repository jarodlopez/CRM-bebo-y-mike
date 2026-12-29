// Service worker mínimo: la app se puede instalar y abre aunque la red falle.
// Siempre intenta primero la red (así nunca se queda con una versión vieja) y solo usa la copia guardada sin conexión.
// Nunca toca Firestore ni nada de otro dominio.
const CACHE = 'crm-shell-v1';
const SHELL = ['/', 'index.html', 'tema.css', 'config.js', 'core.js', 'app.js', 'demo.js', 'graficas.js', 'marco.js', 'llamar.js', 'vista.js', 'crm360.js', 'kb.js', 'puente.js', 'logo.png', 'favicon.svg', 'icon-192.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  // «no-cache»: pregunta siempre al servidor; al restaurar una pestaña el navegador podía dar la página vieja con los estilos nuevos
  e.respondWith(fetch(r, { cache: 'no-cache' }).then((res) => { if (res.ok) { const cp = res.clone(); caches.open(CACHE).then((c) => c.put(r, cp)); } return res; }).catch(() => caches.match(r).then((m) => m || caches.match('index.html'))));
});
