// Funciones puras (se prueban en Node)
(function (root) {
  var L = {
    /** Teléfono del chat a partir del data-id de un mensaje: «false_17875550199@c.us_3EB0…». Grupos y chats sin número → ''. */
    telDeDataId: function (id) {
      var m = /^(?:true|false)_(\d{7,15})(?::\d+)?@c\.us/.exec(String(id || ''));
      return m ? m[1] : '';
    },
    /** Si el título del chat es un número («+1 787-555-0199») devuelve sus dígitos. */
    telDeTitulo: function (t) {
      var s = String(t || '').trim();
      if (!/^\+?[\d\s().-]{7,}$/.test(s)) return '';
      var d = s.replace(/\D/g, '');
      return d.length >= 7 && d.length <= 15 ? d : '';
    },
    /** Lee el chat abierto. Devuelve { estado:'sin-chat' } | { estado:'ilegible' } | { estado:'ok', tel, nombre, clave }. */
    leerChat: function (doc) {
      var main = doc.querySelector('#main');
      if (!main) return { estado: 'sin-chat' };
      var tel = '', ids = main.querySelectorAll('[data-id]');
      for (var i = 0; i < ids.length && !tel; i++) tel = L.telDeDataId(ids[i].getAttribute('data-id'));
      var titulo = L.tituloChat(main);
      if (!tel) tel = L.telDeTitulo(titulo);
      if (!tel && !titulo) return { estado: 'ilegible' };
      return { estado: 'ok', tel: tel, nombre: tel ? '' : titulo, clave: tel || ('n:' + titulo) };
    },
    tituloChat: function (main) {
      var sel = ['header span[title]', 'header [data-testid="conversation-info-header-chat-title"]', 'header [title]', 'header span[dir="auto"]'];
      for (var i = 0; i < sel.length; i++) {
        var n = main.querySelector(sel[i]);
        var t = n && ((n.getAttribute('title') || n.textContent || '').trim());
        if (t) return t;
      }
      return '';
    },
    /** Estado de la lectura para el diagnóstico. Sin datos personales: los números se enmascaran. */
    diagnostico: function (doc, version) {
      var main = doc.querySelector('#main'), ids = main ? main.querySelectorAll('[data-id]') : [], muestra = {};
      for (var i = 0; i < ids.length && i < 40; i++) {
        var f = String(ids[i].getAttribute('data-id')).replace(/\d/g, 'N').replace(/[A-F]{2,}/g, 'X').replace(/[0-9A-F]{8,}/g, 'X');
        muestra[f.substring(0, 40)] = (muestra[f.substring(0, 40)] || 0) + 1;
      }
      return { extension: version, app: !!doc.querySelector('#app'), main: !!main, header: !!(main && main.querySelector('header')),
        titulo: !!(main && L.tituloChat(main)), mensajesConId: ids.length, formatosDeId: muestra };
    },
    ymdMas: function (d, dias) {
      var x = new Date(d.getTime()); x.setDate(x.getDate() + dias);
      return x.getFullYear() + '-' + ('0' + (x.getMonth() + 1)).slice(-2) + '-' + ('0' + x.getDate()).slice(-2);
    },
    norm: function (s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim(); },
    /** Mapa teléfono (10 dígitos) → lead y nombre normalizado → lead (solo si el nombre es único). */
    indexar: function (leads) {
      var tel = {}, nom = {}, dup = {};
      (leads || []).forEach(function (l) {
        (l.t || []).forEach(function (x) { tel[x] = l; });
        var k = L.norm(l.n); if (!k) return;
        if (nom[k]) dup[k] = 1; else nom[k] = l;
      });
      Object.keys(dup).forEach(function (k) { delete nom[k]; });
      return { tel: tel, nom: nom };
    },
    /** Lead de una fila de la lista de chats: por número si el título es un número, si no por nombre único. */
    leadDeTitulo: function (ix, titulo) {
      var t = L.telDeTitulo(titulo);
      if (t) return ix.tel[t.slice(-10)] || null;
      return ix.nom[L.norm(titulo)] || null;
    },
    COLORES: { 'Nuevo': ['#eef1f5', '#516f90'], 'Intentando contacto': ['#fff4d6', '#8a5a00'], 'Contactado': ['#dff5ec', '#1e7d4f'],
      'Por agendar': ['#e3efff', '#1d5fbf'], 'Por reagendar': ['#fdf0d4', '#9a6200'], 'Confirmación de cita': ['#ece6ff', '#5b3fc4'],
      'En proceso de documentos': ['#dcf6fa', '#0f7a8a'], 'Ganado': ['#e5f6c8', '#43700a'], 'Perdido': ['#fde4e3', '#b32a26'], 'Reactivación': ['#fdf0d4', '#9a6200'] },
    CORTO: { 'Intentando contacto': 'Intentando', 'Confirmación de cita': 'Cita', 'En proceso de documentos': 'Documentos', 'Reactivación': 'Reactivar' },
    ACTIVAS: ['Nuevo', 'Intentando contacto', 'Contactado', 'Por agendar', 'Por reagendar', 'Confirmación de cita', 'En proceso de documentos'],
    etiquetasLista: function (s) { return String(s || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean); },
    conEtiqueta: function (s, t) { var a = L.etiquetasLista(s); if (a.indexOf(t) === -1) a.push(t); return a.join(', '); },
    sinEtiqueta: function (s, t) { return L.etiquetasLista(s).filter(function (x) { return x !== t; }).join(', '); },
    ETIQUETAS: ['Pidió precio', 'Quiere financiamiento', 'Tiene trade-in', 'Pidió prueba de manejo', 'Cita por confirmar', 'No interesado']
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = L; else root.BMLib = L;
})(typeof self !== 'undefined' ? self : this);
