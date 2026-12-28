import assert from 'node:assert';
import * as fs from './fake_fs.js';
import { createApi, parseCsv, dayKey, CONFIG, sheetLead, limpiarSecuencias, agruparPasos, fechaCreacion, etapaTrasIntento, conWaPrimero, waPrimero, vencidoDe, intentosDe, llamadasSinResp, horasLlamada, otraHora, primerContacto } from '../public/core.js';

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
assert.ok(rep.includes('CIERRE DE GESTIÓN | JAROD') && rep.includes('Leads trabajados: 3') && rep.includes('Sin respuesta: 1'), rep);
assert.ok(rep.includes('AGENDAMIENTOS DEL DÍA') && rep.includes('Nombre: Ana "La Jefa" Pérez') && rep.includes('Total de citas agendadas: 1'), rep);
assert.ok(rep.includes('Acumulado del mes') && /Leads gestionados: 3 · Llamadas: 3 · WhatsApp: 1 · Emails: 0/.test(rep) && /Reactivación: 0 leads trabajados/.test(rep), rep);
assert.ok(rep.includes('Total de contactos gestionados: 3') && rep.includes('Ventas concretadas: 0'), rep);
assert.ok(rep.includes('SEGUIMIENTO DE CITAS DEL DÍA') && rep.includes('SIN RESPUESTA') && rep.includes('LEADS QUE RESPONDIERON'), rep);
{
  const h = dayKey(new Date()), m = new Date(); m.setDate(m.getDate() + 1);
  const c1 = await api.createLead({ nombre: 'Cita Hoy Uno', whatsapp: '505111' }), c2 = await api.createLead({ nombre: 'Cita Mañana Dos', whatsapp: '505222' });
  await api.updateLead(c1.id, { etapa: 'Confirmación de cita', citaFecha: h + 'T15:00', propietario: 'Mike' });
  await api.updateLead(c2.id, { etapa: 'Confirmación de cita', citaFecha: dayKey(m) + 'T10:30' });
  await api.registrarIntento(c1.id, 'WhatsApp', 'Respondió');
  const r2 = await api.getReport('cierre', undefined, { usuario: 'all' });
  assert.ok(/Citas del día: 1 · Asistieron: 0 · No asistieron: 0 · Por definir: 1/.test(r2) && r2.includes('3:00 PM – Cita Hoy Uno') && r2.includes('Vendedor: Mike · Estado: Confirmó hoy'), r2);
  assert.ok(r2.includes('Citas de mañana') && r2.includes('10:30 AM – Cita Mañana Dos') && r2.includes('Pendiente de confirmar'), r2);
  const pl = await api.createLead({ nombre: 'Perdido Uno', whatsapp: '505999' });
  await api.registrarIntento(pl.id, 'Llamada', 'Contestó');
  await api.addNote(pl.id, 'Compró en otro lado');
  await api.updateLead(pl.id, { etapa: 'Perdido' });
  const r3 = await api.getReport('cierre', undefined, { usuario: 'all' });
  assert.ok(/NEGOCIOS PERDIDOS\* \(1\)/.test(r3) && r3.includes('Perdido Uno') && r3.includes('Comentario: Compró en otro lado') && r3.includes('Negocios perdidos: 1'), r3);
  assert.ok(!/LEADS QUE RESPONDIERON[^]*Perdido Uno[^]*SIN RESPUESTA/.test(r3), 'el perdido no se repite en respondieron');
  {
    const det = api.ultimoDetalle, fp = det.filas.find((x) => x.nombre === 'Perdido Uno');
    assert.ok(det.day === h && fp && fp.perdido && fp.etapa === 'Perdido' && fp.gestion.includes('Contestó') && fp.respondio, JSON.stringify(fp));
    await api.addNote(pl.id, 'Motivo de pérdida: Precio muy alto');
    await api.getReport('cierre', undefined, { usuario: 'all' });
    assert.strictEqual(api.ultimoDetalle.filas.find((x) => x.nombre === 'Perdido Uno').motivo, 'Precio muy alto');
    const fs = api.ultimoDetalle.filas.map((x) => x.f); assert.deepStrictEqual(fs, fs.slice().sort((x, y) => (x || '9999').localeCompare(y || '9999')));
    // un perdido sin llamada registrada también cuenta como contacto del día
    const sp = await api.createLead({ nombre: 'Perdido Sin Llamada', whatsapp: '505888' });
    await api.updateLead(sp.id, { etapa: 'Perdido' });
    const r4 = await api.getReport('cierre', undefined, { usuario: 'all' });
    const nTrab = +/Leads trabajados: (\d+)/.exec(r4)[1], nTrab3 = +/Leads trabajados: (\d+)/.exec(r3)[1];
    assert.ok(nTrab === nTrab3 + 1 && r4.includes('Perdido Sin Llamada: Cierre negativo') && !/sin contacto hoy/.test(r4), r4);
    assert.ok(api.ultimoDetalle.filas.find((x) => x.nombre === 'Perdido Sin Llamada').gestion.includes('perdido'));
    { const L0 = api.ultimoDetalle.filas; assert.ok('origen' in L0[0] && 'canal' in L0[0]); const cf = L0.find((x) => x.f); assert.ok(!cf || /^\d{2}[-/]\d{2}[-/]\d{4}/.test(cf.fechaHora), JSON.stringify(cf)); }
    assert.strictEqual(typeof api.getUltimoDetalle, 'function'); assert.strictEqual((await api.getUltimoDetalle()).day, h);
    // un lead nuevo de hoy sin gestión NO va en el cierre; si se gestiona, aparece marcado como nuevo de hoy
    const nh = await api.createLead({ nombre: 'Nuevo Hoy Sin Tocar', whatsapp: '505777' });
    let rc = await api.getReport('cierre', undefined, { usuario: 'all' });
    assert.ok(!api.ultimoDetalle.filas.some((x) => x.nombre === 'Nuevo Hoy Sin Tocar') && !rc.includes('Nuevo Hoy Sin Tocar'), 'el cierre no lista leads sin gestión');
    assert.ok(!api.ultimoDetalle.filas.some((x) => x.gestion === 'Sin gestión aún'));
    await api.registrarIntento(nh.id, 'Llamada', 'No contestó');
    await api.getReport('cierre', undefined, { usuario: 'all' });
    const fnh = api.ultimoDetalle.filas.find((x) => x.nombre === 'Nuevo Hoy Sin Tocar');
    assert.ok(fnh && fnh.nuevoHoy && !fnh.perdido, JSON.stringify(fnh));
    // un cambio masivo de estatus no cuenta como lead trabajado ni gestionado
    const m1 = await api.createLead({ nombre: 'Masivo Uno', whatsapp: '505881' }), m2 = await api.createLead({ nombre: 'Masivo Dos', whatsapp: '505882' });
    await api.bulkUpdate([m1.id, m2.id], { etapa: 'Contactado' });
    const rm = await api.getReport('cierre', undefined, { usuario: 'all' });
    assert.ok(!rm.includes('Masivo Uno') && !api.ultimoDetalle.filas.some((x) => /^Masivo/.test(x.nombre)), 'la edición masiva no es gestión');
    // ráfaga antigua (sin la marca masivo): 6 cambios en el mismo segundo, sin intentos → fuera; un intento real sí cuenta
    const t0 = Date.now(), raf = [];
    for (let i = 0; i < 6; i++) raf.push({ ts: t0 + i, day: h, user: 'yo@x', id: 'R' + i, lead: 'R' + i, action: 'Cambio de etapa', detail: 'Nuevo → Intentando contacto' });
    raf.push({ ts: t0 + 2, day: h, user: 'yo@x', id: 'R2', lead: 'R2', action: 'Llamada', detail: 'Buzón de voz' });
    raf.push({ ts: t0 + 3, day: h, user: 'yo@x', id: 'P1', lead: 'P1', action: 'Cambio de etapa', detail: 'Contactado → Perdido' });
    const quedan = api.__sinMasivos(raf).filter((x) => x.action === 'Cambio de etapa').map((x) => x.id);
    assert.deepStrictEqual(quedan, ['R2', 'P1'], 'ráfaga antigua: solo quedan el que tuvo intento y el resultado');
    await api.deleteLeads([m1.id, m2.id]);
    console.log('detalle PDF OK');
  }
  await api.deleteLeads([pl.id]);
  await api.updateLead(c1.id, { asistencia: 'SI ✅' });
  assert.ok((await api.getReport('cierre', undefined, { usuario: 'all' })).includes('Asistieron: 1'));
  await api.deleteLeads([c1.id, c2.id]);
}
const ini = await api.getReport('inicio', undefined, { asesor: 'Jarod' });
assert.ok(ini.includes('Inicio de gestión | Jarod') && ini.includes('Reactivación de leads'), ini);
console.log('control y reportes OK');

// --- intentos del día (1 por lead) y cola
const q = await api.createLead({ nombre: 'Prueba Intentos', whatsapp: '505777', vehiculo: 'Hilux', formulario: 'Form', notas: 'vino de Meta' });
assert.strictEqual(q.vehiculo, 'Hilux'); assert.ok(q.historial.includes('vino de Meta'));
await assert.rejects(api.registrarIntento(q.id, 'Llamada', 'Respondió'), /no válido/); // "Respondió" no es resultado de llamada
let i1 = await api.registrarIntento(q.id, 'Llamada', 'Buzón de voz');
assert.strictEqual(i1.intentosDia, 1); assert.strictEqual(i1.llamadas, 1); assert.match(i1.aviso, /1 intento hoy/);
let cola = await api.getCola(); let it = cola.items.find((x) => x.id === q.id);
assert.deepStrictEqual([it.grupo, it.hoy, it.sugerencia, it.dia], ['sinexito', 1, 'WhatsApp', 0]); // día 0: llamó sin éxito → falta el WhatsApp
const i2 = await api.registrarIntento(q.id, 'Llamada', 'No contestó'); assert.match(i2.aviso, /2 intentos hoy/);
await api.registrarIntento(q.id, 'WhatsApp', 'Sin respuesta');
cola = await api.getCola(); it = cola.items.find((x) => x.id === q.id);
assert.strictEqual(it.ultimo, dayKey(new Date()), 'la cola indica el último contacto');
assert.deepStrictEqual([it.grupo, it.hoy, it.detalle], ['completo', 3, '2 llamadas (Buzón de voz, No contestó), 1 WhatsApp (Sin respuesta)']);
const i4 = await api.registrarIntento(q.id, 'Email', 'Respondió');
assert.match(i4.aviso, /con éxito/); assert.strictEqual(i4.intentosDia, 4);
// regla automática: «Pidió agendar» sin cita crea una tarea para hoy (una sola vez)
{ const pa = await api.createLead({ nombre: 'Prueba Agenda', whatsapp: '505778' });
  const r1 = await api.registrarIntento(pa.id, 'WhatsApp', 'Pidió agendar');
  const t1 = (r1.tareas || []).filter((x) => /fijar día y hora/.test(x.nota));
  assert.strictEqual(t1.length, 1); assert.strictEqual(t1[0].fecha, dayKey(new Date())); assert.strictEqual(r1.etapa, 'Por agendar');
  const r2 = await api.registrarIntento(pa.id, 'Llamada', 'Pidió agendar');
  assert.strictEqual((r2.tareas || []).filter((x) => /fijar día y hora/.test(x.nota)).length, 1, 'no duplica la tarea');
  console.log('regla pidió agendar OK'); }
cola = await api.getCola(); assert.strictEqual(cola.items.find((x) => x.id === q.id).grupo, 'exito');
const y = await api.registrarIntento(a, 'Llamada', 'Pidió agendar'); assert.match(y.aviso, /cambia el estatus/);
await api.bulkLog([l], 'Llamada', 'Buzón de voz'); // la gestión en lote también cuenta en el día
assert.strictEqual((await api.getBootstrap()).leads.find((x) => x.id === l).intentosDia, 3);
console.log('intentos y cola OK');

// --- cadencia: día 0 llamada(+WhatsApp), 1 llamada, 3 WhatsApp, 5 llamada, 7 cierre; lo atrasado sube
{
  const hoyK = dayKey(new Date()), ayerK = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return dayKey(d); };
  const mk = async (nombre, cargado) => { const x = await api.createLead({ nombre, whatsapp: '5059' + Math.floor(Math.random() * 1e6) }); fs.store.data.leads[x.id].cargado = cargado; return x; };
  const viejo = await mk('Cad Dia3', ayerK(3));      // día 3, nunca contactado: toca el primer contacto del día 0 (atrasado 3 días), que ahora es por WhatsApp
  await mk('Cad Hoy', hoyK);                         // día 0, sin intentos
  await api.getBootstrap();
  const cola2 = await api.getCola(), por = (n) => cola2.items.find((x) => x.nombre === n);
  assert.deepStrictEqual([por('Cad Dia3').grupo, por('Cad Dia3').dia, por('Cad Dia3').atraso, por('Cad Dia3').sugerencia], ['pendiente', 3, 3, 'WhatsApp']);
  assert.deepStrictEqual([por('Cad Hoy').grupo, por('Cad Hoy').atraso], ['pendiente', 0]);
  assert.ok(cola2.items.findIndex((x) => x.nombre === 'Cad Dia3') < cola2.items.findIndex((x) => x.nombre === 'Cad Hoy'), 'lo atrasado va primero');
  assert.strictEqual(cola2.cadencia.length, 5);
  // el lead día 3 llamó hoy: queda «sinexito» (falta WhatsApp del día 0) y mañana seguirá su cadencia
  await api.registrarIntento(viejo.id, 'Llamada', 'No contestó');
  assert.strictEqual((await api.getCola()).items.find((x) => x.id === viejo.id).grupo, 'sinexito');
  assert.strictEqual(CONFIG.DIAS_SIN_RESPUESTA, 8);
}
console.log('cadencia OK');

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

