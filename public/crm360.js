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
  'Intentando contacto': ['Alternar llamada y WhatsApp', 'Llamar en otro horario (mañana o tarde)', 'Seguir los pasos: día 1, 3, 5 y 7'],
  'Contactado': ['Completar el perfil de compra: cuándo compra, pago, crédito y trade-in', 'Anotar lo que dijo en una nota', 'Proponer día para visitar el dealer'],
  'Por agendar': ['Cerrar día y hora de la cita', 'Ponerla en «Fecha y hora de la cita»', 'Asignar el vendedor'],
  'Por reagendar': ['Preguntar qué pasó, sin presión', 'Ofrecer dos opciones de día', 'Registrar la nueva fecha'],
  'Confirmación de cita': ['Enviar el recordatorio el día antes', 'Confirmar que trae licencia y, si aplica, el trade-in', 'Marcar si asistió después de la cita'],
  'En proceso de documentos': ['Confirmar qué documentos faltan', 'Dar fecha para entregarlos', 'Avisar al vendedor cuando estén'],
  'Ganado': ['Agradecer la compra', 'Pedir referidos', 'Marcar el cierre/pago'],
  'Perdido': ['Anotar el motivo de la pérdida', 'Si cambia de opinión, volver a Contactado'],
  'Reactivación': ['Agregarlo a la cola: vuelve a Nuevo, con su seguimiento desde hoy', 'Mensaje corto para retomar', 'Si no responde en 7 días, regresa aquí solo']
};

function guiaEtapa(l) {
  return l.etapa === 'Nuevo' && waPrimero(l, reglasCola()) ? ['Escribirle por WhatsApp en los primeros 5 minutos', 'Si no responde, llamar ese mismo día', 'Confirmar qué modelo le interesa'] : GUIA_ETAPA[l.etapa];
}

/* ---------- llamadas: tope, WhatsApp primero y a qué hora contestan (las mismas reglas que usa la cola) ---------- */
function reglasCola() { return (S.seq && S.seq.reglas) || {}; }
function horasTodas() { if (!S._hl || S._hl.de !== S.leads || Date.now() - S._hl.t > 60000) S._hl = { de: S.leads, t: Date.now(), v: horasLlamada(S.leads) }; return S._hl.v; }
function topeTxt(l) { return topeLlamadas(l, reglasCola()) ? 'Van ' + llamadasSinResp(l) + ' llamadas seguidas sin respuesta: lo próximo es por WhatsApp.' : ''; }

