import assert from 'node:assert';
import * as fs from './fake_fs.js';
import { createApi, parseCsv, dayKey } from '../public/core.js';

let email = 'jarod@gmail.com';
const api = createApi({ fs, db: {}, getEmail: () => email });
const csv = '﻿Fecha de creación,Nombre,Correo electrónico,Origen,Canal,Etapa,Propietario,Etiquetas,Teléfono,Número de WhatsApp\r\n' +
  '12/08/2026 1:14am,"Ana ""La Jefa"" Pérez",ana@x.com,Meta,Facebook,Registrado,Unassigned,ad_id.123,505111,505111\r\n' +
  '12/07/2026 3:00pm,"Luis\nGómez",,Orgánica,,Por agendar,Mike,,505222,\r\n' +
  '12/07/2026 3:00pm,Carla,c@x.com,Meta,IG,Nuevo,Bebo,,,505333\r\n' +
  ',,,,,,,,,\r\n';

// --- CSV
const rows = parseCsv(csv);
assert.strictEqual(rows.length, 4); assert.strictEqual(rows[1][1], 'Ana "La Jefa" Pérez'); assert.strictEqual(rows[2][1], 'Luis\nGómez');
assert.strictEqual(parseCsv('a;b\n1;2')[1][1], '2');
let r = await api.importCsv(csv);
assert.deepStrictEqual([r.importados, r.omitidos, r.vacios], [3, 0, 0]);
r = await api.importCsv(csv); // reimportar no duplica
assert.deepStrictEqual([r.importados, r.omitidos], [0, 3]);
await assert.rejects(api.importCsv('x,y\n1,2'), /Nombre/);
console.log('importación OK');

const b = await api.getBootstrap();
assert.strictEqual(b.leads.length, 3);
assert.strictEqual(b.leads.find((l) => l.nombre.startsWith('Ana')).etapa, 'Nuevo'); // "Registrado" -> Nuevo
const [a, l, c] = ['Ana', 'Luis', 'Carla'].map((n) => b.leads.find((x) => x.nombre.startsWith(n)).id);

// --- gestiones
await api.logActivity(a, 'Llamada', 'Responde llamada', 'quiere cita', { etapa: 'Confirmación de cita' });
assert.strictEqual(await api.bulkLog([l, c], 'Llamada', 'Buzón de voz'), 2);
email = 'bebo@gmail.com';
await api.logActivity(l, 'WhatsApp', 'Respondió por WhatsApp', '', {});
email = 'jarod@gmail.com';
await api.addNote(c, 'pidió precio');
await assert.rejects(api.logActivity(a, 'Fax', 'x'), /no válido/);
await assert.rejects(api.updateLead('nope', {}), /no encontrado/);
let u = await api.updateLead(c, { propietario: 'Mike', etapa: 'Por agendar', proximo: '2099-01-01', hack: 'x', historial: 'borrado' });
assert.strictEqual(u.propietario, 'Mike'); assert.ok(!('hack' in u)); assert.ok(u.historial.includes('pidió precio'));
assert.strictEqual(await api.bulkUpdate([a, l, 'nope'], { prioridad: 'Alta' }), 2);

const fresh = (await api.getBootstrap()).leads;
const A = fresh.find((x) => x.id === a), L = fresh.find((x) => x.id === l), C = fresh.find((x) => x.id === c);
assert.strictEqual(A.etapa, 'Confirmación de cita'); assert.strictEqual(A.intentos, 1);
assert.strictEqual(L.intentos, 2); assert.strictEqual(C.intentos, 1); // la nota no cuenta como intento
assert.ok(A.historial.includes('jarod: Llamada: Responde llamada. quiere cita'));
assert.strictEqual(A.ultimoContacto, dayKey(new Date()));
console.log('gestiones OK');

// --- control y reporte
let ctl = await api.getControl('', 'me');
assert.strictEqual(ctl.hoy.intentos, 3); assert.strictEqual(ctl.hoy.contactados, 1); assert.strictEqual(ctl.hoy.agend, 1);
ctl = await api.getControl('', 'all');
assert.strictEqual(ctl.hoy.intentos, 4); assert.strictEqual(ctl.hoy.contactados, 2); assert.strictEqual(ctl.hoy.leads, 3);
const rep = await api.getReport('cierre', undefined, { usuario: 'all', ext: true, metaIntentos: 40 });
assert.ok(rep.includes('Intentos de contacto: 4 (meta 40, 10%)'), rep);
assert.ok(rep.includes('Agendamientos: 1') && rep.includes('Total de contactos: 3') && rep.includes('Cita agendada'), rep);
const rep2 = await api.getReport('cierre', undefined, { usuario: 'me' });
assert.ok(rep2.includes('Llamadas realizadas: 3') && !rep2.includes('Indicadores'), rep2);
const ini = await api.getReport('inicio', undefined, { asesor: 'Jarod' });
assert.ok(ini.includes('Inicio de gestión | Jarod') && ini.includes('Seguimientos programados para hoy: 0'), ini);
console.log('control y reportes OK');

// --- crear lead y lotes grandes (>450 operaciones)
const n = await api.createLead({ nombre: 'Nuevo Lead', whatsapp: '505999' });
assert.strictEqual(n.etapa, 'Nuevo'); assert.strictEqual(n.propietario, 'Unassigned');
let big = 'Nombre,Número de WhatsApp\n'; for (let i = 0; i < 1300; i++) big += 'Lead ' + i + ',5058' + i + '\n';
r = await api.importCsv(big); assert.strictEqual(r.importados, 1300);
const ids = (await api.getBootstrap()).leads.map((x) => x.id);
assert.strictEqual(await api.bulkLog(ids, 'Llamada', 'No contesta'), 1304);
assert.strictEqual((await api.getControl('', 'me')).hoy.intentos, 3 + 1304);
console.log('lotes OK, leads:', ids.length, '| TODO OK');