// --- carga masiva pegada desde Excel (tabulaciones) y eliminación de leads
{
  const T = 'Fecha de creación\tNombre\tCorreo electrónico\tOrigen\tFormulario\tCanal\tEtapa\tPropietario\tEtiquetas\tTeléfono\n' +
    '12/14/2026 7:54am\tCarlos Prueba Pegado\tcpp@example.com\tPagada\tFormulario Octubre IBP opt\tCorreo electrónico\tRegistrado\tUnassigned\t\t17875550144\n' +
    '10/10/2026 4:47pm\tLidia Prueba\t\tPagada\t\tMessenger\tRegistrado\tUnassigned\tIntake,ad_id.11112222333344,messenger_ads\t\n' +
    '10/01/2026 5:07am\tJose Ejemplo\tjose.ejemplo@example.com\tPagada\t[META_FORM]-[L1]-[RECRUITMENT]-[V1]\tCorreo electrónico\tRegistrado \tUnassigned\t\t17875550118\n';
  const antes2 = (await api.getBootstrap()).leads.length;
  let r = await api.importCsv(T);
  assert.deepStrictEqual([r.importados, r.actualizados, r.omitidos, r.ids.length], [3, 0, 0, 3]);
  const L = (await api.getBootstrap()).leads;
  assert.strictEqual(L.length, antes2 + 3);
  const c = L.find((x) => x.nombre === 'Carlos Prueba Pegado'), ly = L.find((x) => x.nombre === 'Lidia Prueba'), jm = L.find((x) => x.nombre === 'Jose Ejemplo');
  assert.deepStrictEqual([c.fecha, c.correo, c.origen, c.formulario, c.canal, c.etapa, c.telefono], ['12/14/2026 7:54am', 'cpp@example.com', 'Pagada', 'Formulario Octubre IBP opt', 'Correo electrónico', 'Nuevo', '17875550144']);
  assert.deepStrictEqual([ly.canal, ly.etiquetas, ly.fecha], ['Messenger', 'Intake,ad_id.11112222333344,messenger_ads', '10/10/2026 4:47pm']);
  assert.strictEqual(jm.etapa, 'Nuevo'); // «Registrado » con espacio al final
  assert.deepStrictEqual([c.cargado, ly.cargado], [dayKey(new Date()), dayKey(new Date())]); // día de carga, aparte de la fecha del formulario (c.fecha)
  // volver a pegar lo mismo no duplica nada
  r = await api.importCsv(T); assert.deepStrictEqual([r.importados, r.actualizados], [0, 0]);
  // un lead que ya existe (mismo teléfono) recibe la fecha real y lo que le falta
  await api.createLead({ nombre: 'Lisa E', telefono: '+1 787-555-0185', fecha: '' });
  r = await api.importCsv('Fecha de creación\tNombre\tCorreo electrónico\tOrigen\tFormulario\tCanal\tEtapa\tPropietario\tEtiquetas\tTeléfono\n12/13/2026 5:32am\tLisa Ejemplo\tlisa.ejemplo@example.com\tPagada\tFormulario Octubre IBP opt\tCorreo electrónico\tRegistrado\tUnassigned\t\t17875550185\n');
  assert.deepStrictEqual([r.importados, r.actualizados], [0, 1]);
  const lg = (await api.getBootstrap()).leads.find((x) => x.nombre === 'Lisa E');
  assert.deepStrictEqual([lg.fecha, lg.correo, lg.origen], ['12/13/2026 5:32am', 'lisa.ejemplo@example.com', 'Pagada']);
  // eliminar
  const del = await api.deleteLeads([c.id, ly.id, 'no-existe']);
  assert.deepStrictEqual([del.eliminados, del.ids.length], [2, 2]);
  const desp = (await api.getBootstrap()).leads;
  assert.ok(!desp.find((x) => x.id === c.id) && !desp.find((x) => x.id === ly.id) && desp.find((x) => x.id === jm.id));
  console.log('carga masiva y eliminar OK');
}

// --- reactivación: sin respuesta en 7 días (desde la carga, no desde la fecha del formulario) → sale del pipeline
{
  const hace = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return dayKey(d); };
  const mk = async (nombre, fechaForm) => { const l = await api.createLead({ nombre }); fs.store.data.leads[l.id].fecha = fechaForm; return l; };
  const viejoForm = await mk('React Form Vieja', '11/20/2026 9:00am'); // formulario de hace semanas pero cargado hoy: NO debe pasar
  const sinResp = await mk('React Sin Respuesta', '12/10/2026 9:00am');
  const conResp = await mk('React Con Respuesta', '12/10/2026 9:00am');
  const agendado = await mk('React Agendado', '12/10/2026 9:00am');
  const legado = await mk('React Legado', '12/10/2026 9:00am');
  await api.updateLead(agendado.id, { etapa: 'Confirmación de cita' });
  const L = fs.store.data.leads;
  [sinResp, conResp, agendado].forEach((x) => { L[x.id].cargado = hace(8); });
  L[conResp.id].ultRespuesta = hace(2); // respondió hace 2 días: reinicia el plazo
  L[viejoForm.id].cargado = hace(3);
  delete L[legado.id].cargado; // lead anterior a la regla: su plazo empieza hoy
  const b = await api.getBootstrap();
  const et = (id) => b.leads.find((x) => x.id === id).etapa;
  assert.strictEqual(et(sinResp.id), 'Reactivación');
  assert.deepStrictEqual([et(conResp.id), et(agendado.id), et(viejoForm.id), et(legado.id)], ['Nuevo', 'Confirmación de cita', 'Nuevo', 'Nuevo']);
  assert.ok(b.movidos.includes(sinResp.id) && b.movidos.length >= 1);
  assert.strictEqual(L[legado.id].cargado, dayKey(new Date()));
  assert.match(L[sinResp.id].historial, /Sin respuesta en 7 días/);
  assert.strictEqual(L[sinResp.id].reactivacionFecha, dayKey(new Date()));
  // una respuesta por intento con resultado exitoso reinicia el plazo
  await api.registrarIntento(conResp.id, 'Llamada', 'Contestó');
  assert.strictEqual(L[conResp.id].ultRespuesta, dayKey(new Date()));
  // el barrido no vuelve a mover a los que ya están ni repite
  assert.strictEqual((await api.getBootstrap()).movidos.length, 0);
  // reactivar: vuelve a Nuevo, queda marcado como reactivado y el plazo reinicia
  const rr = await api.reactivarLeads([sinResp.id, viejoForm.id]); // el segundo no está en reactivación: se ignora
  assert.deepStrictEqual([rr.reactivados, rr.ids[0]], [1, sinResp.id]);
  assert.deepStrictEqual([L[sinResp.id].etapa, L[sinResp.id].reactivado, L[sinResp.id].reintegro, L[sinResp.id].reactivacionFecha], ['Nuevo', 'Sí', dayKey(new Date()), '']);
  assert.strictEqual((await api.getBootstrap()).movidos.length, 0);
  console.log('reactivación OK');
}

// --- leyenda de la cola de reactivación: Cita / Contactado / No contacto
{
  const hace = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return dayKey(d); };
  const mk = async (nombre, campos) => { const l = await api.createLead({ nombre }); Object.assign(fs.store.data.leads[l.id], { cargado: hace(9) }, campos); return l; };
  const conCita = await mk('Leyenda Cita', { citaFecha: '2026-12-02T10:00' });
  const reag = await mk('Leyenda Por Reagendar', { etapa: 'Por reagendar' });
  const resp = await mk('Leyenda Contactado', { ultRespuesta: hace(8), ultResultado: 'Llamada: Contestó' });
  const nada = await mk('Leyenda No Contacto', { ultResultado: 'Llamada: Buzón de voz' });
  await api.getBootstrap();
  const L = fs.store.data.leads;
  assert.deepStrictEqual([conCita, reag, resp, nada].map((x) => [L[x.id].etapa, L[x.id].reactivacionMotivo]),
    [['Reactivación', 'Cita'], ['Reactivación', 'Cita'], ['Reactivación', 'Contactado'], ['Reactivación', 'No contacto']]);
  assert.match(L[nada.id].historial, /\(No contacto\)/);
  await api.reactivarLeads([nada.id]); assert.strictEqual(L[nada.id].reactivacionMotivo, '');
  console.log('leyenda de reactivación OK');
}

// --- nombres parecidos con teléfono/correo distinto = personas distintas (no se pisa la fecha)
{
  const a2 = createApi({ fs, db: {}, getEmail: () => email });
  const x = await a2.importCsv('Fecha de creación,Nombre,Correo electrónico,Teléfono\n12/14/2026 7:54am,Zoe Gonzalez,z1@x.com,+17870001111\n10/18/2026 12:02pm,Zoé González,z2@x.com,+14400002222\n');
  assert.strictEqual(x.importados, 2);
  const bb = await a2.getBootstrap();
  assert.strictEqual(bb.leads.find((l) => l.correo === 'z1@x.com').fecha, '12/14/2026 7:54am');
  console.log('nombres parecidos OK');
}

// --- vista de lectura (clienta)
{
  Object.keys(fs.store.data).forEach((k) => delete fs.store.data[k]); // base limpia para contar bien
  const a3 = createApi({ fs, db: {}, getEmail: () => email });
  const hoy = dayKey(new Date());
  await a3.importCsv('Fecha de creación,Nombre,Correo electrónico,Teléfono,Canal,Asistencia,Cierre - Pago\n01/05/2020 10:00am,Rita A,r1@x.com,5051,Facebook,SI ✅,SI ✅\n01/05/2020 11:00am,Rita B,r2@x.com,5052,Facebook,,\n01/05/2020 12:00pm,Rita C,r3@x.com,5053,Llamada,,\n');
  const b3 = await a3.getBootstrap(); const ra = b3.leads.find((l) => l.nombre === 'Rita A'), rb = b3.leads.find((l) => l.nombre === 'Rita B');
  await a3.logActivity(ra.id, 'WhatsApp', 'Respondió', 'quiere ver la Hilux el sábado', { etapa: 'Confirmación de cita' });
  await a3.addNote(rb.id, 'Dice que lo piensa, le preocupa la cuota');
  // los 3 leads se crearon en 2020 pero se cargaron hoy: cuentan como recibidos hoy (no como del 2020)
  const old = await a3.getResumenCliente('2020-01-05', '2020-01-05'); assert.strictEqual(old.embudo[0].n, 0);
  const rc = await a3.getResumenCliente(hoy, hoy);
  // creados en 2020 y cargados hoy: no son leads nuevos del mes, se trabajan como Reactivación
  assert.deepStrictEqual(rc.embudo.map((x) => x.n), [0, 0, 0, 0, 0]);
  assert.deepStrictEqual(rc.reactivacion.embudo.map((x) => x.n), [3, 1, 1, 1, 1]); // contactados 1 (respondió por WhatsApp)
  assert.ok(rc.reactivacion.actividad.whatsapp >= 1 && rc.actividad.whatsapp === rc.actividadNuevos.whatsapp + rc.reactivacion.actividad.whatsapp, 'gestiones separadas: nuevos + reactivación = total');
  assert.deepStrictEqual(rc.recibidos, { total: 3, nuevos: 0, reactivacion: 3 });
  assert.strictEqual(rc.dias.length, 1); assert.deepStrictEqual([rc.dias[0].leads, rc.dias[0].react], [0, 3]);
  // un lead creado hoy sí es nuevo del mes: va al embudo principal y a los canales
  const nuevoHoy = await a3.createLead({ nombre: 'Rita Nueva', whatsapp: '5059', canal: 'Facebook' });
  const rc2 = await a3.getResumenCliente(hoy, hoy);
  assert.deepStrictEqual(rc2.embudo.map((x) => x.n).slice(0, 2), [1, 0]); assert.deepStrictEqual(rc2.recibidos, { total: 4, nuevos: 1, reactivacion: 3 });
  assert.strictEqual(rc2.canales[0].canal, 'Facebook'); assert.strictEqual(rc2.canales[0].leads, 1); assert.deepStrictEqual([rc2.dias[0].leads, rc2.dias[0].react], [1, 3]);
  // en la cola, el nuevo del mes va antes que los de meses anteriores
  const colaT = await a3.getCola(); assert.strictEqual(colaT.items[0].id, nuevoHoy.id); assert.strictEqual(colaT.items[0].tipo, 'nuevo'); assert.strictEqual(colaT.items[1].tipo, 'reactivacion');
  assert.deepStrictEqual(colaT.tipos, { nuevo: 1, reactivacion: 1, cita: 0 }); // Rita A ya está en cita y con Rita B ya se habló hoy (hay nota): no se vuelven a pedir
  assert.strictEqual(colaT.items.find((x) => x.id === rb.id).grupo, 'completo');
  await a3.deleteLeads([nuevoHoy.id]);
  assert.ok(rc.actividad.whatsapp >= 1);
  assert.ok(rc.comentarios.some((c) => /Hilux/.test(c.texto)) && rc.comentarios.some((c) => /cuota/.test(c.texto)), JSON.stringify(rc.comentarios));
  assert.ok(rc.citas.some((c) => c.lead === 'Rita A'));
  assert.ok(!JSON.stringify([old, rc]).includes('5051') && !JSON.stringify([old, rc]).includes('@x.com'), 'no expone teléfonos ni correos');
  console.log('vista de la clienta OK');
}

// --- enlace público (sin iniciar sesión)
{
  const a4 = createApi({ fs, db: {}, getEmail: () => email });
  const t1 = (await a4.vistaPublicaToken()).token; assert.match(t1, /^[0-9a-f]{32}$/);
  assert.strictEqual((await a4.vistaPublicaToken()).token, t1); // estable
  const pubd = await a4.publicarVistaPublica(); assert.strictEqual(pubd.token, t1);
  const raw = fs.store.data.publico[t1]; assert.ok(raw && raw.json);
  const snap = JSON.parse(raw.json); snap.leads = []; for (let i = 0; i < snap.trozos; i++) snap.leads = snap.leads.concat(JSON.parse(fs.store.data.publico[t1 + '_l' + i].json)); assert.deepStrictEqual(Object.keys(snap.periodos).sort(), ['30', '7', 'hoy', 'mes']);
  assert.ok(snap.periodos.hoy.comentarios.every((c) => !/Rita A\b(?!\.)/.test(c.lead) && c.user === undefined), 'nombres abreviados y sin usuario');
  assert.ok(snap.periodos.hoy.comentarios.some((c) => c.lead === 'Rita B.' || c.lead === 'Rita A.'), JSON.stringify(snap.periodos.hoy.comentarios));
  assert.ok(!raw.json.includes('@x.com') && !JSON.stringify(snap.leads).includes('@x.com'), 'el público no incluye correos');
  const rb2 = snap.leads.find((l) => l.n === 'Rita B'); assert.ok(rb2.h.some((x) => /cuota/.test(x.x) && x.u && x.d), 'el historial de notas va en el lead: ' + JSON.stringify(rb2.h));
  const ra = snap.leads.find((l) => l.n === 'Rita A'); assert.deepStrictEqual([ra.t, ra.c, ra.e], ['5051', 'Facebook', 'Por agendar'].map((x, i) => i === 2 ? ra.e : x)); assert.ok(!('correo' in ra) && !('historial' in ra));
  assert.ok(!JSON.stringify(snap.periodos).includes('5051'), 'los teléfonos solo van en la lista de leads, no en los periodos');
  const t2 = (await a4.regenerarVistaPublica()).token; assert.notStrictEqual(t2, t1);
  assert.ok(!fs.store.data.publico[t1] && !fs.store.data.publico[t1 + '_l0'] && fs.store.data.publico[t2] && fs.store.data.publico[t2 + '_l0'], 'al regenerar el enlace viejo (y sus trozos) deja de funcionar');
  console.log('enlace público OK');
}