/* ---------- puntuación ---------- */
var PESO_ETAPA = { 'Nuevo': 20, 'Intentando contacto': 16, 'Contactado': 35, 'Por agendar': 48, 'Por reagendar': 38, 'Confirmación de cita': 62, 'En proceso de documentos': 75, 'Reactivación': 8 };
function leadScore(l) {
  var key = [l.etapa, (l.historial || '').length, l.ultimoContacto, l.citaFecha, l.asistencia, l.vehiculo, l.ultRespuesta, l.proximo, l.pfCuando, l.pfPago, l.pfCredito, l.pfPronto, l.pfTrade].join('|');
  if (l.__sk === key && l.__sc) return l.__sc;
  var r;
  if (l.etapa === 'Ganado') r = { v: 100, nivel: 'Ganado', f: [['Venta concretada', 100]] };
  else if (l.etapa === 'Perdido') r = { v: 0, nivel: 'Perdido', f: [['Negocio perdido', 0]] };
  else {
    var n = leadNums(l), v = PESO_ETAPA[l.etapa] != null ? PESO_ETAPA[l.etapa] : 10, f = [['Etapa ' + l.etapa, v]];
    var add = function (t, p) { if (p) { f.push([t, p]); v += p; } };
    if (n.positivos > 0 || l.ultRespuesta) add('Ha respondido', 15);
    if (l.etapa === 'Reactivación') { var mv = String(l.reactivacionMotivo || ''); add(mv === 'Cita' ? 'Tuvo cita antes' : mv === 'Contactado' ? 'Ya había hablado contigo' : '', mv === 'Cita' ? 20 : mv === 'Contactado' ? 10 : 0); }
    if (n.dias != null) add(n.dias <= 1 ? 'Entró hoy o ayer' : n.dias <= 3 ? 'Entró hace pocos días' : 'Lead de hace más de 45 días', n.dias <= 1 ? 15 : n.dias <= 3 ? 10 : n.dias > 45 ? -10 : 0);
    add(n.sinResp + ' intento' + (n.sinResp === 1 ? '' : 's') + ' sin respuesta seguidos', -Math.min(20, n.sinResp * 4));
    var cita = String(l.citaFecha || '').substring(0, 10);
    if (l.etapa === 'Reactivación' && cita && cita < today() && String(l.reactivacionMotivo || '') !== 'Cita') add('Tuvo cita antes', 20);
    if (cita && cita >= today()) add('Tiene cita', 10);
    if (String(l.vehiculo || '').trim()) add('Vehículo de interés definido', 5);
    // perfil de compra: lo que dijo el cliente pesa más que la actividad
    var pc = String(l.pfCuando || ''), pp = String(l.pfPago || ''), pr = String(l.pfCredito || ''), no = /^(no\b|n\/a|\$?0+$|nada|ningun|sin )/i;
    add('Compra ' + pc.toLowerCase(), { 'Este mes': 12, '1 a 3 meses': 5 }[pc] || 0);
    if (pc === 'Solo mirando') add('Dice que solo está mirando', -10);
    if (pp === 'Contado') add('Paga de contado', 8);
    if (pr === 'Bueno') add('Buen crédito', 6); else if (pr === 'Con problemas') add('Crédito con problemas', -6);
    if (String(l.pfPronto || '').trim() && !no.test(String(l.pfPronto).trim())) add('Tiene pronto', 5);
    if (String(l.pfTrade || '').trim() && !no.test(String(l.pfTrade).trim())) add('Tiene trade-in', 3);
    if (n.sinContacto != null && n.sinContacto <= 2 && (n.positivos > 0 || l.ultRespuesta)) add('Contacto reciente', 5);
    if (/^no/i.test(String(l.asistencia || ''))) add('No asistió a una cita', -8);
    if (segPend(l) && segPend(l) < today()) add('Seguimiento vencido', -5);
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
function compro(l) { return /^s[ií]/i.test(String(l.cierre || '')); }
function nbaDe(l) {
  if (!l || l.etapa === 'Ganado' || l.etapa === 'Perdido') return null;
  if (compro(l)) return { ic: 'check', t: 'Compró: pasarlo a Ganado', d: '«Cierre - Pago» dice que sí. En Ganado cuenta como venta y sale de la cola.', b: [['ganado', 'Pasar a Ganado', 'p']] };
  var n = leadNums(l), t = today(), cita = String(l.citaFecha || ''), cd = cita.substring(0, 10);
  var tope = topeTxt(l), waYa = [['wa', 'Enviar WhatsApp', 'p'], ['call', 'Llamar', '']];
  var hora = (/T(\d{2}):(\d{2})/.exec(cita) || null), hs = hora ? ' a las ' + ((+hora[1] % 12) || 12) + ':' + hora[2] + (+hora[1] < 12 ? ' am' : ' pm') : '';
  if (cd && cd < t && !String(l.asistencia || '').trim() && (l.etapa === 'Confirmación de cita' || l.etapa === 'Por reagendar'))
    return { ic: 'cal', t: 'Marcar si asistió a la cita', d: 'La cita fue el ' + fCorta(cd) + ' y falta indicar si vino.', b: [['asis:SI ✅', 'Asistió', 'p'], ['asis:NO 🚫', 'No asistió', '']] };
  if (cd === t) return { ic: 'cal', t: 'Cita hoy' + hs, d: 'Confirma que viene y avísale al vendedor.', b: [['call', 'Llamar', 'p'], ['wa', 'WhatsApp', '']] };
  if (citaViva(l) > dMas(1)) return { ic: 'cal', t: 'Tiene cita el ' + fCorta(cd) + hs, d: 'No hay que contactarlo por ahora: el recordatorio sale en la cola el día antes.' + (l.etapa === 'Confirmación de cita' || l.etapa === 'En proceso de documentos' ? '' : l.etapa === 'Por reagendar' ? ' Si esa cita se canceló, quítale la fecha.' : ' Pásalo a «Confirmación de cita» para que cuente como agendado.'), b: [['cita', 'Cambiar la cita', '']] };
  if (cd === dMas(1)) return { ic: 'cal', t: 'Confirmar la cita de mañana' + hs, d: 'Envíale el recordatorio por WhatsApp.', b: [['wa', 'Enviar recordatorio', 'p'], ['call', 'Llamar', '']] };
  if (segPend(l) && l.proximo <= t) return { ic: 'alert', t: 'Seguimiento ' + (l.proximo < t ? 'vencido' : 'para hoy'), d: (l.proximo < t ? 'Estaba programado para el ' + fCorta(l.proximo) : 'Está programado para hoy') + (l.proxAccion ? ': ' + l.proxAccion : '') + '.' + (tope ? ' ' + tope : ''), b: tope ? waYa : [['call', 'Llamar', 'p'], ['wa', 'WhatsApp', '']] };
  if (l.etapa === 'Nuevo' && !l.ultimoContacto && waPrimero(l, reglasCola())) return { ic: 'wa', t: n.dias === 0 ? 'Escribirle por WhatsApp ahora' : 'Hacer el primer contacto por WhatsApp', d: (n.dias === 0 ? 'Entró hoy: los primeros minutos son los que más cierran.' : 'Nadie lo ha contactado todavía (' + n.dias + (n.dias === 1 ? ' día' : ' días') + ').') + ' Si no responde, llámalo hoy mismo.', b: waYa };
  if (l.etapa === 'Nuevo' && !l.ultimoContacto) return { ic: 'bolt', t: n.dias === 0 ? 'Llamar ahora' : 'Hacer el primer contacto', d: n.dias === 0 ? 'Entró hoy: los primeros minutos son los que más cierran.' : 'Nadie lo ha contactado todavía (' + n.dias + (n.dias === 1 ? ' día' : ' días') + ').', b: [['call', 'Llamar', 'p'], ['wa', 'WhatsApp', '']] };
  if (l.etapa === 'Por agendar' || l.etapa === 'Por reagendar') return { ic: 'cal', t: 'Fijar la fecha de la cita', d: 'Ya mostró interés: cierra día y hora.', b: [['cita', 'Poner fecha de cita', 'p'], ['wa', 'WhatsApp', '']] };
  if (n.sinResp >= 5 && n.dias != null && n.dias > 7 && l.etapa !== 'Reactivación') return { ic: 'refresh', t: 'Pasar a Reactivación', d: n.sinResp + ' intentos sin respuesta: sácalo de la cola diaria y retómalo más adelante.', b: [['react', 'Pasar a Reactivación', 'p'], ['wa', 'Último WhatsApp', '']] };
  if (n.sinResp >= 2 && tope) return { ic: 'wa', t: 'Seguir por WhatsApp', d: tope, b: waYa };
  if (n.sinResp >= 2) { var c = ultCanal(l), oh = otraHora(l, horasTodas()); return c === 'Llamada'
    ? { ic: 'wa', t: 'Probar por WhatsApp', d: n.sinResp + ' intentos seguidos sin respuesta; la última fue una llamada.', b: [['wa', 'Enviar WhatsApp', 'p'], ['call', 'Llamar', '']] }
    : { ic: 'phone', t: oh ? 'Llamar ' + oh.t : 'Llamar en otro horario', d: n.sinResp + ' intentos seguidos sin respuesta' + (c ? '; el último fue por ' + c : '') + '.' + (oh ? ' Ya probaste ' + oh.ya + '.' : ''), b: [['call', 'Llamar', 'p'], ['wa', 'WhatsApp', '']] }; }
  if (l.etapa === 'Contactado') {
    var fp = typeof pfFalta === 'function' ? pfFalta(l) : [];
    if (fp.length >= 3) return { ic: 'trend', t: 'Completar su perfil y proponer cita', d: 'Falta saber: ' + fp.slice(0, 3).map(function (x) { return x.c; }).join(', ') + (fp.length > 3 ? ' y ' + (fp.length - 3) + ' más' : '') + '.', b: [['perfil', 'Completar perfil', 'p'], ['cita', 'Poner fecha de cita', '']] };
    return { ic: 'trend', t: 'Llevarlo a la cita', d: 'Ya respondió: propón un día para visitar el dealer.', b: [['wa', 'WhatsApp', 'p'], ['cita', 'Poner fecha de cita', '']] };
  }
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
  var g = guiaEtapa(l);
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
  var fh = function (f) { var m = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})/.exec(f); return m ? fCorta(m[3] + '-' + m[2] + '-' + m[1] + 'T' + m[4] + ':' + m[5]) : f; }; // «23/12/2026 14:05» → «23 dic · 2:05 pm»
  var lines = String(l.historial || '').split('\n').filter(function (x) { return x.trim(); });
  if (!lines.length) return '<span class="user">Sin notas todavía.</span>';
  return '<div class="tl">' + lines.map(function (x) {
    var m = /^\[([^\]]*)\]\s([^:]*):\s?(.*)$/.exec(x), fecha = m ? m[1] : '', quien = m ? m[2] : '', txt = m ? m[3] : x;
    var t = /^(Llamada|WhatsApp|Email):\s*(.*)$/.exec(txt), tipo = t ? t[1] : /pasa a|→/.test(txt) ? 'etapa' : 'nota';
    var res = t ? t[2] : txt, ok = t && EFECT.test(res);
    var ic = tipo === 'Llamada' ? 'phone' : tipo === 'WhatsApp' ? 'wa' : tipo === 'Email' ? 'mail' : tipo === 'etapa' ? 'flag' : 'copy';
    return '<div class="tl-i ' + (t ? (ok ? 'ok' : 'no') : tipo) + '"><span class="tl-d">' + svg(ic) + '</span><div><div class="tl-h"><b>' + esc(t ? tipo : tipo === 'etapa' ? 'Cambio' : 'Nota') + '</b><span>' + esc(fh(fecha)) + (quien ? ' · ' + esc(String(quien).split('@')[0]) : '') + '</span></div><div class="tl-x">' + esc(res) + '</div></div></div>';
  }).join('') + '</div>';
}

