/* Vista 360 del lead, al estilo de los CRM profesionales:
   - Ruta de etapas con guía de pasos clave (como el «Path» de Salesforce)
   - Puntuación del lead de 0 a 100 con sus razones (como el «Lead Score»)
   - Siguiente mejor acción con un toque (como «Next Best Action»)
   - Historial como línea de tiempo de actividad
   Todo se calcula con lo que ya está en memoria: no hace lecturas a la base de datos. */

var RUTA = ['Nuevo', 'Intentando contacto', 'Contactado', 'Por agendar', 'Confirmación de cita', 'En proceso de documentos', 'Ganado'];
var RUTA_CORTO = { 'Intentando contacto': 'Intento', 'Contactado': 'Contacto', 'Por agendar': 'Agendar', 'Confirmación de cita': 'Cita', 'En proceso de documentos': 'Docs' };
var GUIA_ETAPA = {
  'Nuevo': ['Llamar en los primeros 5 minutos', 'Si no contesta, enviar el WhatsApp de primer contacto', 'Confirmar qué modelo le interesa'],
  'Intentando contacto': ['Alternar llamada y WhatsApp', 'Llamar en otro horario (mañana o tarde)', 'Seguir la cadencia: día 1, 3, 5 y 7'],
  'Contactado': ['Perfilar: modelo, cuándo compra, forma de pago y trade-in', 'Anotar lo que dijo en una nota', 'Proponer día para visitar el dealer'],
  'Por agendar': ['Cerrar día y hora de la cita', 'Ponerla en «Fecha y hora de la cita»', 'Asignar el vendedor'],
  'Por reagendar': ['Preguntar qué pasó, sin presión', 'Ofrecer dos opciones de día', 'Registrar la nueva fecha'],
  'Confirmación de cita': ['Enviar el recordatorio el día antes', 'Confirmar que trae licencia y, si aplica, el trade-in', 'Marcar si asistió después de la cita'],
  'En proceso de documentos': ['Confirmar qué documentos faltan', 'Dar fecha para entregarlos', 'Avisar al vendedor cuando estén'],
  'Ganado': ['Agradecer la compra', 'Pedir referidos', 'Marcar el cierre/pago'],
  'Perdido': ['Anotar el motivo de la pérdida', 'Si cambia de opinión, volver a Contactado'],
  'Reactivación': ['Mensaje corto para retomar', 'Si responde, pasa a Nuevo solo', 'Si no, se queda fuera de la cola diaria']
};

/* ---------- puntuación ---------- */
var PESO_ETAPA = { 'Nuevo': 20, 'Intentando contacto': 16, 'Contactado': 35, 'Por agendar': 48, 'Por reagendar': 38, 'Confirmación de cita': 62, 'En proceso de documentos': 75, 'Reactivación': 8 };
function leadScore(l) {
  var key = [l.etapa, (l.historial || '').length, l.ultimoContacto, l.citaFecha, l.asistencia, l.vehiculo, l.ultRespuesta, l.proximo].join('|');
  if (l.__sk === key && l.__sc) return l.__sc;
  var r;
  if (l.etapa === 'Ganado') r = { v: 100, nivel: 'Ganado', f: [['Venta concretada', 100]] };
  else if (l.etapa === 'Perdido') r = { v: 0, nivel: 'Perdido', f: [['Negocio perdido', 0]] };
  else {
    var n = leadNums(l), v = PESO_ETAPA[l.etapa] != null ? PESO_ETAPA[l.etapa] : 10, f = [['Etapa ' + l.etapa, v]];
    var add = function (t, p) { if (p) { f.push([t, p]); v += p; } };
    if (n.positivos > 0 || l.ultRespuesta) add('Ha respondido', 15);
    if (n.dias != null) add(n.dias <= 1 ? 'Entró hoy o ayer' : n.dias <= 3 ? 'Entró hace pocos días' : 'Lead de hace más de 45 días', n.dias <= 1 ? 15 : n.dias <= 3 ? 10 : n.dias > 45 ? -10 : 0);
    add(n.sinResp + ' intento' + (n.sinResp === 1 ? '' : 's') + ' sin respuesta seguidos', -Math.min(20, n.sinResp * 4));
    var cita = String(l.citaFecha || '').substring(0, 10);
    if (cita && cita >= today()) add('Tiene cita', 10);
    if (String(l.vehiculo || '').trim()) add('Vehículo de interés definido', 5);
    if (n.sinContacto != null && n.sinContacto <= 2 && (n.positivos > 0 || l.ultRespuesta)) add('Contacto reciente', 5);
    if (/^no/i.test(String(l.asistencia || ''))) add('No asistió a una cita', -8);
    if (l.proximo && l.proximo < today()) add('Seguimiento vencido', -5);
    v = Math.max(1, Math.min(99, Math.round(v)));
    r = { v: v, nivel: v >= 60 ? 'Caliente' : v >= 30 ? 'Tibio' : 'Frío', f: f };
  }
  try { Object.defineProperty(l, '__sk', { value: key, writable: true, enumerable: false, configurable: true });
    Object.defineProperty(l, '__sc', { value: r, writable: true, enumerable: false, configurable: true }); } catch (e) {}
  return r;
}
function scoreCls(sc) { return sc.v >= 60 ? 'hot' : sc.v >= 30 ? 'warm' : 'cold'; }
function scoreHtml(l, mini) {
  var sc = leadScore(l);
  return '<span class="sc ' + scoreCls(sc) + (mini ? ' mini' : '') + '" title="Puntuación ' + sc.v + ' · ' + esc(sc.nivel) + '">' + sc.v + (mini ? '' : '<i>' + esc(sc.nivel) + '</i>') + '</span>';
}

