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
const rep = await api.getReport('cierre', undefined, { usuario: 'all' });
assert.ok(rep.includes('CIERRE DE GESTIÓN | JAROD') && rep.includes('Leads contactados: 3') && rep.includes('Sin respuesta: 1'), rep);
assert.ok(rep.includes('AGENDAMIENTOS DEL DÍA') && rep.includes('Nombre: Ana "La Jefa" Pérez') && rep.includes('Total de citas agendadas: 1'), rep);
assert.ok(rep.includes('Total de contactos gestionados: 3') && rep.includes('Ventas concretadas: 0'), rep);
assert.ok(rep.includes('Nombre del prospecto: Carla') && rep.includes('Fecha de seguimiento: 01-01-2099'), rep); // Carla quedó con seguimiento
const ini = await api.getReport('inicio', undefined, { asesor: 'Jarod' });
assert.ok(ini.includes('Inicio de gestión | Jarod') && ini.includes('Reactivación de leads'), ini);
console.log('control y reportes OK');

// --- intentos del día (3 por lead) y cola
const q = await api.createLead({ nombre: 'Prueba Intentos', whatsapp: '505777', vehiculo: 'Hilux', formulario: 'Form', notas: 'vino de Meta' });
assert.strictEqual(q.vehiculo, 'Hilux'); assert.ok(q.historial.includes('vino de Meta'));
await assert.rejects(api.registrarIntento(q.id, 'Llamada', 'Respondió'), /no válido/); // "Respondió" no es resultado de llamada
let i1 = await api.registrarIntento(q.id, 'Llamada', 'Buzón de voz');
assert.strictEqual(i1.intentosDia, 1); assert.strictEqual(i1.llamadas, 1); assert.match(i1.aviso, /1\/3 hoy/);
let cola = await api.getCola(); let it = cola.items.find((x) => x.id === q.id);
assert.deepStrictEqual([it.grupo, it.hoy, it.sugerencia], ['sinexito', 1, '📞 Llamar (2.ª)']);
await api.registrarIntento(q.id, 'Llamada', 'No contestó');
await api.registrarIntento(q.id, 'WhatsApp', 'Sin respuesta');
cola = await api.getCola(); it = cola.items.find((x) => x.id === q.id);
assert.deepStrictEqual([it.grupo, it.hoy, it.detalle], ['completo', 3, '2 llamadas (Buzón de voz, No contestó), 1 WhatsApp (Sin respuesta)']);
const i4 = await api.registrarIntento(q.id, 'Email', 'Respondió');
assert.match(i4.aviso, /con éxito/); assert.strictEqual(i4.intentosDia, 4);
cola = await api.getCola(); assert.strictEqual(cola.items.find((x) => x.id === q.id).grupo, 'exito');
const y = await api.registrarIntento(a, 'Llamada', 'Pidió agendar'); assert.match(y.aviso, /cambia el estatus/);
await api.bulkLog([l], 'Llamada', 'Buzón de voz'); // la gestión en lote también cuenta en el día
assert.strictEqual((await api.getBootstrap()).leads.find((x) => x.id === l).intentosDia, 3);
console.log('intentos y cola OK');

