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
    etiquetasLista: function (s) { return String(s || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean); },
    conEtiqueta: function (s, t) { var a = L.etiquetasLista(s); if (a.indexOf(t) === -1) a.push(t); return a.join(', '); },
    sinEtiqueta: function (s, t) { return L.etiquetasLista(s).filter(function (x) { return x !== t; }).join(', '); },
    ETIQUETAS: ['Pidió precio', 'Quiere financiamiento', 'Tiene trade-in', 'Pidió prueba de manejo', 'Cita por confirmar', 'No interesado']
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = L; else root.BMLib = L;
})(typeof self !== 'undefined' ? self : this);