/* ---------- siguiente mejor acción ---------- */
function dMas(k) { var d = new Date(); d.setDate(d.getDate() + k); return ymd(d); }
function ultCanal(l) { var m = /^\[[^\]]*\]\s[^:]*:\s(Llamada|WhatsApp|Email):/m.exec(String(l.historial || '')); return m ? m[1] : ''; }
function nbaDe(l) {
  if (!l || l.etapa === 'Ganado' || l.etapa === 'Perdido') return null;
  var n = leadNums(l), t = today(), cita = String(l.citaFecha || ''), cd = cita.substring(0, 10);
  var hora = (/T(\d{2}):(\d{2})/.exec(cita) || null), hs = hora ? ' a las ' + ((+hora[1] % 12) || 12) + ':' + hora[2] + (+hora[1] < 12 ? ' am' : ' pm') : '';
  if (cd && cd < t && !String(l.asistencia || '').trim() && (l.etapa === 'Confirmación de cita' || l.etapa === 'Por reagendar'))
    return { ic: 'cal', t: 'Marcar si asistió a la cita', d: 'La cita fue el ' + cd + ' y falta indicar si vino.', b: [['asis:SI ✅', 'Asistió', 'p'], ['asis:NO 🚫', 'No asistió', '']] };
  if (cd === t) return { ic: 'cal', t: 'Cita hoy' + hs, d: 'Confirma que viene y avísale al vendedor.', b: [['call', 'Llamar', 'p'], ['wa', 'WhatsApp', '']] };
  if (cd === dMas(1) && l.etapa === 'Confirmación de cita') return { ic: 'cal', t: 'Confirmar la cita de mañana' + hs, d: 'Envíale el recordatorio por WhatsApp.', b: [['wa', 'Enviar recordatorio', 'p'], ['call', 'Llamar', '']] };
  if (l.proximo && l.proximo <= t) return { ic: 'alert', t: 'Seguimiento ' + (l.proximo < t ? 'vencido' : 'para hoy'), d: 'Estaba programado para ' + l.proximo + (l.proxAccion ? ': ' + l.proxAccion : '') + '.', b: [['call', 'Llamar', 'p'], ['wa', 'WhatsApp', '']] };
  if (l.etapa === 'Nuevo' && !l.ultimoContacto) return { ic: 'bolt', t: n.dias === 0 ? 'Llamar ahora' : 'Hacer el primer contacto', d: n.dias === 0 ? 'Entró hoy: los primeros minutos son los que más cierran.' : 'Nadie lo ha contactado todavía (' + n.dias + (n.dias === 1 ? ' día' : ' días') + ').', b: [['call', 'Llamar', 'p'], ['wa', 'WhatsApp', '']] };
  if (l.etapa === 'Por agendar' || l.etapa === 'Por reagendar') return { ic: 'cal', t: 'Fijar la fecha de la cita', d: 'Ya mostró interés: cierra día y hora.', b: [['cita', 'Poner fecha de cita', 'p'], ['wa', 'WhatsApp', '']] };
  if (n.sinResp >= 5 && n.dias != null && n.dias > 7 && l.etapa !== 'Reactivación') return { ic: 'refresh', t: 'Pasar a Reactivación', d: n.sinResp + ' intentos sin respuesta: sácalo de la cola diaria y retómalo más adelante.', b: [['react', 'Pasar a Reactivación', 'p'], ['wa', 'Último WhatsApp', '']] };
  if (n.sinResp >= 2) { var c = ultCanal(l); return c === 'Llamada'
    ? { ic: 'wa', t: 'Probar por WhatsApp', d: n.sinResp + ' intentos seguidos sin respuesta; la última fue una llamada.', b: [['wa', 'Enviar WhatsApp', 'p'], ['call', 'Llamar', '']] }
    : { ic: 'phone', t: 'Llamar en otro horario', d: n.sinResp + ' intentos seguidos sin respuesta' + (c ? '; el último fue por ' + c : '') + '.', b: [['call', 'Llamar', 'p'], ['wa', 'WhatsApp', '']] }; }
  if (l.etapa === 'Contactado') return { ic: 'trend', t: 'Llevarlo a la cita', d: 'Ya respondió: propón un día para visitar el dealer.', b: [['wa', 'WhatsApp', 'p'], ['cita', 'Poner fecha de cita', '']] };
  var tt = typeof tocaTxt === 'function' ? tocaTxt(l) : '';
  if (tt) return { ic: 'clock', t: 'Lo que toca hoy', dh: tt, b: [['call', 'Llamar', ''], ['wa', 'WhatsApp', '']] };
  return null;
}
function nbaHtml(l) {
  var a = nbaDe(l); if (!a) return '';
  return '<div class="nba"><span class="nba-ic">' + svg(a.ic) + '</span><div class="nba-t"><small>Siguiente mejor acción</small><b>' + esc(a.t) + '</b><span>' + (a.dh || esc(a.d)) + '</span></div>' +
    '<div class="nba-b">' + a.b.map(function (x) { return '<button type="button" class="btn s' + (x[2] === 'p' ? ' p' : '') + '" data-nba="' + esc(x[0]) + '">' + esc(x[1]) + '</button>'; }).join('') + '</div></div>';
}

