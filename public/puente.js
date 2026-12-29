// Puente con la extensión de Chrome «CRM de leads · WhatsApp».
// La extensión (que corre sobre WhatsApp Web) le pide a esta pestaña buscar un lead por teléfono,
// registrar un intento, cambiar el estatus, añadir etiquetas o una nota. No envía mensajes ni toca WhatsApp.
(function () {
  'use strict';
  var TAG = 'bmExt';
  function nrm(s) { return String(s || '').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/^~\s*/, '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim(); }
  var TEL = window.NEG ? window.NEG.telefono : { prefijo: '1', digitos: 10 };
  function local(p) { return String(p || '').replace(/[^\d]/g, '').slice(-TEL.digitos); } // sin el código del país
  function leads() { return (window.S && window.S.leads) || []; }
  function resumen(l) {
    return { id: l.id, nombre: l.nombre || '', etapa: l.etapa || '', interes: l.interes || '', etiquetas: l.etiquetas || '',
      ultimoContacto: l.ultimoContacto || '', ultResultado: l.ultResultado || '', citaFecha: l.citaFecha || '',
      propietario: l.propietario || '', intentos: l.intentos || 0, telefono: l.whatsapp || l.telefono || '',
      hist: String(l.historial || '').split('\n').filter(Boolean).slice(0, 5),
      tareas: (l.tareas || []).filter(function (t) { return !t.hecha; }).slice(0, 5).map(function (t) { return { tipo: t.tipo, fecha: t.fecha, nota: t.nota || '' }; }) };
  }
  function opciones() {
    var S = window.S || {};
    return { stages: S.stages || [], resultados: (S.resultados && S.resultados.WhatsApp) || ['Respondió', 'Sin respuesta'], resAgendar: S.resAgendar || 'Pidió agendar' };
  }
  function byId(id) { var a = leads(); for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i]; }
  function aplicar(n) {
    var a = leads();
    for (var i = 0; i < a.length; i++) if (a[i].id === n.id) { n._t = a[i]._t; if (n.intentos === undefined) n.intentos = a[i].intentos || 0; a[i] = n; break; }
    try { window.dispatchEvent(new Event('datoscambiaron')); } catch (e) {}
    return resumen(n);
  }
  var OPS = {
    ping: function () { return { listo: !!(window.api && leads().length), n: leads().length }; },
    buscar: function (m) {
      var t = local(m.tel), nom = nrm(m.nombre), r = [], posibles = [];
      if (m.id && byId(m.id)) r.push(byId(m.id)); // chat vinculado a mano
      if (!r.length && t.length >= 7) leads().forEach(function (l) { if ([l.telefono, l.telefono2, l.whatsapp].some(function (x) { return local(x) === t; })) r.push(l); });
      if (!r.length && nom.length >= 3) leads().forEach(function (l) { if (nrm(l.nombre) === nom) r.push(l); });
      if (!r.length && nom.length >= 3) { // parecidos: todas las palabras del nombre del chat están en el del lead
        var pal = nom.split(' ').filter(function (w) { return w.length >= 3; });
        if (pal.length) leads().forEach(function (l) { var n = nrm(l.nombre); if (posibles.length < 5 && pal.every(function (w) { return n.indexOf(w) !== -1; })) posibles.push(resumen(l)); });
      }
      return { leads: r.slice(0, 3).map(resumen), posibles: posibles, opciones: opciones() };
    },
    // búsqueda libre desde el panel: nombre, teléfono o correo
    texto: function (m) {
      var q = nrm(m.q), dq = String(m.q || '').replace(/\D/g, ''), r = [];
      if (q.length < 2) return { leads: [] };
      leads().forEach(function (l) {
        if (r.length >= 8) return;
        var okN = nrm(l.nombre).indexOf(q) !== -1 || nrm(l.correo).indexOf(q) !== -1;
        var okT = dq.length >= 4 && [l.telefono, l.telefono2, l.whatsapp].some(function (x) { return String(x || '').replace(/\D/g, '').indexOf(dq) !== -1; });
        if (okN || okT) r.push(resumen(l));
      });
      return { leads: r };
    },
    // vincular el chat a un lead: si el chat tiene número y el lead no lo tiene, se guarda como su WhatsApp
    vincular: function (m) {
      var l = byId(m.id), t = String(m.tel || '').replace(/\D/g, '');
      if (!t || [l.telefono, l.telefono2, l.whatsapp].some(function (x) { return local(x) === local(t); })) return resumen(l);
      return window.api.updateLead(m.id, { whatsapp: '+' + t }).then(aplicar);
    },
    intento: function (m) { return window.api.registrarIntento(m.id, 'WhatsApp', m.resultado).then(aplicar); },
    etapa: function (m) { return window.api.updateLead(m.id, { etapa: m.etapa }).then(aplicar); },
    etiquetas: function (m) { return window.api.updateLead(m.id, { etiquetas: String(m.etiquetas || '') }).then(aplicar); },
    nota: function (m) { return window.api.addNote(m.id, m.texto).then(aplicar); },
    // índice liviano para las insignias de la lista de chats, la barra de estatus, la agenda y el pipeline
    indice: function () {
      return { stages: opciones().stages, tel: TEL, leads: leads().map(function (l) {
        var t = [l.telefono, l.telefono2, l.whatsapp].map(local).filter(function (x, i, a) { return x.length >= 7 && a.indexOf(x) === i; });
        return { id: l.id, n: l.nombre || '', t: t, e: l.etapa || '', c: l.citaFecha || '', p: l.propietario || '' };
      }) };
    },
    cola: function () {
      return window.api.getCola().then(function (c) {
        var items = (c.items || []).filter(function (i) { return i.grupo === 'pendiente'; }).slice(0, 60).map(function (i) {
          return { id: i.id, nombre: i.nombre || '', etapa: i.etapa || '', telefono: i.telefono || '', paso: i.paso || '', sugerencia: i.sugerencia || '', frio: !!i.frio, cita: !!i.cita, vencido: !!i.vencido, grupo: i.grupo };
        });
        return { items: items, cuenta: c.cuenta || {} };
      });
    },
    agendar: function (m) {
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(m.cita || ''))) return Promise.reject(new Error('Elige fecha y hora de la cita'));
      return window.api.updateLead(m.id, { citaFecha: m.cita, etapa: 'Cita agendada' }).then(aplicar);
    },
    tarea: function (m) { return window.api.addTarea(m.id, { tipo: m.tipo, fecha: m.fecha, nota: m.nota }).then(aplicar); },
    crear: function (m) {
      var t = local(m.tel), ya = [];
      if (t.length >= 7) leads().forEach(function (l) { if ([l.telefono, l.telefono2, l.whatsapp].some(function (x) { return local(x) === t; })) ya.push(l); });
      if (ya.length) return Promise.resolve({ leads: [resumen(ya[0])], opciones: opciones(), yaExistia: true });
      var tel = String(m.tel || '').replace(/\D/g, '');
      return window.api.createLead({ nombre: String(m.nombre || '').trim(), telefono: tel ? '+' + tel : '', whatsapp: tel ? '+' + tel : '', canal: 'WhatsApp', notas: 'Creado desde WhatsApp Web' }).then(function (n) {
        if (window.parseDate) n._t = window.parseDate(n.fecha);
        leads().unshift(n);
        try { window.dispatchEvent(new Event('datoscambiaron')); } catch (e) {}
        return { leads: [resumen(n)], opciones: opciones() };
      });
    }
  };
  window.addEventListener('message', function (e) {
    var m = e.data;
    if (e.source !== window || !m || m[TAG] !== 1 || m.dir !== 'req') return;
    function res(ok, v) { window.postMessage({ bmExt: 1, dir: 'res', rid: m.rid, ok: ok, data: ok ? v : undefined, error: ok ? undefined : String((v && v.message) || v) }, '*'); }
    if (!OPS[m.op]) return res(false, 'Operación no válida');
    if (m.id && !byId(m.id)) return res(false, 'Ese lead ya no está cargado en el CRM');
    try { Promise.resolve(OPS[m.op](m)).then(function (v) { res(true, v); }, function (er) { res(false, er); }); } catch (er) { res(false, er); }
  });
})();