/* ---------- tarjeta del pipeline ---------- */
function kExtra(l) {
  var n = leadNums(l), act = ['Ganado', 'Perdido'].indexOf(l.etapa) === -1, cita = String(l.citaFecha || '');
  var ee = act ? enEtapa(l) : null;
  var bits = [n.sinResp ? n.sinResp + ' sin resp.' : '', cita ? 'Cita ' + fCorta(cita, 0, 1) : ''].filter(Boolean);
  var stale = sinTocar(l);
  return '<div class="k-x">' + scoreHtml(l, true) + (ee && ee.d != null ? '<span class="k-t' + (ee.tarde ? ' r' : '') + '" title="' + (ee.exacto ? 'Días en esta etapa' : 'Días sin movimiento (aprox.)') + (ee.lim != null ? ' · límite ' + ee.lim + ' d' : '') + '">' + svg('clock') + ee.d + 'd</span>' : '') + '<span>' + esc(bits.join(' · ')) + '</span>' + (stale ? '<span class="k-st" title="Más de 3 días sin gestión">' + diasSinTocar(l) + 'd sin tocar</span>' : '') + (GRP_ETAPAS.indexOf(l.etapa) !== -1 ? '<button type="button" class="k-grp" data-grp="' + esc(l.id) + '" title="Copiar mensaje para el grupo" aria-label="Copiar mensaje para el grupo">' + svg('copy') + '</button>' : '') + '</div>';
}

/* ---------- acciones de la ficha ---------- */
document.addEventListener('click', function (e) {
  var b = e.target.closest('#dBody [data-nba], #dBody [data-ruta]'); if (!b || !S.cur) return;
  var l = byId(S.cur); if (!l) return;
  if (b.dataset.ruta) {
    var to = b.dataset.ruta; if (to === l.etapa) return;
    if (!(to === 'Confirmación de cita' && !citaVigente(l)) && !confirm('¿Mover a «' + to + '»?')) return; // la ventana de la cita ya deja cancelar
    saveLead(l.id, { etapa: to }, true); // al agendar, saveLead pide la fecha
    return;
  }
  var a = b.dataset.nba;
  if (a === 'wa') { var w = document.getElementById('waLink'); if (w) w.click(); else toast('Este lead no tiene teléfono'); return; } // abre el chat y pregunta cómo salió
  if (a === 'call') { var c = document.querySelector('#dBody a[href^="tel:"]'); if (c) { c.click(); showRes('Llamada'); } else toast('Este lead no tiene teléfono'); return; }
  if (a === 'cita') { var ci = document.getElementById('e_citaFecha'); if (ci) { var d = ci.closest('details'); if (d) d.open = true; ci.scrollIntoView({ block: 'center', behavior: 'smooth' }); ci.focus(); } return; }
  if (a === 'perfil') { var ps = document.getElementById('pfSec'); if (ps) { ps.querySelector('details').open = true; ps.scrollIntoView({ block: 'start', behavior: 'smooth' }); var pb = ps.querySelector('.pill'); if (pb) pb.focus({ preventScroll: true }); } return; }
  if (a === 'react') { if (confirm('¿Pasar este lead a Reactivación?')) saveLead(l.id, { etapa: 'Reactivación' }, true); return; }
  if (a === 'ganado') { saveLead(l.id, { etapa: 'Ganado' }, true); return; }
  if (a.indexOf('asis:') === 0) { saveLead(l.id, { asistencia: a.substring(5) }, true); return; }
});

/* ===================================================================
   Tiempo en etapa
   =================================================================== */
var LIM_ETAPA = { 'Nuevo': 1, 'Intentando contacto': 7, 'Contactado': 5, 'Por agendar': 3, 'Por reagendar': 5, 'Confirmación de cita': 7, 'En proceso de documentos': 5 };
var ABIERTAS = ['Nuevo', 'Intentando contacto', 'Contactado', 'Por agendar', 'Por reagendar', 'Confirmación de cita', 'En proceso de documentos'];
function diasK(k) {
  k = String(k || '').substring(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return null;
  var h = new Date(); h.setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((h.getTime() - new Date(k + 'T00:00').getTime()) / 864e5));
}
/** Días que lleva el lead en su etapa. Sin fecha exacta (leads de antes de este cambio) usa el último contacto o la carga. */
function enEtapa(l) {
  var exacto = diasK(l.etapaDesde) != null, d = exacto ? diasK(l.etapaDesde) : diasK(l.ultimoContacto || l.cargado);
  var lim = LIM_ETAPA[l.etapa];
  if (l.etapa === 'Confirmación de cita' && l.citaFecha) { var c = String(l.citaFecha).substring(0, 10); return { d: d, exacto: exacto, lim: lim, tarde: c < today() && !String(l.asistencia || '').trim() }; }
  return { d: d, exacto: exacto, lim: lim, tarde: d != null && lim != null && d > lim };
}

/* ===================================================================
   Prioridad de la cola: primero los que entraron hoy y esperan, luego por puntuación
   =================================================================== */
function prioCola(items) {
  // la prioridad la pone el núcleo (motivo de negocio); la puntuación del lead desempata dentro del mismo motivo
  var w = function (i) { var l = byId(i.id); return (i.prio || 0) * 1000 + (l ? leadScore(l).v : 0); };
  var esperando = items.filter(function (i) { return typeof espera === 'function' && espera(i) >= 0; }).sort(function (a, b) { return a.ts - b.ts; });
  var resto = items.filter(function (i) { return !(typeof espera === 'function' && espera(i) >= 0); })
    .map(function (i, k) { return { i: i, k: k, w: w(i) }; }).sort(function (a, b) { return b.w - a.w || a.k - b.k; }).map(function (x) { return x.i; });
  return esperando.concat(resto);
}

/* ===================================================================
   Alertas de escalamiento (se suman a las del Inicio)
   =================================================================== */
