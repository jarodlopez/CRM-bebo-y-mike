// Prueba del lector del inventario (api/inventario.mjs) con una página inventada. Uso: node test/inventario.mjs
// Con --real lee además la página pública de verdad (necesita red): node test/inventario.mjs --real
import assert from 'node:assert';
import handler, { leer, hastaCorte } from '../api/inventario.mjs';

const hit = (vin, a, x) => Object.assign({ slug: vin, is_published: true, companies_id: 1, price: 20000, user: { firstname: 'Vendedor', lastname: 'Privado' },
  description: '<p>2023 X, Red, Unidad en EXCELENTES condiciones, con {llaves} y \\"comillas\\".</p>', variants: [{ sku: vin, attributes: { sold: '0' } }],
  attributes: Object.assign({ make: 'Mitsubishi', model: 'Outlander', new: 'new', year: '2027', trim: 'SE FWD', milleage: '3', internal_final_price: '12345', sold: '0' }, a) }, x);
const pagina = (hits, nb) => '<html><script>var a="{";</script><script>window[Symbol.for("InstantSearchInitialResults")] = ' +
  JSON.stringify({ idx: { state: {}, results: [{ hits, nbHits: nb || hits.length }] } }) + '</script><script>otra={}</script></html>';

const r = leer(pagina([
  hit('VIN0000000000001', { model: 'ECLIPSE CROSS', trim: 'LE 2.0 FWD *Ltd Avail*' }),
  hit('VIN0000000000002', { make: 'KIA', model: 'Rio', new: 'used', year: '2023', milleage: '28138' }, { price: 15495 }),
  hit('VIN0000000000003', { make: 'Honda', model: 'CR-V', new: 'used', milleage: '', exterior_color: 'Rally Red' }, { price: 0, description: '' }),
  hit('VIN0000000000003', {}), hit('VIN0000000000004', { sold: '1' }), hit('VIN0000000000005', {}, { is_published: false })]));
assert.equal(r.unidades.length, 3, 'sin repetidos, vendidos ni ocultos');
const [e, k, h] = r.unidades;
assert.deepEqual(e, { v: 'VIN0000000000001', mk: 'Mitsubishi', m: 'Eclipse Cross', t: 'LE 2.0 FWD', y: 2027, n: true, p: 20000, mi: null, c: 'Rojo', u: 'https://www.beboymike.com/vehicles/VIN0000000000001?company=1' });
assert.ok(k.mk === 'Kia' && !k.n && k.mi === 28138 && k.p === 15495);
assert.ok(h.m === 'CR-V' && h.p === 0 && h.mi === null && h.c === 'Rojo');
assert.ok(!/Privado|12345/.test(JSON.stringify(r)), 'no salen vendedores ni precios internos');
assert.equal(leer(pagina([hit('VIN0000000000001', {})], 5)).parcial, true);
assert.throws(() => leer('<html></html>'), /cambió de formato/);
assert.throws(() => leer(pagina([])), /no trajo unidades/);

assert.equal(hastaCorte(Date.UTC(2026, 11, 24, 7, 0)), 3600, 'a las 3 am de PR falta una hora');
assert.equal(hastaCorte(Date.UTC(2026, 11, 24, 8, 0)), 86400, 'a las 4 am en punto empieza el día nuevo');
assert.equal(hastaCorte(Date.UTC(2026, 11, 31, 20, 0)), 43200, 'cruza el cambio de año');
assert.equal(hastaCorte(Date.UTC(2026, 11, 24, 7, 59, 59)), 60);

const pide = async () => { const o = { h: {}, setHeader(a, b) { o.h[a] = b; }, end(b) { o.b = JSON.parse(b); } }; await handler({}, o); return o; };
const real = globalThis.fetch; let n = 0;
globalThis.fetch = async () => ({ ok: false, status: 503 });
let x = await pide(); assert.ok(x.statusCode === 502 && /respondió 503/.test(x.b.error) && x.h['Vercel-CDN-Cache-Control'] === 'no-store', 'un fallo no se guarda');
globalThis.fetch = async () => { n++; return { ok: true, status: 200, text: async () => pagina([hit('VIN0000000000001', {})]) }; };
x = await pide(); assert.ok(x.statusCode === 200 && x.b.ok && x.b.unidades.length === 1 && x.b.leido);
assert.ok(/^public, s-maxage=\d+, stale-if-error/.test(x.h['Vercel-CDN-Cache-Control']) && !/revalidate/.test(x.h['Vercel-CDN-Cache-Control']), 'se guarda hasta las 4 am'); await pide(); assert.equal(n, 1, 'no repite la lectura enseguida');
globalThis.fetch = real;
if (process.argv.includes('--real')) {
  const t = await fetch('https://www.beboymike.com/inventario').then((q) => q.text()), d = leer(t), u = d.unidades;
  console.log('website real:', u.length, 'de', d.total, '·', u.filter((q) => q.n).length, 'nuevos ·', u.filter((q) => !q.n).length, 'usados · sin precio', u.filter((q) => !q.p).length, '· sin año', u.filter((q) => !q.y).length, '· sin color', u.filter((q) => !q.c).length, '·', JSON.stringify(u).length, 'bytes');
  console.log([...new Set(u.map((q) => q.mk + ' ' + q.m))].join(', ')); console.log([...new Set(u.map((q) => q.c))].join(', ')); console.log(u[0]);
}
console.log('INVENTARIO OK');
