// Leads de Meta automáticos: Meta escribe cada lead de los formularios en una hoja de Google; aquí se conecta esa hoja y los nuevos entran solos al CRM.
// La hoja la lee el Apps Script (acciones metaConectar, metaLeads y metaListo); qué significa cada columna está en core.js (leadsDeMeta).
(function () {
  var CADA = 180000, pend = null, ocupado = false, error = '', visto = 0; // pend = filas que ya tenía la hoja al conectarla, hasta que se decida qué hacer con ellas
  function hojaAntigua(e) { return /Acción no permitida/.test(e && e.message || ''); }
  function cuantos(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
  function noReconozco(cols, extra) { return 'No reconozco las columnas de la hoja de Meta: ' + cols.slice(0, 12).join(', ') + '.' + (extra || ''); }
  function ultimo() { return S.leads.reduce(function (m, l) { return /^meta-/.test(l.id) && String(l.cargado || '') > m ? l.cargado : m; }, ''); }

  /* trae lo nuevo. No molesta si no hay nada; si la hoja deja de abrir, avisa en Inicio */
  window.metaTrae = function () {
    if (!LOADED || document.hidden || ocupado || S.metaNo) return Promise.resolve();
    ocupado = true;
    return window.api.traerMeta().then(function (r) {
      S.meta = r; error = ''; visto = Date.now();
      if (!r.conectada) S.metaNo = true; // sin conectar: no se vuelve a preguntar hasta recargar
      if (r.sinColumnas.length) error = noReconozco(r.sinColumnas[0]);
      var n = r.ids.length, v = r.vuelven.length;
      if (!n && !v) return;
      r.leads.forEach(function (l) { l._t = parseDate(l.fecha); if (!replaceLead(l)) S.leads.unshift(l); });
      S.colaItems = null; S.colaCarga = 0;
      toast('Meta: ' + (n ? (n === 1 ? 'entró ' + (r.nombres[0] || 'un lead nuevo') : 'entraron ' + n + ' leads nuevos') : '') + (v ? (n ? ' y ' : '') + (v === 1 ? r.vuelven[0].nombre + ' volvió' : v + ' volvieron') + ' a llenar el formulario' : ''));
      liveRepinta(n === 1 ? 'Entró un lead de Meta' : n ? 'Entraron ' + n + ' leads de Meta' : 'Un lead volvió a escribir por Meta');
    }).catch(function (e) { if (hojaAntigua(e)) { S.metaNo = true; S.metaVieja = true; } else if (/hoja de Meta/.test(e && e.message || '')) { error = e.message; S.meta = S.meta || { conectada: true, activa: true, nombre: 'la hoja de Meta', url: '' }; } }) // sin conexión: se intenta en la próxima vuelta
      .then(function () { ocupado = false; pinta(); });
  };
  setInterval(function () { window.metaTrae(); }, CADA);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && Date.now() - visto > CADA) window.metaTrae(); }); // al volver a la pestaña o a la app del celular

  /* alerta del Inicio: la hoja no abre, o lleva días sin entrar nada (Meta a veces pide volver a autorizar la conexión) */
  window.metaAlerta = function () {
    var m = S.meta; if (!m || !m.activa) return null;
    if (error) return { k: 'mt', c: 'r', i: 'alert', n: 'Leads de Meta: revisar conexión', t: 'Los leads de Meta no están entrando', s: error, mt: 1 };
    var u = [ultimo(), m.desde || ''].sort().pop(), d = u ? diasK(u) : null;
    return d >= 4 ? { k: 'mt', c: 'b', i: 'alert', n: 'Sin leads de Meta hace ' + d + ' días', t: 'Hace ' + d + ' días que no entra un lead de Meta', s: 'Si tus campañas están activas, revisa en Meta que la conexión con Google Sheets siga autorizada.', mt: 1 } : null;
  };

  function cuerpo() {
    var m = S.meta || {};
    if (S.metaVieja) return '<p>Para usarlo hay que actualizar el Apps Script de la hoja: pega el Code.gs nuevo y ve a Implementar → Administrar implementaciones → editar → nueva versión.</p>';
    if (pend) {
      var x = pend.r, n = x.ids.length;
      return '<p>Se conectó <b>' + esc(m.nombre) + '</b>. Ya tiene ' + cuantos(n, 'lead que no está', 'leads que no están') + ' en el CRM (por ejemplo, ' + esc(x.nombres[0] || 'uno sin nombre') + ')' + (x.ya ? ' y ' + cuantos(x.ya, 'que sí está', 'que sí están') : '') + '. ¿Qué hago con ' + (n === 1 ? 'el que falta' : 'los que faltan') + '?</p><p class="user">Los que agregues entran como Nuevo, con su fecha del formulario, y también van a la hoja de Invicta.</p>' +
        '<div class="mact"><button type="button" class="btn p" data-mt="todos">Agregar ' + (n === 1 ? 'el que falta' : 'los ' + n) + '</button><button type="button" class="btn" data-mt="desde">Solo los que lleguen desde ahora</button><div class="sp"></div><button type="button" class="btn bad" data-mt="quita">Cancelar</button></div>';
    }
    if (m.conectada && (m.activa || error)) {
      var u = ultimo();
      return (error ? '<p>Conectado a <b>' + esc(m.nombre) + '</b>, pero <b>los leads no están entrando</b>:</p><p class="mt-x" role="alert">' + esc(error) + '</p>' :
        '<p>Conectado a <b>' + esc(m.nombre) + '</b>. Los leads nuevos entran solos: se revisa cada 3 minutos mientras el CRM está abierto.</p>') +
        '<p class="user">' + (u ? 'Último que entró así: ' + (u === today() ? 'hoy' : fCorta(u)) : 'Todavía no ha entrado ninguno así') + (visto ? ' · Revisado a las ' + new Date(visto).toLocaleTimeString('es', { hour: 'numeric', minute: '2-digit' }) : '') + '</p>' +
        '<div class="mact"><button type="button" class="btn p" data-mt="ya">Revisar ahora</button>' + (/^https:/.test(m.url) ? '<a class="btn" target="_blank" rel="noopener" href="' + esc(m.url) + '">Abrir la hoja</a>' : '') + '<div class="sp"></div><button type="button" class="btn bad" data-mt="quita">Desconectar</button></div>';
    }
    return '<p>Meta puede anotar cada lead de tus formularios en una hoja de Google. Conéctala aquí y los leads nuevos entran solos, sin copiar ni pegar.</p>' +
      '<ol class="mt-p"><li>En Meta Business Suite abre <b>Formularios instantáneos</b> y busca <b>Configuración de CRM</b> (en inglés, «CRM Setup»). Elige <b>Google Sheets</b> y una hoja nueva, no la de Invicta.</li>' +
      '<li>Envía un lead de prueba desde Meta: así se crean las columnas.</li><li>Pega aquí el enlace de esa hoja.</li></ol>' +
      '<div class="mt-f"><input id="mtUrl" type="url" inputmode="url" autocomplete="off" aria-label="Enlace de la hoja de Meta" placeholder="https://docs.google.com/spreadsheets/d/…"><button type="button" class="btn p" data-mt="con">Conectar</button></div>' +
      '<p class="user">Los leads que llegan por Messenger no pasan por los formularios: esos se siguen pegando como hasta ahora.</p>';
  }
  function pinta(msg) {
    var b = $('metaBtn'); if (b) b.textContent = 'Leads de Meta: ' + (S.meta && S.meta.activa ? (error ? 'revisar' : 'conectado') : 'conectar');
    var el = $('mtBody'); if (!el || $('mtModal').classList.contains('hide')) return;
    var u = $('mtUrl'), url = u ? u.value : '';
    var h = cuerpo() + (msg ? '<p class="mt-x" role="alert">' + esc(msg) + '</p>' : '');
    if (h === pinta.h && el.innerHTML && !el.querySelector('button:disabled')) return; // sin cambios: no se le quita el cursor a quien está pegando el enlace
    pinta.h = h; el.innerHTML = h; if ($('mtUrl')) $('mtUrl').value = url;
  }
  window.metaAbrir = function () {
    var d = $('mtModal');
    if (!d) {
      d = document.createElement('div'); d.className = 'modal hide'; d.id = 'mtModal'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'mtT');
      d.innerHTML = '<div class="mbox" style="width:min(620px,100%)"><div class="mt-h"><h3 id="mtT">Leads de Meta automáticos</h3><button type="button" class="btn s" data-mt="cierra">Cerrar</button></div><div id="mtBody"></div></div>';
      document.body.appendChild(d); d.addEventListener('click', clic);
    }
    d.classList.remove('hide'); pinta();
    if (S.meta && S.meta.conectada && !S.meta.activa && !pend) conecta(S.meta.url).then(function () { pinta(); }, function (x) { pinta(x.message); }); // se conectó pero faltó decidir qué hacer con lo que ya tenía
    else if (!S.meta && !S.metaVieja) { S.metaNo = false; window.metaTrae(); }
  };
  function conecta(url) {
    return window.api.metaConectar(url).then(function (m) {
      S.meta = m; S.metaNo = false; error = '';
      return window.api.importDeMeta(m.tablas, { probar: true, inicial: true }).then(function (r) {
        if (r.sinColumnas.length) return window.api.metaConectar('').then(function () { S.meta = null; throw new Error(noReconozco(r.sinColumnas[0], ' Revisa que sea la hoja donde escribe Meta.')); });
        if (r.ids.length) { pend = { r: r, tablas: m.tablas }; return; }
        return window.api.metaListo(r.vistas, true).then(function () { activa(); toast('Conectada: los leads nuevos de Meta entran solos'); });
      });
    });
  }
  function cierra() { $('mtModal').classList.add('hide'); }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('mtModal') && !$('mtModal').classList.contains('hide')) cierra(); });

  function clic(e) {
    if (e.target.id === 'mtModal') return cierra();
    var b = e.target.closest('[data-mt]'); if (!b) return;
    var a = b.dataset.mt, api = window.api;
    if (a === 'cierra') return cierra();
    if (a === 'quita' && !pend && !confirm('Los leads de Meta dejarán de entrar solos. Los que ya entraron se quedan. ¿Desconectar?')) return;
    var url = a === 'con' ? $('mtUrl').value.trim() : '';
    if (a === 'con' && !url) { pinta('Pega primero el enlace de la hoja.'); return; }
    var t0 = b.textContent; b.disabled = true; b.textContent = 'Un momento…';
    var p = a === 'con' ? conecta(url) : a === 'todos' ? api.importDeMeta(pend.tablas, { inicial: true }).then(function (r) { return api.metaListo(r.vistas, true).then(function () { activa(); toast('Leads agregados: ' + r.ids.length); return load(); }); })
      : a === 'desde' ? api.metaListo(pend.r.vistas, true).then(function () { activa(); toast('Listo: desde ahora los leads de Meta entran solos'); })
        : a === 'quita' ? api.metaConectar('').then(function () { S.meta = null; pend = null; error = ''; S.metaNo = true; })
          : window.metaTrae();
    p.then(function () { pinta(); }, function (x) { b.disabled = false; b.textContent = t0; if (hojaAntigua(x)) { S.metaVieja = true; pinta(); } else pinta(x.message || String(x)); });
  }
  function activa() { S.meta.activa = true; pend = null; visto = Date.now(); }
})();
