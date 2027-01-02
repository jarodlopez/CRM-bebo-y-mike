// Prueba del lector del inventario (api/inventario.mjs) con una página inventada. Uso: node test/inventario.mjs
// Con --real lee además la página pública de verdad (necesita red): node test/inventario.mjs --real
import assert from 'node:assert';
import handler, { leer, hastaCorte, tipoFoto } from '../api/inventario.mjs';
import fotoApi from '../api/foto.mjs';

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
assert.deepEqual(e, { v: 'VIN0000000000001', mk: 'Mitsubishi', m: 'Eclipse Cross', t: 'LE 2.0 FWD', y: 2027, n: true, p: 20000, mi: null, c: 'Rojo', u: 'https://www.beboymike.com/vehicles/VIN0000000000001?company=1', tc: 'Delantera (FWD)' });
assert.ok(k.mk === 'Kia' && !k.n && k.mi === 28138 && k.p === 15495);
assert.ok(h.m === 'CR-V' && h.p === 0 && h.mi === null && h.c === 'Rojo');
assert.ok(!/Privado|12345/.test(JSON.stringify(r)), 'no salen vendedores ni precios internos');
assert.equal(leer(pagina([hit('VIN0000000000001', {})], 5)).parcial, true);
assert.throws(() => leer('<html></html>'), /cambió de formato/);
assert.throws(() => leer(pagina([])), /no trajo unidades/);

// especificaciones en español y fotos permitidas
{ const A = 'https://assets.dealerappcenter.com/dealergroups/152/vehicles/1/a.jpg', C = 'http://media.chromedata.com/autoBuilderData/stockPhotos/82106.jpg';
  const s = (a, x) => leer(pagina([hit('VIN0000000000001', a, x)])).unidades[0];
  const o = s({ engine: 'Engine: 1.5L MIVEC Turbo 4-Cylinder -inc: direct-injection', fuel_type: 'Gasoline/Mild Electric Hy', transmission: '1', body: 'Wagon 4 Dr.', door_count: '4-DR', city_miles_per_gallon: '26', highway_miles_per_gallon: '31', trim: 'SEL S-AWC' },
    { description: 'x, Unidad NUEVA, Transmisión automática.', files: [{ url: A }, { url: A }, { url: C }, { url: 'https://otro.com/x.jpg' }, null] });
  assert.deepEqual([o.mo, o.co, o.tc, o.tr, o.ca, o.pu, o.mc, o.mh, o.f], ['1.5L MIVEC Turbo 4 cilindros', 'Gasolina con asistencia eléctrica (mild hybrid)', 'En las 4 ruedas (S-AWC)', 'Automática', 'SUV', 4, 26, 31, [A, C]]);
  assert.equal(s({ engine: '1.5L MIVEC Turbo', fuel_type: 'Hybrid' }).co, 'Gasolina con asistencia eléctrica (mild hybrid)', 'el mismo Outlander dice lo mismo aunque el website lo escriba distinto');
  assert.deepEqual([s({ model: 'Outlander Plug-In Hybrid', fuel_type: 'Plug-In Electric/Gas' }).co, s({ model: 'Niro', fuel_type: 'Hybrid' }).co, s({ trim: 'SR CVT' }).tr, s({ trim: 'S', drivetrain: '' }).tc, s({ transmission: '' }).tr, s({ trim: 'XLE 2WD (Natl)' }).t], ['Híbrido enchufable (plug-in)', 'Híbrido', 'Automática (CVT)', undefined, undefined, 'XLE 2WD'], 'lo que el website no dice no se inventa');
  assert.deepEqual([A, C, 'https://assets.dealerappcenter.com.otro.com/a.jpg', 'https://assets.dealerappcenter.com/../a.jpg', 'https://assets.dealerappcenter.com/a.jpg?x=1', 'http://169.254.169.254/a.jpg', 'https://x@otro.com/a.jpg', ''].map(tipoFoto), ['real', 'cat', '', '', '', '', '', '']);
  const f0 = globalThis.fetch, ve = async (u) => { const r = { h: {}, setHeader(a, b) { r.h[a] = b; }, end(b) { r.b = b; } }; await fotoApi({ url: '/api/foto?u=' + encodeURIComponent(u) }, r); return r; };
  let k = 0, tipo = 'image/jpeg'; globalThis.fetch = async () => { k++; return new Response(Buffer.from('abc'), { headers: { 'content-type': tipo } }); };
  let q = await ve(C); assert.ok(q.statusCode === 200 && q.h['Content-Type'] === 'image/jpeg' && String(q.b) === 'abc');
  q = await ve('https://otro.com/a.jpg'); assert.ok(q.statusCode === 400 && (await ve(A)).statusCode === 400 && k === 1, 'no pide direcciones de otros sitios');
  tipo = 'text/html'; q = await ve(C); assert.ok(q.statusCode === 502 && q.h['Vercel-CDN-Cache-Control'] === 'no-store', 'solo devuelve imágenes');
  globalThis.fetch = f0; }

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
