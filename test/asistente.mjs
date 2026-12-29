// Prueba del asistente (api/asistente.mjs) sin red: Google y Gemini simulados, datos inventados. Uso: node test/asistente.mjs
import assert from 'node:assert';
import fs from 'node:fs';
import { generateKeyPairSync, createSign } from 'node:crypto';
import handler, { limpia, historial, armar, leer, sesion, CORREOS, ESQUEMA } from '../api/asistente.mjs';

/* ---------- datos personales fuera ---------- */
const P = { nombre: 'Luis Ángel de la Ejemplo', telefonos: ['787-555-0101', '+506 8888 0102'] };
const t = limpia('[29-12-2026 10:30] Luis Angel Ejemplo (LUÍS) llamó del (787) 555-0101 y 787.555.0109, +1 939 555 0110, 555-0111 o 50688880102; luis.e@example.com, https://example.com/x?y=1. SS 123-45-6789, cuenta 00123456789. ' +
  'Quiere Outlander 2026 en $25,995 o $400 al mes, 28,138 millas, cita 2026-12-30T15:30', P);
assert.ok(!/luis|ángel|angel|ejemplo|555|8888|example|6789/i.test(t), t);
['[29-12-2026 10:30]', 'Outlander 2026', '$25,995', '$400 al mes', '28,138 millas', '2026-12-30T15:30'].forEach((x) => assert.ok(t.includes(x), 'se conserva ' + x + ': ' + t));
assert.equal(limpia('La de Luisa y el sin nombre', { nombre: 'Sin Nombre de La Luis' }), 'La de Luisa y el sin nombre', 'no tapa palabras corrientes ni parte de otra palabra');
assert.equal(limpia(null), ''); assert.equal(limpia('a.*b', { nombre: 'x.*(y' }), 'a.*b');
const h = historial('[29-12-2026 10:30] jlopez: Llamada: Buzón de voz\n[28-12-2026 9:00] Dealer: Asistió\nDatos de la hoja: vendedor: Pedro | dirección: Calle 1\n[27-12-2026 9:00] Llamada: No contestó', P);
assert.equal(h, '[29-12-2026 10:30] Llamada: Buzón de voz\n[28-12-2026 9:00] Asistió\n[27-12-2026 9:00] Llamada: No contestó');
assert.ok(historial(Array(400).fill('[1] x: ' + 'a'.repeat(900)).join('\n'), P).length <= 3500);

const HOY = Date.UTC(2026, 11, 30, 2, 0); // 29 de diciembre, 10 pm en Puerto Rico
const PEDIDO = { mensaje: 'Soy Luis Ejemplo, 787-555-0101. Quiero ver la Outlander Sport mañana a las 3, tengo $2,000 de pronto', inventario: '- Outlander Sport 2026, nuevo, $25,995', privado: P,
  lead: { etapa: 'Contactado', vehiculo: '', dias: 4, intentos: 2, sinResp: 0, historial: '[29-12-2026 10:30] jlopez: WhatsApp: Respondió', correo: 'luis@example.com', pfCredito: 'Con problemas' } };
const env = armar(PEDIDO, HOY);
assert.ok(/hoy martes 2026-12-29, mañana miércoles 2026-12-30, jueves 2026-12-31/.test(env), env.slice(0, 200));
assert.ok(/Etapa: Contactado/.test(env) && /Seguidos sin respuesta: 0/.test(env) && /\$2,000 de pronto/.test(env) && /\$25,995/.test(env));
assert.ok(!/luis|ejemplo|555|example|jlopez|problemas|crédito/i.test(env), 'ni datos personales, ni correo, ni crédito: ' + env);
assert.ok(/No hay mensaje nuevo/.test(armar({}, HOY)) && /No disponible/.test(armar({}, HOY)));