function alertasExtra() {
  var t = today(), A = [], act = S.leads.filter(function (l) { return ABIERTAS.indexOf(l.etapa) !== -1; });
  var tareaPend = function (l) { return (l.tareas || []).some(function (x) { return tareaViva(l, x, t) && x.fecha >= t; }); };
  var comp = act.filter(compro);
  if (comp.length) A.push({ k: 'comp', c: 'r', i: 'check', n: comp.length === 1 ? 'Compró, falta pasarlo a Ganado' : 'Compraron, falta pasarlos a Ganado', t: comp.length + (comp.length === 1 ? ' lead compró y sigue abierto' : ' leads compraron y siguen abiertos'), s: '«Cierre - Pago» dice que sí. Pásalos a Ganado para que cuenten como venta.', L: comp });
  var hot = act.filter(function (l) { var u = diasK(l.ultimoContacto); return leadScore(l).v >= 60 && (u == null || u >= 2) && !(citaViva(l) >= t); });
  if (hot.length) A.push({ k: 'hot', c: 'r', i: 'bolt', n: 'Calientes sin contacto', t: hot.length + (hot.length === 1 ? ' lead caliente lleva' : ' leads calientes llevan') + ' más de un día sin contacto', s: 'Son los que más probabilidad tienen de comprar. Llámalos primero.', L: hot.sort(function (a, b) { return leadScore(b).v - leadScore(a).v; }) });
  var resp = act.filter(function (l) {
    if (['Contactado', 'Por agendar', 'Por reagendar'].indexOf(l.etapa) === -1 || !l.ultRespuesta) return false;
    if (String(l.citaFecha || '').substring(0, 10) >= t || (l.proximo && l.proximo >= t) || tareaPend(l)) return false;
    var u = diasK(l.ultimoContacto); return u != null && u >= 2;
  });
  if (resp.length) A.push({ k: 'resp', c: 'a', i: 'wa', n: 'Respondieron, sin siguiente paso', t: resp.length + (resp.length === 1 ? ' lead respondió y quedó' : ' leads respondieron y quedaron') + ' sin siguiente paso', s: 'Ya hablaron contigo, pero no tienen cita, seguimiento ni tarea.', L: resp });
  var atas = act.filter(function (l) { return ['Contactado', 'Por agendar', 'Por reagendar', 'Confirmación de cita', 'En proceso de documentos'].indexOf(l.etapa) !== -1 && enEtapa(l).tarde; });
  if (atas.length) A.push({ k: 'atas', c: 'a', i: 'refresh', n: 'Atascados en su etapa', t: atas.length + (atas.length === 1 ? ' lead atascado' : ' leads atascados') + ' en su etapa', s: 'Pasaron el tiempo normal de su etapa (por ejemplo, más de 5 días en Documentos o una cita que pasó sin marcar asistencia).', L: atas });
  return A;
}

/* ===================================================================
   Embudo, previsión del mes, tiempo en etapa y motivos de pérdida (Resumen)
   =================================================================== */
var SI = /^s[ií]/i;
function fase(l) {
  var e = l.etapa, gan = e === 'Ganado' || SI.test(String(l.cierre || ''));
  var asis = gan || e === 'En proceso de documentos' || SI.test(String(l.asistencia || ''));
  var ag = asis || !!String(l.citaFecha || '').trim() || e === 'Confirmación de cita' || !!String(l.asistencia || '').trim();
  var cont = ag || !!l.ultRespuesta || ['Contactado', 'Por agendar', 'Por reagendar'].indexOf(e) !== -1 || leadNums(l).positivos > 0;
  return { cont: cont, ag: ag, asis: asis, gan: gan };
}
function tasas(ls) {
  var n = { tot: 0, cont: 0, ag: 0, asis: 0, gan: 0 };
  ls.forEach(function (l) { var f = fase(l); n.tot++; if (f.cont) n.cont++; if (f.ag) n.ag++; if (f.asis) n.asis++; if (f.gan) n.gan++; });
  var r = function (a, b, def) { return b >= 8 ? a / b : def; };
  n.r = { cont: r(n.cont, n.tot, 0.45), ag: r(n.ag, n.cont, 0.35), asis: r(n.asis, n.ag, 0.6), gan: r(n.gan, n.asis, 0.4) };
  return n;
}
function pct0(a, b) { return b ? Math.round(a / b * 100) : 0; }
function mesDe(l) { return String(l.etapaDesde || l.ultimoContacto || l.cargado || '').substring(0, 7); }
function embudoHtml(L) {
  var n = tasas(L), pasos = [['Leads', n.tot, ''], ['Contactados', n.cont, 'cont'], ['Agendaron cita', n.ag, 'ag'], ['Asistieron', n.asis, 'asis'], ['Compraron', n.gan, 'gan']];
  var peor = null;
  var rows = pasos.map(function (p, k) {
    var prev = k ? pasos[k - 1][1] : p[1], conv = k ? pct0(p[1], prev) : 100;
    if (k && prev >= 5 && (!peor || conv < peor.c)) peor = { c: conv, de: pasos[k - 1][0], a: p[0] };
    return '<div class="fn-r"><span class="fn-l">' + p[0] + '</span><div class="fn-b"><i style="width:' + Math.max(2, pct0(p[1], n.tot)) + '%"></i><b>' + p[1] + '</b></div><span class="fn-p">' + (k ? conv + '%' : '') + '</span></div>';
  }).join('');
  return '<div class="card fn"><h3>Embudo de conversión</h3><div class="user">Leads creados en el periodo y hasta dónde llegaron. El % es el paso de una fila a la siguiente.</div>' + rows +
    (peor ? '<div class="fn-w">' + svg('alert') + '<span>Donde más se pierden: de <b>' + esc(peor.de.toLowerCase()) + '</b> a <b>' + esc(peor.a.toLowerCase()) + '</b> (solo pasa el ' + peor.c + '%).</span></div>' : '') +
    '<div class="fn-k"><div><b>' + pct0(n.gan, n.tot) + '%</b><span>de los leads compra</span></div><div><b>' + pct0(n.ag, n.tot) + '%</b><span>agenda cita</span></div><div><b>' + pct0(n.asis, n.ag) + '%</b><span>de las citas asiste</span></div></div></div>';
}
function previsionHtml() {
  var t = today(), mes = t.substring(0, 7), hist = tasas(S.leads), r = hist.r;
  var d = new Date(), diasMes = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(), dia = d.getDate(), resto = (diasMes - dia) / diasMes;
  var gan = S.leads.filter(function (l) { return l.etapa === 'Ganado' && mesDe(l) === mes; }).length;
  var G = [
    ['En documentos', function (l) { return l.etapa === 'En proceso de documentos'; }, r.gan],
    ['Con cita este mes', function (l) { var c = String(l.citaFecha || '').substring(0, 10); return l.etapa === 'Confirmación de cita' && c >= t && c.substring(0, 7) === mes; }, r.asis * r.gan],
    ['Contactados sin cita', function (l) { return ['Contactado', 'Por agendar', 'Por reagendar'].indexOf(l.etapa) !== -1; }, r.ag * r.asis * r.gan * resto],
    ['Nuevos del mes sin contacto', function (l) { return ['Nuevo', 'Intentando contacto'].indexOf(l.etapa) !== -1 && String(l.cargado || '').substring(0, 7) === mes; }, r.cont * r.ag * r.asis * r.gan * resto]
  ];
  var tot = gan, filas = G.map(function (g) { var c = S.leads.filter(g[1]).length, e = c * g[2]; tot += e; return '<tr><td>' + g[0] + '</td><td>' + c + '</td><td>' + Math.round(g[2] * 100) + '%</td><td><b>' + e.toFixed(1) + '</b></td></tr>'; }).join('');
  var ritmo = dia ? Math.round(gan / dia * diasMes) : 0;
  return '<div class="card pv"><h3>Previsión de ventas del mes</h3><div class="pv-n"><div><b>~' + Math.round(tot) + '</b><span>ventas previstas</span></div><div><b>' + gan + '</b><span>ya ganadas</span></div><div><b>' + ritmo + '</b><span>a este paso, al cierre del mes</span></div></div>' +
    '<table class="pv-t"><thead><tr><th>Abierto</th><th>Leads</th><th>Prob.</th><th>Ventas</th></tr></thead><tbody>' + filas + '</tbody></table>' +
    '<div class="user">Las probabilidades salen de tu propio historial (' + hist.tot + ' leads). Los que aún no tienen cita cuentan solo la parte del mes que queda.</div></div>';
}
function etapasHtml() {
  var rows = ABIERTAS.map(function (e) {
    var ls = S.leads.filter(function (l) { return l.etapa === e; }); if (!ls.length) return '';
    var ds = ls.map(function (l) { return enEtapa(l).d; }).filter(function (x) { return x != null; }), prom = ds.length ? Math.round(ds.reduce(function (a, b) { return a + b; }, 0) / ds.length) : 0;
    var tarde = ls.filter(function (l) { return enEtapa(l).tarde; }).length;
    return '<tr><td><span class="chip ' + stageCls(e) + '">' + esc(e) + '</span></td><td>' + ls.length + '</td><td>' + prom + (prom === 1 ? ' día' : ' días') + '</td><td>' + (LIM_ETAPA[e] != null ? (e === 'Confirmación de cita' ? 'cita pasada' : LIM_ETAPA[e] + ' d') : '—') + '</td><td>' + (tarde ? '<b class="bad">' + tarde + '</b>' : '0') + '</td></tr>';
  }).join('');
  return '<div class="card"><h3>Tiempo en cada etapa</h3><div class="camp-w"><table class="pv-t"><thead><tr><th>Etapa</th><th>Leads</th><th>Promedio</th><th>Límite</th><th>Atascados</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
    '<div class="user">Se mide desde que el lead entró a la etapa. En leads de antes de esta versión se usa el último contacto como aproximación.</div></div>';
}
function perdidasHtml(L) {
  var p = L.filter(function (l) { return l.etapa === 'Perdido'; }), m = {}, sin = 0;
  p.forEach(function (l) { var x = /Motivo de pérdida:\s*([^\n]+)/i.exec(String(l.historial || '')); if (!x) { sin++; return; } var k = x[1].trim().replace(/[.\s]+$/, ''); (S.motivos || []).some(function (o) { if (k.toLowerCase().indexOf(o.toLowerCase()) !== 0) return false; k = o; return true; }); var kk = k.toLowerCase(); m[kk] = m[kk] || { t: k, n: 0 }; m[kk].n++; });
  var arr = Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 7), mx = arr.length ? arr[0].n : 1;
  return '<div class="card"><h3>Por qué se pierden</h3>' + (p.length ? (arr.length ? arr.map(function (x) { return '<div class="fn-r w"><span class="fn-l">' + esc(x.t) + '</span><div class="fn-b r"><i style="width:' + pct0(x.n, mx) + '%"></i><b>' + x.n + '</b></div><span class="fn-p"></span></div>'; }).join('') : '') +
    '<div class="user">' + p.length + (p.length === 1 ? ' perdido' : ' perdidos') + ' en el periodo' + (sin ? ' · ' + sin + ' sin motivo anotado' : '') + '. El motivo se pide al pasar un lead a Perdido.</div>' : '<div class="user">No hay leads perdidos en el periodo.</div>') + '</div>';
}

