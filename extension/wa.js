// Panel del CRM junto a WhatsApp Web. Solo lee el chat abierto; no escribe ni envía mensajes por ti.
(function () {
  'use strict';
  if (window.__bmPanel) return; window.__bmPanel = 1;
  var L = BMLib, el = {}, cur = { clave: null, lead: null, op: null }, etiquetasRapidas = L.ETIQUETAS;

  function pedir(pedido) {
    return new Promise(function (ok) {
      try { chrome.runtime.sendMessage({ para: 'bg', pedido: pedido }, function (r) { ok(r || { ok: false, error: 'Sin respuesta de la extensión' }); }); }
      catch (e) { ok({ ok: false, error: 'Recarga WhatsApp Web (la extensión se actualizó)' }); }
    });
  }
  function h(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }

  var VERSION = (chrome.runtime.getManifest && chrome.runtime.getManifest().version) || '?';
  var inicio = Date.now(), avisoApp = false, memo = {};
  function memoLimpiar() { memo = {}; }

  function montar() {
    var p = h('div'); p.id = 'bm-panel';
    var hd = h('div', 'h'); hd.appendChild(h('span', '', 'CRM Bebo & Mike'));
    var x = h('button', '', '×'); x.title = 'Cerrar panel'; x.onclick = function () { p.style.display = 'none'; document.documentElement.classList.remove('bm-on'); };
    hd.appendChild(x); p.appendChild(hd);
    el.body = h('div', 'b'); p.appendChild(el.body);
    el.pie = h('div', 'pie'); p.appendChild(el.pie);
    document.body.appendChild(p); document.documentElement.classList.add('bm-on'); el.panel = p;
  }
  function mensaje(t, err) { if (el.msg) { el.msg.textContent = t || ''; el.msg.className = 'msg' + (err ? ' e' : ''); } }
  function vacio(t, extra) { el.body.textContent = ''; el.body.appendChild(h('div', 'vacio', t)); if (extra) el.body.appendChild(extra); }

  function pintar(lead, op) {
    var b = el.body; b.textContent = '';
    b.appendChild(h('h3', '', lead.nombre || 'Sin nombre'));
    b.appendChild(h('div', 's', [lead.vehiculo, lead.propietario && ('Asesor: ' + lead.propietario)].filter(Boolean).join(' · ') || ' '));
    b.appendChild(h('span', 'st', lead.etapa || 'Sin estatus'));
    var inf = [];
    if (lead.ultimoContacto) inf.push('Último contacto: ' + lead.ultimoContacto + (lead.ultResultado ? ' (' + lead.ultResultado + ')' : ''));
    if (lead.citaFecha) inf.push('Cita: ' + lead.citaFecha);
    inf.push('Intentos: ' + lead.intentos);
    b.appendChild(h('div', 's', inf.join(' · '))).style.marginTop = '8px';

    b.appendChild(h('label', '', '¿Cómo salió?'));
    var r = h('div', 'row');
    (op.resultados.concat([op.resAgendar])).forEach(function (res) {
      var bt = h('button', 'btn' + (res === op.resAgendar ? ' r' : ''), res);
      bt.onclick = function () { accion({ op: 'intento', id: lead.id, resultado: res }, 'Registrado: ' + res); };
      r.appendChild(bt);
    });
    b.appendChild(r);

    b.appendChild(h('label', '', 'Estatus'));
    var sel = h('select'); op.stages.forEach(function (s) { var o = h('option', '', s); o.value = s; if (s === lead.etapa) o.selected = true; sel.appendChild(o); });
    sel.onchange = function () { accion({ op: 'etapa', id: lead.id, etapa: sel.value }, 'Estatus: ' + sel.value); };
    b.appendChild(sel);

    b.appendChild(h('label', '', 'Etiquetas'));
    var t = h('div', 'row'), actuales = L.etiquetasLista(lead.etiquetas);
    etiquetasRapidas.forEach(function (tag) {
      var on = actuales.indexOf(tag) !== -1, bt = h('button', 'btn tg' + (on ? ' on' : ''), tag);
      bt.onclick = function () { accion({ op: 'etiquetas', id: lead.id, etiquetas: on ? L.sinEtiqueta(lead.etiquetas, tag) : L.conEtiqueta(lead.etiquetas, tag) }, on ? 'Quitada: ' + tag : 'Etiquetado: ' + tag); };
      t.appendChild(bt);
    });
    b.appendChild(t);

    b.appendChild(h('label', '', 'Seguimiento'));
    (lead.tareas || []).forEach(function (t) { b.appendChild(h('div', 's', t.fecha + ' · ' + t.tipo + (t.nota ? ' · ' + t.nota : ''))); });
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
  }

  function accion(pedido, ok) {
    mensaje('Guardando…');
    pedir(pedido).then(function (r) {
      if (!r.ok) return mensaje(r.error || 'No se pudo guardar', true);
      cur.lead = r.data; memoLimpiar(); pintar(r.data, cur.op); mensaje(ok);
    });
  }

  function cargar(chat) {
    var m = memo[chat.clave];
    if (m && Date.now() - m.t < 45000 && m.r.ok && m.r.data.leads.length) { cur.op = m.r.data.opciones; cur.lead = m.r.data.leads[0]; return pintar(cur.lead, cur.op); } // ya lo vimos hace poco: al instante
    vacio('Buscando en el CRM…');
    pedir({ op: 'buscar', tel: chat.tel, nombre: chat.nombre }).then(function (r) {
      memo[chat.clave] = { t: Date.now(), r: r };
      if (chat.clave !== cur.clave) return;
      if (!r.ok) {
        var extra = null;
        if (r.abrir) { extra = h('a', 'btn', 'Abrir el CRM'); extra.href = r.abrir; extra.target = '_blank'; extra.style.textDecoration = 'none'; }
        return vacio(r.error, extra);
      }
      var d = r.data; cur.op = d.opciones;
      if (!d.leads.length) {
        var cr = h('button', 'btn r', 'Crear lead con este chat'); cr.style.marginTop = '8px';
        cr.onclick = function () {
          cr.disabled = true; cr.textContent = 'Creando…';
          pedir({ op: 'crear', tel: chat.tel, nombre: chat.nombre || chat.titulo || '' }).then(function (r2) {
            if (!r2.ok) { cr.disabled = false; cr.textContent = 'Crear lead con este chat'; return vacio(r2.error || 'No se pudo crear', cr); }
            memoLimpiar(); cur.lead = r2.data.leads[0]; pintar(cur.lead, cur.op); mensaje(r2.data.yaExistia ? 'Ya existía este lead' : 'Lead creado en el CRM');
          });
        };
        return vacio('Este contacto no está en el CRM' + (chat.tel ? ' (+' + chat.tel + ')' : '') + '.', cr);
      }
      cur.lead = d.leads[0]; pintar(cur.lead, cur.op);
      if (d.leads.length > 1) mensaje('Hay ' + d.leads.length + ' leads con este dato; se muestra el primero', true);
    });
  }

  function diag() { return JSON.stringify(L.diagnostico(document, VERSION), null, 1); }
  function salud(estado) {
    var pie = el.pie; pie.textContent = ''; pie.className = 'pie' + (estado === 'mal' ? ' mal' : '');
    pie.appendChild(h('span', '', estado === 'mal' ? 'No pude leer WhatsApp' : 'Lectura OK'));
    pie.appendChild(h('span', '', ' · v' + VERSION + ' '));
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
      var c = L.leerChat(document), clave = c.estado === 'ok' ? c.clave : c.estado;
      if (clave === cur.clave) return;
      cur.clave = clave; cur.lead = null;
      if (c.estado === 'sin-chat') { salud('ok'); return vacio('Abre un chat para ver su lead.'); }
      if (c.estado === 'ilegible') { salud('mal'); return vacio('No pude leer este chat. Puede que WhatsApp haya cambiado su página; copia el diagnóstico abajo.'); }
      salud('ok'); c.titulo = c.nombre; cargar(c);
    } catch (e) { salud('mal'); vacio('Error leyendo WhatsApp: ' + (e && e.message)); }
  }

  chrome.storage.local.get('etiquetas').then(function (c) { if (c.etiquetas && c.etiquetas.length) etiquetasRapidas = c.etiquetas; });
  montar(); vacio('Abre un chat para ver su lead.');
  setInterval(vigilar, 1200);
})();