/* ---------- lo que contesta ---------- */
const DATOS = { vehiculo: 'Outlander Sport 2026', pfCuando: 'No lo dice', pfPago: 'Financiado', pfPronto: '$2,000', pfMensual: '', pfTrade: '', citaFecha: '2026-12-30T15:00' };
const O = { resumen: 'Quiere la Outlander Sport.', siguiente: 'Confirma la cita.', respuesta: 'Hola {nombre}, en el website aparece en $25,995. ¿Te espero mañana a las 3?', datos: DATOS };
const gem = (o, x) => ({ candidates: [Object.assign({ content: { parts: [{ text: 'pensando', thought: true }, { text: typeof o === 'string' ? o : JSON.stringify(o) }] }, finishReason: 'STOP' }, x)] });
let r = leer(gem(O), env, HOY);
assert.deepEqual(r.datos, { vehiculo: 'Outlander Sport 2026', pfPronto: '$2,000', pfPago: 'Financiado', citaFecha: '2026-12-30T15:00' }); assert.equal(r.aviso, '');
assert.equal(leer(gem('```json\n' + JSON.stringify(O) + '\n```'), env, HOY).resumen, O.resumen);
const con = (d, o) => leer(gem(Object.assign({}, O, o, { datos: Object.assign({}, DATOS, d) })), env, HOY);
['2026-12-28T10:00', '2027-02-30T10:00', '2028-01-01T10:00', '2026-12-30', 'mañana', '2026-12-30T25:00', null].forEach((f) => assert.equal(con({ citaFecha: f }).datos.citaFecha, undefined, 'cita ' + f));
assert.equal(con({ citaFecha: '2026-12-29T22:30' }).datos.citaFecha, '2026-12-29T22:30', 'hoy cuenta con la hora de Puerto Rico');
r = con({ pfCuando: 'Ya', pfPago: 'Leasing', pfTrade: 'Corolla de [cliente]', pfMensual: 'x'.repeat(300), otro: 'z' });
assert.ok(!r.datos.pfCuando && !r.datos.pfPago && !r.datos.pfTrade && !('otro' in r.datos) && r.datos.pfMensual.length === 80);
assert.ok(/cifra/.test(con({}, { respuesta: 'Te sale en $299 al mes' }).aviso) && /cifra/.test(con({}, { respuesta: 'Está en 24,000' }).aviso), 'una cifra inventada avisa');
assert.equal(con({}, { respuesta: 'Hola [cliente], tu número [teléfono] ya está' }).respuesta, 'Hola {nombre}, tu número ya está');
assert.throws(() => leer(gem('{"resumen":"cort'), env, HOY), /incompleto/); assert.throws(() => leer({}, env, HOY), /incompleto/);
assert.throws(() => leer({ promptFeedback: { blockReason: 'SAFETY' } }, env, HOY), /no quiso/); assert.throws(() => leer(gem('', { finishReason: 'SPII' }), env, HOY), /no quiso/);