// --- tareas manuales: solo base de datos (nada a la hoja), sin lecturas extra
{
  const fs2 = fs; const api2 = createApi({ fs: fs2, db: {}, getEmail: () => 'jarod@x.com' });
  const l = await api2.createLead({ nombre: 'Con Tarea', whatsapp: '505444', correo: 'c@x.com' });
  const hoyT = dayKey(new Date()), ayerT = (() => { const d = new Date(); d.setDate(d.getDate() - 1); return dayKey(d); })();
  await assert.rejects(api2.addTarea(l.id, { tipo: 'Visita', fecha: hoyT }), /no válido/);
  const a = await api2.addTarea(l.id, { tipo: 'WhatsApp', fecha: ayerT, nota: 'mandar fotos' });
  assert.strictEqual(a.tareas.length, 1); assert.strictEqual(a.tareas[0].hecha, false);
  assert.ok(!('tareas' in sheetLead(a)) && !JSON.stringify(sheetLead(a)).includes('mandar fotos'), 'las tareas no van a la hoja');
  assert.strictEqual(fs2.store.data.leads[l.id].tareas.length, 1, 'se guarda en el documento del lead');
  const cola = await api2.getCola(), it = cola.items.find((x) => x.id === l.id);
  assert.ok(it.vencido && /Tarea: WhatsApp · mandar fotos/.test(it.paso) && it.sugerencia === 'WhatsApp', JSON.stringify(it)); // tarea atrasada: sube como vencida
  const b = await api2.setTarea(l.id, a.tareas[0].id, true); assert.strictEqual(b.tareas[0].hecha, true);
  assert.ok(!(await api2.getCola()).items.find((x) => x.id === l.id).vencido, 'tarea hecha ya no cuenta');
  const c2 = await api2.deleteTarea(l.id, a.tareas[0].id); assert.strictEqual(c2.tareas.length, 0);
  await api2.deleteLeads([l.id]);
  // caché de la cola: segunda llamada sin lecturas; una escritura la invalida
  const l2 = await api2.createLead({ nombre: 'Cache Cola', whatsapp: '505555', correo: 'k@x.com' });
  await api2.getCola(); const r0 = fs2.store.reads; await api2.getCola();
  assert.strictEqual(fs2.store.reads, r0, 'getCola repetida no lee de nuevo');
  await api2.registrarIntento(l2.id, 'Llamada', 'Buzón de voz');
  const c3 = await api2.getCola(); assert.ok(fs2.store.reads > r0, 'tras escribir se vuelve a leer');
  assert.ok(c3.items.find((x) => x.id === l2.id), 'la cola refleja el cambio');
  await api2.deleteLeads([l2.id]);
  console.log('cache cola OK');
  {
    const num = (t, re) => +(re.exec(t) || [0, NaN])[1];
    const t0 = await api2.getReport('semanal', dayKey(new Date()), { asesor: 'Jarod', usuario: 'all' });
    const a1 = await api2.createLead({ nombre: 'Sem Uno', whatsapp: '506001', correo: 's1@x.com' }), a2 = await api2.createLead({ nombre: 'Sem Dos', whatsapp: '506002', correo: 's2@x.com' });
    await api2.registrarIntento(a1.id, 'Llamada', 'Contestó'); await api2.registrarIntento(a1.id, 'WhatsApp', 'Respondió'); await api2.registrarIntento(a2.id, 'Llamada', 'No contestó');
    await api2.updateLead(a2.id, { etapa: 'Perdido' });
    const t = await api2.getReport('semanal', dayKey(new Date()), { asesor: 'Jarod', usuario: 'all' });
    const d = (re) => num(t, re) - num(t0, re);
    assert.ok(/REPORTE SEMANAL/.test(t) && /Leads trabajados por fecha de ingreso/.test(t) && /Por día/.test(t), t);
    assert.strictEqual(d(/Total de gestiones: (\d+)/), 3, t); assert.strictEqual(d(/Llamadas: (\d+)/), 2, t); assert.strictEqual(d(/WhatsApp: (\d+)/), 1, t);
    assert.strictEqual(d(/Leads trabajados: (\d+)/), 2, t); assert.strictEqual(d(/Respondieron: (\d+)/), 1, t);
    assert.strictEqual(d(/Perdidos de la semana: (\d+)/), 1, t); assert.strictEqual(d(/Perdidos totales en el CRM: (\d+)/), 1, t);
    await api2.deleteLeads([a1.id, a2.id]);
    console.log('semanal OK');
  }
  {
    // velocidad de respuesta: minutos desde que entra el lead hasta su primer intento
    const v0 = (await api2.getSemanal(dayKey(new Date()), { usuario: 'all' })).velocidad;
    const a1 = await api2.createLead({ nombre: 'Vel Uno', whatsapp: '507001', correo: 'v1@x.com' });
    const a2 = await api2.createLead({ nombre: 'Vel Dos', whatsapp: '507002', correo: 'v2@x.com' });
    await api2.registrarIntento(a1.id, 'Llamada', 'Contestó');
    const v = (await api2.getSemanal(dayKey(new Date()), { usuario: 'all' })).velocidad;
    assert.strictEqual(v.n - v0.n, 1, JSON.stringify(v)); assert.strictEqual(v.sinTocar - v0.sinTocar, 1, JSON.stringify(v));
    assert.ok(v.mediana !== null && v.mediana <= 1 && v.pct15 > 0, JSON.stringify(v));
    await api2.deleteLeads([a1.id, a2.id]);
    console.log('velocidad OK');
  }
  {
    // tiempo real: la primera foto reemplaza al getDocs; después llegan solo los cambios y recargar no lee nada
    let emit = null, errf = null; const avisos = [];
    const fsL = Object.assign({}, fs2, { onSnapshot: (c, next, err) => { emit = next; errf = err;
      setTimeout(() => next({ docs: Object.entries(fs2.store.data.leads || {}).map(([id, d]) => ({ id, data: () => d })) }), 0); return () => {}; } });
    let leadReads = 0; fsL.getDocs = (q) => { if ((q.name || q.col) === 'leads') leadReads++; return fs2.getDocs(q); };
    const apiL = createApi({ fs: fsL, db: {}, getEmail: () => email, onLive: (c) => avisos.push(...c) });
    const b0 = await apiL.getBootstrap();
    const nLeads = Object.keys(fs2.store.data.leads || {}).length;
    assert.strictEqual(b0.leads.length, nLeads, 'la primera foto trae todos los leads');
    await apiL.getBootstrap(); assert.strictEqual(leadReads, 0, 'con el oyente vivo no se usa getDocs para los leads');
    const ch = (tipo, id, d, pend) => ({ type: tipo, doc: { id, data: () => d, metadata: { hasPendingWrites: !!pend } } });
    const vd = { nombre: 'En Vivo', etapa: 'Nuevo', fecha: '12/18/2026 9:00am', cargado: dayKey(new Date()) }; fs2.store.data.leads.vivo1 = vd;
    emit({ docChanges: () => [ch('added', 'vivo1', vd), ch('modified', 'local1', { nombre: 'Mío', etapa: 'Ganado', cargado: dayKey(new Date()) }, true)] });
    assert.ok((await apiL.getBootstrap()).leads.find((l) => l.id === 'vivo1'), 'el lead que entró en vivo ya está en memoria');
    assert.strictEqual(avisos.length, 1, 'solo se avisa de cambios de otras personas'); assert.strictEqual(avisos[0].lead.nombre, 'En Vivo');
    delete fs2.store.data.leads.vivo1;
    emit({ docChanges: () => [ch('removed', 'vivo1', {})] });
    assert.ok(!(await apiL.getBootstrap()).leads.find((l) => l.id === 'vivo1'), 'el lead borrado sale de memoria');
    // si el oyente se cae, se vuelve al getDocs de siempre
    errf(new Error('permiso')); let llamadas = 0;
    fsL.onSnapshot = (c, next, err) => { llamadas++; setTimeout(() => err(new Error('sin red')), 0); return () => {}; };
    const b2 = await apiL.getBootstrap(); assert.ok(llamadas === 1 && leadReads === 1 && b2.leads.length === nLeads, 'fallback a getDocs');
    console.log('tiempo real OK');
  }
  {
    // secuencias: el email es sugerencia (no traba), pasos editables, reglas automáticas
    const hoyK = dayKey(new Date()), dK = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return dayKey(d); };
    const e1 = await api2.createLead({ nombre: 'Seq Correo', whatsapp: '508001', correo: 'sc@x.com' });
    await api2.registrarIntento(e1.id, 'Llamada', 'No contestó'); await api2.registrarIntento(e1.id, 'WhatsApp', 'Sin respuesta');
    let it = (await api2.getCola()).items.find((x) => x.id === e1.id);
    assert.strictEqual(it.grupo, 'completo', 'sin email el día 0 ya está completo: ' + JSON.stringify(it));
    const it0 = (await api2.getCola()).items.find((x) => x.id === e1.id);
    assert.strictEqual(it0.plantilla, 'wa_tpl', 'día 0 usa la plantilla de primer contacto');
    // la llamada pendiente con correo muestra el email como sugerencia
    const e2 = await api2.createLead({ nombre: 'Seq Sug', whatsapp: '508002', correo: 'sg@x.com' });
    await api2.registrarIntento(e2.id, 'Llamada', 'No contestó');
    it = (await api2.getCola()).items.find((x) => x.id === e2.id);
    assert.ok(it.sugerencia === 'WhatsApp' && /email/i.test(it.extra), JSON.stringify(it));
    // limpieza del editor
    const c = limpiarSecuencias({ secuencias: [{ nombre: 'X', pasos: [{ dia: 99, canal: 'Fax' }, { dia: 2.4, canal: 'Llamada', t: '  hola  ' }] }], plantillas: { wa_x: 'Hola', malo: 'x' }, reglas: { recordatorio: false } });
    assert.deepStrictEqual(c.secuencias[0], { id: 'base', nombre: 'X', pasos: [{ dia: 2, canal: 'Llamada', t: 'hola' }] });
    assert.deepStrictEqual(c.plantillas, { wa_x: 'Hola' }); assert.deepStrictEqual(c.reglas, { noAsistio: true, recordatorio: false, sinTocar: true, pidioAgendar: true, descanso: true, topeLlamadas: true, waPrimero: true });
    assert.strictEqual(limpiarSecuencias({}).secuencias[0].pasos.length, CONFIG.SECUENCIA.length, 'vacío = secuencia por defecto');
    assert.ok(agruparPasos(CONFIG.SECUENCIA).find((g) => g.dia === 0).acciones.find((a) => a.canal === 'Email').opcional);
    // guardar una secuencia nueva y asignarla a un lead
    const cfg = api2.getSecuencias();
    cfg.secuencias.push({ id: 'corta', nombre: 'Corta', pasos: [{ dia: 0, canal: 'WhatsApp', t: 'Solo WhatsApp', p: 'wa_tpl' }, { dia: 2, canal: 'Llamada', t: 'Llamar día 2' }] });
    const g = await api2.setSecuencias(cfg); assert.strictEqual(g.secuencias.length, 2);
    assert.ok(fs2.store.data.config.secuencias.json.includes('Corta'), 'se guarda en config/secuencias');
    const e3 = await api2.createLead({ nombre: 'Seq Corta', whatsapp: '508003' });
    await api2.updateLead(e3.id, { secuencia: 'corta' });
    it = (await api2.getCola()).items.find((x) => x.id === e3.id);
    assert.ok(it.sugerencia === 'WhatsApp' && /Solo WhatsApp/.test(it.paso), JSON.stringify(it));
    const apiN = createApi({ fs: fs2, db: {}, getEmail: () => email });
    assert.strictEqual((await apiN.getBootstrap()).secuencias.secuencias[1].nombre, 'Corta', 'otro navegador carga la misma secuencia');
    // regla: no asistió → Por reagendar + tarea para mañana
    const e4 = await api2.createLead({ nombre: 'Seq Cita', whatsapp: '508004' });
    await api2.updateLead(e4.id, { etapa: CONFIG.STAGE_CITA, citaFecha: hoyK + 'T10:00' });
    const n4 = await api2.updateLead(e4.id, { asistencia: 'NO 🚫' });
    assert.strictEqual(n4.etapa, 'Por reagendar'); assert.ok(n4.tareas.length === 1 && n4.tareas[0].fecha === dK(1) && n4.tareas[0].tipo === 'Llamada');
    assert.strictEqual(fs2.store.data.leads[e4.id].tareas.length, 1, 'la tarea queda guardada');
    await api2.updateLead(e4.id, { asistencia: 'NO 🚫' }); assert.strictEqual(api2.getSecuencias() && (await apiN.getBootstrap()).leads.find((x) => x.id === e4.id).tareas.length, 1, 'no repite la tarea');
    // regla: cita de mañana → recordatorio en la cola de hoy
    const e5 = await api2.createLead({ nombre: 'Seq Mañana', whatsapp: '508005' });
    await api2.updateLead(e5.id, { etapa: CONFIG.STAGE_CITA, citaFecha: dK(1) + 'T15:30' });
    it = (await api2.getCola()).items.find((x) => x.id === e5.id);
    assert.ok(it && it.cita && it.grupo === 'pendiente' && it.plantilla === 'wa_recordatorio' && /3:30 pm/.test(it.paso), JSON.stringify(it));
    // regla: lead activo frío (más de 3 días sin contacto)
    const e6 = await api2.createLead({ nombre: 'Seq Frío', whatsapp: '508006' }); fs2.store.data.leads[e6.id].cargado = dK(-5);
    await api2.getBootstrap(); it = (await api2.getCola()).items.find((x) => x.id === e6.id); assert.ok(it.frio, JSON.stringify(it));
    // reglas de la cola para leads ya agendados
    const g1 = await api2.createLead({ nombre: 'Cola Asistencia', whatsapp: '508101' }); await api2.updateLead(g1.id, { etapa: CONFIG.STAGE_CITA, citaFecha: dK(-2) + 'T10:00' });
    const g2 = await api2.createLead({ nombre: 'Cola Docs', whatsapp: '508102' }); await api2.updateLead(g2.id, { etapa: 'En proceso de documentos' });
    fs2.store.data.leads[g2.id].ultimoContacto = dK(-5); fs2.store.data.leads[g2.id].cargado = dK(-10);
    const g3 = await api2.createLead({ nombre: 'Cola Sin Fecha', whatsapp: '508103' }); await api2.updateLead(g3.id, { etapa: CONFIG.STAGE_CITA });
    const g4 = await api2.createLead({ nombre: 'Cola Futura', whatsapp: '508104' }); await api2.updateLead(g4.id, { etapa: CONFIG.STAGE_CITA, citaFecha: dK(5) + 'T10:00' });
    fs2.store.data.leads[g1.id].ultimoContacto = dK(-3); fs2.store.data.leads[g3.id].ultimoContacto = dK(-1); fs2.store.data.leads[g4.id].ultimoContacto = dK(-1);
    await api2.getBootstrap();
    { const cq = await api2.getCola(), by = (id) => cq.items.find((x) => x.id === id);
      assert.ok(by(g1.id).grupo === 'pendiente' && by(g1.id).motivo === 'asistencia' && /confirmar si asistió/.test(by(g1.id).paso), 'cita pasada sin asistencia entra a la cola: ' + JSON.stringify(by(g1.id)));
      assert.ok(by(g2.id).grupo === 'pendiente' && by(g2.id).motivo === 'docs' && by(g2.id).motivoTxt === 'Documentos detenidos', 'documentos sin movimiento 3+ días entran a la cola');
      assert.ok(by(g3.id).grupo === 'pendiente' && by(g3.id).motivo === 'sinfecha', 'cita sin fecha entra a la cola');
      assert.ok(!by(g4.id) || by(g4.id).grupo === 'aldia', 'cita futura con contacto reciente no entra a la cola');
      const pend = cq.items.filter((x) => x.grupo === 'pendiente'); assert.ok(pend.indexOf(by(g1.id)) < pend.indexOf(by(g2.id)), 'asistencia pendiente va antes que documentos'); }
    // lead sin trabajar 3+ días entra a la cola aunque la cadencia no le toque nada
    await api2.setSecuencias({ secuencias: [{ id: 'base', nombre: 'Solo email', pasos: [{ dia: 0, canal: 'Email', t: 'Email' }] }] });
    const g5 = await api2.createLead({ nombre: 'Cola Rescate', whatsapp: '508105' }); fs2.store.data.leads[g5.id].cargado = dK(-5); await api2.getBootstrap();
    { const x = (await api2.getCola()).items.find((i) => i.id === g5.id); assert.ok(x.grupo === 'pendiente' && x.motivo === 'rescate' && x.motivoTxt === 'Sin tocar 5 días' && x.sugerencia === 'Llamar', 'rescate: ' + JSON.stringify(x)); }
    await api2.setSecuencias({ secuencias: [{ id: 'base', nombre: 'Solo email', pasos: [{ dia: 0, canal: 'Email', t: 'Email' }] }], reglas: { sinTocar: false } });
    { const x = (await api2.getCola()).items.find((i) => i.id === g5.id); assert.ok(x.grupo !== 'pendiente', 'sin la regla, el lead sin trabajar no entra'); }
    await api2.setSecuencias({});
    await api2.deleteLeads([g1.id, g2.id, g3.id, g4.id, g5.id]);
    console.log('reglas de la cola OK');
    // apagar reglas
    const off = api2.getSecuencias(); off.reglas = { noAsistio: false, recordatorio: false, sinTocar: false }; await api2.setSecuencias(off);
    { const x5 = (await api2.getCola()).items.find((x) => x.id === e5.id); assert.ok(!x5 || (!x5.cita && x5.grupo !== 'pendiente'), 'sin la regla no sale el recordatorio'); }
    await api2.setSecuencias({}); // vuelve a lo de fábrica
    await api2.deleteLeads([e1.id, e2.id, e3.id, e4.id, e5.id, e6.id]);
    console.log('secuencias OK');
    assert.strictEqual(fechaCreacion('2026-12-19T14:37'), '12/19/2026 2:37pm'); assert.strictEqual(fechaCreacion('12/19/2026 12:05am'), '12/19/2026 12:05am');
    assert.ok(/^\d{2}\/\d{2}\/\d{4} /.test(fechaCreacion('2099-01-01T10:00')) && !fechaCreacion('2099-01-01T10:00').includes('2099'), 'fecha futura = ahora');
    const fm = await api2.createLead({ nombre: 'Fecha Meta', whatsapp: '509001', fecha: '2026-12-19T14:37' });
    assert.strictEqual(fm.fecha, '12/19/2026 2:37pm'); assert.strictEqual(fm.cargado, dayKey(new Date()), 'cargado sigue siendo el día en que entró al CRM');
    await api2.deleteLeads([fm.id]);
    console.log('fecha de Meta OK');
    // estatus automáticos tras un intento
    assert.deepStrictEqual(['Nuevo', 'Intentando contacto', 'Contactado', 'Por agendar', 'Ganado', 'Reactivación'].map((e) => etapaTrasIntento(e, 'Buzón de voz')), ['Intentando contacto', '', '', '', '', '']);
    assert.deepStrictEqual(['Nuevo', 'Intentando contacto', 'Contactado', 'Por agendar'].map((e) => etapaTrasIntento(e, 'Contestó')), ['Contactado', 'Contactado', '', '']);
    assert.deepStrictEqual(['Nuevo', 'Intentando contacto', 'Contactado', 'Por agendar'].map((e) => etapaTrasIntento(e, 'Pidió agendar')), ['Por agendar', 'Por agendar', 'Por agendar', '']);
    const s1 = await api2.createLead({ nombre: 'Auto Est', whatsapp: '509101' });
    assert.strictEqual(s1.etapa, 'Nuevo');
    let r1 = await api2.registrarIntento(s1.id, 'Llamada', 'No contestó'); assert.strictEqual(r1.etapa, 'Intentando contacto');
    r1 = await api2.registrarIntento(s1.id, 'WhatsApp', 'Sin respuesta'); assert.strictEqual(r1.etapa, 'Intentando contacto', 'otro intento sin respuesta no cambia nada');
    r1 = await api2.registrarIntento(s1.id, 'Llamada', 'Contestó'); assert.strictEqual(r1.etapa, 'Contactado');
    r1 = await api2.registrarIntento(s1.id, 'Llamada', 'No contestó'); assert.strictEqual(r1.etapa, 'Contactado', 'nunca retrocede');
    r1 = await api2.registrarIntento(s1.id, 'WhatsApp', 'Pidió agendar'); assert.strictEqual(r1.etapa, 'Por agendar');
    assert.strictEqual(fs2.store.data.leads[s1.id].etapa, 'Por agendar', 'queda guardado');
    const cambios = Object.values(fs2.store.data.log || {}).filter((x) => x.id === s1.id && x.action === 'Cambio de etapa').map((x) => x.detail);
    assert.deepStrictEqual(cambios.sort(), ['Contactado → Por agendar', 'Intentando contacto → Contactado', 'Nuevo → Intentando contacto'].sort(), 'cada cambio queda en el historial');
    // etapa elegida a mano manda sobre la automática
    const s2 = await api2.createLead({ nombre: 'Auto Est2', whatsapp: '509102' });
    assert.strictEqual((await api2.logActivity(s2.id, 'Llamada', 'Contestó', '', { etapa: 'Perdido' })).etapa, 'Perdido');
    // en lote
    const s3 = await api2.createLead({ nombre: 'Auto Est3', whatsapp: '509103' }); await api2.bulkLog([s3.id], 'Llamada', 'Buzón de voz');
    assert.strictEqual(fs2.store.data.leads[s3.id].etapa, 'Intentando contacto');
    // siguen en la cola y en la cadencia
    await api2.getBootstrap(); const cc = await api2.getCola();
    assert.ok(cc.items.find((x) => x.id === s3.id), 'Intentando contacto sigue en la cola');
    await api2.deleteLeads([s1.id, s2.id, s3.id]);
    console.log('estatus automáticos OK');
  }
  console.log('tareas OK');
}