/* ===================================================================
   Vistas guardadas de la lista de leads
   =================================================================== */
var VISTAS = [
  ['hot', 'Calientes'], ['resp', 'Respondieron sin cita'], ['atas', 'Atascados'], ['sint', 'Sin tocar +3 días'], ['cita7', 'Citas próximos 7 días'], ['react', 'Reactivación']
];
function smartOk(l, k) {
  if (!k) return true;
  var abierta = ABIERTAS.indexOf(l.etapa) !== -1, t = today();
  if (k === 'hot') return abierta && leadScore(l).v >= 60;
  if (k === 'resp') return abierta && !!l.ultRespuesta && !(String(l.citaFecha || '').substring(0, 10) >= t);
  if (k === 'atas') return abierta && enEtapa(l).tarde;
  if (k === 'sint') return sinTocar(l);
  if (k === 'pasan') return porPasar(l);
  if (k === 'react') return l.etapa === 'Reactivación';
  if (k === 'cita7') { var c = String(l.citaFecha || '').substring(0, 10); return !!c && c >= t && c <= dMas(7) && l.etapa !== 'Perdido'; }
  return true;
}
function vistasGuardadas() { try { return JSON.parse(lsGet('lviews') || '[]') || []; } catch (e) { return []; } }
function flKey(f) { var o = {}; Object.keys(f || {}).sort().forEach(function (k) { if (f[k]) o[k] = f[k]; }); return JSON.stringify(o); }
function vistasHtml() {
  var cur = flKey(S.fl), mias = vistasGuardadas();
  return alertaSinTocar() + '<div class="lv"><span class="lv-t">Vistas</span>' +
    VISTAS.map(function (v) { var n = S.leads.filter(function (l) { return smartOk(l, v[0]); }).length; return '<button type="button" class="lv-c' + (S.fl.smart === v[0] && flKey(S.fl) === flKey({ smart: v[0] }) ? ' on' : '') + '" data-lv="' + v[0] + '">' + esc(v[1]) + ' <em>' + n + '</em></button>'; }).join('') +
    mias.map(function (v, k) { return '<span class="lv-c mia' + (flKey(v.f) === cur ? ' on' : '') + '"><button type="button" data-lvm="' + k + '">' + esc(v.n) + '</button><button type="button" class="lv-x" data-lvx="' + k + '" title="Borrar vista">×</button></span>'; }).join('') +
    '</div>' + filtrosActivos();
}
/* aviso visible cuando la lista o el pipeline no muestran todos los leads */
function filtrosActivos() {
  var f = S.fl || {}, b = [], dm = function (k) { return fCorta(k); };
  if (f.from || f.to) b.push('Creados ' + (f.from && f.to ? 'del ' + dm(f.from) + ' al ' + dm(f.to) : f.from ? 'desde ' + dm(f.from) : 'hasta ' + dm(f.to)));
  if (f.q) b.push('Búsqueda «' + f.q + '»');
  if (f.smart) { var v = VISTAS.filter(function (x) { return x[0] === f.smart; })[0]; b.push(f.smart === 'pasan' ? 'Por pasar a Reactivación en 2 días' : 'Vista ' + (v ? v[1] : f.smart)); }
  if (f.etapa) b.push('Etapa ' + f.etapa);
  ['owner', 'canal', 'origen', 'ad'].forEach(function (k) { if (f[k]) b.push({ owner: 'Propietario ', canal: 'Canal ', origen: 'Origen ', ad: 'Anuncio ' }[k] + f[k]); });
  if (f.tipo) b.push(f.tipo === 'nuevo' ? 'Solo nuevos del mes' : 'Solo reactivación');
  if (f.due) b.push(f.due === 'hoy' ? 'Seguimiento vence hoy' : 'Sin seguimiento');
  if (!b.length) return '';
  var n = filtered(S.lmode === 'pipe').length;
  return '<div class="fa">' + svg('alert') + '<span>Mostrando <b>' + n + '</b> de ' + S.leads.length + ' leads · filtros: ' + esc(b.join(' · ')) + '</span><button type="button" class="btn s" data-lvs="1">Guardar vista</button><button type="button" class="btn s" data-clear>Quitar filtros</button></div>';
}
function aplicarVista(f) { S.fl = Object.assign({ q: '', etapa: '', canal: '', owner: '', origen: '', ad: '', due: '', tipo: '', from: '', to: '', smart: '' }, f); S.page = 0; if (f.smart === 'react' || f.smart === 'hot') S.sort = { k: 'score', d: -1 }; else if (S.sort && S.sort.k === 'score') S.sort = { k: 'fecha', d: -1 }; buildFilters(); render(); }
document.addEventListener('click', function (e) {
  if (!e.target.closest) return;
  var b = e.target.closest('#lvBar [data-lv],#lvBar [data-lvm],#lvBar [data-lvx],#lvBar [data-lvs]'); if (!b) return;
  var d = b.dataset, mias = vistasGuardadas();
  if (d.lv) { aplicarVista(S.fl.smart === d.lv && flKey(S.fl) === flKey({ smart: d.lv }) ? {} : { smart: d.lv }); return; }
  if (d.lvm) { var v = mias[+d.lvm]; if (v) aplicarVista(v.f); return; }
  if (d.lvx) { var x = mias[+d.lvx]; if (x && confirm('¿Borrar la vista «' + x.n + '»?')) { mias.splice(+d.lvx, 1); lsSet('lviews', JSON.stringify(mias)); renderVistas(); } return; }
  if (d.lvs) { var nom = (prompt('Nombre de la vista (por ejemplo: Calientes de Mike)') || '').trim(); if (!nom) return; var f = {}; Object.keys(S.fl).forEach(function (k) { if (S.fl[k]) f[k] = S.fl[k]; }); mias.push({ n: nom.substring(0, 40), f: f }); lsSet('lviews', JSON.stringify(mias.slice(-12))); renderVistas(); toast('Vista guardada'); }
});
function renderVistas() { var el = document.getElementById('lvBar'); if (el) el.innerHTML = vistasHtml(); filtrosBtn(); }
/* los filtros van plegados detrás de «Filtros»: el botón dice cuántos hay puestos y se recuerda si lo dejas abierto */
function filtrosBtn(cambia) {
  var f = S.fl || {}, b = document.getElementById('fTog'), c = document.getElementById('listFilters'), ab = lsGet('fl_open') === '1';
  if (cambia) { ab = !ab; lsSet('fl_open', ab ? '1' : ''); }
  var n = ['etapa', 'owner', 'canal', 'origen', 'ad', 'tipo', 'due'].filter(function (k) { return f[k]; }).length + (f.from || f.to ? 1 : 0);
  b.innerHTML = svg('chev') + 'Filtros' + (n ? ' (' + n + ')' : ''); b.classList.toggle('on', ab); b.setAttribute('aria-expanded', ab ? 'true' : 'false'); c.classList.toggle('fopen', ab);
}

