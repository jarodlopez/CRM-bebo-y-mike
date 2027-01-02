/* Marco del CRM: título de cada vista, buscador de leads, campana de alertas, menú de la cuenta y tarjeta «Cola de hoy».
   Todo sale de los leads y la cola que ya están en memoria: no lee la base de datos. */

/* ---------- título y línea de contexto de cada vista ---------- */
var SUBT = {
  dash: 'Gestiones, resultados y metas del equipo',
  rep: 'Inicio, cierre y reporte semanal para enviar',
  inv: 'Reporte FDL y agendamientos del mes en la hoja de Invicta',
  guia: 'Guion, preguntas, objeciones, mensajes e inventario',
  autos: 'Fotos y especificaciones del website, listas para copiar y sin precio',
  react: 'Leads que dejaron de responder y vale la pena retomar',
  seq: 'Pasos de seguimiento, mensajes y reglas del equipo',
  bandeja: 'Leads que mandó la hoja de Google, para cargarlos al CRM'
};
function vistaNom(v) { var b = v === 'bandeja' ? $('bkBtn') : document.querySelector('nav button[data-v="' + v + '"]'), s = b && b.querySelector('span'); return s ? s.textContent : ''; }
function titulo() {
  var v = S.view, t = vistaNom(v), L = S.leads, n;
  document.querySelectorAll('nav button').forEach(function (b) { var on = b.dataset.v === v; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  $('bkBtn').classList.toggle('on', v === 'bandeja');
  $('vTitle').textContent = t; $('tTitle').textContent = t;
  if (v === 'home') { n = lsGet('rep_name'); t = fechaLarga() + (n ? ' · Hola, ' + n.trim().split(/\s+/)[0] : ''); }
  else if (v === 'list') { n = L.filter(function (l) { return l.etapa !== 'Ganado' && l.etapa !== 'Perdido' && l.etapa !== REACT; }).length; t = L.length + (L.length === 1 ? ' lead' : ' leads') + ' · ' + n + ' en gestión'; }
  else if (v === 'cola') t = fechaLarga() + ' · en orden de prioridad';
  else if (v === 'agenda') { n = L.filter(function (l) { return String(l.citaFecha || '').substring(0, 10) === today() && l.etapa !== 'Perdido'; }).length; t = n ? n + (n === 1 ? ' cita hoy' : ' citas hoy') : 'Hoy no hay citas'; }
  else t = SUBT[v] || '';
  $('vSub').textContent = t;
}

/* ---------- menús de la barra: se abre uno a la vez y se cierran al tocar fuera o con Esc ---------- */
var MENUS = [['mmBtn', 'mmPop'], ['belBtn', 'belPop'], ['meBtn', 'mePop']];
function menuAbre(btn) {
  MENUS.forEach(function (m) {
    var ab = m[0] === btn && $(m[1]).classList.contains('hide');
    if (ab && m[0] === 'belBtn') campanaLista();
    $(m[1]).classList.toggle('hide', !ab); $(m[0]).setAttribute('aria-expanded', ab);
  });
}
MENUS.forEach(function (m) { $(m[0]).onclick = function (e) { e.stopPropagation(); gsCierra(); menuAbre(m[0]); }; });
document.addEventListener('click', function (e) { if (!e.target.closest || !e.target.closest('.gs')) gsCierra(); menuAbre(''); });
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Escape') return;
  var ab = MENUS.filter(function (m) { return !$(m[1]).classList.contains('hide'); })[0];
  if (ab) { e.stopPropagation(); menuAbre(''); $(ab[0]).focus(); }
}, true);

/* ---------- cuenta ---------- */
function perfil() {
  var n = (lsGet('rep_name') || $('user').textContent.split('@')[0] || '').trim();
  $('meN').textContent = n; $('meAv').textContent = iniciales(n);
}
$('repName').addEventListener('change', perfil);