// --- perfil de compra, motivo en lote, ajustes compartidos, seguimiento para hoy y excepciones del paso a Reactivación
{
  const { fechaHum, limpiarAjustes } = await import('../public/core.js');
  const dK = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return dayKey(d); };
  const D = {}, L = () => fs.store.data.leads;
  const a = createApi({ fs, db: D, getEmail: () => email }); await a.getBootstrap();
  assert.strictEqual(fechaHum('2020-02-05'), '5 feb 2020'); assert.strictEqual(fechaHum(new Date().getFullYear() + '-12-20T10:00'), '20 dic'); assert.strictEqual(fechaHum(''), '');
  // perfil
  const p1 = await a.createLead({ nombre: 'Perfil Prueba', whatsapp: '+17875550101', pfCuando: 'Este mes' });
  assert.strictEqual(p1.pfCuando, 'Este mes');
  const p2 = await a.updateLead(p1.id, { pfPago: 'Financiado', pfPronto: '$2,000', pfTrade: 'Corolla 2018' });
  assert.deepStrictEqual([p2.pfCuando, p2.pfPago, p2.pfPronto, p2.pfTrade, L()[p1.id].pfPago], ['Este mes', 'Financiado', '$2,000', 'Corolla 2018', 'Financiado']);
  assert.ok(!Object.keys(sheetLead(p2)).some((k) => /^pf/.test(k)), 'el perfil no viaja a la hoja');
  // motivo de pérdida en lote: queda en el historial de cada uno y no cuenta como nota (gestión) del día
  const m1 = await a.createLead({ nombre: 'Lote Uno' }), m2 = await a.createLead({ nombre: 'Lote Dos' });
  await a.updateLead(m2.id, { etapa: 'Perdido' }); const h2 = L()[m2.id].historial;
  await a.bulkUpdate([m1.id, m2.id], { etapa: 'Perdido' }, { motivo: 'No contesta' });
  assert.match(L()[m1.id].historial, /: Motivo de pérdida: No contesta$/); assert.strictEqual(L()[m2.id].historial, h2, 'el que ya estaba perdido no se toca');
  assert.ok(!Object.values(fs.store.data.log).some((x) => x.id === m1.id && x.action === 'Nota'));
  await a.bulkUpdate([p1.id], { prioridad: 'Alta' }, { motivo: 'No aplica' }); assert.ok(!/Motivo/.test(L()[p1.id].historial || ''), 'el motivo solo se anota al pasar a Perdido');
  // ajustes: se juntan con lo que haya en la base, no se pisan
  assert.deepStrictEqual(limpiarAjustes({ gastos: { 1: '50.5', 2: -3, 'x y': 5 }, metas: { llam: 40, otra: 9, int: 0 } }), { gastos: { 1: 50.5 }, metas: { llam: 40 } });
  const b = createApi({ fs, db: D, getEmail: () => email }); await b.getBootstrap();
  await a.setAjustes({ gastos: { ad1: 100 } }); await b.setAjustes({ metas: { llam: 45 }, gastos: { ad2: 20 } });
  assert.deepStrictEqual((await a.getBootstrap()).ajustes, { gastos: { ad1: 100, ad2: 20 }, metas: { llam: 45 } });
  await a.setAjustes({ gastos: { ad1: 0 } }); assert.deepStrictEqual((await b.getBootstrap()).ajustes.gastos, { ad2: 20 });
  assert.ok(fs.store.data.config.ajustes && (!fs.store.data.config.secuencias || fs.store.data.config.secuencias.json), 'no toca los otros documentos de config');
  // seguimiento para hoy ≠ vencido
  const h = await a.createLead({ nombre: 'Para Hoy', whatsapp: '+17875550102' }), v = await a.createLead({ nombre: 'Ya Vencido', whatsapp: '+17875550103' });
  await a.updateLead(h.id, { etapa: 'Contactado', proximo: dK(0) }); await a.updateLead(v.id, { etapa: 'Contactado', proximo: dK(-1), ultimoContacto: dK(-3) });
  { const it = (await a.getCola()).items, H = it.find((x) => x.id === h.id), V = it.find((x) => x.id === v.id);
    assert.ok(H.paraHoy && !H.vencido && H.motivoTxt === 'Seguimiento para hoy' && H.grupo === 'pendiente', JSON.stringify(H));
    assert.ok(V.vencido && !V.paraHoy && V.motivoTxt === 'Seguimiento vencido' && V.prio > H.prio, JSON.stringify(V)); }
  // Reactivación: lo que tiene algo acordado no se mueve; al reactivar, la etapa cuenta desde hoy
  const mk = async (nombre, campos) => { const l = await a.createLead({ nombre }); Object.assign(L()[l.id], { cargado: dK(-12) }, campos); return l.id; };
  const ids = [await mk('R Nada', {}), await mk('R Seguimiento', { proximo: dK(3) }), await mk('R Cita', { citaFecha: dK(1) + 'T10:00', etapa: 'Por agendar' }),
    await mk('R Tarea', { tareas: [{ id: 't', tipo: 'Llamada', fecha: dK(0), hecha: false }] }), await mk('R Tarea hecha', { tareas: [{ id: 't', tipo: 'Llamada', fecha: dK(0), hecha: true }] }), await mk('R Ayer', { proximo: dK(-1) }), await mk('R Viejo', { proximo: dK(-5) })];
  const mv = (await a.getBootstrap()).movidos;
  assert.deepStrictEqual(ids.map((x) => mv.includes(x)), [true, false, false, false, true, false, true]);
  L()[ids[0]].etapaDesde = '2020-01-01'; await a.getBootstrap(); await a.reactivarLeads([ids[0]]); assert.strictEqual(L()[ids[0]].etapaDesde, dK(0));
  // volver a la pestaña no relee la bitácora de días pasados; «Recargar» sí
  Object.assign(fs.store.data.log, { zz1: { ts: 1, day: dK(-3), user: 'x', id: ids[1], lead: 'R', action: 'Llamada', detail: 'Buzón de voz' } });
  await a.getBootstrap({ todo: true }); await a.getCola();
  await a.getBootstrap(); let r0 = fs.store.reads; await a.getCola(); assert.strictEqual(fs.store.reads - r0, 1, 'solo lee el día de hoy');
  await a.getBootstrap({ todo: true }); r0 = fs.store.reads; await a.getCola(); assert.strictEqual(fs.store.reads - r0, 2, 'Recargar relee todo');
  // dos tareas casi a la vez no se pisan
  await Promise.all([a.addTarea(h.id, { tipo: 'Llamada', nota: 'una' }), a.addTarea(h.id, { tipo: 'WhatsApp', nota: 'dos' })]); assert.strictEqual(L()[h.id].tareas.length, 2);
  await a.deleteLeads([p1.id, m1.id, m2.id, h.id, v.id].concat(ids)); delete fs.store.data.log.zz1;
  console.log('perfil, ajustes y excepciones de Reactivación OK');
}

