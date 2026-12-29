/* ===================================================================
   Llamada con un toque, SOLO en el celular (abre la app de llamadas del teléfono con un enlace tel:)
   - Tocar «Llamar» no registra nada: el intento se guarda al elegir el resultado cuando vuelves.
   - En la computadora no pinta ningún botón.
   =================================================================== */
var Llamar = (function () {
  var UA = navigator.userAgent || '';
  // teléfono: Android con «Mobile» o iPhone. Con «Ver como computadora» el navegador esconde eso: se reconoce por la pantalla táctil pequeña
  var CEL = /Android.*Mobile|iPhone|iPod/i.test(UA) ||
    (!!window.matchMedia && matchMedia('(pointer:coarse)').matches && Math.min(screen.width, screen.height) <= 600);
  if (CEL) document.documentElement.classList.add('cel');

  // lo que se guarda (en Llamadas, Último intento, Intentos ese día y Último resultado), cómo se lee en el botón y su icono
  var RES = [['Contestó', 'Contestó', 'check'], ['No contestó', 'No contestó', 'phoff'], ['Buzón de voz', 'Buzón', 'voz'], ['Número equivocado', 'Número equivocado', 'ban']];
  var GUARDA = 'llamada_pendiente', VENCE = 4 * 3600 * 1000;
  var pend = null;                    // llamada abierta que todavía no tiene resultado: {id, t, sig}
  var orden = { ids: [], ver: null }; // la lista tal como estaba al entrar: orden y filtro de ese momento
  var seguir = false;

  /* ---------- número ---------- */
  function normaliza(v) {
    var n = String(v == null ? '' : v).trim().replace(/^p:/i, '').replace(/[\s().\-\u2010-\u2015]/g, '').replace(/^\+/, '');
    if (!/^\d+$/.test(n)) return '';
    var T = NEG.telefono;
    if (n.length === T.digitos) return '+' + T.prefijo + n;
    return n.length === T.prefijo.length + T.digitos && n.indexOf(T.prefijo) === 0 ? '+' + n : '';
  }
  // el primero que sirva: WhatsApp, teléfono o segundo teléfono
  function numero(l) { return l ? normaliza(l.whatsapp) || normaliza(l.telefono) || normaliza(l.telefono2) : ''; }

  /* ---------- botón ---------- */
  function boton(l) {
    if (!CEL || !l) return '';
    var n = numero(l);
    return n ? '<a class="btn ll-b" data-llamar="' + esc(l.id) + '" href="tel:' + n + '">' + svg('phone') + 'Llamar</a>'
      : '<span class="ll-n"><button type="button" class="btn ll-b" disabled>' + svg('phone') + 'Llamar</button>' + aviso(l) + '</span>';
  }
  // solo el icono, para la fila de la cola junto a WhatsApp, Copiar y Completar
  function icono(l) {
    if (!CEL || !l) return '';
    var n = numero(l);
    return n ? '<a class="qb" data-llamar="' + esc(l.id) + '" href="tel:' + n + '" title="Llamar" aria-label="Llamar">' + svg('phone') + '</a>'
      : '<button type="button" class="qb" disabled title="Número inválido" aria-label="Llamar: número inválido">' + svg('phone') + '</button>';
  }
  function aviso(l) { return CEL && !numero(l) ? '<small class="ll-x">Número inválido</small>' : ''; }
  function celda(l) { return CEL ? '<td class="ll-c">' + boton(l) + '</td>' : ''; }

  // barra fija al pie de la ficha. En la computadora solo queda el enlace oculto que ya usaba «Lo próximo»
  function barra(l) {
    if (!CEL) { var d = telUrl(phone(l)); return d ? '<a class="hide" href="tel:' + (numero(l) || '+' + d) + '"></a>' : ''; }
    fijar(l.id);
    var s = enCola(l.id) ? true : siguiente(l.id);
    return '<div class="ll-bar">' + boton(l) + '<button type="button" class="btn ll-s" data-llsig="' + esc(l.id) + '"' + (s ? '' : ' disabled') + '>' + (s ? 'Siguiente lead' : 'Último de la lista') + '</button></div>';
  }

  /* ---------- siguiente lead: mismo orden y mismo filtro de la pantalla ---------- */
  function ids(a) { return a.map(function (x) { return x.id; }); }
  function enCola(id) { return (S.view === 'cola' || S.view === 'home') && !!S.cq && S.cq.ids[S.cq.i] === id; }
  // en qué lista está el lead ahora mismo
  function donde(id) {
    var l = byId(id) || {};
    if (S.view === 'list') return S.lmode === 'pipe' ? { v: 'pipe', etapa: l.etapa } : { v: 'list' };
    if (S.view === 'cola') {
      if (S.cq && S.cq.custom && S.cq.ids.indexOf(id) >= 0) return { v: 'cq' };
      var it = (S.colaItems || []).filter(function (i) { return i.id === id; })[0];
      return { v: 'cola', grupo: it ? it.grupo : 'pendiente' };
    }
    return { v: 'pantalla', de: S.view };
  }
  function lista(w) {
    if (w.v === 'list') return ids(listaLeads());
    if (w.v === 'pipe') return ids(ordenPipe(filtered(true).filter(function (l) { return l.etapa === w.etapa; })));
    if (w.v === 'cq') return S.cq ? S.cq.ids.filter(function (x) { return !S.cq.done[x]; }) : [];
    if (w.v === 'cola') {
      var its = (S.colaItems || []).filter(function (i) { return i.grupo === w.grupo && colaTipoOk(i, S.colaTipo) && (!S.colaSin || !i.ultimo); });
      return ids(w.grupo === 'pendiente' && typeof prioCola === 'function' ? prioCola(its) : its);
    }
    // Reactivación, Agenda e Inicio: el orden en que se ven las filas
    var out = [], v = document.getElementById('v-' + w.de);
    if (v) v.querySelectorAll('tr[data-id],.ag-c[data-id],[data-open]').forEach(function (e) { var x = e.dataset.id || e.dataset.open; if (x && out.indexOf(x) < 0) out.push(x); });
    return out;
  }
  // foto de la lista al entrar: al registrar, el lead puede cambiar de lugar o salir del filtro y no se debe perder el turno
  function fijar(id) {
    if (seguir || (document.getElementById('drawer').classList.contains('open') && orden.ids.indexOf(id) >= 0)) return;
    var w = donde(id), a = lista(w);
    if (a.indexOf(id) < 0) a = w.v === 'cq' ? S.cq.ids.slice() : [];
    orden = { ids: a, ver: w };
  }
  function siguientes(id) {
    var i = orden.ids.indexOf(id); if (i < 0) return [];
    var resto = orden.ids.slice(i + 1).filter(function (x) { return !!byId(x); });
    // si uno de los que siguen ya no cumple el filtro (cambió mientras tanto), se salta
    if (!orden.ver || orden.ver.v === 'pantalla' || (orden.ver.v === 'cola' && !S.colaItems)) return resto;
    var vivos = {}; lista(orden.ver).forEach(function (x) { vivos[x] = 1; });
    return resto.filter(function (x) { return vivos[x]; });
  }
  function siguiente(id) { return siguientes(id)[0] || ''; }
  function abrir(id) {
    var k = S.cq ? S.cq.ids.indexOf(id) : -1; if (k >= 0) S.cq.i = k;
    seguir = true; try { openLead(id); } finally { seguir = false; }
  }
  function pasar(id) {
    if (enCola(id)) { cqGo(1); return; } // cola en curso: sigue su propio turno
    var s = siguiente(id); if (s) abrir(s); else toast('Era el último de la lista');
  }

  /* ---------- al volver de la llamada ---------- */
  function guardar() { try { if (pend) localStorage.setItem(GUARDA, JSON.stringify(pend)); else localStorage.removeItem(GUARDA); } catch (e) {} }
  function panel() {
    var p = document.getElementById('llPanel');
    if (!p) { p = document.createElement('div'); p.id = 'llPanel'; p.className = 'll-p hide'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-modal', 'true'); document.body.appendChild(p); p.addEventListener('click', tocar); }
    return p;
  }
  function cerrar() { panel().classList.add('hide'); }
  // los primeros instantes no cuentan: el teléfono todavía se está abriendo
  function volver() { if (pend && Date.now() - pend.t >= 400) preguntar(); }
  function preguntar() {
    if (!pend || document.hidden) return;
    var l = byId(pend.id), p = panel(); if (!l || !p.classList.contains('hide')) return;
    p.innerHTML = '<div class="ll-in"><small>' + esc(numero(l)) + '</small><b>' + esc(l.nombre || '(sin nombre)') + '</b><h3>¿Cómo salió la llamada?</h3><div class="ll-g">' +
      RES.map(function (r) { return '<button type="button" class="btn" data-llres="' + r[0] + '">' + svg(r[2]) + r[1] + '</button>'; }).join('') +
      '</div><button type="button" class="ll-no" data-llno="1">No llamé, cerrar sin registrar</button></div>';
    p.classList.remove('hide');
  }
  function listo(n, res) {
    var s = enCola(n.id) ? 'cola' : siguiente(n.id), sl = s && s !== 'cola' ? byId(s) : null, p = panel();
    var dentro = document.getElementById('drawer').classList.contains('open') && S.cur === n.id;
    p.innerHTML = '<div class="ll-in"><small>Registrado: ' + esc(res) + '</small><b>' + esc(n.nombre || '(sin nombre)') + '</b><p>' + esc(n.aviso || 'Gestión registrada') + (typeof topeTxt === 'function' && topeTxt(n) ? '. ' + esc(topeTxt(n)) : '') + '</p>' + (respondio(n) ? notaHtml(n.id) : '') +
      '<button type="button" class="btn p ll-go" data-llsig="' + esc(n.id) + '"' + (s ? '' : ' disabled') + '>' + (s ? 'Siguiente lead' + (sl ? ': ' + esc(sl.nombre || '(sin nombre)') : '') : 'Era el último de la lista') + '</button>' +
      '<div class="ll-g">' + (dentro ? '' : '<button type="button" class="btn" data-llver="' + esc(n.id) + '">Abrir ficha</button>') + '<button type="button" class="btn' + (dentro ? ' ll-w' : '') + '" data-llno="1">Cerrar</button></div></div>';
  }
  function registrar(res) {
    var id = pend.id, bs = panel().querySelectorAll('button');
    bs.forEach(function (b) { b.disabled = true; });
    return run('registrarIntento', id, 'Llamada', res).then(function (n) {
      pend = null; guardar();
      replaceLead(n); S.ctlT = 0;
      if (S.cur === id && document.getElementById('drawer').classList.contains('open')) {
        var a = document.getElementById('att'); if (a) a.outerHTML = attHtml(n);
        fichaLive(n); if (typeof fupOffer === 'function') fupOffer(n);
      }
      if (S.cq && S.cq.ids.indexOf(id) >= 0) { S.cq.done[id] = 1; cqSave(); paintTask(); }
      listo(n, res); render();
    }).catch(function () { bs.forEach(function (b) { b.disabled = false; }); });
  }
  function tocar(e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.llres) { if (pend) registrar(b.dataset.llres); return; }
    if (b.dataset.llno) { pend = null; guardar(); cerrar(); return; }
    if (b.dataset.llver) { cerrar(); abrir(b.dataset.llver); return; }
    if (b.dataset.llsig) { cerrar(); pasar(b.dataset.llsig); }
  }
  // Android puede cerrar la pestaña mientras hablas: al recargar, la pregunta vuelve a salir
  function retomar() {
    if (!CEL) return;
    if (!pend) { try { pend = JSON.parse(localStorage.getItem(GUARDA) || 'null'); } catch (e) { pend = null; } if (pend) orden = { ids: [pend.id].concat(pend.sig || []), ver: null }; }
    if (pend && (Date.now() - pend.t > VENCE || !byId(pend.id))) { pend = null; guardar(); }
    preguntar();
  }

  if (CEL) {
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('[data-llamar]');
      if (a) {
        e.stopPropagation(); // que no abra la ficha ni marque la fila; el enlace tel: sigue su curso
        var id = a.dataset.llamar; fijar(id);
        pend = { id: id, t: Date.now(), sig: siguientes(id).slice(0, 200) }; guardar();
        setTimeout(volver, 1800); // si el teléfono no saca al CRM de la pantalla
        return;
      }
      var s = e.target.closest && e.target.closest('.ll-bar [data-llsig]');
      if (s) { e.stopPropagation(); pasar(s.dataset.llsig); }
    }, true);
    document.addEventListener('visibilitychange', volver);
    window.addEventListener('focus', volver);
    window.addEventListener('pageshow', volver);
  }

  return { esCel: CEL, normaliza: normaliza, numero: numero, boton: boton, icono: icono, aviso: aviso, celda: celda, barra: barra, retomar: retomar, pendiente: function () { return !!pend; } };
})();
