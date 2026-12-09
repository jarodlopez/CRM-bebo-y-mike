const assert = require('assert');
const { post, ss, fetchCount } = require('./gas_server');

const ok = (r) => { assert.strictEqual(r.ok, true, JSON.stringify(r)); return r.result; };
// --- seguridad
let r = post({ fn: 'getBootstrap', args: [] });
assert.strictEqual(r.ok, false); assert.strictEqual(r.auth, true);
r = post({ token: 'basura', fn: 'getBootstrap' }); assert.strictEqual(r.ok, false); assert.strictEqual(r.auth, true);
r = post({ token: 'tok:intruso@gmail.com', fn: 'getBootstrap' }); assert.strictEqual(r.ok, false); assert.strictEqual(r.auth, true);
assert.ok(/no tiene acceso/.test(r.error));
r = post({ token: 'tok:jarod@gmail.com', fn: 'doGet' }); assert.strictEqual(r.ok, false); assert.strictEqual(r.auth, false);
r = post({ token: 'tok:jarod@gmail.com', fn: 'constructor' }); assert.strictEqual(r.ok, false);
console.log('seguridad OK');

// --- flujo normal, con el usuario atribuido al correo verificado
const T = 'tok:Jarod@gmail.com';   // mayúsculas: debe normalizar
const b = ok(post({ token: T, fn: 'getBootstrap', args: [] }));
assert.strictEqual(b.leads.length, 3);
assert.strictEqual(b.user, 'jarod@gmail.com');
const ids = b.leads.map((l) => l.id);
ok(post({ token: T, fn: 'logActivity', args: [ids[0], 'Llamada', 'Responde llamada', 'quiere cita', { etapa: 'Confirmación de cita' }] }));
ok(post({ token: T, fn: 'bulkLog', args: [[ids[1], ids[2]], 'Llamada', 'Buzón de voz'] }));
ok(post({ token: 'tok:bebo@gmail.com', fn: 'logActivity', args: [ids[1], 'WhatsApp', 'Respondió por WhatsApp', '', {}] }));
const log = ss.getSheetByName('Bitacora');
assert.deepStrictEqual([...new Set(log.rows.slice(1).map((x) => x[1]))].sort(), ['bebo', 'jarod']);
const rep = ok(post({ token: T, fn: 'getReport', args: ['cierre', undefined, { asesor: 'Jarod', usuario: 'all', ext: true, metaIntentos: 40 }] }));
assert.ok(rep.includes('Intentos de contacto: 4 (meta 40, 10%)'), rep);
const c = ok(post({ token: T, fn: 'getControl', args: ['', 'me'] }));
assert.strictEqual(c.hoy.intentos, 3);   // "me" = solo jarod (Bebo hizo 1)
assert.strictEqual(c.hoy.leads, 3);
console.log('flujo OK; consultas a Firebase:', fetchCount(), '(el token se cachea)');
assert.strictEqual(fetchCount(), 5); // 5 tokens distintos; las llamadas repetidas usan caché
console.log('TODO OK');