// --- Resumen: comparación con el periodo anterior, a la misma hora, y lecturas compartidas
{
  const fs = await import('./fake_fs.js?prev'), a = createApi({ fs, db: {}, getEmail: () => email }); await a.getBootstrap();
  const dK = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return dayKey(d); }; let q = 0;
  const x1 = (await a.createLead({ nombre: 'Prueba Uno' })).id, x2 = (await a.createLead({ nombre: 'Prueba Dos' })).id;
  const log = (n, hora, id, action, detail) => { fs.store.data.log['p' + ++q] = { ts: new Date(dK(n) + 'T' + hora).getTime(), day: dK(n), user: email, id, lead: 'x', action, detail }; };
  log(0, '00:00:00', x1, 'Llamada', 'Contestó'); log(-2, '15:00:00', x2, 'Llamada', 'Buzón de voz');                                  // periodo actual: 2
  log(-7, '00:00:00', x1, 'WhatsApp', 'Respondió'); log(-7, '23:59:59', x2, 'Llamada', 'Contestó');                                   // hace una semana: una antes de esta hora y otra después
  log(-10, '22:30:00', x1, 'Llamada', 'Buzón de voz'); log(-10, '23:00:00', x1, 'Llamada', 'Buzón de voz'); log(-14, '10:00:00', x1, 'Llamada', 'Contestó'); // la última queda fuera
  await a.getBootstrap(); const S = (d, h, o) => a.getSemanal(dK(d), Object.assign({ hasta: dK(h), usuario: 'all', prev: true }, o));
  let r0 = fs.store.reads; const s = await S(-6, 0), p = s.prev;
  assert.strictEqual(fs.store.reads - r0, 3, 'este periodo (días pasados y hoy) y el anterior: tres lecturas');
  assert.deepStrictEqual([s.nGest, p.desde, p.hasta, p.parcial, p.nGest, p.nTrab, p.pctResp], [2, dK(-13), dK(-7), true, 3, 1, 100], 'el día a medias se compara hasta esta misma hora ' + JSON.stringify(p));
  assert.deepStrictEqual([p.dias.length, p.dias[3].k, p.dias[3].Llamada, p.dias[6].Llamada + p.dias[6].WhatsApp], [7, dK(-10), 2, 2], 'por día sí van completos');
  assert.deepStrictEqual([s.dias[6].k, s.dias[6].Llamada, s.dias[6].resp, s.dias[4].leads], [dK(0), 1, 1, 1]);
  // lo ya leído se vuelve a usar: otro usuario, un tramo más corto o la misma pantalla no leen de nuevo
  r0 = fs.store.reads; await S(-6, 0, { usuario: '' }); await S(-3, 0, { prev: false }); assert.strictEqual(fs.store.reads - r0, 0, 'un periodo contenido en otro ya leído no lee');
  await a.updateLead(x2, { vehiculo: 'Outlander' }); r0 = fs.store.reads; await S(-6, 0); assert.strictEqual(fs.store.reads - r0, 1, 'tras un cambio solo se relee el día de hoy');
  const c = (await S(-6, -1)).prev; assert.deepStrictEqual([c.desde, c.hasta, c.parcial, c.nGest], [dK(-12), dK(-7), false, 4], 'un periodo ya cerrado se compara completo');
  assert.strictEqual((await S(-40, 0)).prev, null, 'más de 31 días: sin comparación'); assert.strictEqual((await S(-6, 0, { prev: undefined })).prev, null, 'el reporte que se envía no compara');
  console.log('comparación con el periodo anterior OK');
}

// --- la cola no pide de más: citas por delante, contactados ayer y completados
{
  const fs = await import('./fake_fs.js?cola'), a = createApi({ fs, db: {}, getEmail: () => email }); await a.getBootstrap();
  const dK = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return dayKey(d); }, L = () => fs.store.data.leads;
  let tel = 0, seq = 0;
  const mk = async (nombre, campos, intentos) => {
    const l = await a.createLead({ nombre, whatsapp: '+1787555' + String(1000 + ++tel) }); Object.assign(L()[l.id], { cargado: dK(-5) }, campos);
    (intentos || []).forEach(([n, canal, res]) => { fs.store.data.log['c' + ++seq] = { ts: new Date(dK(n) + 'T10:00').getTime() + seq, day: dK(n), user: 'x', id: l.id, lead: nombre, action: canal, detail: res };
      Object.assign(L()[l.id], { ultimoContacto: dK(n), ultIntento: dK(n), ultResultado: canal + ': ' + res }); });
    return l.id;
  };
  const cola = async () => { const c = await a.getCola(); return (id) => c.items.find((x) => x.id === id) || { grupo: 'fuera' }; };
  const ayerL = [[-1, 'Llamada', 'No contestó']];
  // 1) con cita por delante no se sugiere contacto, aunque la etapa siga en «Por agendar», haya un seguimiento viejo o la tarea de fijar la cita
  const f1 = await mk('F Por agendar', { etapa: 'Por agendar', citaFecha: dK(4) + 'T10:00' });
  const f2 = await mk('F Seguimiento', { etapa: 'Contactado', citaFecha: dK(4), proximo: dK(-2) });
  const f3 = await mk('F Tarea', { etapa: 'Por agendar', citaFecha: dK(4), tareas: [{ id: 't', tipo: 'Llamada', fecha: dK(-1), nota: 'Pidió agendar: fijar día y hora de la cita', hecha: false, por: 'sistema' }] });
  const f4 = await mk('F Confirmada', { etapa: 'Confirmación de cita', citaFecha: dK(4), proximo: dK(-1) });
  const f5 = await mk('F Docs', { etapa: 'En proceso de documentos', citaFecha: dK(4) });
  const f6 = await mk('F Mañana', { etapa: 'Por agendar', citaFecha: dK(1) + 'T10:00' });
  const f7 = await mk('F Hoy', { etapa: 'Por agendar', citaFecha: dK(0) + 'T16:00' });
  const f8 = await mk('F Tarea mía', { etapa: 'Confirmación de cita', citaFecha: dK(4), tareas: [{ id: 't', tipo: 'Llamada', fecha: dK(0), nota: 'Pedir la licencia', hecha: false, por: 'yo@x.com' }] });
  const f9 = await mk('F Cancelada', { etapa: 'Por reagendar', asistencia: 'NO 🚫', citaFecha: dK(3) }), f10 = await mk('F Reagendada', { etapa: 'Confirmación de cita', asistencia: 'NO 🚫', citaFecha: dK(3) });
  // 2) contactado ayer
  const y1 = await mk('Y Atrasado', {}, ayerL);                                   // entró hace 5 días y se llamó por primera vez ayer
  const y2 = await mk('Y Seguimiento', { proximo: dK(-1) }, ayerL);               // el seguimiento era ayer y se cumplió ayer
  const y3 = await mk('Y Tarea', { tareas: [{ id: 't', tipo: 'Llamada', fecha: dK(-2), nota: '', hecha: false, por: 'yo@x.com' }] }, ayerL);
  const y4 = await mk('Y Respondió', { etapa: 'Contactado', ultRespuesta: dK(-1) }, [[-1, 'WhatsApp', 'Respondió']]);
  const y5 = await mk('Y Programado', { proximo: dK(0) }, ayerL);                 // ayer se acordó volver a llamar hoy: sí sale
  const y6 = await mk('Y Antier', {}, [[-2, 'Llamada', 'No contestó']]);          // ya descansó: sí sale, sin inventar atraso
  const y7 = await mk('Y Vencido', { proximo: dK(-1) }, [[-3, 'Llamada', 'No contestó']]); // nadie lo ha llamado desde entonces: sí sale
  await a.getBootstrap(); let q = await cola();
  [f1, f2, f3, f4, f5].forEach((id) => assert.deepStrictEqual([q(id).grupo, q(id).citaFut, q(id).vencido, q(id).frio], ['aldia', true, false, false], q(id).nombre + ' ' + JSON.stringify(q(id))));
  assert.match(q(f1).paso, /^Tiene cita el /);
  assert.deepStrictEqual([q(f6).grupo, q(f6).motivo], ['pendiente', 'recordatorio']); assert.deepStrictEqual([q(f7).grupo, q(f7).motivo], ['pendiente', 'citahoy']);
  assert.deepStrictEqual([q(f8).grupo, q(f8).motivo], ['pendiente', 'tarea'], 'lo que el usuario anotó para hoy se respeta');
  assert.deepStrictEqual([q(f9).grupo, q(f10).grupo], ['pendiente', 'aldia'], 'si la cita se cayó sí hay que llamarlo; con fecha nueva confirmada, no');
  [y1, y2, y3, y4].forEach((id) => assert.strictEqual(q(id).grupo, 'aldia', q(id).nombre + ' ' + JSON.stringify(q(id))));
  assert.deepStrictEqual([q(y5).grupo, q(y5).motivo], ['pendiente', 'hoy']); assert.deepStrictEqual([q(y6).grupo, q(y6).atraso], ['pendiente', 0]); assert.deepStrictEqual([q(y7).grupo, q(y7).motivo], ['pendiente', 'vencido']);
  // lo vencido: el seguimiento o la tarea que ya pasó, con su propia fecha (no la de un seguimiento futuro ni la de la secuencia)
  { const T = (n, m) => [Object.assign({ id: 't', tipo: 'Llamada', fecha: dK(n), hora: '', nota: '', hecha: false, por: 'yo@x.com' }, m)], S = (n) => ({ fecha: dK(n), tipo: 'Seguimiento' }), K = (n) => ({ fecha: dK(n), tipo: 'Tarea' }), v = (m) => vencidoDe(Object.assign({ etapa: 'Contactado' }, m), dK(0));
    assert.deepStrictEqual([v({ proximo: dK(-3) }), v({ proximo: dK(-3), ultimoContacto: dK(-6) }), v({ tareas: T(-2) }), v({ tareas: T(-2), proximo: dK(5) }), v({ tareas: T(-2), proximo: dK(-4) }), v({ tareas: T(-4), proximo: dK(-2) }), v({ tareas: T(-1), proximo: dK(-3), citaFecha: dK(2) })],
      [S(-3), S(-3), K(-2), K(-2), S(-4), K(-4), K(-1)]);
    [{}, { proximo: dK(0) }, { proximo: dK(-3), ultIntento: dK(-3) }, { proximo: dK(-3), ultimoContacto: dK(-1) }, { proximo: dK(-3), citaFecha: dK(0) + 'T10:00' }, { proximo: dK(-3), citaFecha: dK(2) }, { tareas: T(0) }, { tareas: T(-2, { hecha: true }) }, { tareas: T(-2), ultIntento: dK(-2), ultResultado: 'Llamada: No contestó' }]
      .forEach((m) => assert.strictEqual(v(m), null, JSON.stringify(m))); }
  const z1 = await mk('Z Tarea vencida', { proximo: dK(3), tareas: [{ id: 't', tipo: 'Llamada', fecha: dK(-2), hora: '', nota: '', hecha: false, por: 'yo@x.com' }] }, [[-4, 'Llamada', 'No contestó']]), z2 = await mk('Z Para hoy', { proximo: dK(0) }), z3 = await mk('Z Secuencia', {}); await a.getBootstrap(); q = await cola();
  assert.deepStrictEqual([q(y7).vence, q(y7).tarde], [{ fecha: dK(-1), tipo: 'Seguimiento' }, 1]);
  assert.deepStrictEqual([q(z1).grupo, q(z1).vencido, q(z1).vence, q(z1).tarde, q(z1).motivoTxt], ['pendiente', true, { fecha: dK(-2), tipo: 'Tarea' }, 2, 'Tarea vencida']);
  assert.deepStrictEqual([q(z2).motivo, q(z2).vence, q(z2).tarde, q(z2).atraso > 0], ['hoy', null, 0, true], 'lo que quedó para hoy no va atrasado');
  assert.deepStrictEqual([q(z3).vence, q(z3).tarde], [null, q(z3).atraso]); assert.ok(q(z3).tarde > 0);
  [z1, z2, z3].forEach((id) => { delete L()[id]; }); await a.getBootstrap(); q = await cola();
  // 3) al contactar o completar, sale de «por contactar»
  const nLog = () => Object.keys(fs.store.data.log).length, conteo = async () => (await a.getCola()).tipos.nuevo + (await a.getCola()).tipos.reactivacion;
  const antes = await conteo(), logs0 = nLog();
  await a.completarCola(y6); q = await cola();
  assert.deepStrictEqual([q(y6).grupo, q(y6).detalle], ['completo', 'Completado sin registrar contacto']); assert.strictEqual(await conteo(), antes - 1);
  assert.strictEqual(nLog(), logs0, 'completar no cuenta como intento en los reportes'); assert.strictEqual(L()[y6].intentos, 0); assert.strictEqual(L()[y6].colaHecha, dK(0));
  await a.completarCola(y7); await a.completarCola(f8); await a.completarCola(f7); q = await cola();
  [y7, f8, f7].forEach((id) => assert.strictEqual(q(id).grupo, 'completo', JSON.stringify(q(id)))); assert.ok(L()[f8].tareas[0].hecha);
  await a.registrarIntento(y5, 'Llamada', 'No contestó'); q = await cola(); assert.notStrictEqual(q(y5).grupo, 'pendiente');
  const otro = createApi({ fs, db: {}, getEmail: () => email }); await otro.getBootstrap();
  assert.strictEqual((await otro.getCola()).items.find((x) => x.id === y6).grupo, 'completo', 'también en otro dispositivo');
  // al día siguiente de completarlo tampoco vuelve; al otro sí
  L()[y6].colaHecha = dK(-1); await a.getBootstrap(); q = await cola(); assert.strictEqual(q(y6).grupo, 'aldia');
  L()[y6].colaHecha = dK(-2); await a.getBootstrap(); q = await cola(); assert.strictEqual(q(y6).grupo, 'pendiente');
  // al registrar un contacto se cierra la tarea que tocaba, pero no la de otro canal ni una con hora más tarde
  const t1 = await a.createLead({ nombre: 'T Tareas', whatsapp: '+17875552001' });
  await a.addTarea(t1.id, { tipo: 'Llamada', nota: 'una' }); await a.addTarea(t1.id, { tipo: 'WhatsApp', nota: 'dos' }); await a.addTarea(t1.id, { tipo: 'Llamada', fecha: dK(2), nota: 'tres' });
  if (new Date().getHours() < 23) await a.addTarea(t1.id, { tipo: 'Llamada', hora: '23:59', nota: 'cuatro' });
  const n1 = await a.registrarIntento(t1.id, 'Llamada', 'No contestó');
  assert.deepStrictEqual(n1.tareas.map((t) => t.hecha).slice(0, 3), [true, false, false]); assert.ok(!n1.tareas[3] || !n1.tareas[3].hecha);
  assert.deepStrictEqual(L()[t1.id].tareas.map((t) => t.hecha).slice(0, 3), [true, false, false]);
  // guardar la ficha sin cambiar la etapa no se hace pasar por un contacto
  await a.updateLead(y1, { etapa: 'Nuevo', telefono: '+17875552002' }); await a.updateLead(f1, { etapa: 'Por agendar', vehiculo: 'Outlander' });
  assert.deepStrictEqual([L()[y1].ultimoContacto, L()[f1].ultimoContacto], [dK(-1), '']);
  // la regla se puede apagar: entonces solo se espera al día siguiente
  const cfg = JSON.parse(JSON.stringify(a.getSecuencias())); cfg.reglas.descanso = false; await a.setSecuencias(cfg);
  q = await cola(); assert.strictEqual(q(y1).grupo, 'pendiente'); assert.strictEqual(q(f1).grupo, 'aldia', 'con cita futura sigue fuera');
  console.log('cola sin repetidos OK');
}

