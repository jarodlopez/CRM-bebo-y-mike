// Capa del CRM sobre WhatsApp Web: barra de estatus, insignias en la lista de chats, botones en el encabezado,
// panel (Lead, Cola, Agenda) y pipeline. Solo lee la página; nunca escribe ni envía mensajes por ti.
// Liviana: un solo índice de leads en memoria, la lista se revisa como mucho 2 veces por segundo y solo las filas visibles.
(function () {
  'use strict';
  if (window.__bmPanel) return; window.__bmPanel = 1;
  var L = BMLib, VERSION = (chrome.runtime.getManifest && chrome.runtime.getManifest().version) || '?';
  var el = {}, cur = { clave: null, lead: null, op: null, chat: null }, etiquetasRapidas = L.ETIQUETAS, ligero = false;
  var idx = { list: [], ix: { tel: {}, nom: {} }, t: 0, error: '' }, cargandoIdx = false, memo = {}, cola = null, colaT = 0;
  var vinc = {}; // chats vinculados a mano: 't:<10 dígitos>' o 'n:<nombre>' → id del lead (solo en este equipo)
  function claveVinc(chat) { return chat.tel ? 't:' + chat.tel.slice(-L.DIG) : 'n:' + L.norm(chat.nombre); }
  function nombreChat(chat) { return chat.nombre && !L.telDeTitulo(chat.nombre) ? chat.nombre : ''; }
  var tab = 'lead', filtro = '', abierto = true, inicio = Date.now(), avisoApp = false;
  var ROWS = '[role="listitem"]', ROWS2 = '[role="row"]';

  function pedir(pedido) {
    return new Promise(function (ok) {
      try { chrome.runtime.sendMessage({ para: 'bg', pedido: pedido }, function (r) { ok(r || { ok: false, error: 'Sin respuesta de la extensión' }); }); }
      catch (e) { ok({ ok: false, error: 'Recarga WhatsApp Web (la extensión se actualizó)' }); }
    });
  }
  function h(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  function chip(etapa, txt) { var c = L.COLORES[etapa] || ['#eef1f5', '#516f90'], s = h('span', 'st', txt || etapa || 'Sin estatus'); s.style.background = c[0]; s.style.color = c[1]; return s; }
  function ymd(d) { return L.ymdMas(d, 0); }
  function f10(v) { return /^\d{4}-\d{2}-\d{2}/.test(String(v || '')) ? String(v).substring(0, 10) : ''; }
  function hora(v) { var m = /T(\d{2}):(\d{2})/.exec(String(v || '')); return m ? (((+m[1]) % 12) || 12) + ':' + m[2] + (+m[1] < 12 ? ' am' : ' pm') : ''; }
  var ICO = {
    lead: '<path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 8a7 7 0 0 1 14 0z"/>',
    cola: '<path d="M4 6h16v2H4zm0 5h16v2H4zm0 5h10v2H4z"/>',
    agenda: '<path d="M7 2v2H4v16h16V4h-3V2h-2v2H9V2zm-1 8h12v8H6z"/>',
    pipe: '<path d="M3 4h5v16H3zm6.5 0h5v11h-5zM16 4h5v7h-5z"/>',
    min: '<path d="M9 6l6 6-6 6-1.4-1.4L12.2 12 7.6 7.4z"/>'
  };
  function icono(n) { var s = h('span', 'ic'); s.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">' + ICO[n] + '</svg>'; return s; }

  // ---------- índice de leads (una sola lectura del CRM, se renueva cada 3 min o tras un cambio) ----------
  function refrescarIndice(force) {
    if (cargandoIdx || (!force && idx.t && Date.now() - idx.t < 180000)) return;
    cargandoIdx = true;
    pedir({ op: 'indice' }).then(function (r) {
      cargandoIdx = false;
      if (!r.ok) { idx.error = r.error || 'Sin conexión con el CRM'; pintarPie(); return; }
      if (r.data.tel) { L.DIG = r.data.tel.digitos; L.PREF = r.data.tel.prefijo; }
      idx = { list: r.data.leads, ix: L.indexar(r.data.leads), t: Date.now(), error: '' };
      pintarBarra(); marcarLista(true); pintarPie();
      if (tab === 'agenda' || tab === 'filtro') render();
      if (el.pipe && el.pipe.style.display === 'flex') pintarPipe();
    });
  }
  function actualizarIdx(lead) {
    var l = idx.list.find(function (x) { return x.id === lead.id; });
    if (l) { l.e = lead.etapa; l.c = lead.citaFecha || ''; l.n = lead.nombre; }
    else { var t = String(lead.telefono || '').replace(/\D/g, '').slice(-L.DIG); l = { id: lead.id, n: lead.nombre, t: t ? [t] : [], e: lead.etapa, c: lead.citaFecha || '', p: lead.propietario || '' }; idx.list.push(l); idx.ix = L.indexar(idx.list); }
    idx.t = idx.t || Date.now(); idx.sello = (idx.sello || 0) + 1;
    pintarBarra(); marcarLista(true); pintarHeader();
  }

  // ---------- panel y riel de iconos ----------
  function montar() {
    var rail = h('div'); rail.id = 'bm-rail';
    [['lead', 'Lead del chat'], ['cola', 'Cola del día'], ['agenda', 'Agenda'], ['pipe', 'Pipeline'], ['min', 'Esconder / mostrar panel']].forEach(function (x) {
      var b = h('button', 'rb'); b.dataset.t = x[0]; b.title = x[1]; b.appendChild(icono(x[0])); rail.appendChild(b);
    });
    rail.addEventListener('click', function (e) {
      var b = e.target.closest('.rb'); if (!b) return;
      var t = b.dataset.t;
      if (t === 'min') { abierto = !abierto; return aplicarAbierto(); }
      if (t === 'pipe') return abrirPipeline();
      tab = t; abierto = true; aplicarAbierto(); render();
    });
    var p = h('div'); p.id = 'bm-panel';
    var hd = h('div', 'h'); hd.appendChild(h('span', '', 'CRM de leads')); el.titulo = h('span', 'hs', ''); hd.appendChild(el.titulo); p.appendChild(hd);
    el.body = h('div', 'b'); p.appendChild(el.body);
    el.pie = h('div', 'pie'); p.appendChild(el.pie);
    document.body.appendChild(p); document.body.appendChild(rail); el.panel = p; el.rail = rail;
    aplicarAbierto();
  }
  function aplicarAbierto() {
    el.panel.style.display = abierto ? 'flex' : 'none';
    document.documentElement.classList.toggle('bm-on', abierto);
    document.documentElement.classList.toggle('bm-min', !abierto);
    el.rail.querySelectorAll('.rb').forEach(function (b) { b.classList.toggle('a', abierto && b.dataset.t === tab); });
  }
  function mensaje(t, err) { if (el.msg) { el.msg.textContent = t || ''; el.msg.className = 'msg' + (err ? ' e' : ''); } }
  function vacio(t, extra) { el.body.textContent = ''; el.body.appendChild(h('div', 'vacio', t)); if (extra) el.body.appendChild(extra); }
  function aviso(t) { if (!el.toast) { el.toast = h('div'); el.toast.id = 'bm-toast'; document.body.appendChild(el.toast); } el.toast.textContent = t; el.toast.style.display = 'block'; clearTimeout(el.toastT); el.toastT = setTimeout(function () { el.toast.style.display = 'none'; }, 3500); }
  function render() {
    aplicarAbierto();
    el.titulo.textContent = { lead: 'Lead', cola: 'Cola del día', agenda: 'Agenda', filtro: 'Filtro: ' + filtroNombre() }[tab] || '';
    if (tab === 'cola') return renderCola();
    if (tab === 'agenda') return renderAgenda();
    if (tab === 'filtro') return renderFiltro();
    renderLead();
  }

  // ---------- pestaña Lead ----------
  function renderLead() {
    if (cur.lead) return pintar(cur.lead, cur.op);
    if (!cur.chat) return vacio('Abre un chat para ver su lead.');
  }
  function pintar(lead, op) {
    if (tab !== 'lead') return;
    var b = el.body; b.textContent = '';
    b.appendChild(h('h3', '', lead.nombre || 'Sin nombre'));
    b.appendChild(h('div', 's', [lead.interes, lead.propietario && ('Asesor: ' + lead.propietario)].filter(Boolean).join(' · ') || ' '));
    var cs = h('div', 'row'); cs.appendChild(chip(lead.etapa)); if (lead.citaFecha) cs.appendChild(chip('Por reagendar', 'Cita ' + f10(lead.citaFecha) + ' ' + hora(lead.citaFecha))); b.appendChild(cs);
    var kp = h('div', 'kp');
    [[lead.intentos, 'intentos'], [lead.ultimoContacto || '—', 'último contacto'], [(lead.tareas || []).length, 'tareas']].forEach(function (k) { var d = h('div'); d.appendChild(h('b', '', String(k[0]))); d.appendChild(h('span', 's', k[1])); kp.appendChild(d); });
    b.appendChild(kp);

    b.appendChild(h('label', '', '¿Cómo salió?'));
    var r = h('div', 'row');
    (op.resultados.concat([op.resAgendar])).forEach(function (res) {
      var bt = h('button', 'btn' + (res === op.resAgendar ? ' r' : res === op.resultados[0] ? ' g' : ''), res);
      bt.onclick = function () { accion({ op: 'intento', id: lead.id, resultado: res }, 'Registrado: ' + res); };
      r.appendChild(bt);
    });
    b.appendChild(r);

    b.appendChild(h('label', '', 'Estatus'));
    var sel = h('select'); op.stages.forEach(function (s) { var o = h('option', '', s); o.value = s; if (s === lead.etapa) o.selected = true; sel.appendChild(o); });
    sel.onchange = function () { accion({ op: 'etapa', id: lead.id, etapa: sel.value }, 'Estatus: ' + sel.value); };
    b.appendChild(sel);

    b.appendChild(h('label', '', 'Cita'));
    var cr = h('div', 'row'), ci = h('input'); ci.type = 'datetime-local'; ci.id = 'bm-cita'; ci.value = lead.citaFecha || '';
    var cb = h('button', 'btn r', 'Se agendó');
    cb.onclick = function () { accion({ op: 'agendar', id: lead.id, cita: ci.value }, 'Cita guardada'); };
    cr.appendChild(ci); cr.appendChild(cb); b.appendChild(cr);

    b.appendChild(h('label', '', 'Etiquetas'));
    var t = h('div', 'row'), actuales = L.etiquetasLista(lead.etiquetas);
    etiquetasRapidas.forEach(function (tag) {
      var on = actuales.indexOf(tag) !== -1, bt = h('button', 'btn tg' + (on ? ' on' : ''), tag);
      bt.onclick = function () { accion({ op: 'etiquetas', id: lead.id, etiquetas: on ? L.sinEtiqueta(lead.etiquetas, tag) : L.conEtiqueta(lead.etiquetas, tag) }, on ? 'Quitada: ' + tag : 'Etiquetado: ' + tag); };
      t.appendChild(bt);
    });
    b.appendChild(t);

    b.appendChild(h('label', '', 'Seguimiento'));
    (lead.tareas || []).forEach(function (x) { b.appendChild(h('div', 's', x.fecha + ' · ' + x.tipo + (x.nota ? ' · ' + x.nota : ''))); });
    var tr = h('div', 'row'), tsel = h('select'); ['Llamada', 'WhatsApp', 'Email'].forEach(function (x) { tsel.appendChild(h('option', '', x)); });
    tsel.style.width = 'auto'; tr.appendChild(tsel);
    [['Mañana', 1], ['En 3 días', 3], ['En 1 semana', 7]].forEach(function (d) {
      var bt = h('button', 'btn', d[0]);
      bt.onclick = function () { accion({ op: 'tarea', id: lead.id, tipo: tsel.value, fecha: L.ymdMas(new Date(), d[1]), nota: 'Desde WhatsApp' }, 'Tarea creada: ' + tsel.value + ' ' + d[0].toLowerCase()); };
      tr.appendChild(bt);
    });
    b.appendChild(tr);

    b.appendChild(h('label', '', 'Nota'));
    var ta = h('textarea'); ta.placeholder = 'Qué dijo el cliente…'; b.appendChild(ta);
    var nb = h('button', 'btn', 'Guardar nota'); nb.style.marginTop = '6px';
    nb.onclick = function () { if (!ta.value.trim()) return; accion({ op: 'nota', id: lead.id, texto: ta.value.trim() }, 'Nota guardada'); };
    b.appendChild(nb);
    el.msg = h('div', 'msg'); b.appendChild(el.msg);

    if ((lead.hist || []).length) {
      b.appendChild(h('label', '', 'Historial'));
      var tl = h('div', 'tl'); lead.hist.forEach(function (x) { tl.appendChild(h('div', '', x)); }); b.appendChild(tl);
    }
  }
  function accion(pedido, ok) {
    mensaje('Guardando…');
    pedir(pedido).then(function (r) {
      if (!r.ok) return mensaje(r.error || 'No se pudo guardar', true);
      memo = {}; colaT = 0; cur.lead = r.data; actualizarIdx(r.data); pintar(r.data, cur.op); mensaje(ok);
    });
  }
  function cargar(chat) {
    var vid = vinc[claveVinc(chat)], m = memo[chat.clave], rapido = (vid && idx.ix.id && idx.ix.id[vid]) || (chat.tel ? idx.ix.tel[chat.tel.slice(-L.DIG)] : idx.ix.nom[L.norm(chat.nombre)]);
    if (m && Date.now() - m.t < 45000 && m.r.ok && m.r.data.leads.length) { cur.op = m.r.data.opciones; cur.lead = m.r.data.leads[0]; pintarHeader(); return render(); }
    if (tab === 'lead') {
      if (rapido) { el.body.textContent = ''; el.body.appendChild(h('h3', '', rapido.n)); el.body.appendChild(chip(rapido.e)); el.body.appendChild(h('div', 's', 'Cargando detalles…')); }
      else vacio('Buscando en el CRM…');
    }
    pedir({ op: 'buscar', tel: chat.tel, nombre: nombreChat(chat), id: vid || '' }).then(function (r) {
      if (chat.clave !== cur.clave) return;
      memo[chat.clave] = { t: Date.now(), r: r };
      if (!r.ok) {
        var extra = null;
        if (r.abrir) { extra = h('a', 'btn', 'Abrir el CRM'); extra.href = r.abrir; extra.target = '_blank'; extra.style.textDecoration = 'none'; }
        return tab === 'lead' && vacio(r.error, extra);
      }
      var d = r.data; cur.op = d.opciones;
      if (!d.leads.length) { pintarHeader(); return tab === 'lead' && sinLead(chat, d.posibles || []); }
      cur.lead = d.leads[0]; pintarHeader(); if (tab === 'lead') pintar(cur.lead, cur.op);
      if (d.leads.length > 1) mensaje('Hay ' + d.leads.length + ' leads con este dato; se muestra el primero', true);
    });
  }
  function sinLead(chat, posibles) {
    var b = el.body; b.textContent = '';
    b.appendChild(h('div', 'vacio', 'No encontré este chat en el CRM' + (chat.tel ? ' (+' + chat.tel + ')' : '') + '.'));
    function filaVinc(l) {
      var q = h('div', 'q'), tx = h('div', 'qt'); tx.appendChild(h('b', '', l.nombre || 'Sin nombre')); tx.appendChild(h('span', 's', [l.telefono, l.etapa].filter(Boolean).join(' · ')));
      var v = h('button', 'btn', 'Es este'); q.appendChild(tx); q.appendChild(v);
      v.onclick = function (e) { e.stopPropagation(); vincular(chat, l); };
      return q;
    }
    if (posibles.length) { b.appendChild(h('label', '', '¿Es alguno de estos?')); posibles.forEach(function (l) { b.appendChild(filaVinc(l)); }); }
    b.appendChild(h('label', '', 'Buscar el lead en el CRM'));
    var qi = h('input'); qi.placeholder = 'Nombre, teléfono o correo'; b.appendChild(qi);
    var res = h('div'); b.appendChild(res);
    var tmr = null;
    qi.oninput = function () {
      clearTimeout(tmr);
      tmr = setTimeout(function () {
        pedir({ op: 'texto', q: qi.value }).then(function (r) {
          res.textContent = '';
          if (!r.ok) return res.appendChild(h('div', 's', r.error || 'No se pudo buscar'));
          if (!r.data.leads.length && qi.value.trim().length >= 2) res.appendChild(h('div', 's', 'Sin resultados'));
          r.data.leads.forEach(function (l) { res.appendChild(filaVinc(l)); });
        });
      }, 300);
    };
    var cr = h('button', 'btn r', 'Crear lead con este chat'); cr.style.marginTop = '12px';
    cr.onclick = function () {
      cr.disabled = true; cr.textContent = 'Creando…';
      pedir({ op: 'crear', tel: chat.tel, nombre: nombreChat(chat) }).then(function (r2) {
        if (!r2.ok) { cr.disabled = false; cr.textContent = 'Crear lead con este chat'; return mensaje(r2.error || 'No se pudo crear', true); }
        memo = {}; cur.op = r2.data.opciones; cur.lead = r2.data.leads[0]; actualizarIdx(cur.lead); pintar(cur.lead, cur.op);
        mensaje(r2.data.yaExistia ? 'Ya existía este lead' : 'Lead creado en el CRM');
      });
    };
    b.appendChild(h('div', 's', 'Si no lo encuentras:')); b.appendChild(cr);
    el.msg = h('div', 'msg'); b.appendChild(el.msg);
  }
  function vincular(chat, l) {
    vinc[claveVinc(chat)] = l.id;
    chrome.storage.local.set({ vinculos: vinc });
    pedir({ op: 'vincular', id: l.id, tel: chat.tel || '' }).then(function (r) {
      if (!r.ok) return mensaje(r.error || 'No se pudo vincular', true);
      memo = {}; cur.lead = r.data; actualizarIdx(r.data); pintar(r.data, cur.op); pintarHeader();
      mensaje(chat.tel ? 'Vinculado: el número quedó como WhatsApp del lead' : 'Vinculado en este equipo');
    });
  }

  // ---------- pestañas Cola, Agenda y Filtro ----------
  function pedirCola(force) {
    if (!force && cola && Date.now() - colaT < 120000) return Promise.resolve(cola);
    return pedir({ op: 'cola' }).then(function (r) { if (!r.ok) { el.colaErr = r.error; return null; } cola = r.data; colaT = Date.now(); return cola; });
  }
  function filaLead(nombre, etapa, sub, tel, id) {
    var q = h('div', 'q'), tx = h('div', 'qt'); tx.appendChild(h('b', '', nombre || 'Sin nombre')); if (sub) tx.appendChild(h('span', 's', sub));
    q.appendChild(tx); q.appendChild(chip(etapa, L.CORTO[etapa]));
    q.onclick = function () { tab = 'lead'; render(); abrirChat(tel, id); };
    return q;
  }
  function renderCola() {
    vacio('Cargando la cola…');
    pedirCola(false).then(function (c) {
      if (tab !== 'cola') return;
      if (!c) return vacio(el.colaErr || 'No se pudo cargar la cola');
      var b = el.body; b.textContent = '';
      b.appendChild(h('div', 's', 'Por contactar hoy: ' + c.items.length + ' · toca uno para abrir su chat'));
      if (!c.items.length) b.appendChild(h('div', 'vacio', 'Nada pendiente en la cola.'));
      c.items.forEach(function (i) { b.appendChild(filaLead(i.nombre, i.etapa, (i.vencido ? 'Vencido · ' : i.cita ? 'Cita mañana · ' : i.frio ? 'Frío · ' : '') + i.paso, i.telefono, i.id)); });
    });
  }
  function renderAgenda() {
    var b = el.body; b.textContent = '';
    if (!idx.t) { refrescarIndice(true); return vacio(idx.error || 'Cargando…'); }
    var hoy = ymd(new Date()), fin = L.ymdMas(new Date(), 6), dias = {};
    idx.list.forEach(function (l) { var d = f10(l.c); if (d && d >= hoy && d <= fin && l.e !== 'Perdido') (dias[d] = dias[d] || []).push(l); });
    var ks = Object.keys(dias).sort();
    if (!ks.length) return vacio('No hay citas en los próximos 7 días.');
    ks.forEach(function (d) {
      var nom = d === hoy ? 'Hoy' : d === L.ymdMas(new Date(), 1) ? 'Mañana' : new Date(d + 'T12:00').toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'short' });
      b.appendChild(h('div', 'dia', nom + ' · ' + dias[d].length));
      dias[d].sort(function (a, c) { return a.c < c.c ? -1 : 1; }).forEach(function (l) { b.appendChild(filaLead(l.n, l.e, hora(l.c) + (l.p ? ' · ' + l.p : ''), l.t[0], l.id)); });
    });
  }
  var FILTROS = function () {
    var man = L.ymdMas(new Date(), 1), hoy = ymd(new Date());
    return [['cita-hoy', 'Citas hoy', function (l) { return f10(l.c) === hoy; }], ['cita-man', 'Citas mañana', function (l) { return f10(l.c) === man; }]]
      .concat(L.ACTIVAS.map(function (s) { return [s, L.CORTO[s] || s, function (l) { return l.e === s; }]; }));
  };
  function filtroFn() { var f = FILTROS().find(function (x) { return x[0] === filtro; }); return f ? f[2] : null; }
  function filtroNombre() { var f = FILTROS().find(function (x) { return x[0] === filtro; }); return f ? f[1] : ''; }
  function renderFiltro() {
    var fn = filtroFn(); if (!fn) { tab = 'lead'; return render(); }
    var b = el.body; b.textContent = '';
    var ls = idx.list.filter(fn);
    b.appendChild(h('div', 's', ls.length + ' leads · en la lista de chats se resaltan los que tienen chat abierto'));
    ls.slice(0, 100).forEach(function (l) { b.appendChild(filaLead(l.n, l.e, l.c ? 'Cita ' + f10(l.c) + ' ' + hora(l.c) : (l.p || ''), l.t[0], l.id)); });
    if (ls.length > 100) b.appendChild(h('div', 's', 'Y ' + (ls.length - 100) + ' más: míralos en el CRM'));
  }

  // ---------- abrir un chat desde el panel (usa la búsqueda de WhatsApp; no escribe en el chat) ----------
  function filas(pane) { var r = pane.querySelectorAll(ROWS); return r.length ? r : pane.querySelectorAll(ROWS2); }
  function abrirChat(tel, id) {
    var d = String(tel || '').replace(/\D/g, '');
    if (!d) return aviso('Ese lead no tiene teléfono en el CRM');
    if (d.length === L.DIG) d = L.PREF + d;
    var box = document.querySelector('#side [contenteditable="true"]');
    if (!box) { aviso('Abriendo el chat…'); location.href = 'https://web.whatsapp.com/send?phone=' + d; return; }
    box.focus(); document.execCommand('selectAll', false, null); document.execCommand('insertText', false, d);
    var n = 0, t = setInterval(function () {
      n++;
      var pane = document.querySelector('#pane-side'), rs = pane ? filas(pane) : [];
      for (var i = 0; i < rs.length; i++) {
        var sp = rs[i].querySelector('span[title]'), ti = sp ? sp.getAttribute('title') : '', l = L.leadDeTitulo(idx.ix, ti, vinc), tt = L.telDeTitulo(ti);
        if ((tt && tt.slice(-L.DIG) === d.slice(-L.DIG)) || (l && l.id === id)) { clic(rs[i]); clearInterval(t); return; }
      }
      if (n > 12) { clearInterval(t); aviso('Busqué el número en WhatsApp. Si no aparece, aún no hay chat con ese lead.'); }
    }, 300);
  }
  function clic(row) {
    var tg = row.querySelector('[role="gridcell"]') || row.querySelector('span[title]') || row;
    ['mousedown', 'mouseup', 'click'].forEach(function (ev) { tg.dispatchEvent(new MouseEvent(ev, { bubbles: true, cancelable: true, view: window })); });
  }

  // ---------- barra de estatus sobre la lista de chats ----------
  function asegurarBarra() {
    if (ligero) return;
    var pane = document.querySelector('#pane-side'); if (!pane) return;
    if (!el.bar) {
      el.bar = h('div'); el.bar.id = 'bm-bar';
      el.bar.addEventListener('click', function (e) {
        var b = e.target.closest('[data-f]'); if (!b) return;
        filtro = (b.dataset.f === filtro || b.dataset.f === '') ? '' : b.dataset.f;
        if (filtro) { tab = 'filtro'; abierto = true; } else if (tab === 'filtro') tab = 'lead';
        pintarBarra(); marcarLista(true); render();
      });
    }
    if (!el.bar.isConnected || el.bar.nextElementSibling !== pane) { pane.parentNode.insertBefore(el.bar, pane); pintarBarra(); }
    observar(pane);
  }
  function pintarBarra() {
    if (!el.bar) return;
    el.bar.textContent = '';
    var t = h('button', 'bc' + (filtro ? '' : ' a'), 'Todos'); t.dataset.f = ''; el.bar.appendChild(t);
    if (!idx.t) return;
    FILTROS().forEach(function (f) {
      var n = idx.list.filter(f[2]).length; if (!n && f[0] !== filtro) return;
      var b = h('button', 'bc' + (filtro === f[0] ? ' a' : '')); b.dataset.f = f[0];
      var c = L.COLORES[f[0]]; if (c) { var dot = h('i'); dot.style.background = c[1]; b.appendChild(dot); }
      b.appendChild(document.createTextNode(f[1] + ' ')); b.appendChild(h('em', '', String(n)));
      el.bar.appendChild(b);
    });
  }
  // insignias: solo las filas que WhatsApp tiene dibujadas (unas 20), y solo las que cambiaron
  function observar(pane) {
    if (el.obsPane === pane) return;
    if (el.obs) el.obs.disconnect();
    el.obsPane = pane;
    var tmr = null;
    el.obs = new MutationObserver(function () { if (tmr) return; tmr = setTimeout(function () { tmr = null; marcarLista(false); }, 500); });
    el.obs.observe(pane, { childList: true, subtree: true });
    marcarLista(true);
  }
  function marcarLista(force) {
    if (ligero || document.hidden) return;
    var pane = document.querySelector('#pane-side'); if (!pane || !idx.t) return;
    var rs = filas(pane), fn = filtro ? filtroFn() : null, sello = idx.t + ':' + (idx.sello || 0) + ':' + filtro;
    for (var i = 0; i < rs.length; i++) {
      var row = rs[i], sp = row.querySelector('span[title]'); if (!sp) continue;
      var ti = sp.getAttribute('title') || '', key = ti + '|' + sello;
      if (!force && row.dataset.bmk === key) continue;
      row.dataset.bmk = key;
      var l = L.leadDeTitulo(idx.ix, ti, vinc), b = row.querySelector('.bm-b');
      if (l) {
        if (!b) { b = h('span', 'bm-b'); sp.parentNode.insertBefore(b, sp.nextSibling); }
        var c = L.COLORES[l.e] || ['#eef1f5', '#516f90']; b.textContent = L.CORTO[l.e] || l.e || 'CRM'; b.style.background = c[0]; b.style.color = c[1];
      } else if (b) b.remove();
      row.classList.toggle('bm-dim', !!fn && !(l && fn(l)));
    }
  }

  // ---------- botones en el encabezado del chat ----------
  function asegurarHeader() {
    var hd = document.querySelector('#main header'); if (!hd) return;
    if (el.hd && el.hd.isConnected && hd.contains(el.hd)) return;
    el.hd = h('div'); el.hd.id = 'bm-hd';
    el.hd.addEventListener('click', function (e) {
      e.stopPropagation();
      var b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'lead') { tab = 'lead'; abierto = true; render(); }
      if (b.dataset.a === 'agendar') { tab = 'lead'; abierto = true; render(); var ci = document.getElementById('bm-cita'); if (ci) ci.focus(); }
      if (b.dataset.a === 'sig') siguiente();
    });
    hd.appendChild(el.hd); pintarHeader();
  }
  function pintarHeader() {
    if (!el.hd) return;
    el.hd.textContent = '';
    var st = cur.lead ? chip(cur.lead.etapa) : h('span', 'st', cur.chat ? 'No está en el CRM' : '…');
    st.dataset.a = 'lead'; st.title = 'Ver lead'; el.hd.appendChild(st);
    if (cur.lead) { var a = h('button', 'hb', 'Agendar'); a.dataset.a = 'agendar'; el.hd.appendChild(a); }
    var s = h('button', 'hb', 'Siguiente ›'); s.dataset.a = 'sig'; s.title = 'Siguiente lead de la cola'; el.hd.appendChild(s);
  }
  function siguiente() {
    pedirCola(false).then(function (c) {
      if (!c || !c.items.length) return aviso(c ? 'No hay más leads pendientes en la cola' : (el.colaErr || 'No se pudo cargar la cola'));
      var yo = cur.chat && cur.chat.tel ? cur.chat.tel.slice(-L.DIG) : '', curId = cur.lead && cur.lead.id;
      var i = c.items.findIndex(function (x) { return x.id === curId; });
      var lista = c.items.slice(i + 1).concat(c.items.slice(0, Math.max(i, 0)));
      var sig = lista.find(function (x) { return x.telefono && String(x.telefono).replace(/\D/g, '').slice(-L.DIG) !== yo; });
      if (!sig) return aviso('No hay más leads con teléfono en la cola');
      aviso('Abriendo: ' + sig.nombre); abrirChat(sig.telefono, sig.id);
    });
  }

  // ---------- pipeline (arrastra para cambiar el estatus) ----------
  function abrirPipeline() {
    if (!el.pipe) {
      el.pipe = h('div'); el.pipe.id = 'bm-pipe'; document.body.appendChild(el.pipe);
      el.pipe.addEventListener('click', function (e) {
        if (e.target.closest('.px')) { el.pipe.style.display = 'none'; return; }
        var c = e.target.closest('.pc'); if (!c) return;
        var l = idx.list.find(function (x) { return x.id === c.dataset.id; }); el.pipe.style.display = 'none';
        if (l) abrirChat(l.t[0], l.id);
      });
      el.pipe.addEventListener('dragstart', function (e) { var c = e.target.closest('.pc'); if (c) e.dataTransfer.setData('text/plain', c.dataset.id); });
      el.pipe.addEventListener('dragover', function (e) { if (e.target.closest('.pcol')) e.preventDefault(); });
      el.pipe.addEventListener('drop', function (e) {
        var col = e.target.closest('.pcol'); if (!col) return; e.preventDefault();
        var id = e.dataTransfer.getData('text/plain'), l = idx.list.find(function (x) { return x.id === id; });
        if (!l || l.e === col.dataset.e) return;
        var antes = l.e; l.e = col.dataset.e; pintarPipe();
        pedir({ op: 'etapa', id: id, etapa: col.dataset.e }).then(function (r) {
          if (!r.ok) { l.e = antes; pintarPipe(); return aviso(r.error || 'No se pudo cambiar el estatus'); }
          memo = {}; colaT = 0; actualizarIdx(r.data); if (cur.lead && cur.lead.id === id) { cur.lead = r.data; render(); }
          aviso(r.data.nombre + ': ' + r.data.etapa);
        });
      });
    }
    el.pipe.style.display = 'flex'; refrescarIndice(true); pintarPipe();
  }
  function pintarPipe() {
    var p = el.pipe; p.textContent = '';
    var top = h('div', 'ph'); top.appendChild(h('b', '', 'Pipeline · arrastra una tarjeta para cambiar su estatus')); var x = h('button', 'btn px', 'Cerrar'); top.appendChild(x); p.appendChild(top);
    var cols = h('div', 'pcols'); p.appendChild(cols);
    if (!idx.t) { cols.appendChild(h('div', 'vacio', idx.error || 'Cargando…')); return; }
    L.ACTIVAS.forEach(function (s) {
      var ls = idx.list.filter(function (l) { return l.e === s; }), c = L.COLORES[s];
      var col = h('div', 'pcol'); col.dataset.e = s; col.style.borderTopColor = c[1];
      var hh = h('div', 'pch'); hh.appendChild(h('span', '', s)); hh.appendChild(h('em', '', String(ls.length))); col.appendChild(hh);
      ls.slice(0, 40).forEach(function (l) {
        var card = h('div', 'pc'); card.draggable = true; card.dataset.id = l.id;
        card.appendChild(h('b', '', l.n || 'Sin nombre')); card.appendChild(h('span', 's', l.c ? 'Cita ' + f10(l.c) + ' ' + hora(l.c) : (l.p || '')));
        col.appendChild(card);
      });
      if (ls.length > 40) col.appendChild(h('div', 's', '+' + (ls.length - 40) + ' más en el CRM'));
      cols.appendChild(col);
    });
  }

  // ---------- salud y ciclo principal ----------
  function diag() { return JSON.stringify(L.diagnostico(document, VERSION), null, 1); }
  function salud(estado) { el.salud = estado; pintarPie(); }
  function pintarPie() {
    var pie = el.pie; if (!pie) return; pie.textContent = '';
    var mal = el.salud === 'mal'; pie.className = 'pie' + (mal ? ' mal' : '');
    pie.appendChild(h('span', '', (mal ? 'No pude leer WhatsApp' : 'Lectura OK') + ' · ' + (idx.error ? 'CRM sin conexión' : idx.t ? 'CRM conectado' : 'conectando…') + ' · v' + VERSION + ' '));
    var c = h('button', 'lnk', 'Copiar diagnóstico');
    c.onclick = function () { navigator.clipboard.writeText(diag()).then(function () { c.textContent = 'Copiado'; }, function () { c.textContent = 'No se pudo copiar'; }); };
    pie.appendChild(c);
  }
  function vigilar() {
    if (document.hidden) return;
    try {
      if (!document.querySelector('#app')) {
        if (!avisoApp && Date.now() - inicio > 20000) { avisoApp = true; salud('mal'); vacio('WhatsApp Web cambió su página y la extensión no la reconoce. Copia el diagnóstico y pásaselo a quien mantiene el CRM.'); }
        return;
      }
      refrescarIndice(false); asegurarBarra(); asegurarHeader();
      var c = L.leerChat(document), clave = c.estado === 'ok' ? c.clave : c.estado;
      if (clave === cur.clave) return;
      cur.clave = clave; cur.lead = null; cur.chat = c.estado === 'ok' ? c : null;
      if (tab !== 'lead' && tab !== 'filtro' && c.estado === 'ok') { /* sigue en su pestaña */ }
      if (c.estado === 'sin-chat') { salud('ok'); pintarHeader(); return tab === 'lead' && vacio('Abre un chat para ver su lead.'); }
      if (c.estado === 'ilegible') { salud('mal'); return tab === 'lead' && vacio('No pude leer este chat. Puede que WhatsApp haya cambiado su página; copia el diagnóstico abajo.'); }
      salud('ok'); c.titulo = c.nombre; pintarHeader(); cargar(c);
    } catch (e) { salud('mal'); vacio('Error leyendo WhatsApp: ' + (e && e.message)); }
  }

  chrome.storage.local.get(['etiquetas', 'ligero', 'vinculos']).then(function (c) {
    vinc = c.vinculos || {};
    if (c.etiquetas && c.etiquetas.length) etiquetasRapidas = c.etiquetas;
    ligero = !!c.ligero;
    if (ligero && el.bar) el.bar.remove();
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { vigilar(); marcarLista(true); } });
  montar(); vacio('Abre un chat para ver su lead.'); pintarPie();
  setInterval(vigilar, 1200);
})();
