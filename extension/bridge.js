// Corre dentro de la pestaña del CRM: pasa los pedidos de la extensión a la página (puente.js) y devuelve la respuesta.
(function () {
  var pend = {};
  window.addEventListener('message', function (e) {
    var m = e.data;
    if (e.source !== window || !m || m.bmExt !== 1 || m.dir !== 'res' || !pend[m.rid]) return;
    var f = pend[m.rid]; delete pend[m.rid]; f(m);
  });
  chrome.runtime.onMessage.addListener(function (msg, _s, send) {
    if (!msg || msg.para !== 'crm') return;
    var rid = 'r' + Date.now() + Math.random().toString(36).slice(2, 7);
    var t = setTimeout(function () { delete pend[rid]; send({ ok: false, error: 'El CRM no respondió. Revisa que esté abierto y con tu sesión iniciada' }); }, 9000);
    pend[rid] = function (r) { clearTimeout(t); send({ ok: r.ok, data: r.data, error: r.error }); };
    window.postMessage(Object.assign({}, msg.pedido, { bmExt: 1, dir: 'req', rid: rid }), '*');
    return true;
  });
})();