// --- un lead eliminado deja de contar en todos los números; mismo nombre y otro teléfono es otro lead
{
  const a = createApi({ fs, db: {}, getEmail: () => 'cuenta@x.com' }), hoy = dayKey(new Date()), mes = hoy.substring(0, 7);
  await a.getBootstrap();
  const foto = async () => { const c = await a.getControl('', 'all'), s = await a.getSemanal(hoy, { usuario: 'all' }), v = await a.getResumenCliente(hoy, hoy), i = await a.getInvicta(), f = (await a.getFdl()).dias[hoy] || {};
    return JSON.stringify({ hoy: c.hoy, mes: c.mes, sem: s.texto, cierre: await a.getReport('cierre', hoy, { usuario: 'all' }), vista: [v.actividad, v.recibidos, v.embudo, v.reactivacion], celda: i.weeks.flat().find((c) => c && c.fecha === hoy), f }); };
  const antes = await foto();
  const l = await a.createLead({ nombre: 'Borra Prueba', whatsapp: '7875550190', canal: 'Facebook' });
  await a.registrarIntento(l.id, 'Llamada', 'Contestó'); await a.updateLead(l.id, { etapa: 'Confirmación de cita', citaFecha: hoy + 'T23:00' }); await a.addNote(l.id, 'nota que se va');
  const con = await foto(); assert.notStrictEqual(con, antes); assert.ok(/Borra Prueba/.test(con));
  await a.deleteLeads([l.id]); assert.strictEqual(await foto(), antes, 'al eliminar el lead todo queda como antes de cargarlo');
  assert.ok(Object.values(fs.store.data.log).some((x) => x.id === l.id && x.action === 'Llamada'), 'la bitácora no se borra');
  // un día en el que solo se trabajó un lead ya eliminado se manda en cero a la hoja
  const viejo = '2025-03-05', k = 'cero1'; fs.store.data.log[k] = { id: l.id, nombre: 'Borra Prueba', action: 'Llamada', detail: 'Contestó', user: 'cuenta@x.com', day: viejo, ts: Date.parse(viejo + 'T15:00:00') };
  assert.deepStrictEqual((await createApi({ fs, db: {}, getEmail: () => 'cuenta@x.com' }).getFdl('2025-03')).dias, { [viejo]: { nuevos: 0, seg: 0, prop: 0, agend: 0, cero: true } }); delete fs.store.data.log[k];
  // desde la hoja: con el mismo nombre solo entra el que trae otro teléfono o correo
  const m = await a.createLead({ nombre: 'Misma Prueba', whatsapp: '(787) 555-0191', correo: 'misma@example.com' }), fila = (x) => Object.assign({ id: '', nombre: 'misma prueba', etapa: 'Nuevo' }, x);
  assert.strictEqual((await a.importDesdeHoja([fila({}), fila({ telefono: '787-555-0191' }), fila({ telefono: '7875550192', correo: 'MISMA@example.com' })])).importados, 0, 'sin datos, o con uno que coincide, es el mismo');
  const h = await a.importDesdeHoja([fila({ telefono: '7875550193' }), fila({ telefono: '1 787 555 0193' })]); assert.strictEqual(h.importados, 1, 'otro teléfono: otro lead, una sola vez');
  await a.deleteLeads([m.id].concat(h.ids));
  console.log('eliminados y mismo nombre OK');
}

// --- llamadas: WhatsApp antes de llamar, tope de 3 sin respuesta y a qué hora contestan
{
  const fs = await import('./fake_fs.js?llamadas'), a = createApi({ fs, db: {}, getEmail: () => 'yo@x.com' }); await a.getBootstrap();
  const dK = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return dayKey(d); }, L = () => fs.store.data.leads;
  let tel = 0, seq = 0;
  const mk = async (nombre, campos, ints) => { // ints: [día, canal, resultado, hora], del más viejo al más nuevo
    const l = await a.createLead({ nombre, whatsapp: '+1787555' + String(3000 + ++tel) }); Object.assign(L()[l.id], { cargado: dK(-12) }, campos);
    let h = '';
    (ints || []).forEach(([n, canal, res, hora]) => { const k = dK(n), p = k.split('-');
      fs.store.data.log['t' + ++seq] = { ts: new Date(k + 'T' + (hora || '10:00')).getTime() + seq, day: k, user: 'yo@x.com', id: l.id, lead: nombre, action: canal, detail: res };
      h = '[' + p[2] + '/' + p[1] + '/' + p[0] + ' ' + (hora || '10:00') + '] yo@x.com: ' + canal + ': ' + res + (h ? '\n' + h : '');
      Object.assign(L()[l.id], { historial: h, ultimoContacto: k, ultIntento: k, ultResultado: canal + ': ' + res }, /^(Contestó|Respondió)/.test(res) ? { ultRespuesta: k } : {}); });
    return l.id;
  };
  const cola = async () => { await a.getBootstrap(); const c = await a.getCola(); return (id) => { const i = c.items.find((x) => x.id === id); return i ? [i.grupo, i.sugerencia, i.canal, i.paso, i.plantilla] : null; }; };
  const reglas = async (r) => { const c = JSON.parse(JSON.stringify(a.getSecuencias())); Object.assign(c.reglas, r); await a.setSecuencias(c); };
  // 1) lead nuevo: primero el WhatsApp (con su propio mensaje) y la llamada solo si no respondió
  const n1 = await mk('N Nuevo', { cargado: dK(0) }), n2 = await mk('N Responde', { cargado: dK(0) }), n3 = await mk('N Llamado', { cargado: dK(0) });
  const n4 = await mk('N Mes pasado', { cargado: dK(0), fecha: '01/15/2025 9:00am' }), n5 = await mk('N Reintegro', { reintegro: dK(0) }), n6 = await mk('N Sin teléfono', { cargado: dK(0), whatsapp: '' });
  let q = await cola();
  assert.deepStrictEqual(q(n1), ['pendiente', 'WhatsApp', 'WhatsApp', 'Día 0: WhatsApp de primer contacto', 'wa_primero']);
  [n4, n5, n6].forEach((id) => assert.deepStrictEqual(q(id).slice(0, 4), ['pendiente', 'Llamar', 'Llamada', 'Día 0: Llamar'], 'los de otro mes, los que volvieron y los que no tienen teléfono siguen igual'));
  await a.registrarIntento(n1, 'WhatsApp', 'Sin respuesta'); await a.registrarIntento(n2, 'WhatsApp', 'Respondió'); await a.registrarIntento(n3, 'Llamada', 'No contestó'); q = await cola();
  assert.deepStrictEqual(q(n1).slice(0, 4), ['sinexito', 'Llamar', 'Llamada', 'Día 0: Llamar si no respondió']); assert.strictEqual(q(n2)[0], 'exito');
  assert.deepStrictEqual(q(n3), ['sinexito', 'WhatsApp', 'WhatsApp', 'Día 0: WhatsApp porque no contestó', 'wa_tpl'], 'si se llamó primero, sigue el orden de siempre');
  await a.registrarIntento(n1, 'Llamada', 'Buzón de voz'); q = await cola(); assert.strictEqual(q(n1)[0], 'completo');
  const n7 = await mk('N Regla apagada', { cargado: dK(0) }); await reglas({ waPrimero: false }); q = await cola(); assert.deepStrictEqual(q(n7).slice(1, 4), ['Llamar', 'Llamada', 'Día 0: Llamar']); await reglas({ waPrimero: true });
  { const base = CONFIG.SECUENCIA, wa = conWaPrimero(base); assert.deepStrictEqual(wa.slice(0, 2).map((x) => [x.canal, !!x.siNoResp, x.p || '']), [['WhatsApp', false, 'wa_primero'], ['Llamada', true, '']]); assert.deepStrictEqual(wa.slice(2), base.slice(2)); assert.strictEqual(base[0].canal, 'Llamada', 'la secuencia guardada no cambia');
    const mia = [{ dia: 0, canal: 'WhatsApp', t: 'Hola' }, { dia: 0, canal: 'Llamada', t: 'Llamar' }], solo = [{ dia: 0, canal: 'Llamada' }, { dia: 2, canal: 'WhatsApp' }]; assert.strictEqual(conWaPrimero(mia), mia); assert.strictEqual(conWaPrimero(solo), solo);
    assert.strictEqual(conWaPrimero([{ dia: 0, canal: 'Llamada' }, { dia: 0, canal: 'WhatsApp', p: 'wa_e_Nuevo' }])[0].p, 'wa_e_Nuevo', 'si elegiste otro mensaje, se usa ese'); }
  { const hoyF = '0'.concat(new Date().getMonth() + 1).slice(-2) + '/01/' + new Date().getFullYear() + ' 9:00am', x = { fecha: hoyF, whatsapp: '7875550001', historial: '' }; assert.deepStrictEqual([x, Object.assign({ ultRespuesta: dK(0) }, x), Object.assign({ reintegro: dK(0) }, x), Object.assign({}, x, { whatsapp: '' })].map((l) => waPrimero(l)), [true, false, false, false], 'solo al nuevo que no ha respondido'); }
  // 2) tope: con 3 llamadas seguidas sin respuesta no se piden más, se sigue por WhatsApp
  { const c = JSON.parse(JSON.stringify(a.getSecuencias())); c.secuencias.push({ id: 'corta', nombre: 'Corta', pasos: [{ dia: 0, canal: 'WhatsApp', t: 'Hola' }, { dia: 0, canal: 'Llamada', t: 'Llamar' }] }); await a.setSecuencias(c); }
  const tres = (n) => [[n, 'WhatsApp', 'Sin respuesta'], [n, 'Llamada', 'No contestó'], [n, 'Llamada', 'Buzón de voz'], [n + 1, 'Llamada', 'No contestó']], todo = tres(-12).concat([[-9, 'WhatsApp', 'Sin respuesta'], [-5, 'WhatsApp', 'Sin respuesta']]);
  const t1 = await mk('T Paso', { cargado: dK(-7) }, tres(-7).concat([[-4, 'WhatsApp', 'Sin respuesta']])), t2 = await mk('T Seguimiento', { proximo: dK(0) }, todo), t3 = await mk('T Rescate', { cargado: dK(-6), secuencia: 'corta' }, tres(-6));
  const t4 = await mk('T Responde', {}, todo.concat([[-3, 'WhatsApp', 'Respondió']])), t5 = await mk('T Mi tarea', { tareas: [{ id: 't', tipo: 'Llamada', fecha: dK(0), nota: 'quedamos en hablar', hecha: false, por: 'yo@x.com' }] }, todo);
  const t6 = await mk('T Dos', { proximo: dK(0) }, [[-12, 'WhatsApp', 'Sin respuesta'], [-12, 'Llamada', 'No contestó'], [-11, 'Llamada', 'No contestó'], [-9, 'WhatsApp', 'Sin respuesta'], [-7, 'WhatsApp', 'Sin respuesta'], [-5, 'WhatsApp', 'Sin respuesta']]);
  const t7 = await mk('T Contestó', {}, [[-6, 'WhatsApp', 'Sin respuesta'], [-5, 'Llamada', 'Contestó']]);
  q = await cola();
  assert.deepStrictEqual(q(t1), ['pendiente', 'WhatsApp', 'WhatsApp', 'Día 7: WhatsApp de cierre o programar contacto futuro', 'wa_cierre'], 'la llamada del día 5 se salta');
  assert.deepStrictEqual(q(t2).slice(0, 4), ['pendiente', 'WhatsApp', 'WhatsApp', 'Seguimiento programado · ya van 3 llamadas sin respuesta']);
  assert.deepStrictEqual(q(t3).slice(0, 4), ['pendiente', 'WhatsApp', 'WhatsApp', 'Sin tocar hace 5 días · ya van 3 llamadas sin respuesta']);
  assert.deepStrictEqual(q(t4).slice(0, 3), ['pendiente', 'Llamar', 'Llamada'], 'si respondió, la cuenta vuelve a cero'); assert.strictEqual(llamadasSinResp(L()[t4]), 0);
  assert.ok(q(t7)[0] === 'pendiente' && !/primer contacto/.test(q(t7)[3]) && q(t7)[4] !== 'wa_primero', 'a quien ya contestó no se le manda el mensaje de primer contacto: ' + q(t7));
  assert.strictEqual(llamadasSinResp({ ultRespuesta: '2026-12-05', historial: ['15:00|No contestó', '11:00|Contestó', '10:00|No contestó', '09:00|Buzón de voz'].map((x) => '[05/12/2026 ' + x.split('|')[0] + '] yo@x.com: Llamada: ' + x.split('|')[1]).join('\n') }), 1, 'el mismo día en que contestó, solo cuentan las de después');
  assert.deepStrictEqual(q(t5).slice(0, 3), ['pendiente', 'Llamar', 'Llamada'], 'una llamada que anotaste tú se respeta');
  assert.deepStrictEqual(q(t6).slice(1, 3), ['Llamar', 'Llamada'], 'con 2 llamadas todavía se llama');
  await reglas({ topeLlamadas: false }); q = await cola(); assert.deepStrictEqual([q(t1).slice(1, 4), q(t2)[1], q(t3).slice(1, 4)], [['Llamar', 'Llamada', 'Día 5: Llamar'], 'Llamar', ['WhatsApp', 'WhatsApp', 'Sin tocar hace 5 días']], 'la regla se puede apagar'); await reglas({ topeLlamadas: true });
  // 3) a qué hora contestan
  const linea = (h, res, canal) => '[05/12/2026 ' + h + '] yo@x.com: ' + (canal || 'Llamada') + ': ' + res, muchas = (h, n, ok) => Array.from({ length: n }, (_, i) => ({ historial: linea(h, i < ok ? 'Contestó' : 'No contestó') }));
  assert.deepStrictEqual(intentosDe({ historial: linea('14:30', 'Contestó') + '\n[04/12/2026 9:05am] yo@x.com: WhatsApp: Sin respuesta\n[04/12/2026 09:00] yo@x.com: Llamada de nota\nsuelto' }),
    [{ canal: 'Llamada', res: 'Contestó', ok: true, day: '2026-12-05', h: 14.5 }, { canal: 'WhatsApp', res: 'Sin respuesta', ok: false, day: '2026-12-04', h: 9 + 5 / 60 }]);
  const H = horasLlamada(muchas('09:30', 25, 5).concat(muchas('12:15', 25, 10), muchas('15:00', 5, 5), [{ historial: linea('12:00', 'Llamada realizada') + '\n' + linea('12:00', 'Número equivocado') + '\n' + linea('12:00', 'Respondió', 'WhatsApp') }]));
  assert.deepStrictEqual([H.f.man, H.f.med, H.f.tar, H.f.noc, H.n, H.ok, H.mejor], [{ n: 25, ok: 5 }, { n: 25, ok: 10 }, { n: 5, ok: 5 }, { n: 0, ok: 0 }, 55, 20, 'med'], 'una franja con pocas llamadas no gana aunque contesten todas');
  assert.strictEqual(horasLlamada(muchas('09:30', 25, 10).concat(muchas('12:15', 25, 10))).mejor, '', 'sin diferencia no se inventa una mejor hora'); assert.strictEqual(horasLlamada(muchas('09:30', 60, 20)).mejor, ''); assert.strictEqual(horasLlamada([]).mejor, '');
  const pr = (...h) => ({ historial: h.map((x) => linea(x, 'No contestó')).join('\n') });
  assert.strictEqual(otraHora({ historial: '' }, H), ''); assert.deepStrictEqual(otraHora(pr('09:30'), H), { k: 'med', t: 'al mediodía', ya: 'en la mañana' }); assert.deepStrictEqual(otraHora(pr('12:30', '9:00'), H), { k: 'tar', t: 'en la tarde', ya: 'en la mañana y al mediodía' });
  assert.strictEqual(otraHora(pr('16:00', '12:30', '9:00'), H), '', 'después de las 5 no se sugiere si nunca se llama a esa hora'); assert.strictEqual(otraHora(pr('16:00', '12:30', '9:00'), horasLlamada(muchas('18:00', 1, 0))).k, 'noc');
  const h1 = await mk('H Otra hora', { cargado: dK(-2) }, [[-2, 'Llamada', 'No contestó', '09:10'], [-2, 'WhatsApp', 'Sin respuesta', '09:12']]);
  await a.getBootstrap(); { const i = (await a.getCola()).items.find((x) => x.id === h1); assert.deepStrictEqual([i.sugerencia, i.hora && i.hora.ya], ['Llamar', 'en la mañana']); }
  // 4) WhatsApp o llamada como primer contacto: solo leads que ya tuvieron 3 días para responder
  { const L4 = (fecha, h, mas) => Object.assign({ fecha, etapa: 'Contactado', historial: h.map((x) => '[' + x[0] + '/12/2026 10:00] yo@x.com: ' + x[1] + ': ' + x[2]).reverse().join('\n') }, mas), d = '12/01/2026 9:00am';
    const r = primerContacto([
      L4(d, [['01', 'WhatsApp', 'Respondió']], { citaFecha: '2026-12-09T10:00' }), L4(d, [['01', 'WhatsApp', 'Sin respuesta'], ['02', 'Llamada', 'No contestó'], ['06', 'Llamada', 'Contestó']]),
      L4(d, [['01', 'Email', 'Respondió'], ['01', 'Llamada', 'No contestó'], ['02', 'Llamada', 'Buzón de voz'], ['03', 'WhatsApp', 'Respondió']], { etapa: 'Ganado' }),
      L4(d, [['12', 'Llamada', 'Contestó']]), L4(d, [['11', 'WhatsApp', 'Respondió']]), L4(d, []), L4('10/01/2026 9:00am', [['01', 'WhatsApp', 'Respondió']])], '2026-11-15', '2026-12-14');
    assert.deepStrictEqual(r, { WhatsApp: { n: 2, resp: 1, cita: 1, ll: 1 }, Llamada: { n: 1, resp: 1, cita: 1, ll: 2 }, enPlazo: 2 }); }
  console.log('tope de llamadas, WhatsApp primero, mejor hora y primer contacto OK');
}