/* ===================================================================
   Cuando el lead responde: nota de lo que dijo, en el momento (ficha, cola y panel del celular)
   El intento ya quedó registrado; la nota va al historial y no cuenta como otro intento.
   =================================================================== */
function respondio(n) { return !!n && EFECT.test(String(n.ultResultado || '').replace(/^[^:]*:\s*/, '')); }
function notaHtml(id) {
  return '<div class="nr" data-nr="' + esc(id) + '"><label>¿Qué dijo?</label><textarea rows="2" placeholder="Ej. Le interesa la Outlander, puede pasar el sábado en la tarde"></textarea>' +
    '<div class="nr-b"><button type="button" class="btn s p" data-nrok="1">Guardar nota</button><button type="button" class="btn s" data-nrno="1">Sin nota</button></div></div>';
}
// deja la caja completa a la vista y lista para escribir (en el celular no abre el teclado sola)
function notaFoco(box) {
  var b = box && box.querySelector('.nr'); if (!b) return;
  if (!Llamar.esCel) b.querySelector('textarea').focus({ preventScroll: true });
  setTimeout(function () { b.scrollIntoView({ block: 'nearest' }); }, 60);
}
function notaCajas() { return [].slice.call(document.querySelectorAll('.nr[data-nr]')).filter(function (b) { return !b.dataset.ok; }); }
function notaPend() { return notaCajas().some(function (b) { return b.querySelector('textarea').value.trim(); }); } // hay texto escrito sin guardar
function notaFin(id, txt) { // la misma nota puede estar abierta en el panel y en la ficha: se cierran las dos
  notaCajas().forEach(function (b) {
    if (b.dataset.nr !== id) return;
    b.dataset.ok = '1';
    b.innerHTML = '<span class="user">' + txt + '</span>' + (S.cq && b.closest('#dBody') ? '<button type="button" class="btn s p" data-fup="sig">Siguiente lead ›</button>' : '');
  });
}
function notaGuardar(box) {
  var id = box.dataset.nr, t = box.querySelector('textarea').value.trim(); if (!t || box.dataset.ok) return;
  box.dataset.ok = '1'; box.querySelectorAll('button,textarea').forEach(function (x) { x.disabled = true; });
  return run('addNote', id, t).then(function (n) {
    delete box.dataset.ok; replaceLead(n); S.ctlT = 0; notaFin(id, 'Nota guardada'); toast('Nota guardada');
    if (S.cur === id) fichaLive(n);
    render();
  }).catch(function () {
    delete box.dataset.ok; box.querySelectorAll('button,textarea').forEach(function (x) { x.disabled = false; });
    if (!document.contains(box)) alert('No se pudo guardar la nota de ' + ((byId(id) || {}).nombre || 'ese lead') + '. Cópiala para no perderla:\n\n' + t);
  });
}
// si escribiste y pasas a otra cosa sin pulsar «Guardar nota», se guarda igual
function notaSoltar() { notaCajas().forEach(notaGuardar); }
document.addEventListener('click', function (e) {
  if (!e.target.closest) return;
  var b = e.target.closest('.nr button');
  if (b && b.dataset.nrok) { var bx = b.closest('.nr'), ta = bx.querySelector('textarea'); if (ta.value.trim()) notaGuardar(bx); else ta.focus(); return; }
  if (b && b.dataset.nrno) { var q = b.closest('.qres'); notaFin(b.closest('.nr').dataset.nr, 'Sin nota'); if (q) render(); return; }
  if (e.target.closest('#dClose,#cqExit,#llPanel button,nav button,.mm-pop button,#gsP button,#sDia button,#sheet button,#bkBtn,.kc,.qb,[data-qres],[data-att],[data-ch],[data-copy],[data-res],[data-nba]')) notaSoltar(); // los demás pasan por openLead o renderCola
}, true);
document.addEventListener('keydown', function (e) { if (e.key === 'Escape') notaSoltar(); }, true);

