// Puente con la extensión de Chrome «CRM Bebo & Mike · WhatsApp».
// La extensión (que corre sobre WhatsApp Web) le pide a esta pestaña buscar un lead por teléfono,
// registrar un intento, cambiar el estatus, añadir etiquetas o una nota. No envía mensajes ni toca WhatsApp.
(function () {
  'use strict';
  var TAG = 'bmExt';
  function d10(p) { var d = String(p || '').replace(/[^\d]/g, ''); return d.length > 10 ? d.slice(-10) : d; }
  function leads() { return (window.S && window.S.leads) || []; }
  function resumen(l) {
    return { id: l.id, nombre: l.nombre || '', etapa: l.etapa || '', vehiculo: l.vehiculo || '', etiquetas: l.etiquetas || '',
      ultimoContacto: l.ultimoContacto || '', ultResultado: l.ultResultado || '', citaFecha: l.citaFecha || '',
      propietario: l.propietario || '', intentos: l.intentos || 0, telefono: l.whatsapp || l.telefono || '',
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
      var t = d10(m.tel), nom = String(m.nombre || '').trim().toLowerCase(), r = [];
      leads().forEach(function (l) {
        if (t.length >= 7 && [l.telefono, l.telefono2, l.whatsapp].some(function (x) { return d10(x) === t; })) r.push(l);
      });
      if (!r.length && nom.length >= 3) leads().forEach(function (l) { if (String(l.nombre || '').trim().toLowerCase() === nom) r.push(l); });
      return { leads: r.slice(0, 3).map(resumen), opciones: opciones() };
    },
    intento: function (m) { return window.api.registrarIntento(m.id, 'WhatsApp', m.resultado).then(aplicar); },
    etapa: function (m) { return window.api.updateLead(m.id, { etapa: m.etapa }).then(aplicar); },
    etiquetas: function (m) { return window.api.updateLead(m.id, { etiquetas: String(m.etiquetas || '') }).then(aplicar); },
    nota: function (m) { return window.api.addNote(m.id, m.texto).then(aplicar); },
    tarea: function (m) { return window.api.addTarea(m.id, { tipo: m.tipo, fecha: m.fecha, nota: m.nota }).then(aplicar); },
    crear: function (m) {
      var t = d10(m.tel), ya = [];
      if (t.length >= 7) leads().forEach(function (l) { if ([l.telefono, l.telefono2, l.whatsapp].some(function (x) { return d10(x) === t; })) ya.push(l); });
      if (ya.length) return Promise.resolve({ leads: [resumen(ya[0])], opciones: opciones(), yaExistia: true });
      var tel = String(m.tel || '').replace(/\D/g, '');
      return window.api.createLead({ nombre: String(m.nombre || '').trim(), telefono: tel ? '+' + tel : '', whatsapp: tel ? '+' + tel : '', canal: 'WhatsApp', origen: 'Orgánica', notas: 'Creado desde WhatsApp Web' }).then(function (n) {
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