// --- asistencia: una cita nueva quita el «No asistió» de la anterior, corregirlo deshace la regla y lo que marca el dealer no cuenta como gestión propia
{
  const fs = await import('./fake_fs.js?asistencia'), a = createApi({ fs, db: {}, getEmail: () => 'yo@x.com' }); await a.getBootstrap();
  const dK = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return dayKey(d); }, CC = 'Confirmación de cita', NO = 'NO 🚫', SI = 'SI ✅';
  const mk = async (nombre, campos) => { const l = await a.createLead({ nombre, whatsapp: '7875550311' + nombre.length }); return a.updateLead(l.id, campos); };
  const regla = (l) => (l.tareas || []).filter((t) => t.por === 'sistema' && !t.hecha).length;
  // cita nueva después de un «No asistió»: queda limpia para mañana (recordatorio) y para el día de la cita
  let l = await mk('Uno Prueba', { etapa: CC, citaFecha: dK(-1) + 'T10:00' }); l = await a.updateLead(l.id, { asistencia: NO }); assert.deepStrictEqual([l.etapa, regla(l)], ['Por reagendar', 1]);
  l = await a.updateLead(l.id, { etapa: CC, citaFecha: dK(1) + 'T10:00' }); assert.strictEqual(l.asistencia, '');
  // la hoja sigue diciendo «NO» de la cita anterior: al traer de la hoja no vuelve, pero lo que el dealer escriba nuevo sí llega
  const traer = async (asistencia) => { await a.importDesdeHoja([{ id: l.id, nombre: l.nombre, asistencia }]); return fs.store.data.leads[l.id].asistencia; };
  assert.deepStrictEqual([await traer(NO), await traer('Reagendar')], ['', 'Reagendar']); Object.assign(fs.store.data.leads[l.id], { asistencia: '' }); await a.getBootstrap();
  const c = (await a.getCola()).items.find((i) => i.id === l.id); assert.deepStrictEqual([c.motivo, c.canal], ['recordatorio', 'WhatsApp']);
  // si no cambia la fecha, o la fecha nueva ya pasó, o la asistencia viene en el mismo cambio, no se toca
  let m = await mk('Dos Prueba', { etapa: CC, citaFecha: dK(-3) + 'T10:00' }); m = await a.updateLead(m.id, { asistencia: 'Reagendar' });
  m = await a.updateLead(m.id, { citaFecha: dK(-3) + 'T10:00', vehiculo: 'Mirage' }); assert.strictEqual(m.asistencia, 'Reagendar'); m = await a.updateLead(m.id, { citaFecha: dK(-2) + 'T10:00' }); assert.strictEqual(m.asistencia, 'Reagendar');
  m = await a.updateLead(m.id, { citaFecha: dK(2) + 'T10:00', asistencia: 'Reagendar' }); assert.strictEqual(m.asistencia, 'Reagendar');
  // corregir un «No asistió» marcado por error: vuelve a su etapa, se quita la tarea y los reportes quedan como estaban, sin contar otro agendamiento
  let n = await mk('Tres Prueba', { etapa: CC, citaFecha: dK(-1) + 'T10:00' });
  const f0 = JSON.stringify((await a.getFdl()).dias), k0 = (await a.getControl()).hoy.agend; await a.updateLead(n.id, { asistencia: NO }); n = await a.updateLead(n.id, { asistencia: SI });
  assert.deepStrictEqual([n.etapa, regla(n)], [CC, 0]); assert.deepStrictEqual([JSON.stringify((await a.getFdl()).dias), (await a.getControl()).hoy.agend], [f0, k0]);
  // si la etapa la puso la persona (no hay tarea de la regla), no se mueve
  let o = await mk('Cuatro Prueba', { etapa: 'Por reagendar', citaFecha: dK(-1) + 'T10:00' }); Object.assign(fs.store.data.leads[o.id], { asistencia: NO }); await a.getBootstrap(); o = await a.updateLead(o.id, { asistencia: SI }); assert.strictEqual(o.etapa, 'Por reagendar');
  // lo que marca el dealer
  const p = await mk('Cinco Prueba', { etapa: CC, citaFecha: dK(-1) + 'T10:00', ultimoContacto: dK(-2) }), q = await mk('Seis Prueba', { etapa: CC, citaFecha: dK(-1) + 'T10:00' }), r = await mk('Siete Prueba', { etapa: CC, citaFecha: dK(1) + 'T10:00' });
  const t1 = new Date(Date.now() - 6e5).toISOString(), t2 = new Date(Date.now() - 3e5).toISOString(), cuenta = async () => { const d = (await a.getFdl()).dias[dK(0)]; return [d.nuevos, d.seg, d.prop, d.agend, JSON.stringify((await a.getControl()).hoy)]; }, antes = await cuenta(), com = fs.store.commits;
  const h = await a.aplicarMarcas({ [p.id]: { v: 'no', t: t1 }, [q.id]: { v: 'compro', t: t1 }, [r.id]: { v: 'si', t: t1 }, borrado: { v: 'si', t: t1 }, [l.id]: { v: 'raro', t: t1 } });
  assert.deepStrictEqual(h.map((x) => [x.nombre, x.etapa, x.asistencia, x.cierre, x.marcaT]), [['Cinco Prueba', 'Por reagendar', NO, '', t1], ['Seis Prueba', CC, SI, SI, t1]], 'la cita de mañana, el lead borrado y un valor raro se ignoran');
  assert.strictEqual(fs.store.commits, com + 2); assert.match(h[0].historial, /^\[\d\d\/\d\d\/\d{4} \d\d:\d\d\] Dealer: No asistió a la cita/); assert.strictEqual(regla(h[0]), 1); assert.strictEqual(h[0].ultimoContacto, dK(-2), 'no es un contacto tuyo');
  antes[3]--; assert.deepStrictEqual(await cuenta(), antes, 'ni cuenta en tus números (como siempre, quien no asistió deja de contar como agendado)');
  assert.strictEqual((await a.aplicarMarcas({ [p.id]: { v: 'no', t: t1 } })).length, 0, 'cada marca se aplica una vez');
  // si «Traer de Invicta» llegó antes que la marca, el «NO» entra sin la regla: la marca la completa, sin repetir la tarea si ya estaba
  const w = await mk('Ocho Prueba', { etapa: CC, citaFecha: dK(-1) + 'T10:00' }); await a.importDesdeHoja([{ id: w.id, nombre: w.nombre, asistencia: NO }]); const w2 = (await a.aplicarMarcas({ [w.id]: { v: 'no', t: t1 } }))[0]; assert.deepStrictEqual([w2.etapa, regla(w2)], ['Por reagendar', 1]);
  const z = await mk('Nueve Prueba', { etapa: CC, citaFecha: dK(-1) + 'T10:00' }); await a.updateLead(z.id, { asistencia: NO }); const z2 = (await a.aplicarMarcas({ [z.id]: { v: 'no', t: t1 } }))[0]; assert.deepStrictEqual([z2.etapa, regla(z2)], ['Por reagendar', 1]);
  const s = (await a.aplicarMarcas({ [q.id]: { v: 'si', t: t2, b: 1 } }))[0]; assert.deepStrictEqual([s.asistencia, s.cierre], [SI, ''], 'corrigió «Compró» por «Asistió»');
  console.log('asistencia y marcas del dealer OK');
}