/* ===================================================================
   Seguimiento rápido después de registrar un intento sin éxito
   =================================================================== */
function fupOffer(n) {
  var r = document.getElementById('attRes'); if (!r || !n) return;
  if (respondio(n)) { r.innerHTML = notaHtml(n.id); notaFoco(r); return; }
  var tp = /^Llamada/.test(String(n.ultResultado || '')) ? topeTxt(n) : '';
  r.innerHTML = '<span class="user">' + (tp ? esc(tp) + ' ' : '') + '¿Cuándo lo vuelves a intentar?</span><button type="button" class="btn s" data-fup="1">Mañana</button><button type="button" class="btn s" data-fup="3">En 3 días</button><button type="button" class="btn s" data-fup="7">En 1 semana</button>' +
    (S.cq ? '<button type="button" class="btn s p" data-fup="sig">Siguiente lead ›</button>' : '');
}
document.addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('#dBody [data-fup]'); if (!b || !S.cur) return;
  var k = b.dataset.fup;
  if (k === 'sig') { if (typeof cqGo === 'function') cqGo(1); return; }
  var id = S.cur; saveLead(id, { proximo: dMas(+k) }, true).then(function (ok) { if (!ok) return; toast('Seguimiento: ' + fSeg(dMas(+k)).toLowerCase()); if (S.cq && typeof cqGo === 'function') setTimeout(function () { var r = document.getElementById('attRes'); if (r) r.innerHTML = '<button type="button" class="btn s p" data-fup="sig">Siguiente lead ›</button>'; }, 50); });
});

/* etiqueta con el motivo por el que el lead está hoy en la cola */
var MOTIVO_CLS = { citahoy: 'r', asistencia: 'r', recordatorio: 'r', vencido: 'r', hoy: 'a', tarea: 'a', sinfecha: 'a', cerrar: 'g', agendar: 'g', docs: 'a', rescate: 'a', primero: 'b', cadencia: '', reactivacion: '' };
function motivoChip(i) {
  if (!i || !i.motivoTxt || i.grupo === 'exito' || i.grupo === 'sinexito' || i.grupo === 'completo' || i.grupo === 'aldia') return '';
  return ' <span class="mo ' + (MOTIVO_CLS[i.motivo] || '') + '" title="Por qué está en la cola hoy">' + esc(i.motivoTxt) + '</span>';
}

/* ===================================================================
   Leads sin tocar: aviso en Leads y Pipeline, y envío a la cola por prioridad
   =================================================================== */
var ST_ACT = ['Nuevo', 'Intentando contacto', 'Contactado', 'Por agendar', 'Por reagendar', 'En proceso de documentos'];
/** Último día en que se trabajó: contacto, nota, cambio de etapa o «Completar» en la cola (la misma cuenta que usa la cola). */
function ultTrab(l) { return [l.ultimoContacto, l.ultIntento, l.colaHecha].map(function (v) { v = String(v || '').substring(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ''; }).sort().pop(); }
function diasSinTocar(l) {
  var u = diasK(ultTrab(l)); if (u != null) return u;
  var c = diasK(l.cargado); if (c != null) return c;
  return l._t ? Math.max(0, Math.floor((Date.now() - l._t) / 864e5)) : null;
}
/** Activo, sin gestión en más de 3 días, sin cita por delante y sin un seguimiento programado a futuro (la misma regla que usa la cola). */
function sinTocar(l) {
  if (ST_ACT.indexOf(l.etapa) === -1) return false;
  if ((l.proximo && l.proximo > today()) || citaViva(l) >= today()) return false;
  var d = diasSinTocar(l); return d != null && d > 3;
}
function prioLead(l) {
  var ci = (S.colaItems || []).filter(function (i) { return i.id === l.id; })[0];
  return (ci && ci.prio ? ci.prio : 0) * 1000 + leadScore(l).v * 10 + Math.min(9, diasSinTocar(l) || 0);
}
/** Manda leads a la cola: se suman a la cola en curso o crean una nueva. Van por prioridad.
 *  op.orden = se respeta el orden en que llegan · op.react = los que están en Reactivación vuelven a Nuevo al entrar (si no, no tendrían seguimiento).
 *  Devuelve una promesa: true si entró alguno. */
function aCola(ids, label, abrir, op) {
  op = op || {}; cqRestore(); // si se recargó la página, se retoma la cola guardada de hoy en vez de reemplazarla
  var cola = function () { return run('getCola').then(function (c) { S.colaItems = c.items; }).catch(function () {}); };
  var faltan = function (l) { var q = S.cq, en = {}; if (q) q.ids.forEach(function (x) { en[x] = 1; }); return l.filter(function (x) { return !en[x]; }).slice(0, Math.max(0, 500 - (q ? q.ids.length : 0))); };
  return (S.colaItems || op.orden ? Promise.resolve() : cola()).then(function () {
    var ls = ids.map(byId).filter(function (l) { return l && l.etapa !== 'Ganado' && l.etapa !== 'Perdido'; });
    if (!ls.length) { toast('No hay leads para agregar a la cola'); return false; }
    if (!op.orden) ls.sort(function (a, b) { return prioLead(b) - prioLead(a); });
    var nu = faltan(ls.map(function (l) { return l.id; }));
    if (!nu.length) { toast(S.cq.ids.length >= 500 ? 'La cola ya tiene 500 leads, el máximo' : 'Esos leads ya están en la cola'); if (abrir) { var ya = S.cq.ids.indexOf(ls[0].id); if (ya >= 0) S.cq.i = ya; abrirCola(); } return false; }
    var rx = op.react ? nu.filter(function (x) { return byId(x).etapa === REACT; }) : [];
    if (rx.length && !confirmaReact(rx.length)) return false;
    return (rx.length ? reactivar(rx, true).then(cola) : Promise.resolve()).then(function () {
      nu = faltan(nu); var q = S.cq, n = nu.length, tope = n < ls.length && (q ? q.ids.length : 0) + n >= 500;
      if (q) { if (abrir) q.i = q.ids.length; q.ids = q.ids.concat(nu); q.label = (q.label || (q.custom ? '' : 'Cola del día')) + (q.label || !q.custom ? ' + ' : '') + label + ' (' + n + ')'; q.custom = 1; }
      else S.cq = { ids: nu, i: 0, done: {}, custom: 1, label: label + ' (' + n + ')' };
      cqSave(); S.sel = {};
      toast((n === 1 ? 'Se agregó 1 lead' : 'Se agregaron ' + n + ' leads') + ' a la cola' + (tope ? ' (máximo 500)' : rx.length ? (rx.length === n ? ', reactivado' + (n === 1 ? '' : 's') : ' (' + rx.length + ' de Reactivación)') : ', en orden de prioridad'));
      if (abrir) abrirCola(); else render();
      return true;
    });
  }).catch(function () { return false; });
}
function abrirCola() { var b = document.querySelector('nav [data-v=cola]'); if (b) b.click(); if (S.cq) setTimeout(cqOpen, 0); }
function alertaSinTocar() {
  var ls = filtered(true).filter(sinTocar); if (!ls.length) return '';
  var mas7 = ls.filter(function (l) { return diasSinTocar(l) > 7; }).length, nunca = ls.filter(function (l) { return !String(l.ultimoContacto || '').trim(); }).length;
  var det = [mas7 ? mas7 + ' con más de 7 días' : '', nunca ? nunca + (nunca === 1 ? ' nunca contactado' : ' nunca contactados') : ''].filter(Boolean).join(' · ');
  var on = S.fl.smart === 'sint';
  return '<div class="st-al"><span class="st-ic">' + svg('alert') + '</span><div class="st-t"><b>' + ls.length + (ls.length === 1 ? ' lead lleva' : ' leads llevan') + ' más de 3 días sin tocar</b><span>' + esc(det || 'Activos sin gestión y sin seguimiento programado') + (flKey(S.fl) !== '{}' && !on ? ' · con los filtros actuales' : '') + '</span></div>' +
    '<div class="st-b"><button type="button" class="btn s" data-st="ver">' + (on ? 'Ver todos los leads' : 'Ver solo estos') + '</button><button type="button" class="btn s" data-st="cola">Agregar a la cola</button><button type="button" class="btn s p" data-st="ya">Trabajarlos ahora</button></div></div>';
}
function stChip(l) { if (!sinTocar(l)) return ''; var d = diasSinTocar(l); return ' <span class="st-c" title="Días sin gestión">' + d + 'd sin tocar</span>'; }
document.addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('#lvBar [data-st]'); if (!b) return;
  var k = b.dataset.st;
  if (k === 'ver') { aplicarVista(S.fl.smart === 'sint' ? {} : { smart: 'sint' }); return; }
  var ids = filtered(true).filter(sinTocar).map(function (l) { return l.id; });
  aCola(ids, 'Sin tocar 3+ días', k === 'ya');
});

