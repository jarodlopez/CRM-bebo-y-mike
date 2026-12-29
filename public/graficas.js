/* Gráficas del CRM (SVG, sin librerías): curva, barras, dona, línea pequeña y etiqueta de cambio.
   Se dibujan al ancho real de su recuadro y se vuelven a dibujar si cambia. Con el mouse, el dedo o las flechas del teclado se ve el dato de cada punto. */
var Graf = (function () {
  var ROJO = '#d0141b', ANTES = '#b4b5bf', TINTA = '#17171a'; // lo actual en rojo; el periodo anterior, en gris, es solo contexto
  var ETAPAS = ['#f19e9b', '#ef6661', '#dd141b', '#a20711', '#620a0d']; // un solo tono de claro a oscuro, como avanza el lead
  var n = 0, conf = new WeakMap();

  function escala(mx) { // marcas redondas: 0, 5, 10…
    var c = Math.max(1, mx) / 3, p = Math.pow(10, Math.floor(Math.log10(c))), r = c / p, paso = Math.max(1, Math.ceil((r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * p));
    return { paso: paso, tope: Math.ceil(Math.max(1, mx) / paso) * paso };
  }
  function f1(x) { return Math.round(x * 10) / 10; }
  /* curva suave que no inventa valores: pasa por cada punto y nunca baja de cero ni se pasa del máximo */
  function curva(P) {
    if (P.length < 3) return 'M' + P.map(function (p) { return f1(p[0]) + ' ' + f1(p[1]); }).join('L');
    var i, m = [], t = [], d = 'M' + f1(P[0][0]) + ' ' + f1(P[0][1]);
    for (i = 0; i < P.length - 1; i++) m.push((P[i + 1][1] - P[i][1]) / (P[i + 1][0] - P[i][0]));
    t.push(m[0]);
    for (i = 1; i < m.length; i++) t.push(m[i - 1] * m[i] <= 0 ? 0 : 2 * m[i - 1] * m[i] / (m[i - 1] + m[i]));
    t.push(m[m.length - 1]);
    for (i = 0; i < m.length; i++) { var h = (P[i + 1][0] - P[i][0]) / 3; d += 'C' + [P[i][0] + h, P[i][1] + t[i] * h, P[i + 1][0] - h, P[i + 1][1] - t[i + 1] * h, P[i + 1][0], P[i + 1][1]].map(f1).join(' '); }
    return d;
  }

  /* ---------- curva y barras ----------
     o = { tipo: 'area' | 'barras', x: [etiqueta de cada día], v: [valores], antes: [valores del periodo anterior] o null, globo: fn(i) → html, titulo, alto, lleno: crece hasta llenar su tarjeta } */
  function pinta(el, o) { conf.set(el, o); el.classList.add('gw'); el.classList.toggle('lleno', !!o.lleno); if (o.lleno) el.style.minHeight = o.alto + 'px'; dibuja(el); if (ojo) ojo.observe(el); }
  function dibuja(el) {
    var o = conf.get(el), W = Math.round(el.clientWidth); if (!o || !W) return;
    var H = o.lleno ? Math.max(o.alto, Math.round(el.clientHeight)) : o.alto || 220, N = o.v.length, sr = o.antes ? o.v.concat(o.antes) : o.v, e = escala(Math.max.apply(null, sr.concat(0)));
    var barras = o.tipo === 'barras', ML = 12 + 7 * String(e.tope).length, MR = barras ? 2 : 10, MT = 22, MB = 26, iw = W - ML - MR, ih = H - MT - MB, id = 'gf' + (++n);
    var Y = function (v) { return MT + ih - ih * v / e.tope; }, X = function (i) { return barras ? ML + iw / N * (i + .5) : ML + (N > 1 ? iw / (N - 1) * i : iw / 2); }, s = '', g;
    for (g = 0; g <= e.tope; g += e.paso) s += '<line x1="' + ML + '" x2="' + (W - MR) + '" y1="' + f1(Y(g)) + '" y2="' + f1(Y(g)) + '" stroke="' + (g ? '#ededf1' : '#d8d8df') + '"/><text x="' + (ML - 9) + '" y="' + f1(Y(g) + 4) + '" text-anchor="end">' + g + '</text>';
    // etiquetas del eje: las que quepan sin tocarse, contando desde la última
    var cada = Math.max(1, Math.ceil(N * (o.anchoX || 44) / iw));
    o.x.forEach(function (t, i) { if ((N - 1 - i) % cada) return; var x = X(i), a = !barras && i === N - 1 && N > 1 ? 'end' : !barras && i === 0 && N > 1 ? 'start' : 'middle'; s += '<text x="' + f1(a === 'end' ? x + MR : a === 'start' ? x - 4 : x) + '" y="' + (H - 6) + '" text-anchor="' + a + '">' + esc(t) + '</text>'; });
    if (barras) {
      var gw = iw / N, bw = Math.min(24, Math.max(3, o.antes ? (gw * .66 - 2) / 2 : gw * .5)), mx = Math.max.apply(null, o.v);
      var barra = function (x, v, c) { if (!v) return ''; var y = Y(v), b = MT + ih, r = Math.min(4, bw / 2, b - y); return '<path fill="' + c + '" d="M' + f1(x) + ' ' + f1(b) + 'V' + f1(y + r) + 'Q' + f1(x) + ' ' + f1(y) + ' ' + f1(x + r) + ' ' + f1(y) + 'H' + f1(x + bw - r) + 'Q' + f1(x + bw) + ' ' + f1(y) + ' ' + f1(x + bw) + ' ' + f1(y + r) + 'V' + f1(b) + 'Z"/>'; };
      o.v.forEach(function (v, i) {
        var x = X(i), xa = o.antes ? x + 1 : x - bw / 2;
        s += '<g class="gb" data-i="' + i + '">' + (o.antes ? barra(x - 1 - bw, o.antes[i], ANTES) : '') + barra(xa, v, ROJO) +
          (v && (N <= 8 || v === mx && o.v.indexOf(mx) === i) ? '<text class="gv" x="' + f1(xa + bw / 2) + '" y="' + f1(Y(v) - 7) + '" text-anchor="middle">' + v + '</text>' : '') + '</g>';
      });
    } else {
      var P = function (a) { return a.map(function (v, i) { return [X(i), Y(v)]; }); }, pv = P(o.v), d = curva(pv);
      s += '<defs><linearGradient id="' + id + '" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="' + ROJO + '" stop-opacity=".2"/><stop offset="1" stop-color="' + ROJO + '" stop-opacity="0"/></linearGradient></defs>' +
        '<path d="' + d + 'L' + f1(X(N - 1)) + ' ' + f1(Y(0)) + 'L' + f1(X(0)) + ' ' + f1(Y(0)) + 'Z" fill="url(#' + id + ')"/>' +
        (o.antes ? '<path d="' + curva(P(o.antes)) + '" fill="none" stroke="' + ANTES + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' : '') +
        '<path d="' + d + '" fill="none" stroke="' + ROJO + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<circle class="gu" cx="' + f1(X(N - 1)) + '" cy="' + f1(Y(o.v[N - 1])) + '" r="4.5" fill="' + ROJO + '" stroke="#fff" stroke-width="2"/>' +
        '<g class="gc"><line y1="' + MT + '" y2="' + (MT + ih) + '" stroke="#b4b5bf"/>' + (o.antes ? '<circle r="4.5" fill="' + ANTES + '" stroke="#fff" stroke-width="2"/>' : '') + '<circle r="5" fill="' + ROJO + '" stroke="#fff" stroke-width="2"/></g>';
    }
    el.innerHTML = '<svg height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true">' + s + '</svg><div class="gt-p" aria-live="polite"></div>';
    el.tabIndex = 0; el.setAttribute('role', 'group'); el.setAttribute('aria-label', (o.titulo || 'Gráfica') + '. Usa las flechas para ver cada día.');
    el._g = { X: X, Y: Y, N: N, W: W, H: H, barras: barras, i: -1 };
  }
  function marca(el, i) {
    var g = el._g, o = conf.get(el), t = el.querySelector('.gt-p'); if (!g || !t) return;
    if (i < 0 || i >= g.N) { g.i = -1; el.classList.remove('on'); return; }
    if (g.i === i && el.classList.contains('on')) return;
    g.i = i; el.classList.add('on'); t.innerHTML = o.globo(i);
    var x = g.X(i), y = Math.min(g.Y(o.v[i]), o.antes ? g.Y(o.antes[i]) : 1e4), w = t.offsetWidth, h = t.offsetHeight;
    if (g.barras) el.querySelectorAll('.gb').forEach(function (b) { b.classList.toggle('on', +b.dataset.i === i); });
    else {
      var c = el.querySelector('.gc'), cs = c.querySelectorAll('circle'), ln = c.querySelector('line'); ln.setAttribute('x1', x); ln.setAttribute('x2', x);
      if (o.antes) { cs[0].setAttribute('cx', x); cs[0].setAttribute('cy', g.Y(o.antes[i])); }
      var u = cs[cs.length - 1]; u.setAttribute('cx', x); u.setAttribute('cy', g.Y(o.v[i]));
    }
    // al lado del punto, sin salirse del recuadro ni taparlo
    var lx = x + 14 + w > g.W ? x - 14 - w : x + 14, ty = Math.max(0, y - h / 2);
    if (g.barras) { lx = Math.min(g.W - w, Math.max(0, x - w / 2)); ty = y - h - 26; if (ty < -h + 20) { ty = 0; lx = x + g.W / g.N / 2 + 6 + w > g.W ? x - g.W / g.N / 2 - 6 - w : x + g.W / g.N / 2 + 6; } }
    t.style.transform = 'translate(' + Math.round(Math.max(0, Math.min(g.W - w, lx))) + 'px,' + Math.round(ty) + 'px)';
  }
  function indice(el, x) { var g = el._g, i, m = 1e9, r = -1; for (i = 0; i < g.N; i++) { var d = Math.abs(g.X(i) - x); if (d < m) { m = d; r = i; } } return r; }
  function de(e) { var el = e.target.closest && e.target.closest('.gw'); return el && el._g ? el : null; }
  ['pointermove', 'pointerdown'].forEach(function (k) {
    document.addEventListener(k, function (e) {
      var el = de(e);
      document.querySelectorAll('.gw.on').forEach(function (x) { if (x !== el && (k === 'pointerdown' || e.pointerType !== 'touch')) marca(x, -1); });
      if (el) marca(el, indice(el, e.clientX - el.getBoundingClientRect().left));
    }, { passive: true });
  });
  document.addEventListener('keydown', function (e) {
    var el = de(e); if (!el || ['ArrowLeft', 'ArrowRight', 'Escape'].indexOf(e.key) === -1) return;
    if (e.key === 'Escape') { if (el._g.i >= 0) { e.stopPropagation(); marca(el, -1); } return; }
    e.preventDefault(); var g = el._g; marca(el, g.i < 0 ? g.N - 1 : Math.max(0, Math.min(g.N - 1, g.i + (e.key === 'ArrowLeft' ? -1 : 1))));
  }, true);
  document.addEventListener('focusout', function (e) { var el = de(e); if (el) marca(el, -1); });
  var ojo = window.ResizeObserver ? new ResizeObserver(function (L) { L.forEach(function (x) { var el = x.target; if (!el.isConnected) { ojo.unobserve(el); return; } if (!el._g || el._g.W !== Math.round(el.clientWidth) || conf.get(el).lleno && el._g.H !== Math.max(conf.get(el).alto, Math.round(el.clientHeight))) dibuja(el); }); }) : null;

  /* ---------- dona con su lista ---------- items = [{ t, n, c }] */
  function dona(items, total, texto, aria) {
    var suma = items.reduce(function (a, x) { return a + x.n; }, 0), R = 84, r = 60, C = 88, a = -Math.PI / 2, hay = items.filter(function (x) { return x.n; }).length;
    var pt = function (rad, an) { return f1(C + rad * Math.cos(an)) + ' ' + f1(C + rad * Math.sin(an)); };
    var s = !suma ? '<circle cx="88" cy="88" r="72" fill="none" stroke="#ebebef" stroke-width="24"/>' : items.map(function (x, i) {
      if (!x.n) return '';
      if (hay === 1) return '<circle data-i="' + i + '" cx="88" cy="88" r="72" fill="none" stroke="' + x.c + '" stroke-width="24"/>';
      var b = a + 2 * Math.PI * x.n / suma, h1 = Math.min(1 / R, (b - a) / 4), h2 = Math.min(1 / r, (b - a) / 4), g = b - a > Math.PI ? 1 : 0; // separación de 2 px entre partes
      var d = '<path data-i="' + i + '" fill="' + x.c + '" d="M' + pt(R, a + h1) + 'A' + R + ' ' + R + ' 0 ' + g + ' 1 ' + pt(R, b - h1) + 'L' + pt(r, b - h2) + 'A' + r + ' ' + r + ' 0 ' + g + ' 0 ' + pt(r, a + h2) + 'Z"/>';
      a = b; return d;
    }).join('');
    return '<div class="dona"><div class="dn-c"><svg viewBox="0 0 176 176" role="img" aria-label="' + esc(aria || texto) + '">' + s + '</svg><div class="dn-t"><b>' + total + '</b><span>' + esc(texto) + '</span></div></div><ul class="dn-l">' +
      items.map(function (x, i) { return '<li data-i="' + i + '"><i style="background:' + x.c + '"></i><span>' + esc(x.t) + '</span><b>' + x.n + '</b><em>' + (suma ? Math.round(x.n / suma * 100) + '%' : '—') + '</em></li>'; }).join('') + '</ul></div>';
  }
  /* al pasar por una parte se resalta su fila, y al revés */
  document.addEventListener('pointerover', function (e) {
    var d = e.target.closest && e.target.closest('.dona'), p = d && e.target.closest('[data-i]');
    document.querySelectorAll('.dn-c.on').forEach(function (c) { c.classList.remove('on'); c.closest('.dona').querySelectorAll('.on').forEach(function (x) { x.classList.remove('on'); }); });
    if (p && d.querySelector('.dn-c [data-i="' + p.dataset.i + '"]')) d.querySelectorAll('[data-i="' + p.dataset.i + '"],.dn-c').forEach(function (x) { x.classList.add('on'); });
  });

  /* ---------- línea pequeña dentro de una tarjeta ---------- */
  function chispa(v) {
    var k = Math.ceil((v || []).length / 12); // en un espacio tan pequeño, más de 12 puntos es ruido: se suman de a varios días, contando desde hoy
    if (k > 1) v = v.slice(v.length % k).reduce(function (a, y, i) { if (i % k) a[a.length - 1] += y; else a.push(y); return a; }, []);
    if (!v || v.length < 3 || !v.some(Boolean)) return '';
    var mx = Math.max.apply(null, v), P = v.map(function (y, i) { return [100 / (v.length - 1) * i, 34 - 30 * y / mx]; }), d = curva(P), id = 'gf' + (++n);
    return '<svg class="chs" viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="' + id + '" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="' + ROJO + '" stop-opacity=".22"/><stop offset="1" stop-color="' + ROJO + '" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="' + d + 'L100 36L0 36Z" fill="url(#' + id + ')"/><path d="' + d + '" fill="none" stroke="' + ROJO + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }

  /* ---------- cambio contra el periodo anterior ----------
     Con menos de 10 antes, un porcentaje exagera: se dice la diferencia. o.pts: son puntos porcentuales; o.mal: subir es malo */
  function cambio(a, b, o) {
    o = o || {}; if (b == null || a == null) return '';
    var d = a - b, t = Math.abs(d), pc = !o.pts && b >= 10;
    if (pc) t = Math.round(t / b * 100);
    if (!d || !t) return '<span class="dl" title="' + esc('Antes: ' + b + (o.pts ? '%' : '') + (o.de || '')) + '">Igual</span>';
    return '<span class="dl ' + ((d > 0) === !o.mal ? 'up' : 'dn') + '" title="' + esc('Antes: ' + b + (o.pts ? '%' : '') + (o.de || '')) + '"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="' + (d > 0 ? 'M12 20V5M5 12l7-7 7 7' : 'M12 4v15M5 12l7 7 7-7') + '"/></svg>' + (d > 0 ? '+' : '−') + t + (pc ? '%' : o.pts ? ' pts' : '') + '</span>';
  }
  return { ROJO: ROJO, ANTES: ANTES, TINTA: TINTA, ETAPAS: ETAPAS, pinta: pinta, dona: dona, chispa: chispa, cambio: cambio };
})();