/* ---------- campana: las mismas alertas del Inicio, desde cualquier vista ---------- */
function vencMem() {
  var t = today(), hecho = function (x) { return String(x || '').substring(0, 10) === t; }, g = {};
  (S.diaItems || []).forEach(function (i) { if (i.grupo !== 'pendiente' && i.grupo !== 'aldia') g[i.id] = 1; }); // la cola ya los dio por trabajados hoy
  return S.leads.filter(function (l) { return !g[l.id] && l.etapa !== 'Ganado' && l.etapa !== 'Perdido' && l.etapa !== REACT && vencidoDe(l, t) && !hecho(l.ultIntento) && !hecho(l.colaHecha); });
}
function campana() { // el número cuenta tipos de alerta, no leads
  var n = (S.alertas || []).length;
  $('belN').textContent = n || ''; $('belBtn').setAttribute('aria-label', n ? n + (n === 1 ? ' alerta' : ' alertas') : 'Sin alertas');
}
function campanaLista() {
  if (LOADED && S.view !== 'home') alCalcula(vencMem());
  campana();
  $('belPop').innerHTML = '<div class="mp-h"><b>Alertas</b></div>' + ((S.alertas || []).map(function (a) {
    return '<button type="button" class="bl-i" data-bel="' + a.k + '" title="' + esc(a.s) + '"><i class="cq-ico sm ' + (a.c === 'r' ? 'cp' : a.c === 'a' ? 'sx' : '') + '">' + svg(a.i) + '</i><span>' + esc(a.n) + '</span>' + (a.L ? '<b>' + a.L.length + '</b>' : '') + svg('chev') + '</button>';
  }).join('') || '<p>Todo al día: no hay alertas.</p>');
}
$('belPop').addEventListener('click', function (e) {
  var b = e.target.closest('[data-bel]'); if (!b) return;
  var k = b.dataset.bel;
  if (k === 'bk') { $('bkpBtn').click(); return; }
  if (k === 'mt') { metaAbrir(); return; }
  S.alAb = k;
  if (S.view === 'home') { alRepinta(); window.scrollTo(0, 0); }
  else { S.view = 'home'; render(); }
});

/* ---------- tarjeta del menú: cómo va la cola de hoy ----------
   Parte de la última cola leída (la de Inicio o Cola del día) y descuenta lo que se va trabajando, sin volver a leer */
function pintaDia(items) {
  if (items) S.diaItems = items;
  var el = $('sDia'), h = 0, p = 0, f = 0, t = today(), m = {}, hoy = function (x) { return String(x || '').substring(0, 10) === t; };
  S.leads.forEach(function (l) { if (hoy(l.ultIntento) || hoy(l.colaHecha)) m[l.id] = 1; });
  (S.diaItems || []).forEach(function (i) { if (i.grupo === 'pendiente') { if (m[i.id]) h++; else p++; } else if (i.grupo === 'exito' || i.grupo === 'completo') h++; else if (i.grupo === 'sinexito') f++; });
  menuNum('cola', p, 'Leads por contactar hoy');
  el.classList.toggle('hide', !(h + p + f));
  if (!(h + p + f)) return;
  el.innerHTML = '<small>Cola de hoy</small><b>' + h + '</b>de ' + (h + p + f) + ' hechos<div class="prog"><i style="width:' + Math.round(h / (h + p + f) * 100) + '%"></i></div>' +
    (p ? '<button type="button" class="btn s" id="sIni">' + (S.cq ? 'Continuar la cola' : 'Iniciar la cola') + '</button>' : '<small>Ya no queda nadie por contactar.</small>');
}
$('sDia').addEventListener('click', function (e) {
  if (e.target.id !== 'sIni') return;
  S.colaTipo = ''; S.colaSin = false; S.view = 'cola';
  render().then(function () { if (S.cq) cqOpen(); else cqStart(); }); // se arma con la lista recién leída; si ya había una en curso, sigue esa
});

