// Pantalla de resultados en modo lectura (para la gerencia o un cliente): se usa dentro del CRM («Vista compartida») y en la página pública operacion.html.
(function () {
  var IC = {
    flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
    wa: '<path d="M20 11.5a8 8 0 0 1-11.9 7L4 20l1.5-4A8 8 0 1 1 20 11.5z"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    note: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16M3 21v-5h5"/>'
  };
  function ic(n) { return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + IC[n] + '</svg>'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pct(a, b) { return b > 0 ? Math.round(a / b * 100) : 0; }
  function dmy(k) { var p = String(k || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : k; }
  function ini(n) { var p = String(n || '?').trim().split(/\s+/); return ((p[0] || '?')[0] + (p[1] ? p[1][0] : '')).toUpperCase(); }
  var PER = [['hoy', 'Hoy'], ['7', 'Últimos 7 días'], ['30', 'Últimos 30 días'], ['mes', 'Este mes']];

  /** Barra de periodos (botones data-p) y, a la derecha, la hora de la última actualización. */
  function bar(cur, nota, botonActualizar) {
    return '<div class="cl-bar"><div class="pills">' + PER.map(function (x) { return '<button type="button" class="pill' + (cur === x[0] ? ' on' : '') + '" data-p="' + x[0] + '">' + x[1] + '</button>'; }).join('') +
      '</div><span class="sp"></span><span class="user">' + esc(nota || '') + '</span>' + (botonActualizar ? '<button class="btn s" id="cliRef">' + ic('refresh') + 'Actualizar</button>' : '') + '</div>';
  }

  /** «X de leads nuevos · Y de reactivación» (los resúmenes publicados antes de este cambio no traen el desglose). */
  function split(r, k) {
    var n = r.actividadNuevos, ra = r.reactivacion && r.reactivacion.actividad;
    return n && ra ? n[k] + ' de leads nuevos · ' + ra[k] + ' de reactivación' : '';
  }

  /** r = resultado de getResumenCliente (o un periodo del resumen público). */
  function html(r) {
    var e = r.embudo, a = r.actividad, L = e[0].n, rec = r.recibidos || {}, re = r.reactivacion && r.reactivacion.embudo;
    var cards = [['Leads nuevos', L, rec.reactivacion > 0 ? 'registrados este mes · aparte, ' + rec.reactivacion + ' en reactivación' : 'personas nuevas que pidieron información', 'flag'],
      ['Contactados', e[1].n, pct(e[1].n, L) + '% de los leads nuevos', 'phone'],
      ['Citas agendadas', e[2].n, pct(e[2].n, L) + '% de los leads nuevos', 'clock'],
      ['Asistieron', e[3].n, pct(e[3].n, e[2].n) + '% de las citas', 'check'],
      ['Cierres', e[4].n, pct(e[4].n, L) + '% de los leads nuevos', 'flag'],
      ['Llamadas realizadas', a.llamadas, split(r, 'llamadas') || ('en total · ' + a.intentos + ' gestiones con WhatsApp y emails'), 'phone'],
      ['WhatsApp enviados', a.whatsapp, split(r, 'whatsapp') || (a.emails + ' emails enviados'), 'wa']];
    var h = '<div class="cl-kpis">' + cards.map(function (c) { return '<div class="cl-k"><span class="cq-ico">' + ic(c[3]) + '</span><div><b>' + c[1] + '</b><span>' + c[0] + '</span><small>' + c[2] + '</small></div></div>'; }).join('') + '</div>';
    h += '<div class="cl-grid"><div class="card"><h3>Leads nuevos: del lead a la venta</h3>' + e.map(function (x, i) {
      var w = L ? Math.max(x.n ? 3 : 0, Math.round(x.n / L * 100)) : 0;
      return '<div class="cl-f"><span class="l">' + esc(x.label) + '</span><span class="t"><i style="width:' + w + '%"></i></span><b>' + x.n + '</b><small>' + (i ? pct(x.n, L) + '% de los leads nuevos' : '') + '</small></div>';
    }).join('') + '</div>';
    h += '<div class="card"><h3>De dónde vienen los leads nuevos</h3>' + (r.canales.length ? r.canales.map(function (c) {
      return '<div class="cl-f"><span class="l">' + esc(c.canal) + '</span><span class="t"><i style="width:' + Math.max(3, Math.round(c.leads / Math.max(1, r.canales[0].leads) * 100)) + '%"></i></span><b>' + c.leads + '</b><small>' + c.citas + ' con cita (' + pct(c.citas, c.leads) + '%)</small></div>';
    }).join('') : '<div class="user">Sin leads nuevos en este periodo.</div>') + '</div></div>';
    if (re) {
      var R = re[0].n, ra = r.reactivacion.actividad, rr = r.reactivacion.recibidos || 0;
      h += '<div class="card"><h3>Reactivación · leads de meses anteriores que se trabajaron</h3>' + (R ? '<div class="cl-rx">' + re.map(function (x, i) {
        return '<div><b>' + x.n + '</b><span>' + esc(i ? x.label : 'Trabajados') + '</span><small>' + (i ? pct(x.n, R) + '%' : 'registrados antes de este mes') + '</small></div>';
      }).join('') + '</div>' + (ra ? '<div class="user" style="margin-top:10px">Gestiones en reactivación: <b>' + ra.llamadas + '</b> llamadas · <b>' + ra.whatsapp + '</b> WhatsApp · <b>' + ra.emails + '</b> emails' + (rr ? ' · ' + rr + ' leads nuevos en la base de reactivación' : '') + '</div>' : '') : '<div class="user">Sin leads de reactivación en este periodo.</div>') + '</div>';
    }
    var mx = 1; r.dias.forEach(function (d) { mx = Math.max(mx, d.leads, d.react || 0, d.gestiones); });
    h += '<div class="card"><h3>Actividad por día</h3><div class="cl-leg"><span><i class="a"></i>Leads nuevos</span><span><i class="c"></i>Reactivación</span><span><i class="b"></i>Gestiones del equipo (llamadas, WhatsApp, emails)</span></div><div class="cl-chart">' + r.dias.map(function (d, i) {
      var lab = r.dias.length > 16 && i % 2 ? '' : d.day.substring(8);
      return '<div class="cl-d" title="' + dmy(d.day) + ': ' + d.leads + ' leads nuevos · ' + (d.react || 0) + ' reactivación · ' + d.gestiones + ' gestiones"><div class="cl-cols"><i class="a" style="height:' + (d.leads ? Math.max(4, Math.round(d.leads / mx * 100)) : 0) + '%"></i><i class="c" style="height:' + (d.react ? Math.max(4, Math.round(d.react / mx * 100)) : 0) + '%"></i><i class="b" style="height:' + (d.gestiones ? Math.max(4, Math.round(d.gestiones / mx * 100)) : 0) + '%"></i></div><small>' + lab + '</small></div>';
    }).join('') + '</div></div>';
    var et = r.etapas.filter(function (x) { return x.n > 0; }).sort(function (a, b) { return b.n - a.n; });
    h += '<div class="cl-grid wide"><div class="card"><h3>Lo que dicen los clientes</h3>' + (r.comentarios.length ? '<div class="cl-feed">' + r.comentarios.map(function (c) {
      return '<div class="cl-c"><span class="av">' + esc(ini(c.lead)) + '</span><div><div class="cl-ch"><b>' + esc(c.lead || '—') + '</b><span class="chip">' + esc(c.tipo) + '</span><small>' + dmy(c.day) + '</small></div><p>' + esc(c.texto) + '</p></div></div>';
    }).join('') + '</div>' : '<div class="user">Aún no hay comentarios en este periodo. Aquí aparecen las notas y respuestas que anota el equipo después de hablar con cada cliente.</div>') + '</div>' +
      '<div><div class="card"><h3>Estado actual de los leads</h3>' + (et.length ? et.map(function (x) { return '<div class="cl-f"><span class="l">' + esc(x.etapa) + '</span><span class="t"><i style="width:' + Math.max(3, Math.round(x.n / et[0].n * 100)) + '%"></i></span><b>' + x.n + '</b></div>'; }).join('') : '<div class="user">Sin leads.</div>') + '<div class="user" style="margin-top:8px">' + r.totalLeads + ' leads en total</div></div>' +
      '<div class="card" style="margin-top:16px"><h3>Citas agendadas recientes</h3>' + (r.citas.length ? '<div class="cl-list">' + r.citas.map(function (c) { return '<div><b>' + esc(c.lead) + '</b><small>' + dmy(c.day) + '</small></div>'; }).join('') + '</div>' : '<div class="user">Sin citas nuevas en este periodo.</div>') + '</div></div></div>';
    return h;
  }
  /** Línea de tiempo del lead (como la actividad de HubSpot): notas y gestiones, lo más reciente arriba. */
  function timeline(h) {
    if (!h || !h.length) return '<div class="user">Sin notas ni gestiones todavía.</div>';
    return '<div class="cl-tl">' + h.map(function (x) {
      var m = /^(Llamada|WhatsApp|Email):\s*([\s\S]*)$/.exec(x.x), tipo = m ? m[1] : 'Nota', txt = m ? m[2] : x.x, icono = tipo === 'Llamada' ? 'phone' : tipo === 'WhatsApp' ? 'wa' : tipo === 'Email' ? 'mail' : 'note';
      return '<div class="cl-ev"><span class="cl-ei">' + ic(icono) + '</span><div><div class="cl-eh"><b>' + tipo + '</b><small>' + esc([x.u, x.d].filter(Boolean).join(' · ')) + '</small></div><p>' + esc(txt) + '</p></div></div>';
    }).join('') + '</div>';
  }

  /** Lista de solo lectura (nombre, teléfono, canal, estatus) con filtro por estatus, búsqueda y botones para copiar. */
  function leadsHtml(leads, f) {
    var q = String(f.q || '').toLowerCase().trim(), est = f.e || '', tk = f.k || '';
    var estados = {}; leads.forEach(function (l) { estados[l.e] = (estados[l.e] || 0) + 1; });
    var lista = leads.filter(function (l) { return (!est || l.e === est) && (!tk || (l.k || 'n') === tk) && (!q || (l.n + ' ' + l.t + ' ' + l.c).toLowerCase().indexOf(q) !== -1); });
    var h = '<div class="card"><h3>Leads (solo lectura)</h3><div class="cl-bar"><input type="search" id="lfQ" placeholder="Buscar nombre, teléfono o canal…" value="' + esc(f.q || '') + '" style="min-width:240px"><span class="sp"></span><span class="user">' + lista.length + ' de ' + leads.length + '</span><button class="btn s" id="lfCopyAll">Copiar lista</button></div>' +
      '<div class="pills" style="margin-bottom:8px"><button type="button" class="pill' + (!tk ? ' on' : '') + '" data-k="">Todos</button><button type="button" class="pill' + (tk === 'n' ? ' on' : '') + '" data-k="n">Leads nuevos (' + leads.filter(function (l) { return (l.k || 'n') === 'n'; }).length + ')</button><button type="button" class="pill' + (tk === 'r' ? ' on' : '') + '" data-k="r">Reactivación (' + leads.filter(function (l) { return l.k === 'r'; }).length + ')</button></div>' +
      '<div class="pills" style="margin-bottom:12px"><button type="button" class="pill' + (!est ? ' on' : '') + '" data-e="">Todos (' + leads.length + ')</button>' +
      Object.keys(estados).sort(function (a, b) { return estados[b] - estados[a]; }).map(function (k) { return '<button type="button" class="pill' + (est === k ? ' on' : '') + '" data-e="' + esc(k) + '">' + esc(k) + ' (' + estados[k] + ')</button>'; }).join('') + '</div>';
    var n = f.n || 50;
    h += '<div class="tw"><table class="cl-t"><thead><tr><th>Nombre</th><th>Teléfono</th><th>Canal</th><th>Estatus</th><th>Recibido</th><th></th></tr></thead><tbody>' +
      lista.slice(0, n).map(function (l, i) {
        return '<tr><td><b>' + esc(l.n || '(sin nombre)') + '</b>' + (l.k === 'r' ? ' <span class="chip">Reactivación</span>' : '') + '</td><td>' + esc(l.t || '—') + '</td><td>' + esc(l.c || '—') + '</td><td><span class="chip">' + esc(l.e) + '</span></td><td>' + dmy(l.d) + '</td><td class="cl-ac"><button class="btn s" data-h="' + l._i + '">' + (f.open && f.open[l._i] ? 'Ocultar' : 'Historial' + (l.h && l.h.length ? ' (' + l.h.length + ')' : '')) + '</button> <button class="btn s" data-cp="' + i + '">Copiar</button></td></tr>' +
          (f.open && f.open[l._i] ? '<tr class="cl-hr"><td colspan="6">' + timeline(l.h) + '</td></tr>' : '');
      }).join('') + '</tbody></table></div>' +
      (lista.length > n ? '<div style="margin-top:10px"><button class="btn s" id="lfMore">Mostrar más (' + (lista.length - n) + ' restantes)</button></div>' : '') + '</div>';
    return { html: h, lista: lista };
  }
  function filaTexto(l) { return [l.n, l.t, l.c, l.e].join(' · '); }
  window.Vista = { html: html, bar: bar, dmy: dmy, leadsHtml: leadsHtml, filaTexto: filaTexto };
})();