// --- traer filas de la hoja: crea las nuevas, no duplica por nombre ni por ID, trae asistencia y cierre
const antes = (await api.getBootstrap()).leads.length;
const filas = [
  { id: 'h1', nombre: 'Dealer Uno', canal: 'Facebook', fuente: 'Form', etapa: 'Confirmación de cita', vendedor: 'Mike', asistencia: 'SI ✅', cierre: 'En proceso', vehiculo: 'RAV4', citaFecha: '2026-12-20T15:30' },
  { id: '', nombre: 'Sin Id Fila', etapa: 'Nuevo' },
  { id: '', nombre: 'carla', etapa: 'Nuevo' }, // ya existe en el CRM: se empareja por nombre, no se duplica
  { id: a, nombre: 'Ana', asistencia: 'SI ✅', cierre: 'SI ✅' } // existe por ID: solo trae asistencia y cierre
];
let h = await api.importDesdeHoja(filas);
assert.deepStrictEqual([h.importados, h.actualizados, h.ids.length], [2, 1, 2]);
h = await api.importDesdeHoja(filas); assert.deepStrictEqual([h.importados, h.actualizados], [0, 0]); // volver a traer no repite nada
const post = (await api.getBootstrap()).leads;
assert.strictEqual(post.length, antes + 2);
const d1 = post.find((x) => x.id === 'h1');
assert.deepStrictEqual([d1.vehiculo, d1.asistencia, d1.cierre, d1.propietario, d1.etapa], ['RAV4', 'SI ✅', 'En proceso', 'Mike', 'Confirmación de cita']);
assert.strictEqual(post.find((x) => x.id === a).cierre, 'SI ✅');
// un lead que ya está en el CRM con solo nombre y teléfono recibe los detalles de la hoja (solo en lo que tiene vacío)
const carla = post.find((x) => x.nombre.toLowerCase() === 'carla');
const det = await api.importDesdeHoja([{ id: '', nombre: 'Carla', correo: 'carla@x.com', vehiculo: 'Corolla 2024', citaFecha: '2026-12-22T10:00', proxAccion: 'Confirmar cita', reactivado: 'Sí',
  vendedor: 'Ricardo', etapa: 'Por agendar', llamadas: 2, whatsapps: 1, emails: 0, ultResultado: 'Llamada: Contestó', notas: 'Quiere SUV usada' }]);
assert.strictEqual(det.actualizados, 1); assert.strictEqual(det.importados, 0);
const c2 = (await api.getBootstrap()).leads.find((x) => x.id === carla.id);
assert.deepStrictEqual([c2.correo, c2.vehiculo, c2.citaFecha, c2.proxAccion, c2.reactivado, c2.propietario, c2.etapa, c2.llamadas, c2.whatsapps, c2.intentos, c2.ultResultado],
  ['c@x.com', 'Corolla 2024', '2026-12-22T10:00', 'Confirmar cita', 'Sí', 'Mike', 'Por agendar', 2, 1, 3, 'Llamada: Buzón de voz'] /* correo, dueño y último resultado ya existían: no se pisan */);
assert.match(c2.historial, /Quiere SUV usada/);
const det2 = await api.importDesdeHoja([{ id: '', nombre: 'Carla', correo: 'otro@x.com', vehiculo: 'Otro', notas: 'Quiere SUV usada' }]);
assert.strictEqual(det2.actualizados, 0); // lo que el CRM ya tiene no se pisa
console.log('traer de la hoja OK');

// --- tabla FDL / Reporte Invicta
const inv = await api.getInvicta();
const hoyK = dayKey(new Date()), cel = inv.weeks.flat().find((c) => c && c.fecha === hoyK);
if (new Date().getDay() % 6) assert.ok(cel.nuevos >= 3, JSON.stringify(cel));
assert.ok(inv.fdlTsv.startsWith('Reporte FDL ') && inv.agTsv.startsWith('Prospecto\tCanal'));
assert.ok(inv.filas.some((r) => r.prospecto === 'Dealer Uno' && r.asistencia === 'SI ✅') || inv.filas.length >= 1, JSON.stringify(inv.filas));
assert.strictEqual(inv.resumen.prospectos, inv.filas.length);
console.log('Reporte Invicta OK');

// --- crear lead y lotes grandes (>450 operaciones)
const n = await api.createLead({ nombre: 'Nuevo Lead', whatsapp: '505999' });
assert.strictEqual(n.etapa, 'Nuevo'); assert.strictEqual(n.propietario, 'Unassigned');
let big = 'Nombre,Número de WhatsApp\n'; for (let i = 0; i < 1300; i++) big += 'Lead ' + i + ',5058' + i + '\n';
r = await api.importCsv(big); assert.strictEqual(r.importados, 1300);
const ids = (await api.getBootstrap()).leads.map((x) => x.id);
const total = ids.length;
assert.strictEqual(await api.bulkLog(ids, 'Llamada', 'No contesta'), total);
console.log('lotes OK, leads:', ids.length, '| TODO OK');