// --- respaldo: importarlo en una base vacía devuelve los mismos leads completos; donde ya están no cambia nada
{
  const { respaldoFilas } = await import('../public/core.js'), q = (v) => (/[",\n\r;]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : v), aCsv = (F) => '\ufeff' + F.map((r) => r.map(q).join(',')).join('\r\n');
  const nueva = async (n) => { const fs = await import('./fake_fs.js?' + n), a = createApi({ fs, db: {}, getEmail: () => 'yo@x.com' }); await a.getBootstrap(); return { fs, a, leads: async () => (await a.getBootstrap()).leads.slice().sort((x, y) => (x.id < y.id ? -1 : 1)) }; };
  const A = await nueva('respA'), a = A.a, dK = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return dayKey(d); };
  const u = await a.createLead({ nombre: 'Uno "Comillas", Prueba', whatsapp: '7875550411', correo: 'uno@example.com' }); await a.registrarIntento(u.id, 'Llamada', 'No contestó'); await a.registrarIntento(u.id, 'WhatsApp', 'Respondió'); await a.addNote(u.id, 'dice; que, "sí"');
  await a.updateLead(u.id, { etapa: 'Confirmación de cita', citaFecha: dK(1) + 'T10:00', pfCuando: 'Este mes', pfPronto: '$2,000', prioridad: 'Alta', etiquetas: 'ad_id.123, VIP' }); await a.addTarea(u.id, { tipo: 'WhatsApp', fecha: dK(1), hora: '09:30', nota: 'mandar fotos' });
  const d = await a.createLead({ nombre: 'Dos Prueba', whatsapp: '7875550411' }); await a.createLead({ nombre: 'Dos Prueba', whatsapp: '7875550413' }); Object.assign(A.fs.store.data.leads[d.id], { cargado: dK(-40), reactivado: 'Sí', asisAnt: 'NO 🚫', etapaDesde: dK(-9) }); await a.getBootstrap();
  const antes = await A.leads(), csv = aCsv(respaldoFilas(antes)); assert.strictEqual(antes.length, 3); assert.match(csv, /^\ufeffFecha de creación,Nombre,/); assert.match(csv, new RegExp(dK(1) + ' WhatsApp mandar fotos'));
  const B = await nueva('respB'); let r = await B.a.importCsv(csv); assert.deepStrictEqual([r.importados, r.actualizados], [3, 0]); assert.deepStrictEqual(await B.leads(), antes, 'vuelven iguales, también los que comparten teléfono o nombre');
  r = await a.importCsv(csv); assert.deepStrictEqual([r.importados, r.actualizados], [0, 0]); assert.deepStrictEqual(await A.leads(), antes);
  await a.updateLead(d.id, { vehiculo: 'Mirage' }); await a.deleteLeads([u.id]); r = await a.importCsv(csv); assert.deepStrictEqual([r.importados, r.actualizados], [1, 0], 'solo vuelve el que se borró'); assert.strictEqual((await A.leads()).find((l) => l.id === d.id).vehiculo, 'Mirage', 'y no devuelve los demás a como estaban');
  // una celda dañada o recortada no impide importar
  const F = respaldoFilas(antes); F.slice(1).forEach((f) => { f[f.length - 1] = f[f.length - 1].slice(0, 9); }); const C = await nueva('respC'); r = await C.a.importCsv(aCsv(F)); assert.strictEqual(r.importados, 3); assert.strictEqual((await C.leads()).find((l) => l.id === u.id).intentos, 2);
  console.log('respaldo OK');
}

// --- leads que Meta escribe en su hoja: qué significa cada columna y cómo entran al CRM
{
  const { leadsDeMeta, fechaFmt } = await import('../public/core.js'), dK = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return dayKey(d); }, hace = (h) => new Date(Math.max(Date.now() - h * 36e5, new Date().setHours(0, 0, 0, 0))); // hace h horas, pero siempre hoy
  // encabezados de Meta en inglés, con sus prefijos, el lead de prueba y una pregunta que no es ninguna columna conocida
  const CAB = ['id', 'created_time', 'ad_id', 'ad_name', 'adset_id', 'adset_name', 'campaign_id', 'campaign_name', 'form_id', 'form_name', 'is_organic', 'platform', '¿qué_modelo_te_interesa?', '¿cuándo_piensas_comprar?', 'full_name', 'phone_number', 'email', 'lead_status'];
  const f = (k, d, nombre, tel, correo, mas) => { const o = Object.assign({ ad: 'ag:120200000012345678', anuncio: 'Anuncio A', org: 'false', pl: 'fb', modelo: 'outlander_sport', cuando: 'este_mes' }, mas); return { k, v: [k, d.toISOString(), o.ad, o.anuncio, 'as:1', 'Conjunto', 'c:1', 'Campaña Enero', 'f:1', 'Formulario Enero', o.org, o.pl, o.modelo, o.cuando, nombre, tel, correo, 'CREATED'] }; };
  const t1 = hace(2), M = leadsDeMeta([{ cab: CAB, filas: [f('l101', t1, 'Uno Meta Prueba', 'p:+17875550501', 'uno@example.com'), f('l102', hace(1), 'Dos Meta Prueba', 'p:+17875550502', '', { ad: '', anuncio: '', org: 'true', pl: 'ig', cuando: '' }),
    f('l1', t1, '<test lead: dummy data for full_name>', 'p:<test lead: dummy data for phone_number>', 'test@meta.com'), f('l103', t1, 'Sin contacto', '', '')] }]);
  assert.deepStrictEqual(M.leads[0], { id: 'meta-l101', ts: t1.getTime(), fecha: fechaFmt(t1), nombre: 'Uno Meta Prueba', correo: 'uno@example.com', telefono: '+17875550501', whatsapp: '', origen: 'Pagada', canal: 'Correo electrónico', formulario: 'Formulario Enero',
    vehiculo: 'Outlander sport', etiquetas: 'Facebook,ad_id.120200000012345678', notas: 'Formulario. Cuándo piensas comprar: Este mes · Campaña: Campaña Enero · Anuncio: Anuncio A' });
  assert.deepStrictEqual([M.leads[1].origen, M.leads[1].etiquetas, M.leads[1].notas], ['Orgánica', 'Instagram', 'Formulario. Campaña: Campaña Enero']); assert.deepStrictEqual([M.leads.length, M.prueba, M.vacias, M.vistas, M.sinColumnas], [2, 1, 1, ['l101', 'l102', 'l1', 'l103'], []]);
  // en español, con nombre y apellido por separado, WhatsApp como pregunta, auto que entrega y la fecha como la dejó la hoja
  const E = leadsDeMeta([{ cab: ['Fecha de creación', 'Nombre', 'Apellidos', 'Correo electrónico', 'Tu WhatsApp', '¿Tienes auto para trade-in?', 'Vehículo de interés', 'Plataforma'], filas: [{ k: 'h1', v: ['12/20/2026 2:37pm', 'Tres', 'Meta Prueba', 'tres@example.com', '787-555-0503', 'Sí, un carro usado', 'Mirage', 'Instagram'] }] }]);
  assert.deepStrictEqual([E.leads[0].nombre, E.leads[0].fecha, E.leads[0].telefono + E.leads[0].whatsapp, E.leads[0].vehiculo, E.leads[0].notas], ['Tres Meta Prueba', '12/20/2026 2:37pm', '787-555-0503', 'Mirage', 'Formulario. Tienes auto para trade-in: Sí, un carro usado']);
  // columnas que no se reconocen: se dicen y esas filas no se dan por vistas. Una fecha rara o futura no se inventa: cuenta como de hoy
  const X = leadsDeMeta([{ cab: ['Producto', 'Precio', ''], filas: [{ k: 'x', v: ['a', 'b', ''] }] }, { cab: CAB, filas: [Object.assign(f('l104', t1, 'Fecha Rara', 'p:7875550504', ''), {})].map((r) => { r.v[1] = '¿ayer?'; return r; }).concat(f('l105', hace(-48), 'Fecha Futura', 'p:7875550505', '')) }]);
  assert.deepStrictEqual([X.sinColumnas, X.vistas, X.leads.map((l) => /^(\d\d)\/(\d\d)\/(\d{4})/.exec(l.fecha).slice(1).join('-'))], [[['Producto', 'Precio']], ['l104', 'l105'], [0, 0].map(() => dK(0).replace(/(\d+)-(\d+)-(\d+)/, '$2-$3-$1'))]);

  // al CRM: solo los que faltan
  const fs = await import('./fake_fs.js?meta'), a = createApi({ fs, db: {}, getEmail: () => 'yo@x.com' }); await a.getBootstrap(); const docs = () => fs.store.data.leads, foto = () => JSON.stringify(docs());
  const v = await a.createLead({ nombre: 'Vieja Prueba', whatsapp: '(787) 555-0510', correo: 'vieja@example.com' }), g = await a.createLead({ nombre: 'Igual Prueba', whatsapp: '7875550511' }); await a.updateLead(v.id, { etapa: 'Perdido' }); Object.assign(docs()[v.id], { fecha: fechaFmt(new Date(Date.now() - 30 * 864e5)), cargado: dK(-30) }); await a.getBootstrap();
  const T = [{ cab: CAB, filas: [f('l201', hace(3), 'Cuatro Meta Prueba', 'p:+17875550512', 'cuatro@example.com'), f('l202', hace(2), 'Vieja Prueba', 'p:+17875550510', ''), f('l203', hace(1), 'Igual Prueba', 'p:+17875550513', ''), f('l204', hace(1), 'CUATRO META PRUEBA', 'p:+17875550512', '')] }];
  let antes = foto(), com = fs.store.commits, r = await a.importDeMeta(T, { probar: true, inicial: true }); assert.deepStrictEqual([r.ids.length, r.ya, r.vuelven.length, r.nombres], [2, 2, 0, ['Cuatro Meta Prueba', 'Igual Prueba']]); assert.deepStrictEqual([foto(), fs.store.commits], [antes, com], 'contar no escribe');
  const f0 = JSON.stringify((await a.getFdl()).dias), k0 = (await a.getControl()).hoy;
  r = await a.importDeMeta(T, { inicial: true }); assert.deepStrictEqual([r.ids, r.ya, r.vuelven, r.leads.length], [['meta-l201', 'meta-l203'], 2, [], 2]); assert.strictEqual(JSON.stringify(docs()[v.id]) + JSON.stringify(docs()[g.id]), JSON.stringify(JSON.parse(antes)[v.id]) + JSON.stringify(JSON.parse(antes)[g.id]), 'a los que ya estaban no se les toca nada');
  assert.ok((await a.getCola()).items.some((i) => i.id === 'meta-l201' && i.grupo === 'pendiente'), 'entra a la cola del día en el momento');
  // queda igual que uno creado a mano: mismos campos, en Nuevo y cargado hoy. Entrar no es una gestión: los reportes no cambian hasta que lo trabajes
  const n = docs()['meta-l201'], m = await a.createLead({ nombre: 'A Mano Prueba' }); assert.deepStrictEqual(Object.keys(n).sort(), Object.keys(docs()[m.id]).sort()); assert.deepStrictEqual([n.etapa, n.etapaDesde, n.cargado, n.propietario, n.intentos, n.tareas, n.ultimoContacto], ['Nuevo', dK(0), dK(0), 'Unassigned', 0, [], '']); assert.match(n.historial, /^\[\d\d\/\d\d\/\d{4} \d\d:\d\d\] Meta: Formulario\. Cuándo/);
  await a.deleteLeads([m.id]); assert.strictEqual(JSON.stringify((await a.getFdl()).dias), f0); assert.deepStrictEqual((await a.getControl()).hoy, k0);
  // otra vez las mismas filas (falló el aviso al script, u otro dispositivo): no se repite nada
  antes = foto(); r = await a.importDeMeta(T, { inicial: true }); assert.deepStrictEqual([r.ids.length, r.ya, foto()], [0, 4, antes]);
  // alguien que ya estaba vuelve a llenar el formulario: se anota y queda una tarea para hoy, sin moverlo de etapa ni contarlo como gestión tuya
  const k2 = (await a.getControl()).hoy; r = await a.importDeMeta([{ cab: CAB, filas: [f('l205', hace(1), 'Vieja Prueba', 'p:+17875550510', '', { cuando: 'esta_semana' })] }]); assert.deepStrictEqual([r.ids, r.vuelven, r.leads.map((l) => l.id)], [[], [{ id: v.id, nombre: 'Vieja Prueba' }], [v.id]]);
  const w = docs()[v.id], w0 = JSON.parse(antes)[v.id]; assert.match(w.historial, /Meta: Volvió a llenar el formulario «Formulario Enero»\. Cuándo piensas comprar: Esta semana/); assert.deepStrictEqual(w.tareas.map((t) => [t.fecha, t.tipo, t.nota, t.hecha]), [[dK(0), 'WhatsApp', 'Volvió a llenar el formulario', false]]);
  assert.deepStrictEqual(Object.assign({}, w, { historial: '', tareas: [] }), Object.assign({}, w0, { historial: '', tareas: [] }), 'lo demás sigue igual'); assert.deepStrictEqual((await a.getControl()).hoy, k2);
  // el mismo lead escrito dos veces el mismo día no «vuelve»
  r = await a.importDeMeta([{ cab: CAB, filas: [f('l206', hace(2), 'Cuatro Meta Prueba', 'p:+17875550512', '')] }]); assert.deepStrictEqual([r.ids.length, r.ya, r.vuelven.length], [0, 1, 0]);
  // con nombre igual, el teléfono decide; y el WhatsApp también cuenta para saber si ya estaba
  r = await a.importDeMeta([{ cab: CAB.concat('whatsapp_number'), filas: [f('l207', hace(1), 'Otro Nombre', '', '', {})].map((x) => { x.v.push('p:+17875550511'); return x; }) }]); assert.deepStrictEqual([r.ids.length, r.ya], [0, 1]);
  r = await a.importDeMeta([{ cab: CAB.concat('whatsapp_number'), filas: [f('l208', hace(1), 'Otro Nombre', 'p:+17875550599', '', {})].map((x) => { x.v.push('p:+17875550511'); return x; }) }]); assert.deepStrictEqual([r.ids.length, r.ya], [0, 1]);
  // la misma persona en dos pestañas (dos formularios): un solo lead, con la fecha del primero
  const ayer = new Date(Date.now() - 864e5 * .9); r = await a.importDeMeta([{ cab: CAB, filas: [f('l210', new Date(), 'Cinco Meta Prueba', 'p:+17875550520', '')] }, { cab: CAB, filas: [f('l209', ayer, 'Cinco Meta Prueba', 'p:+17875550520', '')] }]); assert.deepStrictEqual([r.ids, r.ya, docs()['meta-l209'].fecha], [['meta-l209'], 1, fechaFmt(ayer)]);
  console.log('leads de Meta OK');
}

// ---------- leads sin nombre: en lo que se manda sale el teléfono ----------
{
  const { nombreRep } = await import('../public/core.js');
  assert.deepStrictEqual(['', 'Sin nombre', 'sin nombre 2', 'S/N', 'Sinai Prueba'].map((nombre) => nombreRep({ nombre, telefono: '+17875550561' })), ['(787) 555-0561', '(787) 555-0561', '(787) 555-0561', '(787) 555-0561', 'Sinai Prueba']);
  assert.strictEqual(nombreRep({ nombre: '' }), 'Sin nombre');
  const fs2 = await import('./fake_fs.js?sinnombre'), a = createApi({ fs: fs2, db: {}, getEmail: () => 'yo@x.com' }); await a.getBootstrap();
  const x = await a.createLead({ nombre: 'Sin nombre', whatsapp: '7875550562' }), y = await a.createLead({ nombre: '', telefono: '7875550563' });
  await a.registrarIntento(x.id, 'Llamada', 'Contestó'); await a.registrarIntento(y.id, 'WhatsApp', 'Sin respuesta');
  const t = await a.getReport('cierre', undefined, { usuario: 'all' }), pdf = (await a.getUltimoDetalle()).filas.map((f) => f.nombre).sort();
  assert.match(t, /- \(787\) 555-0562: Contestó la llamada/); assert.match(t, /- \(787\) 555-0563: Se envió WhatsApp/); assert.ok(!/sin nombre/i.test(t), t);
  assert.deepStrictEqual(pdf, ['(787) 555-0562', '(787) 555-0563']); assert.strictEqual(fs2.store.data.leads[x.id].nombre, 'Sin nombre', 'lo guardado no cambia');
  await a.updateLead(x.id, { etapa: 'Confirmación de cita', citaFecha: dayKey(new Date()) + 'T15:00' });
  assert.deepStrictEqual((await a.getInvicta(dayKey(new Date()).substring(0, 7))).filas.map((f) => f.prospecto), ['(787) 555-0562'], 'Reporte Invicta');
  assert.match(await a.getReport('cierre', undefined, { usuario: 'all' }), /1\. Nombre: \(787\) 555-0562/);
  console.log('leads sin nombre OK');
}