/* ---------- ruta de etapas ---------- */
function rutaHtml(l) {
  var et = l.etapa, pos = RUTA.indexOf(et === 'Por reagendar' ? 'Por agendar' : et), fuera = pos === -1;
  var h = '<div class="rt"><div class="rt-p">' + RUTA.map(function (s, k) {
    var c = !fuera && k < pos ? ' done' : !fuera && k === pos ? ' cur' : '';
    var lbl = k === pos ? (et === 'Por reagendar' ? 'Reagendar' : (RUTA_CORTO[s] || s)) : (RUTA_CORTO[s] || s);
    return '<button type="button" class="rt-s' + c + '" data-ruta="' + esc(s) + '" title="' + (k === pos ? 'Etapa actual: ' + esc(et) : 'Mover a ' + esc(s)) + '">' + '<span>' + esc(lbl) + '</span></button>';
  }).join('') + '</div>';
  if (fuera) h += '<div class="rt-x">Fuera de la ruta: <span class="chip ' + stageCls(et) + '">' + esc(et) + '</span></div>';
  var g = GUIA_ETAPA[et];
  if (g) h += '<details class="rt-g"><summary>Pasos clave en «' + esc(et) + '»</summary><ul>' + g.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></details>';
  return h + '</div>';
}

/* ---------- cabecera de la ficha: ruta + números + acción ---------- */
function fichaTop(l) {
  var sc = leadScore(l);
  return rutaHtml(l) + '<div class="sc-row">' + scoreHtml(l) + '<span class="sc-f">' + sc.f.filter(function (x) { return x[1]; }).map(function (x) {
    return '<span class="' + (x[1] > 0 ? 'up' : 'dn') + '">' + (x[1] > 0 ? '+' : '') + x[1] + ' ' + esc(x[0]) + '</span>'; }).join('') + '</span></div>' + leadKpis(l) + nbaHtml(l);
}