/* ---------- última gestión: fecha y «hace N días» para listas ---------- */
function ultGest(l) { var a = String(l.ultimoContacto || '').substring(0, 10), b = String(l.ultIntento || '').substring(0, 10); a = /^\d{4}-\d{2}-\d{2}$/.test(a) ? a : ''; b = /^\d{4}-\d{2}-\d{2}$/.test(b) ? b : ''; return a > b ? a : b; }
function haceTxt(k) { var d = diasK(k); return d == null ? 'Nunca' : d === 0 ? 'Hoy' : d === 1 ? 'Ayer' : 'Hace ' + d + ' días'; }
function ultGestCell(l) { var k = ultGest(l), d = diasK(k); return '<span class="ug' + (d == null || d > 7 ? ' old' : '') + '" title="' + esc(k ? fechaCreado(k) : 'Nunca se ha contactado') + '">' + haceTxt(k) + '</span>'; }

/* ===================================================================
   Mensaje para el grupo: lead agendado o por agendar, listo para copiar
   =================================================================== */
var GRP_ETAPAS = ['Por agendar', 'Confirmación de cita'];
function citaFmt(v) {
  var m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(String(v || '')); if (!m) return String(v || '');
  var o = m[3] + '-' + m[2] + '-' + m[1]; if (m[4]) { var h = +m[4]; o += ' ' + (h % 12 || 12) + ':' + m[5] + ' ' + (h >= 12 ? 'PM' : 'AM'); } return o;
}
/** La nota más reciente escrita a mano (no gestiones ni cambios de etapa). */
function ultNota(l) {
  var ls = String(l.historial || '').split('\n');
  for (var i = 0; i < ls.length; i++) {
    var m = /^\[[^\]]*\]\s*[^:]+:\s*(.+)$/.exec(ls[i].trim()); if (!m) continue;
    var t = m[1].trim();
    if (/^(Llamada|WhatsApp|Email):/i.test(t) || /pasa a|→|^Motivo de pérdida|^Etapa/i.test(t)) continue;
    return t;
  }
  return '';
}
function msgGrupo(l) {
  var ag = l.etapa === 'Confirmación de cita';
  var com = ultNota(l) || l.proxAccion || (l.ultResultado ? String(l.ultResultado) : '');
  return [(ag ? '✅ *Lead agendado*' : '📅 *Lead por agendar*'),
    '*Cliente:* ' + (window.nombreRep ? nombreRep(l) : l.nombre || '—'),
    '*Teléfono:* ' + (phone(l) || '—'),
    '*Responsable:* ' + owner(l),
    '*Fecha de la cita:* ' + (l.citaFecha ? citaFmt(l.citaFecha) : 'Por definir'),
    '*Comentario:* ' + (com || '—')].join('\n');
}
function grupoHtml(l) {
  if (GRP_ETAPAS.indexOf(l.etapa) === -1) return '';
  var t = msgGrupo(l);
  return '<section class="sec grp"><h3>' + svg('copy') + 'Mensaje para el grupo</h3>' +
    '<textarea id="grpTxt" rows="6">' + esc(t) + '</textarea>' +
    '<div class="acts" style="margin:6px 0 0"><button class="btn s p" data-copy="grpTxt">' + svg('copy') + 'Copiar mensaje</button>' +
    '<a class="btn s" id="grpWa" target="_blank" href="https://wa.me/?text=' + encodeURIComponent(t) + '">' + svgi('wa') + 'Enviar por WhatsApp</a>' +
    '<span class="user">Puedes editar el comentario antes de copiarlo.</span></div></section>';
}
document.addEventListener('input', function (e) { if (e.target.id === 'grpTxt') { var a = document.getElementById('grpWa'); if (a) a.href = 'https://wa.me/?text=' + encodeURIComponent(e.target.value); } });