/* ---------- buscador: nombre, teléfono o correo de los leads en memoria ---------- */
var GS = { i: -1, r: [], n: 0 };
function gsBusca(q) {
  var t = quitaAc(q), d = digits(q), W = t.split(/\s+/).filter(Boolean), R = [];
  S.leads.forEach(function (l) {
    var nom = quitaAc(l.nombre), pts = 0;
    if (d.length >= 3 && /^[\d\s()+.-]+$/.test(q)) pts = [l.telefono, l.whatsapp, l.telefono2].some(function (x) { return digits(x).indexOf(d) !== -1; }) ? 3 : 0;
    else if (W.every(function (w) { return nom.indexOf(w) !== -1; })) pts = nom.indexOf(t) === 0 ? 4 : (' ' + nom).indexOf(' ' + W[0]) !== -1 ? 3 : 2;
    else if (t.length >= 3 && String(l.correo || '').toLowerCase().indexOf(t) !== -1) pts = 1;
    if (pts) R.push({ l: l, p: pts });
  });
  return R.sort(function (a, b) { return b.p - a.p || b.l._t - a.l._t; }).map(function (x) { return x.l; });
}
function quitaAc(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim(); }
function gsPinta() {
  var q = $('gsQ').value.trim(), p = $('gsP');
  if (q.length < 2) { p.classList.add('hide'); $('gsQ').setAttribute('aria-expanded', 'false'); GS.r = []; GS.i = -1; return; }
  var R = gsBusca(q); GS.n = R.length; GS.r = R.slice(0, 7); GS.i = GS.r.length ? 0 : -1;
  p.innerHTML = GS.r.map(function (l, i) {
    return '<button type="button" class="gs-r' + (i === GS.i ? ' on' : '') + '" role="option" id="gsr' + i + '" aria-selected="' + (i === GS.i) + '" tabindex="-1" data-gs="' + esc(l.id) + '"><span class="av">' + esc(iniciales(l.nombre)) + '</span><div><b>' + esc(l.nombre || '(sin nombre)') + '</b><small>' + esc([phone(l) || l.correo || 'Sin teléfono', owner(l)].join(' · ')) + '</small></div><span class="chip ' + stageCls(l.etapa) + '">' + esc(l.etapa) + '</span></button>';
  }).join('') + (GS.n ? '' : '<p>Ningún lead tiene ese nombre, teléfono o correo.</p>') + '<button type="button" class="gs-a" data-gsall="1" tabindex="-1">Buscar «' + esc(q) + '» en Leads y en las notas</button>';
  p.classList.remove('hide'); $('gsQ').setAttribute('aria-expanded', 'true'); gsMarca();
}
function gsMarca() {
  document.querySelectorAll('#gsP .gs-r').forEach(function (b, i) { b.classList.toggle('on', i === GS.i); b.setAttribute('aria-selected', i === GS.i); if (i === GS.i) b.scrollIntoView({ block: 'nearest' }); });
  if (GS.i >= 0) $('gsQ').setAttribute('aria-activedescendant', 'gsr' + GS.i); else $('gsQ').removeAttribute('aria-activedescendant');
}
function gsCierra() { $('gsP').classList.add('hide'); $('gs').classList.remove('ab'); $('gsQ').setAttribute('aria-expanded', 'false'); }
function gsFin() { $('gsQ').value = ''; gsCierra(); $('gsQ').blur(); }
$('gsQ').addEventListener('input', gsPinta);
$('gsQ').addEventListener('focus', function () { $('gs').classList.add('ab'); menuAbre(''); gsPinta(); });
$('gsQ').addEventListener('keydown', function (e) {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!GS.r.length) return; e.preventDefault(); GS.i = (GS.i + (e.key === 'ArrowDown' ? 1 : -1) + GS.r.length) % GS.r.length; gsMarca(); }
  else if (e.key === 'Enter') { var l = GS.r[GS.i]; if (l) { gsFin(); openLead(l.id); } }
  else if (e.key === 'Escape') { e.stopPropagation(); gsFin(); }
});
$('gs').addEventListener('click', function (e) {
  var b = e.target.closest('[data-gs]'), a = e.target.closest('[data-gsall]');
  if (b) { gsFin(); openLead(b.dataset.gs); return; }
  if (a) { // la misma búsqueda, en la lista y sin los demás filtros para que salgan todos
    var q = $('gsQ').value.trim(); gsFin(); S.lmode = 'tabla'; S.view = 'list'; aplicarVista({ q: q }); return;
  }
  if (!$('gs').classList.contains('ab')) $('gsQ').focus();
});
document.addEventListener('keydown', function (e) { // «/» lleva al buscador
  if (e.key !== '/' || !LOADED || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) || $('login').offsetParent !== null || $('drawer').classList.contains('open')) return;
  e.preventDefault(); $('gsQ').focus();
});