/* ---------- sesión y llamada completa ---------- */
assert.deepEqual(CORREOS, [...fs.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8').matchAll(/'([^'\s]+@[^'\s]+)'/g)].map((m) => m[1]), 'los mismos correos de firestore.rules');
const K = generateKeyPairSync('rsa', { modulusLength: 2048 }), otra = generateKeyPairSync('rsa', { modulusLength: 2048 });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = (c, op = {}) => { const s = Math.floor(Date.now() / 1000), a = b64({ alg: 'RS256', kid: 'k1', ...op.h }) + '.' + b64({ aud: 'crmbeboymike', iss: 'https://securetoken.google.com/crmbeboymike', sub: 'u1', iat: s - 10, exp: s + 3600, email: CORREOS[0], ...c });
  return a + '.' + createSign('RSA-SHA256').update(a).sign(op.k || K.privateKey).toString('base64url'); };
const real = globalThis.fetch, visto = []; let gemini = () => [200, gem(O)];
globalThis.fetch = async (u, o) => {
  if (/jwk\/securetoken/.test(u)) return { ok: true, json: async () => ({ keys: [{ ...K.publicKey.export({ format: 'jwk' }), kid: 'k1' }] }) };
  assert.ok(String(u).startsWith('https://generativelanguage.googleapis.com/v1beta/models/'), u);
  visto.push({ u: String(u), o, b: JSON.parse(o.body) }); const [status, j] = await gemini(String(u)); return { ok: status === 200, status, json: async () => j };
};
const pide = async (x) => { const s = { h: {}, setHeader(a, b) { s.h[a] = b; }, end(b) { s.b = JSON.parse(b); } }; await handler({ method: 'POST', headers: { authorization: 'Bearer ' + token() }, body: PEDIDO, ...x }, s); return s; };
await sesion(token());
const h0 = (h2) => b64({ alg: 'none', kid: 'k1', ...h2 }) + '.' + token().split('.')[1] + '.';
for (const [n, k] of [['otra firma', token({}, { k: otra.privateKey })], ['vencido', token({ exp: Date.now() / 1000 - 1 })], ['otro proyecto', token({ aud: 'x' })], ['otro emisor', token({ iss: 'x' })], ['otra llave', token({}, { h: { kid: 'k9' } })], ['sin firma', h0()], ['HS256', h0({ alg: 'HS256' })], ['vacío', ''], ['basura', 'a.b.c']])
  await assert.rejects(sesion(k), (e) => e.estado === 401, n);
await assert.rejects(sesion(token({ email: 'otro@example.com' })), (e) => e.estado === 403);

delete process.env.GEMINI_API_KEY; delete process.env.GEMINI_MODEL;
let s = await pide({ headers: {} }); assert.ok(s.statusCode === 401 && !s.b.ok && visto.length === 0, 'sin sesión no llega a Gemini');
s = await pide(); assert.ok(s.statusCode === 503 && /GEMINI_API_KEY/.test(s.b.error), 'dice que falta la llave');
process.env.GEMINI_API_KEY = 'llave-de-prueba';
s = await pide({ method: 'GET' }); assert.equal(s.statusCode, 405);
s = await pide({ body: '{mal' }); assert.equal(s.statusCode, 400); assert.equal(visto.length, 0);
s = await pide(); assert.ok(s.statusCode === 200 && s.b.ok && s.b.modelo === 'gemini-3.5-flash-lite' && s.h['Cache-Control'] === 'no-store', JSON.stringify(s.b));
const v = visto[0]; assert.ok(v.o.headers['x-goog-api-key'] === 'llave-de-prueba' && !v.u.includes('llave') && !JSON.stringify(s.b).includes('llave-de-prueba'), 'la llave no sale');
assert.equal(v.b.contents[0].parts[0].text, s.b.enviado, 'la ficha enseña exactamente lo que se envió');
assert.ok(!/luis|787|555|example\.com|jlopez/i.test(v.o.body), 'nada personal en lo que recibe Gemini');
assert.deepEqual(v.b.generationConfig.responseJsonSchema, ESQUEMA);
s = await pide({ body: JSON.stringify(PEDIDO) }); assert.equal(s.statusCode, 200);
const err = (c, razon) => [c, { error: { code: c, details: razon ? [{ reason: razon }] : [] } }];
visto.length = 0; gemini = (u) => (/lite/.test(u) ? err(429) : [200, gem(O)]); s = await pide(); assert.ok(s.statusCode === 200 && s.b.modelo === 'gemini-3.8-flash' && visto.length === 2, 'sin cupo en uno, usa el otro');
gemini = (u) => (/lite/.test(u) ? err(429) : err(503)); s = await pide(); assert.ok(s.statusCode === 429 && /límite gratis/.test(s.b.error));
gemini = () => err(404); s = await pide(); assert.ok(s.statusCode === 502 && /no está disponible/.test(s.b.error));
visto.length = 0; gemini = () => err(400, 'API_KEY_INVALID'); s = await pide(); assert.ok(s.statusCode === 502 && s.b.codigo === 'llave' && visto.length === 1, 'con la llave mala no insiste');
gemini = () => err(400, 'INVALID_ARGUMENT'); s = await pide(); assert.ok(/400 INVALID_ARGUMENT/.test(s.b.error));
gemini = () => { throw Object.assign(new Error('t'), { name: 'TimeoutError' }); }; s = await pide(); assert.ok(s.statusCode === 504 && /tardó/.test(s.b.error));
process.env.GEMINI_MODEL = 'modelo-x'; visto.length = 0; gemini = () => [200, gem(O)]; s = await pide(); assert.ok(s.b.modelo === 'modelo-x' && visto.length === 1);
globalThis.fetch = real;
if (process.argv.includes('--real')) { // sin llave: solo comprueba que Google entiende la forma de la consulta (contesta «llave no válida», no «campo desconocido»)
  process.env.GEMINI_API_KEY = 'falsa'; delete process.env.GEMINI_MODEL; const { preguntar } = await import('../api/asistente.mjs');
  await assert.rejects(preguntar('falsa', 'hola'), (e) => e.codigo === 'llave'); await assert.rejects(sesion(token({}, { h: { kid: 'real' } })), (e) => e.estado === 401); console.log('OK: Google acepta la forma de la consulta y las llaves públicas se leen');
}
console.log('OK: asistente');