/* ---------- historial como línea de tiempo ---------- */
function histHtml(l) {
  var lines = String(l.historial || '').split('\n').filter(function (x) { return x.trim(); });
  if (!lines.length) return '<span class="user">Sin notas todavía.</span>';
  return '<div class="tl">' + lines.map(function (x) {
    var m = /^\[([^\]]*)\]\s([^:]*):\s?(.*)$/.exec(x), fecha = m ? m[1] : '', quien = m ? m[2] : '', txt = m ? m[3] : x;
    var t = /^(Llamada|WhatsApp|Email):\s*(.*)$/.exec(txt), tipo = t ? t[1] : /pasa a|→/.test(txt) ? 'etapa' : 'nota';
    var res = t ? t[2] : txt, ok = t && EFECT.test(res);
    var ic = tipo === 'Llamada' ? 'phone' : tipo === 'WhatsApp' ? 'wa' : tipo === 'Email' ? 'mail' : tipo === 'etapa' ? 'flag' : 'copy';
    return '<div class="tl-i ' + (t ? (ok ? 'ok' : 'no') : tipo) + '"><span class="tl-d">' + svg(ic) + '</span><div><div class="tl-h"><b>' + esc(t ? tipo : tipo === 'etapa' ? 'Cambio' : 'Nota') + '</b><span>' + esc(fecha) + (quien ? ' · ' + esc(String(quien).split('@')[0]) : '') + '</span></div><div class="tl-x">' + esc(res) + '</div></div></div>';
  }).join('') + '</div>';
}

/* ---------- tarjeta del pipeline ---------- */
function kExtra(l) {
  var n = leadNums(l), act = ['Ganado', 'Perdido'].indexOf(l.etapa) === -1, cita = String(l.citaFecha || '');
  var bits = [n.dias == null ? '' : n.dias + 'd', n.sinResp ? n.sinResp + ' sin resp.' : '', cita ? 'Cita ' + cita.substring(5, 10).split('-').reverse().join('/') : ''].filter(Boolean);
  var stale = act && (n.sinContacto == null ? (n.dias || 0) > 1 : n.sinContacto > 3);
  return '<div class="k-x">' + scoreHtml(l, true) + '<span>' + esc(bits.join(' · ')) + '</span>' + (stale ? '<span class="k-st" title="Más de 3 días sin contacto">Sin tocar</span>' : '') + '</div>';
}

/* ---------- acciones de la ficha ---------- */
document.addEventListener('click', function (e) {
  var b = e.target.closest('#dBody [data-nba], #dBody [data-ruta]'); if (!b || !S.cur) return;
  var l = byId(S.cur); if (!l) return;
  if (b.dataset.ruta) {
    var to = b.dataset.ruta; if (to === l.etapa) return;
    if (!confirm('¿Mover a «' + to + '»?')) return;
    saveLead(l.id, { etapa: to }, true).then(function () { if (to === 'Confirmación de cita' && !l.citaFecha) toast('Completa la fecha y hora de la cita'); });
    return;
  }
  var a = b.dataset.nba;
  if (a === 'wa') { var w = document.getElementById('waLink'); if (w) { w.click(); showRes('WhatsApp'); } else toast('Este lead no tiene teléfono'); return; }
  if (a === 'call') { var c = document.querySelector('#dBody a[href^="tel:"]'); if (c) { c.click(); showRes('Llamada'); } else toast('Este lead no tiene teléfono'); return; }
  if (a === 'cita') { var ci = document.getElementById('e_citaFecha'); if (ci) { var d = ci.closest('details'); if (d) d.open = true; ci.scrollIntoView({ block: 'center', behavior: 'smooth' }); ci.focus(); } return; }
  if (a === 'react') { if (confirm('¿Pasar este lead a Reactivación?')) saveLead(l.id, { etapa: 'Reactivación' }, true); return; }
  if (a.indexOf('asis:') === 0) { saveLead(l.id, { asistencia: a.substring(5) }, true); return; }
});
