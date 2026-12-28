// Lógica del CRM (sin dependencias del navegador): datos en Firestore, métricas y reportes.
// `fs` recibe las funciones de Firestore (collection, doc, getDocs, query, where, writeBatch, increment)
// para poder probar todo con una base en memoria.

export const CONFIG = {
  STAGES: ['Nuevo', 'Intentando contacto', 'Contactado', 'Por agendar', 'Por reagendar', 'Confirmación de cita', 'En proceso de documentos', 'Ganado', 'Perdido', 'Reactivación'],
  STAGE_REACT: 'Reactivación', // cola de reactivación: fuera del pipeline
  DIAS_SIN_RESPUESTA: 8, // sin respuesta en este plazo (contado desde la carga al CRM) pasan a Reactivación: 8 para poder hacer el último contacto de la cadencia (día 7)
  STAGE_CITA: 'Confirmación de cita',
  TEAM_NAME: 'Stars Team',
  AGENT_NAME: 'Jarod',
  OWNERS: ['Bebo', 'Mike', 'Noel Ramos'],
  PRIORITIES: ['Alta', 'Media', 'Baja'],
  PRESETS: {
    Llamada: ['Buzón de voz', 'No contesta', 'Responde llamada', 'Número no disponible', 'Pidió que lo llamen más tarde'],
    WhatsApp: ['Se envió mensaje de WhatsApp', 'Se envió mensaje de WhatsApp de confirmación',
      'Se envió WhatsApp de seguimiento de registro y documentos', 'Respondió por WhatsApp'],
    Email: ['Se envió email']
  },
  CLIENT_NAME: 'Bebo & Mike',
  MAX_INTENTOS: 1, // (ya no limita la cola: manda la cadencia de abajo)
  // Cadencia por lead (día 0 = día en que entró al CRM o respondió por última vez). `siNoResp`: solo si el lead aún no ha respondido.
  CADENCIA: [
    { dia: 0, acciones: [{ c: ['Llamada'], t: 'Llamar', s: 'Llamar' },
      { c: ['WhatsApp'], t: 'WhatsApp porque no contestó', s: 'WhatsApp', siNoResp: true },
      { c: ['Email'], t: 'Email (dejó correo)', s: 'Email', siNoResp: true, conCorreo: true }] },
    { dia: 1, acciones: [{ c: ['Llamada'], t: 'Llamar en otro horario', s: 'Llamar (otro horario)' }] },
    { dia: 3, acciones: [{ c: ['WhatsApp'], t: 'WhatsApp de seguimiento', s: 'WhatsApp' }] },
    { dia: 5, acciones: [{ c: ['Llamada'], t: 'Llamar', s: 'Llamar' }] },
    { dia: 7, acciones: [{ c: ['WhatsApp', 'Email'], t: 'WhatsApp o email de cierre, o programar contacto futuro', s: 'WhatsApp o email de cierre' }] }
  ],
  // La misma cadencia en forma de pasos (lo que se edita en la app). Los pasos de Email son SOLO sugerencia: nunca detienen la cadencia.
  // p = plantilla de WhatsApp de ese paso · siNoResp = solo si aún no respondió · oEmail = un email también cumple el paso
  SECUENCIA: [
    { dia: 0, canal: 'Llamada', t: 'Llamar' },
    { dia: 0, canal: 'WhatsApp', t: 'WhatsApp porque no contestó', p: 'wa_tpl', siNoResp: true },
    { dia: 0, canal: 'Email', t: 'Email (si dejó correo)', siNoResp: true },
    { dia: 1, canal: 'Llamada', t: 'Llamar en otro horario' },
    { dia: 3, canal: 'WhatsApp', t: 'WhatsApp de seguimiento', p: 'wa_tpl3' },
    { dia: 5, canal: 'Llamada', t: 'Llamar' },
    { dia: 7, canal: 'WhatsApp', t: 'WhatsApp de cierre o programar contacto futuro', p: 'wa_cierre', oEmail: true }
  ],
  REGLAS: { noAsistio: true, recordatorio: true, sinTocar: true, pidioAgendar: true, descanso: true, topeLlamadas: true, waPrimero: true }, // automatizaciones (se pueden apagar en Secuencias)
  TOPE_LLAMADAS: 3, // llamadas seguidas sin respuesta: de ahí en adelante se sigue por WhatsApp (regla «topeLlamadas»)
  DESCANSO: 2, // días entre un contacto y el siguiente: a quien se contactó ayer no se le vuelve a pedir hoy (regla «descanso»)
  DIAS_FRIO: 3, // lead activo sin contacto en más de estos días = se marca como frío y sube en la cola
  RESULTADOS: { Llamada: ['Contestó', 'Buzón de voz', 'No contestó', 'Número equivocado'], WhatsApp: ['Respondió', 'Sin respuesta'], Email: ['Respondió', 'Sin respuesta'] },
  RES_AGENDAR: 'Pidió agendar', // éxito extra, válido en cualquier canal
  // listas de la tabla "Agendamientos" de Invicta
  OPCIONES: {
    canal: ['Campañas Meta', 'Facebook', 'LinkedIn', 'Email', 'instagram', 'Llamada'],
    fuente: ['Form', 'DM'],
    asistencia: ['SI ✅', 'NO 🚫', 'Reagendar'],
    cierre: ['SI ✅', 'En proceso', 'NO 🚫']
  },
  // por qué se pierde un negocio (lista corta para poder contarlos; siempre se puede añadir un detalle)
  MOTIVOS_PERDIDA: ['Precio o mensualidad', 'Crédito no aprobado', 'Compró en otro dealer', 'No contesta', 'Solo estaba mirando', 'Otro'],
  // perfil de compra: lo que un vendedor necesita saber antes de la cita. «q» = cómo se pregunta por teléfono
  PERFIL: [
    { k: 'pfCuando', t: '¿Cuándo compra?', c: 'cuándo compra', o: ['Este mes', '1 a 3 meses', 'Más adelante', 'Solo mirando'] },
    { k: 'pfPago', t: 'Forma de pago', c: 'forma de pago', o: ['Contado', 'Financiado', 'No ha decidido'] },
    { k: 'pfCredito', t: 'Crédito (según el cliente)', c: 'crédito', o: ['Bueno', 'Regular', 'Con problemas', 'No sabe'] },
    { k: 'pfPronto', t: 'Pronto disponible', c: 'pronto', ph: 'Ej. $2,000' },
    { k: 'pfMensual', t: 'Mensualidad que busca', c: 'mensualidad', ph: 'Ej. $400' },
    { k: 'pfTrade', t: 'Trade-in', c: 'trade-in', ph: 'Modelo y año, o «No tiene»' }
  ],
  REPORT_START_HOUR: 8,
  REPORT_END_HOUR: 17,
  DIAS_HABILES: [1, 2, 3, 4, 5] // 0=dom ... 6=sáb
};

const AGENDADAS = ['Confirmación de cita', 'En proceso de documentos', 'Ganado']; // los que cuentan como agendados
const ACTIVAS = ['Nuevo', 'Intentando contacto', 'Contactado', 'Por agendar', 'Por reagendar']; // leads que siguen en la cadencia de seguimiento
const SEGUIMIENTO = ['Confirmación de cita', 'En proceso de documentos']; // ya agendados: entran a la cola por sus propias reglas (cita de hoy, asistencia sin marcar, documentos detenidos)
const MOTIVO_TXT = { citahoy: 'Cita hoy', asistencia: 'Asistencia sin marcar', recordatorio: 'Cita mañana', vencido: 'Seguimiento vencido', tarea: 'Tarea de hoy', sinfecha: 'Cita sin fecha',
  hoy: 'Seguimiento para hoy', cerrar: 'Respondió: cerrar cita', agendar: 'Por agendar: fijar cita', docs: 'Documentos detenidos', rescate: 'Sin tocar {n} días', primero: 'Primer contacto', cadencia: 'Seguimiento día {d}', reactivacion: 'Reactivación' };
/** Estatus que toca tras un intento de contacto (solo avanza, y solo desde Nuevo / Intentando contacto / Contactado):
 *  sin respuesta -> Intentando contacto · respondió -> Contactado · pidió agendar -> Por agendar. '' = no cambia. */
export function etapaTrasIntento(etapa, texto) {
  const t = str(texto);
  if (etapa !== 'Nuevo' && etapa !== 'Intentando contacto' && etapa !== 'Contactado') return '';
  if (t === CONFIG.RES_AGENDAR) return 'Por agendar';
  if (EFECTIVO.test(t)) return etapa === 'Contactado' ? '' : 'Contactado';
  return etapa === 'Nuevo' ? 'Intentando contacto' : '';
}
const diaDe = (v) => (/^\d{4}-\d{2}-\d{2}/.test(str(v)) ? str(v).substring(0, 10) : '');
const NOTA_AGENDAR = 'Pidió agendar: fijar día y hora de la cita';
/** Próximo seguimiento que sigue pendiente ('' si ya se cumplió: hubo un contacto ese día o después). No cambia nada en la base. */
export function segPendiente(l) {
  const px = diaDe(l.proximo); if (!px) return '';
  return diaDe(l.ultIntento) >= px || diaDe(l.colaHecha) >= px || diaDe(l.ultimoContacto) > px ? '' : px;
}
/** Fecha de la cita que sigue en pie ('' si no hay o si se cayó: está en «Por reagendar» con la asistencia en No o Reagendar). */
export function citaViva(l) {
  return l.etapa === 'Por reagendar' && /^(no|reagendar)/.test(normName(l.asistencia)) ? '' : diaDe(l.citaFecha);
}
/** ¿La tarea sigue haciendo falta? No, si está hecha, si ya se contactó por ese canal en su día o después, o si era para conseguir una cita y la cita ya está puesta. */
export function tareaViva(l, t, hoy) {
  if (!t || t.hecha) return false;
  hoy = hoy || dayKey(new Date());
  if (t.por === 'sistema' && citaViva(l) >= t.fecha) return false;
  const ui = diaDe(l.ultIntento), mismo = str(l.ultResultado).indexOf(t.tipo + ':') === 0;
  return !(t.fecha < hoy && mismo && (t.nota === NOTA_AGENDAR ? ui > t.fecha : ui >= t.fecha));
}
/** Lo que se le pasó de fecha a un lead: su próximo seguimiento (si nadie lo ha contactado desde entonces) o una tarea sin hacer; lo más viejo primero. null = nada vencido.
 *  Con una cita por delante, el seguimiento anterior ya cumplió su función. */
export function vencidoDe(l, hoy) {
  hoy = hoy || dayKey(new Date());
  const cf = citaViva(l), px = cf > hoy || (cf === hoy && !str(l.asistencia).trim()) ? '' : segPendiente(l);
  return (px && px < hoy ? [{ fecha: px, tipo: 'Seguimiento' }] : [])
    .concat((l.tareas || []).filter((t) => t.fecha < hoy && tareaViva(l, t, hoy)).map((t) => ({ fecha: t.fecha, tipo: 'Tarea' })))
    .sort((a, b) => a.fecha.localeCompare(b.fecha))[0] || null;
}
/** Al registrar un contacto se cierran las tareas que ya tocaban: las de ese canal, o todas si el cliente respondió. Una tarea de hoy con hora que no ha llegado se queda. */
function cerrarTareas(tareas, tipo, texto, ahora) {
  const hoy = dayKey(ahora), h = pad(ahora.getHours()) + ':' + pad(ahora.getMinutes()), resp = EFECTIVO.test(str(texto));
  let n = 0;
  const r = (tareas || []).map((t) => {
    if (t.hecha || t.fecha > hoy || (t.fecha === hoy && t.hora && t.hora > h) || !(tipo === '*' || t.tipo === tipo || resp)) return t;
    if (t.nota === NOTA_AGENDAR && texto === CONFIG.RES_AGENDAR) return t; // sigue faltando la fecha
    n++; return Object.assign({}, t, { hecha: true });
  });
  return n ? r : null;
}
// ---------- contactos anotados en el historial (ya está en memoria: no hace lecturas) ----------
/** Contactos del lead, del más nuevo al más viejo: { canal, res, ok, day, h } · ok = respondió · h = hora con decimales (null si la línea no la trae). */
export function intentosDe(l) {
  const r = [];
  str(l && l.historial).split('\n').forEach((x) => {
    const m = /^\[([^\]]*)\]\s[^:]*:\s(Llamada|WhatsApp|Email):\s*(.*)$/.exec(x); if (!m) return;
    const f = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(m[1]);
    r.push({ canal: m[2], res: m[3], ok: EFECTIVO.test(m[3]), day: f ? f[3] + '-' + f[2] + '-' + f[1] : '', h: f && f[4] ? +f[4] + f[5] / 60 : null });
  });
  return r;
}
/** Los que van desde la última vez que respondió o que volvió de Reactivación: ninguno tuvo respuesta. */
function sinRespuesta(l) {
  const desde = [l.reintegro, l.ultRespuesta].map(diaDe).sort().pop(), r = [];
  for (const a of intentosDe(l)) { if (a.ok || (a.day && a.day < desde)) break; r.push(a); }
  return r;
}
export const llamadasSinResp = (l) => sinRespuesta(l).filter((a) => a.canal === 'Llamada').length;
/** ¿Ya se llamó bastante? Con CONFIG.TOPE_LLAMADAS seguidas sin respuesta, lo próximo es por WhatsApp. */
export const topeLlamadas = (l, reglas) => !(reglas && reglas.topeLlamadas === false) && llamadasSinResp(l) >= CONFIG.TOPE_LLAMADAS;
/** «WhatsApp primero»: lead nuevo del mes que no ha respondido y al que todavía no se ha llamado, o se le escribió antes de llamarlo. */
export function waPrimero(l, reglas) {
  if ((reglas && reglas.waPrimero === false) || l.reintegro || l.ultRespuesta || !(l.whatsapp || l.telefono || l.telefono2)) return false;
  const fk = fechaToKey(l.fecha); if (fk && fk.substring(0, 7) !== dayKey(new Date()).substring(0, 7)) return false;
  const p = intentosDe(l).filter((a) => a.canal !== 'Email').pop(); // el primero que se le hizo
  return !p || p.canal === 'WhatsApp';
}
/** A qué hora contestan: llamadas y respuestas por franja del día. */
export const FRANJAS = [
  { k: 'man', t: 'en la mañana', r: 'Antes de 11 am', a: 0, b: 11 },
  { k: 'med', t: 'al mediodía', r: '11 am a 2 pm', a: 11, b: 14 },
  { k: 'tar', t: 'en la tarde', r: '2 a 5 pm', a: 14, b: 17 },
  { k: 'noc', t: 'después de las 5', r: 'Después de 5 pm', a: 17, b: 24 }
];
const MIN_FRANJA = 20; // con menos llamadas que estas en una franja no se saca ninguna conclusión de ella
const franjaDe = (h) => (h === null ? '' : FRANJAS.find((f) => h >= f.a && h < f.b).k);
/** { f: { man: { n, ok }, … }, n, ok, mejor } · mejor = '' mientras no haya dos franjas con suficientes llamadas o la diferencia sea pequeña (menos de 5 puntos). */
export function horasLlamada(leads) {
  const f = {}, r = { f, n: 0, ok: 0, mejor: '' }; FRANJAS.forEach((x) => { f[x.k] = { n: 0, ok: 0 }; });
  (leads || []).forEach((l) => intentosDe(l).forEach((a) => {
    const k = a.canal === 'Llamada' && !/^(Llamada realizada|Número equivocado)/i.test(a.res) ? franjaDe(a.h) : ''; if (!k) return; // sin resultado, o a un número que no es, no dice nada de la hora
    f[k].n++; r.n++; if (a.ok) { f[k].ok++; r.ok++; }
  }));
  const v = (k) => f[k].ok / f[k].n, con = Object.keys(f).filter((k) => f[k].n >= MIN_FRANJA).sort((a, b) => v(b) - v(a));
  if (con.length > 1 && v(con[0]) - v(con[1]) >= 0.05) r.mejor = con[0];
  return r;
}
/** Para volver a llamar: una franja en la que todavía no se ha probado (la que mejor contesta, si se sabe). '' si no hay llamadas sin respuesta o ya se probó en todas. */
export function otraHora(l, horas) {
  const ya = {}; sinRespuesta(l).forEach((a) => { if (a.canal === 'Llamada' && a.h !== null) ya[franjaDe(a.h)] = 1; });
  if (!Object.keys(ya).length) return '';
  const f = (horas && horas.f) || {}, v = (x) => { const q = f[x.k]; return q && q.n >= MIN_FRANJA ? q.ok / q.n : -1; };
  const quedan = FRANJAS.filter((x) => !ya[x.k] && (x.k !== 'noc' || (f.noc && f.noc.n))).sort((a, b) => v(b) - v(a)); // después de las 5 solo si ya se llama a esa hora
  return quedan.length ? { k: quedan[0].k, t: quedan[0].t, ya: FRANJAS.filter((x) => ya[x.k]).map((x) => x.t).join(' y ') } : '';
}
/** ¿Qué funciona mejor como primer contacto? Leads creados desde `desde`, según el canal del primer intento. Cuentan los que ya tuvieron 3 días para responder; los demás van en `enPlazo`. */
export function primerContacto(leads, desde, hoy) {
  const g = () => ({ n: 0, resp: 0, cita: 0, ll: 0 }), r = { WhatsApp: g(), Llamada: g(), enPlazo: 0 };
  (leads || []).forEach((l) => {
    const c = fechaToKey(l.fecha) || diaDe(l.cargado); if (!c || c < desde) return;
    const A = intentosDe(l).filter((a) => a.day), p = A.filter((a) => a.canal !== 'Email').pop(); if (!p) return;
    const fin = addDays(p.day, 3); if (fin >= hoy) { r.enPlazo++; return; }
    const x = r[p.canal], en3 = A.filter((a) => a.day <= fin);
    x.n++; x.ll += en3.filter((a) => a.canal === 'Llamada').length;
    if (en3.some((a) => a.ok)) x.resp++;
    if (str(l.citaFecha).trim() || [CONFIG.STAGE_CITA, 'En proceso de documentos', 'Ganado'].indexOf(l.etapa) !== -1) x.cita++;
  });
  return r;
}
const PROPUESTAS = ['Por agendar', 'Por reagendar', 'Confirmación de cita']; // pasar a estos estatus = "llamada propuesta" del FDL
const TOUCH_FDL = { Llamada: 1, WhatsApp: 1, Email: 1, Nota: 1, 'Cambio de etapa': 1 }; // acciones que cuentan como "gestión" del día
const EFECTIVO = /^(Responde llamada|Pidió que lo llamen|Respondió|Contestó|Pidió agendar)/i; // resultados que cuentan como "contactado"
const TIPOS = ['Llamada', 'WhatsApp', 'Email'];
// campos que guarda cada lead
const FIELDS = ['fecha', 'nombre', 'correo', 'origen', 'formulario', 'canal', 'etapa', 'propietario', 'etiquetas',
  'telefono', 'telefono2', 'whatsapp', 'prioridad', 'ultimoContacto', 'proximo', 'historial',
  'vehiculo', 'citaFecha', 'proxAccion', 'reactivado', 'asistencia', 'cierre', 'ultIntento', 'ultResultado',
  'cargado', 'ultRespuesta', 'marcaT', 'asisAnt', 'reintegro', 'reactivacionFecha', 'reactivacionMotivo', 'secuencia', 'etapaDesde', 'colaHecha',
  'pfCuando', 'pfPago', 'pfCredito', 'pfPronto', 'pfMensual', 'pfTrade']; // marcaT = hora de la última marca del dealer (enlace de citas) que ya se aplicó · asisAnt = asistencia de la cita anterior, que sigue escrita en la hoja · colaHecha = último día en que se completó en la cola sin registrar contacto · cargado = día en que entró al CRM (distinto de «fecha», la del formulario): el plazo de 7 días cuenta desde aquí
const NUMS = ['intentos', 'llamadas', 'whatsapps', 'emails', 'intentosDia']; // contadores (intentosDia vale solo si ultIntento es hoy)
const CONTADOR = { Llamada: 'llamadas', WhatsApp: 'whatsapps', Email: 'emails' };
// campos que se pueden editar desde la interfaz
const EDITABLE = ['nombre', 'correo', 'origen', 'formulario', 'canal', 'etapa', 'propietario', 'telefono', 'telefono2',
  'whatsapp', 'prioridad', 'ultimoContacto', 'proximo', 'etiquetas', 'vehiculo', 'citaFecha', 'proxAccion', 'reactivado',
  'asistencia', 'cierre', 'secuencia', 'pfCuando', 'pfPago', 'pfCredito', 'pfPronto', 'pfMensual', 'pfTrade'];
// encabezados de la hoja de Google (CSV) -> campo
export const CSV_HEADERS = {
  'Fecha de creación': 'fecha', 'Nombre': 'nombre', 'Correo electrónico': 'correo', 'Origen': 'origen',
  'Formulario': 'formulario', 'Canal': 'canal', 'Etapa': 'etapa', 'Propietario': 'propietario',
  'Etiquetas': 'etiquetas', 'Teléfono': 'telefono', 'Número de teléfono secundario': 'telefono2',
  'Número de WhatsApp': 'whatsapp', 'Prioridad': 'prioridad', 'Último contacto': 'ultimoContacto',
  'Próximo seguimiento': 'proximo', 'Historial': 'historial', 'CRM ID': 'id',
  'Vehículo de interés': 'vehiculo', 'Fecha y hora de la cita': 'citaFecha', 'Próxima acción': 'proxAccion',
  'Reactivación': 'reactivado', 'Asistencia': 'asistencia', 'Cierre - Pago': 'cierre',
  'Cuándo compra': 'pfCuando', 'Forma de pago': 'pfPago', 'Crédito': 'pfCredito', 'Pronto': 'pfPronto', 'Mensualidad': 'pfMensual', 'Trade-in': 'pfTrade'
};
// respaldo: las columnas de arriba (con las que se puede volver a importar), tres para leer y, en «Datos del CRM», lo que no tiene columna propia
const DATOS_CRM = 'Datos del CRM', RESTO = FIELDS.concat(NUMS).filter((k) => Object.values(CSV_HEADERS).indexOf(k) === -1);
/** Todos los leads completos: [encabezados, …filas]. Importar el respaldo devuelve los leads que falten tal como estaban. */
export function respaldoFilas(leads) {
  const H = Object.keys(CSV_HEADERS);
  return [H.concat('Cargado al CRM', 'Intentos', 'Tareas pendientes', DATOS_CRM)].concat(leads.map((l) => {
    const x = {}, tareas = l.tareas || [];
    RESTO.forEach((k) => { if (l[k]) x[k] = l[k]; });
    if (tareas.length) x.tareas = tareas;
    return H.map((h) => str(l[CSV_HEADERS[h]])).concat(str(l.cargado), str(l.intentos), tareas.filter((t) => !t.hecha).map((t) => str(t.fecha) + ' ' + str(t.tipo) + ' ' + str(t.nota)).join(' | '), JSON.stringify(x));
  }));
}
/** «Datos del CRM» de una fila -> campos del lead ({} si el archivo no es un respaldo o la celda está dañada). */
function datosCrm(t) {
  const o = {}; let x = null;
  try { x = JSON.parse(t); } catch (e) { /* no es un respaldo */ }
  if (!x || typeof x !== 'object') return o;
  RESTO.forEach((k) => { if (x[k]) o[k] = NUMS.indexOf(k) === -1 ? str(x[k]) : Number(x[k]) || 0; });
  if (Array.isArray(x.tareas)) o.tareas = x.tareas.filter((t) => t && t.id);
  return o;
}
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

// ---------- fechas ----------
const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const MES3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** "2026-12-20" -> "20 dic" (con el año solo si no es el actual): el formato de fecha de toda la interfaz. */
export function fechaHum(k) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(k || '')); if (!m) return String(k || '');
  return +m[3] + ' ' + (MES3[+m[2] - 1] || '') + (+m[1] === new Date().getFullYear() ? '' : ' ' + m[1]);
}
const stampDMY = (d) => pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
export function fechaFmt(d) {
  const h = d.getHours();
  return pad(d.getMonth() + 1) + '/' + pad(d.getDate()) + '/' + d.getFullYear() + ' ' + (h % 12 || 12) + ':' + pad(d.getMinutes()) + (h >= 12 ? 'pm' : 'am');
}
/** Fecha de creación de un lead nuevo: la que trae el formulario (Meta) si es válida y no está en el futuro; si no, ahora.
 *  Acepta "2026-12-19T14:37" (campo de fecha y hora) o "12/19/2026 2:37pm". */
export function fechaCreacion(v) {
  const s = String(v || '').trim(), ahora = new Date();
  let d = null, m;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(s))) d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})\s*(am|pm)$/i.exec(s))) { let h = +m[4] % 12; if (m[6].toLowerCase() === 'pm') h += 12; d = new Date(+m[3], +m[1] - 1, +m[2], h, +m[5]); }
  if (!d || isNaN(d) || d.getTime() > ahora.getTime() + 5 * 60000 || d.getFullYear() < 2000) d = ahora;
  return fechaFmt(d);
}
/** "12/09/2026 1:14am" (mm/dd/yyyy) -> "2026-12-09" */
export function fechaToKey(s) {
  const m = /(\d+)\/(\d+)\/(\d+)/.exec(String(s || ''));
  return m ? m[3] + '-' + pad(+m[1]) + '-' + pad(+m[2]) : '';
}
/** Ajustes compartidos por el equipo (config/ajustes): gasto por anuncio y metas. Solo números positivos y claves conocidas. */
const METAS = ['int', 'llam', 'agm', 'pi', 'pa'];
export function limpiarAjustes(o) {
  o = o && typeof o === 'object' ? o : {};
  const r = { gastos: {}, metas: {} }, g = o.gastos || {}, m = o.metas || {};
  Object.keys(g).slice(0, 500).forEach((k) => { const v = Math.round(Number(g[k]) * 100) / 100; if (/^[\w.-]{1,60}$/.test(k) && v > 0 && v < 1e7) r.gastos[k] = v; });
  METAS.forEach((k) => { const v = Math.round(Number(m[k])); if (v > 0 && v < 100000) r.metas[k] = v; });
  return r;
}
// ---------- secuencias: pasos planos <-> cadencia agrupada por día ----------
const ETQ = { Llamada: 'Llamar', WhatsApp: 'WhatsApp', Email: 'Email' };
export function agruparPasos(pasos) {
  const dias = {};
  (pasos || []).forEach((x, i) => {
    const ac = { c: [x.canal].concat(x.oEmail && x.canal !== 'Email' ? ['Email'] : []), t: x.t || ETQ[x.canal], s: ETQ[x.canal], canal: x.canal, p: x.p || '', i };
    if (x.siNoResp) ac.siNoResp = true;
    if (x.canal === 'Email') { ac.conCorreo = true; ac.opcional = true; } // el email es sugerencia: no traba la gestión
    (dias[x.dia] = dias[x.dia] || []).push(ac);
  });
  return Object.keys(dias).map(Number).sort((a, b) => a - b).map((d) => ({ dia: d, acciones: dias[d] }));
}
/** La misma secuencia con el WhatsApp del primer día antes de la llamada, y la llamada solo si no respondió. Si ese día no tiene los dos pasos, o ya van en ese orden, queda igual. */
export function conWaPrimero(pasos) {
  const de = (c) => (pasos || []).findIndex((x) => x.dia === 0 && x.canal === c), ll = de('Llamada'), wa = de('WhatsApp');
  if (ll === -1 || wa < ll) return pasos;
  const r = pasos.slice(), w = pasos[wa];
  r[ll] = { dia: 0, canal: 'WhatsApp', t: 'WhatsApp de primer contacto', p: w.p && w.p !== 'wa_tpl' ? w.p : 'wa_primero' }; if (w.oEmail) r[ll].oEmail = true;
  r[wa] = { dia: 0, canal: 'Llamada', t: 'Llamar si no respondió', siNoResp: true };
  return r;
}
export function seqDefault() {
  return { secuencias: [{ id: 'base', nombre: 'Lead nuevo', pasos: CONFIG.SECUENCIA.map((x) => Object.assign({}, x)) }], plantillas: {}, reglas: Object.assign({}, CONFIG.REGLAS) };
}
/** Limpia lo que llega del editor (o de Firestore): valores válidos, límites de tamaño y siempre al menos la secuencia base. */
export function limpiarSecuencias(cfg) {
  const d = seqDefault(), o = cfg && typeof cfg === 'object' ? cfg : {};
  const txt = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().substring(0, n);
  const seqs = (Array.isArray(o.secuencias) ? o.secuencias : []).slice(0, 10).map((q, k) => {
    const pasos = (Array.isArray(q && q.pasos) ? q.pasos : []).slice(0, 20).filter((x) => x && ['Llamada', 'WhatsApp', 'Email'].indexOf(x.canal) !== -1).map((x) => {
      const r = { dia: Math.max(0, Math.min(60, Math.round(Number(x.dia) || 0))), canal: x.canal, t: txt(x.t, 120) || ETQ[x.canal] };
      if (x.p && x.canal === 'WhatsApp') r.p = txt(x.p, 60);
      if (x.siNoResp) r.siNoResp = true;
      if (x.oEmail && x.canal !== 'Email') r.oEmail = true;
      return r;
    }).sort((a, b) => a.dia - b.dia);
    const id = k === 0 ? 'base' : (txt(q && q.id, 30).replace(/[^\w-]/g, '') || 's' + k);
    return { id, nombre: txt(q && q.nombre, 40) || (k === 0 ? 'Lead nuevo' : 'Secuencia ' + (k + 1)), pasos };
  }).filter((q, k) => k === 0 || q.pasos.length);
  if (!seqs.length || !seqs[0].pasos.length) seqs[0] = d.secuencias[0];
  const pl = {};
  Object.keys(o.plantillas || {}).slice(0, 60).forEach((k) => { const v = String(o.plantillas[k] || '').trim().substring(0, 1500); if (v && /^(wa|call)_/.test(k) && k.length <= 60) pl[k] = v; });
  const rg = {}; Object.keys(d.reglas).forEach((k) => { rg[k] = o.reglas && k in o.reglas ? !!o.reglas[k] : d.reglas[k]; });
  return { secuencias: seqs, plantillas: pl, reglas: rg };
}
export function fechaTs(s) {
  const m = /(\d+)\/(\d+)\/(\d+)(?:\s+(\d+):(\d+)\s*(am|pm)?)?/i.exec(String(s || ''));
  if (!m) return 0;
  let h = +(m[4] || 0); const pm = (m[6] || '').toLowerCase();
  if (pm === 'pm' && h < 12) h += 12; if (pm === 'am' && h === 12) h = 0;
  return new Date(+m[3], +m[1] - 1, +m[2], h, +(m[5] || 0)).getTime();
}
const addDays = (key, n) => { const p = key.split('-'); return dayKey(new Date(+p[0], +p[1] - 1, +p[2] + n)); };
const dmy = (key) => { const p = key.split('-'); return p[2] + '-' + p[1] + '-' + p[0]; };

export const normStage = (s) => {
  s = String(s || '').trim();
  if (!s || s === 'Registrado') return CONFIG.STAGES[0];
  return s === 'No agendó' ? 'Perdido' : s;
};
/** "2026-12-10T15:30" -> "10-12-2026 3:30 PM" */
/** ¿Se quedó sin nombre? Vacío o lo que se escribe cuando el cliente no lo da («Sin nombre», «s/n», «desconocido»…). */
export function sinNombre(l) {
  const n = String((l && l.nombre) || '').trim().toLowerCase().replace(/[().]/g, '').replace(/\s+/g, ' ');
  return /^(|sin nombres?( \d+)?|sin nombre .*|s\/n|n\/a|no dio( su)? nombre|desconocid[oa]|-+|\?+)$/.test(n);
}
/** El nombre como sale en los mensajes que se mandan: si no hay, el teléfono (787) 555-0101. Lo guardado no cambia. */
export function nombreRep(l) {
  if (!sinNombre(l)) return l.nombre;
  const t = String((l && (l.whatsapp || l.telefono || l.telefono2)) || '').trim(), d = t.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  return d.length === 10 ? '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6) : t || 'Sin nombre';
}
if (typeof window !== 'undefined') Object.assign(window, { nombreRep, sinNombre }); // para el mensaje del grupo (crm360.js) y el saludo de WhatsApp

export function fmtCita(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(String(v || ''));
  if (!m) return String(v || '');
  let out = m[3] + '-' + m[2] + '-' + m[1];
  if (m[4]) { const h = +m[4]; out += ' ' + (h % 12 || 12) + ':' + m[5] + ' ' + (h >= 12 ? 'PM' : 'AM'); }
  return out;
}
const str = (v) => (v === null || v === undefined) ? '' : String(v);

// ---------- CSV ----------
export function parseCsv(text) {
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const first = text.split(/\r?\n/, 1)[0] || '';
  const cnt = (c) => first.split(c).length;
  const sep = (cnt('\t') > cnt(',') && cnt('\t') > cnt(';')) ? '\t' : (cnt(';') > cnt(',') ? ';' : ','); // pegado desde Excel/Sheets = tabulaciones
  const rows = [];
  let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
      else f += c;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(f); f = ''; rows.push(row); row = [];
    } else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter((r) => r.some((x) => String(x).trim() !== ''));
}

const normName = (v) => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
/** Teléfono para comparar: los últimos 10 dígitos ('' si no está completo). */
const tel10 = (v) => { const d = String(v || '').replace(/\D/g, '').slice(-10); return d.length === 10 ? d : ''; };
/** Con el mismo nombre, ¿es otra persona? Sí, cuando el teléfono o el correo que trae no es de los que ya tiene el lead. */
function otraPersona(l, tel, correo) {
  const t = tel10(tel), suyos = [l.telefono, l.whatsapp, l.telefono2].map(tel10).filter(Boolean);
  const m = str(correo).trim().toLowerCase(), lm = str(l.correo).trim().toLowerCase();
  if ((t && suyos.indexOf(t) !== -1) || (m && m === lm)) return false;
  return !!(t && suyos.length) || !!(m && lm);
}

function hash(s, seed) {
  let h = seed;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 33) + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** Lead del CRM -> lo que recibe la hoja (ver apps-script/Code.gs, syncLeads_). */
export function sheetLead(l) {
  return {
    id: l.id, nombre: l.nombre, canal: l.canal, formulario: l.formulario, etapa: l.etapa,
    vendedor: l.propietario === 'Unassigned' ? '' : l.propietario,
    telefono: l.whatsapp || l.telefono || l.telefono2 || '', correo: l.correo, fecha: l.fecha,
    proximo: l.proximo, ultimo: l.ultimoContacto, notas: str(l.historial).split('\n')[0].replace(/^\[[^\]]*\]\s*(?:[\w.-]+:\s*)?/, ''),
    asistencia: l.asistencia, cierre: l.cierre, vehiculo: l.vehiculo, citaFecha: l.citaFecha, proxAccion: l.proxAccion, reactivado: l.reactivado,
    llamadas: l.llamadas, whatsapps: l.whatsapps, emails: l.emails, ultIntento: l.ultIntento, intentosDia: l.intentosDia, ultResultado: l.ultResultado, marcaT: l.marcaT
  };
}

// ---------- leads que Meta escribe en una hoja de Google (formularios instantáneos conectados con Google Sheets) ----------
/** "¿Qué_modelo te interesa?" -> "que modelo te interesa": no importa si el encabezado viene en inglés o en español, con guiones o con signos. */
const encab = (h) => normName(h).replace(/[^a-z0-9]+/g, ' ').trim();
const META_COL = [
  ['id', /^((lead|leadgen) ?)?id$/], ['fecha', /^(created (time|at|date)|date created|submi(tted|ssion)( at| time| date)?|fecha( y hora)?( de (creacion|registro|envio))?|hora de creacion)$/],
  ['nombre', /^(full name|name|nombre( completo)?|nombre y apellidos?)$/], ['nom1', /^(first name|primer nombre|nombres)$/], ['ape', /^(last name|apellidos?)$/],
  ['telefono', /^((work )?phone( number)?|(mobile|cell)( phone| number)?|(numero de )?(telefono|celular|movil)( movil| celular)?)$/], ['whatsapp', /^(numero de )?whats ?app( number)?$/],
  ['correo', /^((work )?e ?mail( address)?|(direccion de )?correo( electronico)?)$/], ['plataforma', /^(platform|plataforma)$/], ['organico', /^((is )?organic|(es )?organico)$/],
  ['adId', /^(ad id|(id|identificador) del anuncio)$/], ['anuncio', /^(ad name|nombre del anuncio)$/], ['campana', /^(campaign name|nombre de la campana)$/], ['formulario', /^(form name|(nombre del )?formulario)$/],
  ['', /^((ad ?set|campaign|form|page|post) id|ad ?set name|lead status|estado( del (lead|cliente potencial))?|inbox url|(id|identificador) (de la|del) .*|nombre del conjunto de anuncios)$/] // técnicas: no aportan al vendedor
];
/** Fecha de Meta ("2026-12-25T10:33:12-04:00", "…+0000" o la que haya puesto la hoja) -> Date; null si no se entiende o está en el futuro. */
function fechaMeta(v) {
  const s = str(v).trim(), m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2}))?/.exec(s);
  const d = /T.*(Z|[+-]\d{2}:?\d{2})$/.test(s) ? new Date(s.replace(/([+-]\d{2})(\d{2})$/, '$1:$2')) : m ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) : new Date(fechaTs(s) || NaN);
  return isNaN(d) || d.getTime() > Date.now() + 5 * 60000 ? null : d;
}
/**
 * tablas = [{ cab: [encabezados], filas: [{ k, v: [valores] }] }] -> { leads, vistas, prueba, vacias, sinColumnas }.
 * Los encabezados exactos dependen de cada formulario: se reconocen los habituales y cualquier otra pregunta va a las notas del lead.
 * vistas = claves de las filas entendidas · sinColumnas = encabezados de las tablas donde no se encontró nombre o forma de contacto (no se marcan como vistas).
 */
export function leadsDeMeta(tablas) {
  const r = { leads: [], vistas: [], prueba: 0, vacias: 0, sinColumnas: [] };
  const bonito = (s) => { const t = str(s).replace(/[_\s]+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
  (tablas || []).forEach((t) => {
    const H = t.cab.map(encab), col = {}, usada = {};
    META_COL.forEach(([k, re]) => H.forEach((h, i) => { if (!usada[i] && re.test(h) && !(k && k in col)) { usada[i] = 1; if (k) col[k] = i; } }));
    const quiza = (k, re, no) => { const i = k in col ? -1 : H.findIndex((h, j) => !usada[j] && re.test(h) && !(no && no.test(h))); if (i !== -1) { usada[i] = 1; col[k] = i; } };
    if (!('whatsapp' in col)) quiza('telefono', /telefono|celular|phone|whats ?app/);
    quiza('correo', /correo|e ?mail/); if (!('nom1' in col)) quiza('nombre', /\b(nombre|name)\b/);
    quiza('vehiculo', /vehiculo|modelo|vehicle|\b(model|autos?|carro|guagua)\b/, /trade|cambio|actual|tienes|usado/);
    if (!('nombre' in col || 'nom1' in col) || !('telefono' in col || 'whatsapp' in col || 'correo' in col)) { r.sinColumnas.push(t.cab.filter((h) => str(h).trim())); return; }
    t.filas.forEach((f) => {
      const g = (k) => (k in col ? str(f.v[col[k]]).trim() : ''), limpio = (k) => g(k).replace(/^[a-z]{1,3}:/i, ''); // Meta escribe "p:+1787…" y "ag:1202…"
      r.vistas.push(f.k);
      if (f.v.some((x) => /^<test lead/i.test(str(x))) || /^test@(fb|meta)\.com$/i.test(g('correo'))) { r.prueba++; return; }
      const telefono = limpio('telefono'), whatsapp = limpio('whatsapp'), correo = g('correo');
      if (!telefono && !whatsapp && !correo) { r.vacias++; return; }
      const d = fechaMeta(g('fecha')) || new Date(), nom = g('nombre') || g('nom1'), ape = g('ape'), ad = limpio('adId').replace(/\D/g, ''), pl = g('plataforma').toLowerCase();
      const notas = t.cab.map((h, i) => (usada[i] || !str(f.v[i]).trim() ? '' : bonito(str(h).replace(/[¿?:]/g, ' ')) + ': ' + bonito(f.v[i]))).concat(g('campana') && 'Campaña: ' + g('campana'), g('anuncio') && 'Anuncio: ' + g('anuncio')).filter(Boolean);
      r.leads.push({ id: 'meta-' + str(f.k).replace(/[^\w-]/g, ''), ts: d.getTime(), fecha: fechaFmt(d), nombre: ape && nom.indexOf(ape) === -1 ? (nom + ' ' + ape).trim() : nom, correo, telefono, whatsapp,
        // igual que los que se pegan del centro de leads: así los reportes por canal y por anuncio no se parten en dos
        origen: /^(true|verdadero|si|yes|1)$/.test(normName(g('organico'))) ? 'Orgánica' : 'Pagada', canal: 'Correo electrónico', formulario: g('formulario'), vehiculo: bonito(g('vehiculo')),
        etiquetas: [/^(fb|facebook)$/.test(pl) ? 'Facebook' : /^(ig|instagram)$/.test(pl) ? 'Instagram' : bonito(pl), ad && 'ad_id.' + ad].filter(Boolean).join(','),
        notas: notas.length ? 'Formulario. ' + notas.join(' · ').replace(/\n/g, ' ').substring(0, 600) : '' });
    });
  });
  return r;
}

// ---------- API ----------
export function createApi({ fs, db, getEmail, onLive }) {
  const { collection, doc, getDocs, query, where, writeBatch, increment } = fs;
  const leadsCol = () => collection(db, 'leads');
  const logCol = () => collection(db, 'log');
  const cache = new Map();
  const me = () => String(getEmail() || 'usuario').split('@')[0];
  let lastTs = 0;
  const nextTs = () => (lastTs = Math.max(Date.now(), lastTs + 1)); // orden estable dentro de una misma acción

  function toLead(id, d) {
    const o = { id };
    FIELDS.forEach((k) => { o[k] = str(d[k]); });
    o.etapa = normStage(o.etapa);
    NUMS.forEach((k) => { o[k] = Number(d[k]) || 0; });
    // tareas manuales: viven dentro del documento del lead (cero lecturas extra) y NO se mandan a la hoja de Google (ver sheetLead)
    o.tareas = Array.isArray(d.tareas) ? d.tareas.filter((t) => t && t.id).map((t) => ({ id: str(t.id), tipo: str(t.tipo), fecha: str(t.fecha), hora: str(t.hora), nota: str(t.nota), hecha: !!t.hecha, por: str(t.por) })) : [];
    return o;
  }

  // Tiempo real: si el entorno trae onSnapshot, la PRIMERA foto reemplaza al getDocs (mismo costo) y después solo se
  // cobran los leads que cambian. Mientras el oyente esté vivo, volver a "cargar" no lee nada: la memoria ya está al día.
  // Si falla (sin permiso, sin red, sesión cerrada) se apaga y se vuelve al getDocs de siempre.
  let live = null, alCambiar = () => {};
  function startLive() {
    return new Promise((resolve, reject) => {
      let first = true;
      const yo = live = { ok: false };
      try {
        yo.unsub = fs.onSnapshot(leadsCol(), (snap) => {
          if (live !== yo) return;
          if (first) {
            first = false; cache.clear();
            snap.docs.forEach((d) => cache.set(d.id, toLead(d.id, d.data())));
            yo.ok = true; resolve(); return;
          }
          const out = [];
          snap.docChanges().forEach((ch) => {
            const id = ch.doc.id;
            if (ch.type === 'removed') cache.delete(id); else cache.set(id, toLead(id, ch.doc.data()));
            // los cambios hechos desde este mismo navegador ya los pintó la interfaz: solo se avisa de los de otras personas
            if (!(ch.doc.metadata && ch.doc.metadata.hasPendingWrites)) out.push({ tipo: ch.type, id, lead: ch.type === 'removed' ? null : cache.get(id) });
          });
          if (out.length) { alCambiar(); if (onLive) onLive(out); }
        }, (err) => {
          if (live === yo) live = null;
          if (first) { first = false; reject(err); }
        });
      } catch (e) { if (live === yo) live = null; reject(e); }
    });
  }
  async function loadLeads() {
    if (live && live.ok) return;
    if (live && live.p) { try { await live.p; return; } catch (e) { /* cae al getDocs */ } }
    else if (fs.onSnapshot && !live) { const p = startLive(); if (live) live.p = p; try { await p; return; } catch (e) { /* cae al getDocs */ } }
    const snap = await getDocs(leadsCol());
    cache.clear();
    snap.docs.forEach((d) => cache.set(d.id, toLead(d.id, d.data())));
  }
  async function ensureLeads() { if (!cache.size) await loadLeads(); }
  /** Para saber si alguien ya está en el CRM: por teléfono (últimos 10 dígitos), por correo o por nombre (el mismo nombre con otro teléfono o correo es otra persona). */
  function indiceLeads() {
    const tel = new Map(), mail = new Map(), name = new Map();
    const sumar = (l) => {
      [l.telefono, l.whatsapp, l.telefono2].forEach((t) => { const k = tel10(t); if (k && !tel.has(k)) tel.set(k, l); });
      const m = str(l.correo).trim().toLowerCase(); if (m && !mail.has(m)) mail.set(m, l);
      const n = normName(l.nombre); if (n && !name.has(n)) name.set(n, l);
    };
    cache.forEach(sumar);
    return { sumar, buscar: (t, correo, nombre) => { const n = name.get(normName(nombre)); return tel.get(tel10(t)) || mail.get(str(correo).trim().toLowerCase()) || (n && !otraPersona(n, t, correo) ? n : null); } };
  }
  function getLead(id) {
    const l = cache.get(String(id));
    if (!l) throw new Error('Lead no encontrado');
    return l;
  }
  function pick(patch) {
    const p = {};
    Object.keys(patch || {}).forEach((k) => { if (EDITABLE.indexOf(k) !== -1) p[k] = str(patch[k]); });
    return p;
  }

  // Todas las escrituras se acumulan como operaciones y se envían en lotes (máx. 500 por lote)
  async function commit(ops) {
    for (let i = 0; i < ops.length; i += 450) {
      const b = writeBatch(db);
      ops.slice(i, i + 450).forEach((o) => { if (o[0] === 'set') b.set(o[1], o[2]); else if (o[0] === 'delete') b.delete(o[1]); else b.update(o[1], o[2]); });
      await b.commit();
    }
  }
  const nuevoToken = () => { const a = new Uint8Array(16); globalThis.crypto.getRandomValues(a); return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join(''); };
  // secuencias, plantillas y reglas compartidas: un documento config/secuencias (se lee junto con config al cargar)
  let seqCfg = limpiarSecuencias(seqDefault()), seqGrupos = {}, seqWa = {}; // seqWa = las mismas con el WhatsApp antes que la llamada
  function usarSecuencias(cfg) { seqCfg = limpiarSecuencias(cfg); seqGrupos = {}; seqWa = {}; seqCfg.secuencias.forEach((q) => { seqGrupos[q.id] = agruparPasos(q.pasos); seqWa[q.id] = agruparPasos(conWaPrimero(q.pasos)); }); }
  usarSecuencias(seqDefault());
  let ajustes = limpiarAjustes({});
  const leerAjustes = (snap) => { const a = snap.docs.find((x) => x.id === 'ajustes'); try { return limpiarAjustes(a ? JSON.parse(a.data().json || '{}') : {}); } catch (e) { return limpiarAjustes({}); } };
  async function cargarConfig() {
    try {
      const snap = await getDocs(query(collection(db, 'config')));
      ajustes = leerAjustes(snap);
      const d = snap.docs.find((x) => x.id === 'secuencias');
      usarSecuencias(d ? JSON.parse(d.data().json || '{}') : seqDefault());
    } catch (e) { /* sin config: se queda con la secuencia por defecto */ }
  }
  const grupos = (l, antes) => { const g = !antes && waPrimero(l, seqCfg.reglas) ? seqWa : seqGrupos; return g[l.secuencia] || g.base; }; // antes = se le llamó antes de escribirle
  async function tokenVista(crear) {
    const snap = await getDocs(query(collection(db, 'config')));
    const d = snap.docs.find((x) => x.id === 'vista');
    let tok = d && d.data().token;
    if (!tok && crear) { tok = nuevoToken(); await commit([['set', doc(db, 'config', 'vista'), { token: tok }]]); }
    return tok || '';
  }
  const logOp = (id, nombre, action, detail, extra) => ['set', doc(logCol()), Object.assign({
    ts: nextTs(), day: dayKey(new Date()), user: me(), id: String(id), lead: str(nombre), action, detail: str(detail)
  }, extra || {})];
  function changeOps(before, after, patch, extra) {
    const ops = [];
    Object.keys(patch).forEach((k) => {
      if (EDITABLE.indexOf(k) === -1 || k === 'ultimoContacto') return;
      const a = str(before[k]), b = str(after[k]);
      if (a === b) return;
      let action, detail;
      if (k === 'etapa') { action = 'Cambio de etapa'; detail = (a || CONFIG.STAGES[0]) + ' → ' + b; }
      else if (k === 'propietario') {
        action = 'Asignación';
        detail = (a && a !== 'Unassigned' ? a : 'Sin asignar') + ' → ' + (b && b !== 'Unassigned' ? b : 'Sin asignar');
      } else if (k === 'proximo') { action = 'Seguimiento'; detail = b || '(quitado)'; }
      else if (k === 'prioridad') { action = 'Prioridad'; detail = b || '(quitada)'; }
      else { action = 'Edición'; detail = k; }
      ops.push(logOp(after.id, after.nombre, action, detail, extra));
    });
    return ops;
  }
  const prepend = (prev, line) => (prev ? line + '\n' + prev : line);
  const user = () => me();

  function activityText(tipo, resultado, nota) {
    let res = str(resultado).trim();
    const n = str(nota).trim().replace(/\n/g, ' ');
    if (!res) res = tipo === 'Llamada' ? 'Llamada realizada' : tipo === 'WhatsApp' ? 'Se envió mensaje de WhatsApp' : 'Se envió email';
    return (n ? res + '. ' + n : res).substring(0, 250);
  }

  const diasEntre = (a, b) => {
    const pa = a.split('-'), pb = b.split('-');
    return Math.round((new Date(+pb[0], +pb[1] - 1, +pb[2]) - new Date(+pa[0], +pa[1] - 1, +pa[2])) / 86400000);
  };
  /**
   * Los leads activos (ACTIVAS: de Nuevo a Por reagendar) que no responden en DIAS_SIN_RESPUESTA días pasan a la cola de Reactivación (salen del pipeline).
   * Se quedan los que tienen algo acordado: un seguimiento, una cita o una tarea pendiente con fecha de hoy en adelante (y 2 días más de margen para hacerlo).
   * El plazo cuenta desde el día en que se cargaron al CRM (campo «cargado», separado de la fecha del formulario), la última respuesta o el último reintegro.
   * Los leads que no tienen «cargado» (anteriores a esta regla) lo reciben hoy: su plazo empieza hoy.
   */
  /** Leyenda de la cola de reactivación: «Cita» (tuvo o tiene cita: fecha de cita, asistencia o por reagendar), «Contactado» (respondió alguna vez, sin avance) o «No contacto» (nunca respondió). */
  function motivoReactivacion(l) {
    if (str(l.citaFecha).trim() || str(l.asistencia).trim() || l.etapa === 'Por reagendar') return 'Cita';
    const respondio = str(l.ultRespuesta).trim() || /^(Llamada|WhatsApp|Email): (Responde llamada|Pidió que lo llamen|Respondió|Contestó|Pidió agendar)/i.test(str(l.ultResultado)) ||
      /: (Llamada|WhatsApp|Email): (Responde llamada|Pidió que lo llamen|Respondió|Contestó|Pidió agendar)/i.test(str(l.historial));
    return respondio ? 'Contactado' : 'No contacto';
  }
  async function barridoReactivacion() {
    const hoy = dayKey(new Date()), ops = [], movidos = [], margen = addDays(hoy, -2);
    const activas = ACTIVAS;
    const fecha = (v) => (/^\d{4}-\d{2}-\d{2}/.test(str(v)) ? str(v).substring(0, 10) : '');
    Array.from(cache.values()).forEach((l) => {
      if (!fecha(l.cargado)) {
        ops.push(['update', doc(db, 'leads', l.id), { cargado: hoy }]);
        cache.set(l.id, Object.assign({}, l, { cargado: hoy }));
        return;
      }
      if (activas.indexOf(l.etapa) === -1) return;
      const base = [l.cargado, l.ultRespuesta, l.reintegro].map(fecha).filter(Boolean).sort().pop();
      if (diasEntre(base, hoy) < CONFIG.DIAS_SIN_RESPUESTA) return;
      if ([l.proximo, l.citaFecha].concat((l.tareas || []).filter((t) => !t.hecha).map((t) => t.fecha)).some((v) => fecha(v) >= margen)) return; // hay algo acordado con el cliente
      const line = '[' + stampDMY(new Date()) + '] sistema: Sin respuesta en ' + (CONFIG.DIAS_SIN_RESPUESTA - 1) + ' días: pasa a Reactivación';
      const motivo = motivoReactivacion(l);
      const p = { etapa: CONFIG.STAGE_REACT, etapaDesde: hoy, reactivacionFecha: hoy, reactivacionMotivo: motivo, historial: prepend(l.historial, line.replace('pasa a Reactivación', 'pasa a Reactivación (' + motivo + ')')) };
      ops.push(['update', doc(db, 'leads', l.id), p],
        ['set', doc(logCol()), { ts: nextTs(), day: hoy, user: 'sistema', id: String(l.id), lead: str(l.nombre), action: 'Reactivación', detail: l.etapa + ' → ' + CONFIG.STAGE_REACT + ' (' + motivo + ')' }]);
      cache.set(l.id, Object.assign({}, l, p));
      movidos.push(l.id);
    });
    await commit(ops);
    return movidos;
  }

  const api = {
    /** opts.todo: vuelve a leer también la bitácora de días pasados (botón «Recargar»). */
    async getBootstrap(opts) {
      if (opts && opts.todo) pasados.clear();
      await Promise.all([loadLeads(), cargarConfig()]);
      const movidos = await barridoReactivacion();
      return {
        movidos,
        leads: Array.from(cache.values()),
        secuencias: seqCfg, ajustes,
        motivosPerdida: CONFIG.MOTIVOS_PERDIDA, perfil: CONFIG.PERFIL,
        stages: CONFIG.STAGES, owners: CONFIG.OWNERS, priorities: CONFIG.PRIORITIES, presets: CONFIG.PRESETS,
        opciones: CONFIG.OPCIONES, resultados: CONFIG.RESULTADOS, resAgendar: CONFIG.RES_AGENDAR, maxIntentos: CONFIG.MAX_INTENTOS,
        user: String(getEmail() || '')
      };
    },

    /** Devuelve leads de la cola de reactivación al pipeline (estatus Nuevo, con el plazo de 7 días reiniciado). */
    async reactivarLeads(ids) {
      await ensureLeads();
      const hoy = dayKey(new Date()), ops = [], hechos = [];
      Array.from(new Set((ids || []).map(String))).forEach((id) => {
        const before = cache.get(id);
        if (!before || before.etapa !== CONFIG.STAGE_REACT) return;
        const p = { etapa: CONFIG.STAGES[0], etapaDesde: hoy, reintegro: hoy, reactivado: 'Sí', reactivacionFecha: '', reactivacionMotivo: '' };
        const after = Object.assign({}, before, p);
        ops.push(['update', doc(db, 'leads', id), p]);
        changeOps(before, after, { etapa: p.etapa, reactivado: p.reactivado }).forEach((o) => ops.push(o));
        hechos.push(after);
      });
      await commit(ops);
      hechos.forEach((a) => cache.set(a.id, a));
      return { reactivados: hechos.length, ids: hechos.map((a) => a.id) };
    },

    /** auto (opcional, lo usa el propio CRM) = { marcaT, nota }: el cambio no lo hizo quien trabaja el lead, así que no cuenta como gestión suya. */
    async updateLead(id, patch, auto) {
      await ensureLeads();
      const before = getLead(id);
      const p = pick(patch), corrige = 'asistencia' in p && /^no/.test(normName(before.asistencia)) && !/^(no|reagendar)/.test(normName(p.asistencia));
      // cita nueva: el «No asistió» o «Reagendar» era de la anterior (si se queda, la cita nueva no sale en la cola ni en el recordatorio)
      if (!('asistencia' in p) && p.citaFecha && p.citaFecha !== str(before.citaFecha) && diaDe(p.citaFecha) >= dayKey(new Date()) && /^(no|reagendar)/.test(normName(before.asistencia))) { p.asistencia = ''; p.asisAnt = str(before.asistencia); }
      // regla: la cita quedó en «No asistió» → tarea de llamada para reagendar mañana y, si estaba en Confirmación de cita, pasa a Por reagendar
      let tareas = null;
      if (seqCfg.reglas.noAsistio && 'asistencia' in p && /^no/.test(normName(p.asistencia)) && (!/^no/.test(normName(before.asistencia)) || (auto && before.etapa === CONFIG.STAGE_CITA))) { // auto: el «No» ya pudo llegar de la hoja, sin pasar por esta regla
        if (!p.etapa && before.etapa === CONFIG.STAGE_CITA) p.etapa = 'Por reagendar';
        const nueva = { id: nuevoToken().substring(0, 10), tipo: 'Llamada', fecha: addDays(dayKey(new Date()), 1), hora: '', nota: 'No asistió a la cita: llamar para reagendar', hecha: false, por: 'sistema' };
        tareas = (before.tareas || []).concat([nueva]); while (tareas.length > 40) { const i = tareas.findIndex((x) => x.hecha); tareas.splice(i === -1 ? 0 : i, 1); }
      }
      // se corrige un «No asistió»: se deshace lo que puso esa regla (la etapa y la tarea de reagendar)
      let deshace = false;
      if (corrige && !p.etapa && before.etapa === 'Por reagendar') {
        const quedan = (before.tareas || []).filter((x) => x.hecha || x.por !== 'sistema' || !/^No asistió a la cita/.test(x.nota));
        if (quedan.length < (before.tareas || []).length) { p.etapa = CONFIG.STAGE_CITA; tareas = quedan; deshace = true; }
      }
      if (auto) { p.marcaT = str(auto.marcaT); p.historial = prepend(before.historial, '[' + stampDMY(new Date()) + '] Dealer: ' + auto.nota); }
      // guardar la ficha manda siempre la etapa: solo cuenta como gestión si de verdad cambió
      if (!auto && !deshace && p.etapa && p.etapa !== str(before.etapa) && p.etapa !== CONFIG.STAGES[0] && !('ultimoContacto' in (patch || {}))) p.ultimoContacto = dayKey(new Date());
      if (p.etapa && p.etapa !== str(before.etapa)) p.etapaDesde = dayKey(new Date()); // para medir cuánto lleva en la etapa
      const after = Object.assign({}, before, p, tareas ? { tareas } : {});
      const ops = [];
      if (Object.keys(p).length) ops.push(['update', doc(db, 'leads', before.id), tareas ? Object.assign({}, p, { tareas }) : p]);
      changeOps(before, after, p, auto || deshace ? { masivo: true } : null).forEach((o) => ops.push(o)); // masivo = los reportes no lo cuentan como gestión ni como agendamiento
      await commit(ops);
      cache.set(after.id, after);
      return after;
    },

    /** Citas que marcó el dealer desde su enlace: { idLead: { v: 'si' | 'no' | 'compro', t, b } } (ver Code.gs). Cada marca se aplica una vez y solo si es de la cita que el lead tiene hoy. */
    async aplicarMarcas(marcas) {
      await ensureLeads();
      const TXT = { si: 'Asistió a la cita', no: 'No asistió a la cita', compro: 'Asistió y compró' }, hechos = [];
      for (const id of Object.keys(marcas || {})) {
        const l = cache.get(id), m = marcas[id];
        if (!l || !TXT[m.v] || str(m.t) <= l.marcaT || !diaDe(l.citaFecha) || dayKey(new Date(m.t)) < diaDe(l.citaFecha)) continue;
        const p = { asistencia: m.v === 'no' ? 'NO 🚫' : 'SI ✅' };
        if (m.v === 'compro') p.cierre = 'SI ✅'; else if (m.b) p.cierre = '';
        hechos.push(await api.updateLead(id, p, { marcaT: m.t, nota: TXT[m.v] }));
      }
      return hechos;
    },

    /** Secuencias, plantillas de mensajes y reglas: un solo documento compartido por todo el equipo (una escritura). */
    getSecuencias() { return seqCfg; },
    async setSecuencias(cfg) {
      const limpio = limpiarSecuencias(cfg);
      await commit([['set', doc(db, 'config', 'secuencias'), { json: JSON.stringify(limpio), actualizado: new Date().toISOString(), por: me() }]]);
      usarSecuencias(limpio);
      return seqCfg;
    },

    /**
     * Ajustes del equipo. patch = { gastos: { idAnuncio: monto (0 = quitar) }, metas: { llam: 40, … } }.
     * Antes de guardar se lee lo que haya en la base para no pisar lo que otro dispositivo cambió.
     */
    async setAjustes(patch) {
      patch = patch || {};
      const act = leerAjustes(await getDocs(query(collection(db, 'config'))));
      const n = limpiarAjustes({ gastos: Object.assign({}, act.gastos, patch.gastos), metas: Object.assign({}, act.metas, patch.metas) });
      await commit([['set', doc(db, 'config', 'ajustes'), { json: JSON.stringify(n), actualizado: new Date().toISOString(), por: me() }]]);
      ajustes = n;
      return n;
    },

    /** Tareas manuales del lead (llamada, WhatsApp o email) con fecha: se guardan en el mismo documento del lead, sin leer nada más y sin tocar la hoja. */
    async addTarea(id, t) {
      await ensureLeads();
      const l = getLead(id), tipo = str(t && t.tipo);
      if (TIPOS.indexOf(tipo) === -1) throw new Error('Tipo de tarea no válido');
      const fecha = /^\d{4}-\d{2}-\d{2}$/.test(str(t.fecha)) ? str(t.fecha) : dayKey(new Date());
      const hora = /^\d{2}:\d{2}$/.test(str(t.hora)) ? str(t.hora) : '';
      const nueva = { id: nuevoToken().substring(0, 10), tipo, fecha, hora, nota: str(t.nota).trim().replace(/\n/g, ' ').substring(0, 200), hecha: false, por: me() };
      // máx. 40 tareas por lead: si se pasa, se descartan las ya hechas más viejas
      let tareas = (l.tareas || []).concat([nueva]);
      while (tareas.length > 40) { const i = tareas.findIndex((x) => x.hecha); tareas.splice(i === -1 ? 0 : i, 1); }
      await commit([['update', doc(db, 'leads', l.id), { tareas }]]);
      const after = Object.assign({}, l, { tareas }); cache.set(after.id, after);
      return after;
    },
    async setTarea(id, tid, hecha) {
      await ensureLeads();
      const l = getLead(id);
      if (!(l.tareas || []).some((x) => x.id === tid)) throw new Error('Tarea no encontrada');
      const tareas = l.tareas.map((x) => (x.id === tid ? Object.assign({}, x, { hecha: !!hecha }) : x));
      await commit([['update', doc(db, 'leads', l.id), { tareas }]]);
      const after = Object.assign({}, l, { tareas }); cache.set(after.id, after);
      return after;
    },
    async deleteTarea(id, tid) {
      await ensureLeads();
      const l = getLead(id), tareas = (l.tareas || []).filter((x) => x.id !== tid);
      await commit([['update', doc(db, 'leads', l.id), { tareas }]]);
      const after = Object.assign({}, l, { tareas }); cache.set(after.id, after);
      return after;
    },

    // detalle de leads del último reporte de cierre generado (lo usa el PDF); es función para que window.api lo exponga a la interfaz
    async getUltimoDetalle() { return api.ultimoDetalle || null; },

    /** opts.motivo (solo al pasar a Perdido): se anota «Motivo de pérdida: …» en el historial de cada lead. Es un cambio en lote, no cuenta como gestión. */
    async bulkUpdate(ids, patch, opts) {
      await ensureLeads();
      const p = pick(patch), motivo = p.etapa === 'Perdido' ? str(opts && opts.motivo).trim().replace(/\n/g, ' ').substring(0, 200) : '';
      let count = 0;
      for (let i = 0; i < ids.length; i += 150) {
        const ops = [], done = [];
        ids.slice(i, i + 150).forEach((id) => {
          const before = cache.get(String(id));
          if (!before) return;
          const cambia = p.etapa && p.etapa !== str(before.etapa);
          const pp = cambia ? Object.assign({}, p, { etapaDesde: dayKey(new Date()) }, motivo ? { historial: prepend(before.historial, '[' + stampDMY(new Date()) + '] ' + user() + ': Motivo de pérdida: ' + motivo) } : {}) : p;
          const after = Object.assign({}, before, pp);
          if (Object.keys(pp).length) ops.push(['update', doc(db, 'leads', before.id), pp]);
          changeOps(before, after, p, { masivo: true }).forEach((o) => ops.push(o)); // edición masiva: no es gestión del lead
          done.push(after);
        });
        await commit(ops);
        done.forEach((a) => cache.set(a.id, a));
        count += done.length;
      }
      return count;
    },

    async addNote(id, text) {
      await ensureLeads();
      const before = getLead(id);
      const line = '[' + stampDMY(new Date()) + '] ' + user() + ': ' + str(text).replace(/\n/g, ' ');
      const upd = { historial: prepend(before.historial, line), ultimoContacto: dayKey(new Date()) };
      await commit([['update', doc(db, 'leads', before.id), upd], logOp(before.id, before.nombre, 'Nota', str(text).substring(0, 200))]);
      const after = Object.assign({}, before, upd);
      cache.set(after.id, after);
      return after;
    },

    /** extra (opcional): { etapa, proximo } */
    async logActivity(id, tipo, resultado, nota, extra) {
      if (TIPOS.indexOf(tipo) === -1) throw new Error('Tipo de gestión no válido');
      await ensureLeads();
      const before = getLead(id);
      const p = {};
      if (extra && extra.etapa) p.etapa = str(extra.etapa);
      if (extra && extra.proximo) p.proximo = str(extra.proximo);
      const texto = activityText(tipo, resultado, nota);
      if (!p.etapa) { const nu = etapaTrasIntento(before.etapa, str(resultado).trim() === CONFIG.RES_AGENDAR ? CONFIG.RES_AGENDAR : texto); if (nu) p.etapa = nu; } // el estatus avanza solo
      if (p.etapa && p.etapa !== str(before.etapa)) p.etapaDesde = dayKey(new Date());
      const line = '[' + stampDMY(new Date()) + '] ' + user() + ': ' + tipo + ': ' + texto;
      const hoyKey = dayKey(new Date()), ck = CONTADOR[tipo];
      const hoy = (before.ultIntento === hoyKey ? before.intentosDia : 0) + 1;
      const cnt = { ultIntento: hoyKey, intentosDia: hoy, ultResultado: tipo + ': ' + texto };
      const upd = Object.assign({}, p, { historial: prepend(before.historial, line), ultimoContacto: hoyKey, ultIntento: hoyKey, ultResultado: cnt.ultResultado });
      if (EFECTIVO.test(texto)) upd.ultRespuesta = hoyKey; // el lead respondió: reinicia el plazo de 7 días
      const cerradas = cerrarTareas(before.tareas, tipo, str(resultado).trim() === CONFIG.RES_AGENDAR ? CONFIG.RES_AGENDAR : texto, new Date());
      if (cerradas) upd.tareas = cerradas;
      // regla: «Pidió agendar» sin cita → tarea de hoy para fijar día y hora (si no hay ya una igual pendiente)
      const NOTA_AG = NOTA_AGENDAR;
      if (seqCfg.reglas.pidioAgendar && str(resultado).trim() === CONFIG.RES_AGENDAR && !str(before.citaFecha).trim() && !(before.tareas || []).some((x) => !x.hecha && x.nota === NOTA_AG)) {
        let tareas = (upd.tareas || before.tareas || []).concat([{ id: nuevoToken().substring(0, 10), tipo: 'Llamada', fecha: hoyKey, hora: '', nota: NOTA_AG, hecha: false, por: 'sistema' }]);
        while (tareas.length > 40) { const i = tareas.findIndex((x) => x.hecha); tareas.splice(i === -1 ? 0 : i, 1); }
        upd.tareas = tareas;
      }
      const after = Object.assign({}, before, upd, { intentosDia: hoy, intentos: before.intentos + 1, [ck]: before[ck] + 1 });
      const ops = [['update', doc(db, 'leads', before.id), Object.assign({}, upd, { intentosDia: hoy, intentos: increment(1), [ck]: increment(1) })],
        logOp(before.id, before.nombre, tipo, texto)];
      changeOps(before, after, p).forEach((o) => ops.push(o));
      await commit(ops);
      cache.set(after.id, after);
      const aviso = EFECTIVO.test(texto)
        ? tipo + ': ' + texto + ' con éxito' + (texto === CONFIG.RES_AGENDAR ? ' · cambia el estatus si ya lo vas a agendar' : '')
        : tipo + ' registrada · ' + hoy + (hoy === 1 ? ' intento hoy' : ' intentos hoy');
      return Object.assign({}, after, { aviso });
    },

    /** Intento de contacto con resultado: tipo = Llamada | WhatsApp | Email; resultado = uno de CONFIG.RESULTADOS[tipo] o 'Pidió agendar'. */
    async registrarIntento(id, tipo, resultado) {
      if (TIPOS.indexOf(tipo) === -1) throw new Error('Tipo de gestión no válido');
      const r = str(resultado).trim();
      if (r && CONFIG.RESULTADOS[tipo].concat(CONFIG.RES_AGENDAR).indexOf(r) === -1) throw new Error('Resultado no válido');
      return api.logActivity(id, tipo, r, '', {});
    },

    /**
     * «Completar» en la cola sin registrar un contacto: el lead sale de la cola de hoy en todos los dispositivos y se cierran sus tareas que ya tocaban.
     * NO cuenta como intento ni como gestión en los reportes, y vuelve cuando le toque según su cadencia.
     */
    async completarCola(id) {
      await ensureLeads();
      const before = getLead(id), ahora = new Date(), upd = { colaHecha: dayKey(ahora) };
      const cerradas = cerrarTareas(before.tareas, '*', '', ahora); if (cerradas) upd.tareas = cerradas;
      await commit([['update', doc(db, 'leads', before.id), upd]]);
      const after = Object.assign({}, before, upd); cache.set(after.id, after);
      return after;
    },

    /** Misma gestión en varios leads (ej. 13 buzones de voz). */
    async bulkLog(ids, tipo, resultado) {
      if (TIPOS.indexOf(tipo) === -1) throw new Error('Tipo de gestión no válido');
      await ensureLeads();
      const texto = activityText(tipo, resultado, '');
      const stamp = stampDMY(new Date()), today = dayKey(new Date());
      let count = 0;
      for (let i = 0; i < ids.length; i += 200) {
        const ops = [], done = [];
        ids.slice(i, i + 200).forEach((id) => {
          const before = cache.get(String(id));
          if (!before) return;
          const line = '[' + stamp + '] ' + user() + ': ' + tipo + ': ' + texto;
          const ck = CONTADOR[tipo], hoy = (before.ultIntento === today ? before.intentosDia : 0) + 1;
          const upd = { historial: prepend(before.historial, line), ultimoContacto: today, ultIntento: today, ultResultado: tipo + ': ' + texto };
          if (EFECTIVO.test(texto)) upd.ultRespuesta = today;
          const cerradas = cerrarTareas(before.tareas, tipo, texto, new Date()); if (cerradas) upd.tareas = cerradas;
          const nu = etapaTrasIntento(before.etapa, texto); if (nu) { upd.etapa = nu; upd.etapaDesde = today; }
          ops.push(['update', doc(db, 'leads', before.id), Object.assign({}, upd, { intentosDia: hoy, intentos: increment(1), [ck]: increment(1) })]);
          ops.push(logOp(before.id, before.nombre, tipo, texto));
          if (nu) ops.push(logOp(before.id, before.nombre, 'Cambio de etapa', before.etapa + ' → ' + nu));
          done.push(Object.assign({}, before, upd, { intentosDia: hoy, intentos: before.intentos + 1, [ck]: before[ck] + 1 }));
        });
        await commit(ops);
        done.forEach((a) => cache.set(a.id, a));
        count += done.length;
      }
      return count;
    },

    async createLead(data) {
      data = data || {};
      const ref = doc(leadsCol());
      const notas = str(data.notas).trim().replace(/\n/g, ' ');
      const lead = toLead(ref.id, {
        fecha: fechaCreacion(data.fecha), nombre: str(data.nombre).trim(), correo: str(data.correo).trim(),
        origen: str(data.origen) || 'Orgánica', canal: str(data.canal), formulario: str(data.formulario), etapa: CONFIG.STAGES[0], etapaDesde: dayKey(new Date()),
        propietario: str(data.propietario) || 'Unassigned', telefono: str(data.telefono).trim(),
        whatsapp: str(data.whatsapp).trim(), prioridad: str(data.prioridad), vehiculo: str(data.vehiculo).trim(), pfCuando: str(data.pfCuando),
        historial: notas ? '[' + stampDMY(new Date()) + '] ' + user() + ': ' + notas : '', intentos: 0, cargado: dayKey(new Date())
      });
      const body = Object.assign({}, lead); delete body.id;
      await commit([['set', ref, body], logOp(lead.id, lead.nombre, 'Lead creado', lead.canal || '')]);
      cache.set(lead.id, lead);
      return lead;
    },

    /**
     * Filas de las pestañas "Agendamientos" de la hoja (acción pullLeads del Apps Script).
     *  - fila con CRM ID que no está en el CRM, o fila sin ID que no es de ningún lead (por nombre; con el mismo nombre, por teléfono o correo): se crea el lead.
     *  - lead que ya está: solo se trae Asistencia y Cierre - Pago (los llena el dealer en la hoja).
     * Devuelve { importados, actualizados, ids }: ids = leads creados (hay que mandarlos a la hoja para que queden con su CRM ID).
     */
    async importDesdeHoja(rows) {
      await loadLeads();
      const porNombre = {}, sumar = (l) => { const k = normName(l.nombre); (porNombre[k] = porNombre[k] || []).push(l); };
      cache.forEach(sumar);
      const ops = [], ids = [];
      let importados = 0, actualizados = 0;
      (rows || []).forEach((r) => {
        const nombre = str(r.nombre).trim();
        if (!nombre) return;
        const cur = r.id ? cache.get(String(r.id)) : null;
        if (cur) {
          const p = {};
          ['asistencia', 'cierre'].forEach((k) => { const v = str(r[k]).trim(); if (v && v !== cur[k] && !(k === 'asistencia' && !cur.asistencia && v === cur.asisAnt)) p[k] = v; }); // la hoja conserva la asistencia de la cita anterior hasta que se marca la nueva
          if (Object.keys(p).length) {
            ops.push(['update', doc(db, 'leads', cur.id), p]);
            cache.set(cur.id, Object.assign({}, cur, p)); actualizados++;
          }
          return;
        }
        if ((porNombre[normName(nombre)] || []).some((l) => !otraPersona(l, r.telefono, r.correo))) return; // ya existe en el CRM (con otro ID): la sincronización lo empareja por nombre
        const ref = r.id ? doc(db, 'leads', String(r.id)) : doc(leadsCol());
        const notas = str(r.notas).trim().replace(/\n/g, ' ');
        const lead = toLead(ref.id, {
          fecha: str(r.fecha) || fechaFmt(new Date()), nombre, correo: str(r.correo), origen: 'Hoja de Invicta', formulario: str(r.fuente),
          canal: str(r.canal), etapa: str(r.etapa), propietario: str(r.vendedor) || 'Unassigned', telefono: str(r.telefono),
          proximo: str(r.proximo), ultimoContacto: str(r.ultimo), vehiculo: str(r.vehiculo), citaFecha: str(r.citaFecha),
          proxAccion: str(r.proxAccion), reactivado: str(r.reactivado), asistencia: str(r.asistencia), cierre: str(r.cierre),
          llamadas: r.llamadas, whatsapps: r.whatsapps, emails: r.emails, ultIntento: str(r.ultIntento), intentosDia: r.intentosDia, ultResultado: str(r.ultResultado),
          intentos: (Number(r.llamadas) || 0) + (Number(r.whatsapps) || 0) + (Number(r.emails) || 0),
          historial: notas ? '[' + stampDMY(new Date()) + '] Hoja: ' + notas : '', cargado: dayKey(new Date())
        });
        const body = Object.assign({}, lead); delete body.id;
        ops.push(['set', ref, body], logOp(lead.id, nombre, 'Lead creado', 'Desde la hoja'));
        cache.set(lead.id, lead); sumar(lead); ids.push(lead.id); importados++;
      });
      if (importados || actualizados) ops.push(logOp('carga', 'Carga desde la hoja', 'Carga', 'Hoja de Invicta: ' + importados + ' nuevos, ' + actualizados + ' actualizados'));
      await commit(ops);
      return { importados, actualizados, ids };
    },

    /** Elimina leads (y deja constancia en la bitácora). */
    async deleteLeads(ids) {
      await loadLeads();
      const lista = Array.from(new Set((ids || []).map(String))).filter((id) => cache.has(id));
      const ops = [];
      lista.forEach((id) => { ops.push(['delete', doc(db, 'leads', id)], logOp(id, cache.get(id).nombre, 'Lead eliminado', '')); });
      await commit(ops);
      lista.forEach((id) => cache.delete(id));
      return { eliminados: lista.length, ids: lista };
    },

    /** Importa el CSV descargado de la hoja de Google. Los leads que ya existen se omiten. */
    async importCsv(text) {
      const rows = parseCsv(String(text || ''));
      if (rows.length < 2) throw new Error('El archivo está vacío');
      const head = rows[0].map((h) => String(h).trim());
      const colOf = {};
      head.forEach((h, i) => { if (CSV_HEADERS[h] && !(CSV_HEADERS[h] in colOf)) colOf[CSV_HEADERS[h]] = i; });
      if (!('nombre' in colOf)) throw new Error('No encuentro la columna "Nombre". ¿Es el CSV de la hoja de leads?');
      await loadLeads();
      const ops = [], ids = [];
      let importados = 0, actualizados = 0, omitidos = 0, vacios = 0;
      const seen = new Set(), iDatos = head.indexOf(DATOS_CRM), idx = indiceLeads();
      rows.slice(1).forEach((r) => {
        const g = (k) => (k in colOf ? str(r[colOf[k]]).trim() : '');
        if (!g('nombre') && !g('correo') && !g('telefono') && !g('whatsapp')) { vacios++; return; }
        const id = g('id') || 'i' + hash([g('fecha'), g('nombre'), g('correo'), g('telefono'), g('whatsapp')].join('|'), 5381) +
          hash([g('nombre'), g('fecha'), g('whatsapp'), g('correo')].join('~'), 52711);
        if (seen.has(id)) { omitidos++; return; }
        seen.add(id);
        const dup = cache.get(id) || (iDatos !== -1 && g('id') ? null : idx.buscar(g('telefono') || g('whatsapp'), g('correo'), g('nombre'))); // en un respaldo manda el CRM ID: así vuelven también los que comparten teléfono o nombre
        if (dup) { // ya está en el CRM: se pone la fecha de creación real y se completa lo que le falte (no se pisa nada más)
          const p = {};
          if (g('fecha') && g('fecha') !== dup.fecha) p.fecha = g('fecha');
          ['correo', 'origen', 'formulario', 'canal', 'etiquetas', 'telefono', 'whatsapp', 'telefono2'].forEach((k) => { if (g(k) && g(k) !== dup[k] && (!str(dup[k]).trim() || (k === 'origen' && dup[k] === 'Orgánica'))) p[k] = g(k); }); // «Orgánica» es el valor por defecto de un lead creado a mano
          if (Object.keys(p).length) { ops.push(['update', doc(db, 'leads', dup.id), p]); cache.set(dup.id, Object.assign({}, dup, p)); actualizados++; } else omitidos++;
          return;
        }
        const d = {};
        FIELDS.forEach((k) => { d[k] = g(k); });
        d.etapa = normStage(d.etapa);
        d.cargado = dayKey(new Date()); // día en que se carga, aunque el lead sea de hace semanas
        d.intentos = (d.historial.match(/\] [^:\n]+: (Llamada|WhatsApp|Email): /g) || []).length;
        if (iDatos !== -1) Object.assign(d, datosCrm(r[iDatos])); // viene de un respaldo: vuelve como estaba
        ops.push(['set', doc(db, 'leads', id), d]);
        const nuevo = toLead(id, d); cache.set(id, nuevo); idx.sumar(nuevo);
        ids.push(id);
        importados++;
      });
      if (importados || actualizados) ops.push(logOp('carga', 'Carga masiva', 'Carga', 'CSV: ' + importados + ' nuevos, ' + actualizados + ' completados, ' + omitidos + ' sin cambios')); // registro de cada carga, separado del formulario
      await commit(ops);
      return { importados, actualizados, omitidos, vacios, total: rows.length - 1, ids };
    },

    /**
     * Leads que Meta escribió en su hoja (ver leadsDeMeta). Solo crea los que no están; a los que ya existen no les cambia ningún dato.
     * Si alguien que ya estaba vuelve a llenar el formulario (al menos un día después), queda en su historial y con una tarea para hoy.
     * opc.probar = solo contar · opc.inicial = filas que ya tenía la hoja al conectarla: no avisan de quién volvió.
     * Devuelve { ids, nombres, ya, vuelven, leads, vistas, prueba, vacias, sinColumnas } · leads = los creados y los que volvieron, ya guardados.
     */
    async importDeMeta(tablas, opc) {
      opc = opc || {};
      await loadLeads();
      const M = leadsDeMeta(tablas), idx = indiceLeads(), hoy = dayKey(new Date()), ops = [], cambios = [], nuevos = [], vuelven = new Map(), linea = '[' + stampDMY(new Date()) + '] Meta: ';
      let ya = 0;
      M.leads.sort((a, b) => a.ts - b.ts).forEach((m) => {
        const l = cache.get(m.id) || idx.buscar(m.telefono || m.whatsapp, m.correo, m.nombre) || idx.buscar(m.whatsapp);
        if (l) { ya++; if (!opc.inicial && m.ts - (fechaTs(l.fecha) || new Date(l.cargado).getTime() || m.ts) > 864e5) vuelven.set(l.id, m); return; }
        const d = toLead(m.id, Object.assign({}, m, { propietario: 'Unassigned', etapa: CONFIG.STAGES[0], etapaDesde: hoy, cargado: hoy, historial: m.notas ? linea + m.notas : '' })), body = Object.assign({}, d); delete body.id;
        ops.push(['set', doc(db, 'leads', d.id), body], logOp(d.id, d.nombre, 'Lead creado', 'Desde Meta'));
        cambios.push(d); nuevos.push(d); idx.sumar(d);
      });
      vuelven.forEach((m, id) => {
        const l = cache.get(id); if (!l) { vuelven.delete(id); return; } // es otra fila del mismo lead recién creado
        const p = { historial: prepend(l.historial, linea + 'Volvió a llenar el formulario' + (m.formulario ? ' «' + m.formulario + '»' : '') + (m.notas ? '. ' + m.notas.replace(/^Formulario\. /, '') : '')),
          tareas: (l.tareas || []).concat([{ id: nuevoToken().substring(0, 10), tipo: 'WhatsApp', fecha: hoy, hora: '', nota: 'Volvió a llenar el formulario', hecha: false, por: 'sistema' }]) };
        ops.push(['update', doc(db, 'leads', id), p], logOp(id, l.nombre, 'Edición', 'Volvió a llenar el formulario de Meta')); cambios.push(Object.assign({}, l, p));
      });
      if (!opc.probar && ops.length) { await commit(ops); cambios.forEach((l) => cache.set(l.id, l)); }
      return { ids: nuevos.map((l) => l.id), nombres: nuevos.map((l) => l.nombre), ya, leads: opc.probar ? [] : cambios, vuelven: Array.from(vuelven.keys()).map((id) => ({ id, nombre: cache.get(id).nombre })), vistas: M.vistas, prueba: M.prueba, vacias: M.vacias, sinColumnas: M.sinColumnas };
    },

    // ---------- métricas ----------
    async getControl(dateStr, usuario) {
      const now = new Date();
      const today = dayKey(now);
      const day = dateStr || today;
      const month = day.substring(0, 7);
      const mine = me();
      const hoy = newAgg(), mes = newAgg(), dias = {};
      (await logsBetween(month + '-01', day)).forEach((x) => {
        if (usuario !== 'all' && x.user !== mine) return;
        addAgg(mes, x);
        if (TIPOS.indexOf(x.action) !== -1) dias[x.day] = 1;
        if (x.day === day) addAgg(hoy, x);
      });
      const p = day.split('-'), y = +p[0], mo = +p[1] - 1, d = +p[2];
      const dim = new Date(y, mo + 1, 0).getDate();
      let hab = 0, trans = 0;
      for (let i = 1; i <= dim; i++) {
        if (CONFIG.DIAS_HABILES.indexOf(new Date(y, mo, i).getDay()) !== -1) { hab++; if (i <= d) trans++; }
      }
      return {
        day, esHoy: day === today, hora: now.getHours() + now.getMinutes() / 60,
        inicio: CONFIG.REPORT_START_HOUR, fin: CONFIG.REPORT_END_HOUR,
        hoy: finAgg(hoy), mes: finAgg(mes), diasActivos: Object.keys(dias).length, habiles: hab, transcurridos: trans
      };
    },

    /** Leads del CRM listos para mandar a la hoja (por id). */
    async sheetLeads(ids) {
      await ensureLeads();
      return (ids || []).map((id) => cache.get(String(id))).filter(Boolean).map(sheetLead);
    },

    /** Todos los leads del CRM (para la sincronización completa). */
    async sheetTodos() {
      await ensureLeads();
      return Array.from(cache.values()).map(sheetLead);
    },

    /**
     * Conteos diarios del mes para el "Reporte FDL <Mes>" (toda la actividad, de todos los usuarios), desde la bitácora:
     *  nuevos = leads gestionados por primera vez ese día · seg = gestionados ese día que ya se habían gestionado antes
     *  prop = pasaron a Por agendar / Por reagendar / Confirmación de cita · agend = pasaron a Confirmación de cita (y siguen agendados)
     * Devuelve { mes, dias: { 'yyyy-MM-dd': {nuevos, seg, prop, agend} } } solo con los días que tuvieron actividad.
     */
    async getFdl(mes) {
      const f = await fdlCalc(mes);
      return { mes: f.mes, dias: f.dias };
    },

    /** Vista "Reporte Invicta": tabla FDL del mes (semanas L-V), resumen y filas agendadas del mes. */
    async getInvicta(mes) {
      const f = await fdlCalc(mes);
      const y = +f.mes.substring(0, 4), mo = +f.mes.substring(5) - 1, dim = new Date(y, mo + 1, 0).getDate();
      const weeks = [], tot = { nuevos: 0, seg: 0, prop: 0, agend: 0 };
      let w = null;
      for (let i = 1; i <= dim; i++) {
        const dow = new Date(y, mo, i).getDay();
        if (dow < 1 || dow > 5) continue;
        if (!w || dow === 1) { w = [null, null, null, null, null]; weeks.push(w); }
        const key = f.mes + '-' + pad(i), c = Object.assign({ fecha: key, nuevos: 0, seg: 0, prop: 0, agend: 0 }, f.dias[key]);
        w[dow - 1] = c;
        Object.keys(tot).forEach((t) => { tot[t] += c[t]; });
      }
      const filas = Array.from(cache.values()).filter((l) => {
        if (AGENDADAS.indexOf(l.etapa) === -1) return false;
        const m = l.citaFecha ? l.citaFecha.substring(0, 7) : (f.agendDia[l.id] || dayKey(new Date())).substring(0, 7);
        return m === f.mes;
      }).map((l) => ({ id: l.id, prospecto: nombreRep(l), canal: l.canal || CONFIG.OPCIONES.canal[0], fuente: l.formulario || CONFIG.OPCIONES.fuente[0],
        agendamiento: 'SI ✅', asistencia: l.asistencia, cierre: l.cierre, vendedor: l.propietario === 'Unassigned' ? '' : l.propietario, notas: str(l.historial).split('\n')[0] }));
      const si = (v) => /^SI/i.test(v || '');
      const asist = filas.filter((r) => si(r.asistencia)).length;
      const resumen = { prospectos: filas.length, pctAsistencia: filas.length ? Math.round(asist / filas.length * 100) + '%' : '0%', cierres: filas.filter((r) => si(r.cierre)).length };
      const L = ['L', 'M', 'M', 'J', 'V'];
      const head = ['Reporte FDL ' + MESES[mo].toUpperCase()], rows = [['Nuevos contactos'], ['Seguimientos'], ['Llamadas propuestas'], ['Llamadas agendadas']];
      const keys = ['nuevos', 'seg', 'prop', 'agend'];
      weeks.forEach((wk) => wk.forEach((c, j) => { head.push(L[j]); keys.forEach((k, r) => rows[r].push(c ? c[k] : '')); }));
      head.push('TOTAL'); keys.forEach((k, r) => rows[r].push(tot[k]));
      const tsv = (arr) => arr.map((r) => r.join('\t')).join('\n');
      const ag = [['Prospecto', 'Canal', 'Fuente', 'Agendamiento', 'Asistencia', 'Cierre - Pago', 'Vendedor Asignado', 'Notas Adicionales']]
        .concat(filas.map((r) => [r.prospecto, r.canal, r.fuente, r.agendamiento, r.asistencia, r.cierre, r.vendedor, r.notas]));
      return { mes: f.mes, label: MESES[mo] + ' ' + y, weeks, totales: tot, resumen, filas, fdlTsv: tsv([head].concat(rows)), agTsv: tsv(ag) };
    },

    /**
     * Cola del día según la cadencia (CONFIG.CADENCIA): cada lead tiene su «día N» (desde que entró al CRM o respondió) y una siguiente acción.
     * Lo que no se hizo en su día queda atrasado y sube al inicio de la cola; el orden por fecha de creación se conserva dentro de cada grupo.
     * Quién NO entra aunque la cadencia lo pida: el que tiene una cita por delante (solo sale para el recordatorio del día antes y para confirmar el mismo día)
     * y el que se contactó ayer (regla «descanso»). Lo atrasado se retoma paso a paso, contando desde el último contacto, no todo de golpe.
     * Con 3 llamadas seguidas sin respuesta (regla «topeLlamadas») las llamadas que falten se saltan y lo que siga es por WhatsApp.
     * A los nuevos del mes se les escribe antes de llamarlos (regla «waPrimero»).
     * Grupos: pendiente (toca y no se ha trabajado hoy), sinexito (ya se trabajó hoy y falta otro paso del mismo día), exito, completo (lo de hoy está hecho) y aldia (hoy no toca nada).
     */
    async getCola() {
      await ensureLeads();
      const hoy = dayKey(new Date()), act = ACTIVAS.concat(SEGUIMIENTO);
      const f10 = (v) => (/^\d{4}-\d{2}-\d{2}/.test(str(v)) ? str(v).substring(0, 10) : '');
      const leads = Array.from(cache.values()).filter((l) => act.indexOf(l.etapa) !== -1);
      const baseDe = (l) => [l.cargado, l.reintegro, l.ultRespuesta].map(f10).filter(Boolean).sort().pop() || fechaToKey(l.fecha) || hoy;
      const desde = leads.reduce((m, l) => { const b = baseDe(l); return b < m ? b : m; }, hoy);
      const intentos = {};
      (await logsBetween(desde, hoy)).forEach((x) => {
        if (TIPOS.indexOf(x.action) !== -1) (intentos[x.id] = intentos[x.id] || []).push({ canal: x.action, res: x.detail, day: x.day });
      });
      const horas = horasLlamada(Array.from(cache.values()));
      const items = leads.map((l) => {
        const base = baseDe(l), dia = Math.max(0, diasEntre(base, hoy));
        const arr = (intentos[l.id] || []).filter((a) => a.day >= base), delHoy = arr.filter((a) => a.day === hoy);
        const respondio = arr.some((a) => EFECTIVO.test(a.res)), exito = delHoy.some((a) => EFECTIVO.test(a.res));
        const seg = SEGUIMIENTO.indexOf(l.etapa) !== -1; // ya agendados: no siguen la cadencia, tienen sus propias reglas
        const usados = {}, pasos = [], cad = seg ? [] : grupos(l, (arr.find((a) => a.canal !== 'Email') || {}).canal === 'Llamada'), opc = [];
        const tope = topeLlamadas(l, seqCfg.reglas), nLl = tope ? llamadasSinResp(l) : 0; // ya se llamó bastante: lo próximo es por WhatsApp
        let sig = null;
        cad.forEach((m) => {
          const desdeDia = addDays(base, m.dia);
          let hecho = true, hoyM = false;
          m.acciones.forEach((ac) => {
            if ((ac.siNoResp && respondio) || (ac.conCorreo && !str(l.correo).trim())) return;
            const k = arr.findIndex((a, j) => !usados[j] && a.day >= desdeDia && ac.c.indexOf(a.canal) !== -1);
            if (k >= 0) { usados[k] = 1; if (arr[k].day === hoy) hoyM = true; return; }
            if (ac.opcional) { if (desdeDia <= hoy) opc.push(ac); return; } // email: queda como sugerencia, no frena el paso
            if (tope && ac.canal === 'Llamada') return; // esta llamada se salta: se sigue con el próximo WhatsApp
            hecho = false;
            if (!sig) sig = { m, ac, desdeDia };
          });
          if (sig && sig.m === m) sig.hoy = hoyM; // hoy ya se hizo parte de este paso (llamada sin respuesta → falta el WhatsApp)
          pasos.push({ dia: m.dia, hecho });
        });
        // plantilla de WhatsApp que toca: la del paso actual o, si es una llamada, la del último paso de WhatsApp hasta ese día
        const diaRef = sig ? sig.m.dia : dia;
        let plantilla = sig && sig.ac.p ? sig.ac.p : '';
        if (!plantilla) cad.forEach((m) => { if (m.dia <= diaRef) m.acciones.forEach((ac) => { if (ac.p && ac.canal === 'WhatsApp') plantilla = ac.p; }); });
        const ultK = f10(l.ultimoContacto), marcado = f10(l.colaHecha) === hoy;
        // último día en que se trabajó: contacto, nota, cambio de etapa o «Completar» en la cola
        const gest = [ultK, f10(l.ultIntento), f10(l.colaHecha)].filter((x) => x && x <= hoy).sort().pop() || '';
        const libre = gest ? addDays(gest, seqCfg.reglas.descanso ? CONFIG.DESCANSO : 1) : ''; // antes de este día no se le vuelve a pedir contacto
        const hechoHoy = !!delHoy.length || marcado;
        const cf = citaViva(l), citaFut = cf > hoy, citaHoy = cf === hoy && !str(l.asistencia).trim(), conCita = citaFut || citaHoy;
        const frio = seqCfg.reglas.sinTocar && !conCita && diasEntre(gest || base, hoy) > CONFIG.DIAS_FRIO;
        const fk = fechaToKey(l.fecha), nuevoMes = !fk || fk.substring(0, 7) === hoy.substring(0, 7); // registrado este mes = nuevo; antes = reactivación del mes
        const tarea = (l.tareas || []).filter((x) => x.fecha <= hoy && tareaViva(l, x, hoy)).sort((a, b) => (a.fecha + a.hora < b.fecha + b.hora ? -1 : 1))[0];
        const px = conCita ? '' : segPendiente(l); // con una cita por delante, el seguimiento anterior ya cumplió su función
        const segVenc = !!px && px < hoy, vence = vencidoDe(l, hoy), vencido = !!vence, paraHoy = px === hoy, futuro = px > hoy;
        const tocaDia = !sig ? '' : sig.hoy ? hoy : libre > sig.desdeDia ? libre : sig.desdeDia;
        let toca = !!sig && tocaDia <= hoy && !futuro && !conCita && !marcado;
        const atraso = toca ? diasEntre(tocaDia, hoy) : 0;
        let paso = toca ? 'Día ' + sig.m.dia + ': ' + sig.ac.t : '', sugerencia = toca ? sig.ac.s : '', canal = toca ? sig.ac.canal : '';
        const pide = (c, p) => { toca = true; canal = c; sugerencia = c === 'Llamada' ? 'Llamar' : c; if (p) paso = p; };
        const llama = (p) => pide(tope ? 'WhatsApp' : 'Llamada', p + (tope ? ' · ya van ' + nLl + ' llamadas sin respuesta' : ''));
        if (tarea) pide(tarea.tipo, 'Tarea: ' + tarea.tipo + (tarea.nota ? ' · ' + tarea.nota : ''));
        if (tarea && /^No asistió/.test(tarea.nota)) plantilla = 'wa_noasistio';
        else if ((segVenc || paraHoy) && !toca && !marcado) llama('Seguimiento programado');
        // reglas de negocio además de la cadencia
        const ultDias = diasEntre(gest || base, hoy), sinTrabajar = !hechoHoy && !futuro && !conCita && ultDias > CONFIG.DIAS_FRIO;
        const ultCanal = (/^\[[^\]]*\]\s[^:]*:\s(Llamada|WhatsApp|Email):/m.exec(str(l.historial)) || [])[1] || '';
        let motivo = '';
        if (citaHoy && !toca) {
          if (!hechoHoy) { pide('WhatsApp', 'Cita hoy: confirmar que viene'); motivo = 'citahoy'; }
        } else if (seg && !toca && !hechoHoy) {
          if (l.etapa === CONFIG.STAGE_CITA && !cf) { pide('Llamada', 'Cita sin fecha: fijar día y hora'); motivo = 'sinfecha'; }
          else if (l.etapa === CONFIG.STAGE_CITA && cf < hoy && !str(l.asistencia).trim() && !(gest > cf && libre > hoy)) { pide('Llamada', 'La cita fue el ' + fechaHum(cf) + ': confirmar si asistió o reagendar'); motivo = 'asistencia'; }
          else if (l.etapa === 'En proceso de documentos' && sinTrabajar) { pide('Llamada', 'Documentos sin movimiento hace ' + ultDias + ' días'); motivo = 'docs'; }
        } else if (!seg && !toca && seqCfg.reglas.sinTocar && sinTrabajar) {
          if (ultCanal === 'Llamada' && !tope) pide('WhatsApp', 'Sin tocar hace ' + ultDias + ' días'); else llama('Sin tocar hace ' + ultDias + ' días');
          motivo = 'rescate';
        }
        if (!toca) paso = citaFut ? 'Tiene cita el ' + fechaHum(cf) : citaHoy ? 'Cita hoy' : futuro ? 'Seguimiento programado para el ' + fechaHum(px) : sig ? 'Próximo contacto: ' + fechaHum(tocaDia > hoy ? tocaDia : addDays(hoy, 1)) : 'Secuencia completa';
        // prioridad: qué se trabaja primero (más alto = antes)
        let prio = 0;
        if (toca) {
          const cerrar = !seg && (respondio || !!l.ultRespuesta) && ['Contactado', 'Por agendar', 'Por reagendar'].indexOf(l.etapa) !== -1;
          if (motivo === 'citahoy') prio = 92;
          else if (motivo === 'asistencia') prio = 88;
          else if (vencido) { prio = 85; motivo = motivo || 'vencido'; }
          else if (paraHoy) { prio = 82; motivo = motivo || 'hoy'; }
          else if (tarea) { prio = 80; motivo = 'tarea'; }
          else if (motivo === 'sinfecha') prio = 78;
          else if (cerrar || l.etapa === 'Por agendar') { prio = motivo === 'rescate' ? 77 : 75; if (motivo !== 'rescate') motivo = cerrar ? 'cerrar' : 'agendar'; }
          else if (motivo === 'docs') prio = 70;
          else if (motivo === 'rescate') prio = 50 + Math.min(15, (ultDias - CONFIG.DIAS_FRIO) * 3);
          else if (nuevoMes) { prio = 60 + Math.min(10, atraso * 3) + (!ultK && dia === 0 ? 5 : 0); motivo = !ultK ? 'primero' : 'cadencia'; }
          else { prio = 40 + Math.min(10, atraso * 3); motivo = 'reactivacion'; }
        }
        const grupo = exito ? 'exito' : toca ? (hechoHoy ? 'sinexito' : 'pendiente') : hechoHoy || gest === hoy ? 'completo' : 'aldia';
        return { id: l.id, nombre: l.nombre, etapa: l.etapa, propietario: l.propietario, telefono: l.whatsapp || l.telefono || l.telefono2,
          proximo: px, ultimo: str(l.ultimoContacto), proxAccion: l.proxAccion, vencido, vence, paraHoy, citaFut, intentos: l.intentos, tipo: nuevoMes ? 'nuevo' : 'reactivacion', hoy: delHoy.length, grupo, fecha: l.fecha, ts: fechaTs(l.fecha),
          sugerencia: grupo === 'exito' ? '' : sugerencia, paso, dia, atraso, tarde: vence ? diasEntre(vence.fecha, hoy) : paraHoy || tarea ? 0 : atraso, // días de atraso que se muestran: los de lo vencido; lo que es para hoy no va atrasado
          pasos, detalle: detalleIntentos(delHoy) || (marcado ? 'Completado sin registrar contacto' : ''),
          canal: toca ? canal : '', hora: toca && canal === 'Llamada' && grupo !== 'exito' ? otraHora(l, horas) : '', plantilla, frio: !!frio && grupo !== 'exito', prio: grupo === 'pendiente' ? prio : 0, motivo, motivoTxt: motivo === 'vencido' && vence.tipo === 'Tarea' ? 'Tarea vencida' : motivo === 'cadencia' && (!sig || !sig.m.dia) ? 'Completar el primer contacto' : MOTIVO_TXT[motivo] ? MOTIVO_TXT[motivo].replace('{n}', ultDias).replace('{d}', sig ? sig.m.dia : '') : '',
          extra: toca && grupo !== 'exito' && opc.length && !arr.some((a) => a.canal === 'Email') ? 'Tiene correo: también puedes enviarle un email (opcional)' : '' };
      });
      // regla: citas de mañana → recordatorio hoy (si nadie las ha contactado hoy)
      if (seqCfg.reglas.recordatorio) {
        const man = addDays(hoy, 1), porId = {}; items.forEach((i) => { porId[i.id] = i; });
        const hoyLogs = {}; Object.keys(intentos).forEach((id) => { hoyLogs[id] = intentos[id].filter((a) => a.day === hoy); });
        Array.from(cache.values()).forEach((l) => {
          if (citaViva(l) !== man || l.etapa === 'Perdido' || l.etapa === 'Ganado' || /^no/.test(normName(l.asistencia))) return;
          const dh = hoyLogs[l.id] || [], ex = dh.some((a) => EFECTIVO.test(a.res)), ya = dh.length || f10(l.colaHecha) === hoy;
          const hora = /T(\d{2}):(\d{2})/.exec(str(l.citaFecha)), hs = hora ? ' a las ' + (((+hora[1]) % 12) || 12) + ':' + hora[2] + (+hora[1] < 12 ? ' am' : ' pm') : '';
          const rec = { paso: 'Recordatorio: cita mañana' + hs, sugerencia: ya ? '' : 'WhatsApp', canal: 'WhatsApp', plantilla: 'wa_recordatorio', cita: true, prio: 90, motivo: 'recordatorio', motivoTxt: MOTIVO_TXT.recordatorio };
          const it = porId[l.id];
          if (it && ya && it.grupo === 'sinexito') { it.cita = true; return; } // le queda una tarea de hoy por otro canal
          if (it) { Object.assign(it, rec, ya ? { grupo: ex ? 'exito' : 'completo', prio: 0 } : { grupo: 'pendiente' }); return; }
          items.push(Object.assign({ id: l.id, nombre: l.nombre, etapa: l.etapa, propietario: l.propietario, telefono: l.whatsapp || l.telefono || l.telefono2,
            proximo: l.proximo, ultimo: str(l.ultimoContacto), proxAccion: l.proxAccion, vencido: false, paraHoy: false, intentos: l.intentos, tipo: 'cita', hoy: dh.length,
            grupo: ex ? 'exito' : ya ? 'completo' : 'pendiente', fecha: l.fecha, ts: fechaTs(l.fecha), dia: 0, atraso: 0, pasos: [], detalle: detalleIntentos(dh), frio: false, extra: '' }, rec));
        });
      }
      // primero seguimientos vencidos, luego los leads NUEVOS del mes (prioridad), después lo atrasado de días anteriores y por fecha de creación (la más reciente arriba)
      items.sort((a, b) => (b.prio || 0) - (a.prio || 0) || (a.vencido ? 0 : 1) - (b.vencido ? 0 : 1) || (a.tipo === 'cita' ? 0 : 1) - (b.tipo === 'cita' ? 0 : 1) || (a.frio ? 0 : 1) - (b.frio ? 0 : 1) || (a.tipo === 'nuevo' ? 0 : 1) - (b.tipo === 'nuevo' ? 0 : 1) || (a.atraso > 0 ? 0 : 1) - (b.atraso > 0 ? 0 : 1) || b.atraso - a.atraso || b.ts - a.ts || a.hoy - b.hoy || a.nombre.localeCompare(b.nombre));
      const cuenta = { pendiente: 0, sinexito: 0, exito: 0, completo: 0, aldia: 0 }, tipos = { nuevo: 0, reactivacion: 0, cita: 0 };
      items.forEach((i) => { cuenta[i.grupo]++; if (i.grupo === 'pendiente') { tipos[i.tipo]++; if (i.cita && i.tipo !== 'cita') tipos.cita++; } });
      return { fecha: hoy, cuenta, tipos, items, cadencia: seqGrupos.base };
    },

    /**
     * Vista de lectura para la dueña del dealer: números del periodo (sin teléfonos ni correos) y lo que dicen los clientes.
     * Solo lee (no escribe nada), así que funciona con una cuenta de solo lectura.
     */
    async getResumenCliente(desde, hasta, opts) {
      await ensureLeads(); // la caché se mantiene al día con cada cambio; recargar todo en cada consulta hacía lenta la vista
      const hoy = dayKey(new Date());
      desde = desde || hoy.substring(0, 8) + '01'; hasta = hasta || hoy;
      const logs = opts && opts.logs ? opts.logs.filter((x) => x.day >= desde && x.day <= hasta) : await logsBetween(desde, hasta); // opts.logs: bitácora ya leída (publicar los 4 periodos con una sola lectura)
      const leadsAll = Array.from(cache.values());
      // «Recibido» = el día en que el lead entró al CRM (se lo entregaron al equipo), aunque se haya creado semanas antes; sin ese dato se usa la fecha de creación
      const entrada = (l) => (/^\d{4}-\d{2}-\d{2}/.test(str(l.cargado)) ? str(l.cargado).substring(0, 10) : fechaToKey(l.fecha));
      const cohorte = leadsAll.filter((l) => { const k = entrada(l); return k && k >= desde && k <= hasta; });
      // «Nuevo» = registrado el mismo mes en que entró al equipo; si se registró en un mes anterior se trabaja como Reactivación (igual que en la hoja)
      const esNuevo = (l) => { const f = fechaToKey(l.fecha), e = entrada(l); return !f || !e || f.substring(0, 7) === e.substring(0, 7); };
      const cohN = cohorte.filter(esNuevo), cohR = cohorte.filter((l) => !esNuevo(l));
      const si = (v) => /^s[ií]/i.test(str(v).trim());
      const contactado = (l) => !!l.ultRespuesta || /(Responde llamada|Contestó|Respondió|Pidió agendar)/i.test(l.historial);
      const conCita = (l) => AGENDADAS.indexOf(l.etapa) !== -1 || !!str(l.citaFecha).trim() || !!str(l.asistencia).trim();
      const mkEmbudo = (arr, label) => [
        { k: 'leads', label: label, n: arr.length },
        { k: 'contactados', label: 'Contactados', n: arr.filter(contactado).length },
        { k: 'citas', label: 'Con cita agendada', n: arr.filter(conCita).length },
        { k: 'asistieron', label: 'Asistieron a la cita', n: arr.filter((l) => si(l.asistencia)).length },
        { k: 'cierres', label: 'Cierres', n: arr.filter((l) => si(l.cierre)).length }
      ];
      // Reactivación = leads de meses anteriores que entraron en el periodo o que se trabajaron en él (con gestión registrada)
      const lid = {}; leadsAll.forEach((l) => { lid[l.id] = l; });
      const tocados = {}; logs.forEach((x) => { if (TIPOS.indexOf(x.action) !== -1 && lid[x.id] && !esNuevo(lid[x.id])) tocados[x.id] = lid[x.id]; });
      const reactSet = {}; cohR.forEach((l) => { reactSet[l.id] = l; }); Object.keys(tocados).forEach((id) => { reactSet[id] = tocados[id]; });
      const embudo = mkEmbudo(cohN, 'Leads nuevos'), embudoReact = mkEmbudo(Object.keys(reactSet).map((id) => reactSet[id]), 'Leads en reactivación');
      const agg = newAgg(), aggN = newAgg(), aggR = newAgg();
      logs.forEach((x) => { addAgg(agg, x); const l = lid[x.id]; if (l) addAgg(esNuevo(l) ? aggN : aggR, x); });
      const act = finAgg(agg), actN = finAgg(aggN), actR = finAgg(aggR);
      // por día
      const dias = [], idx = {};
      for (let k = desde, n = 0; k <= hasta && n < 62; k = addDays(k, 1), n++) { idx[k] = { day: k, leads: 0, react: 0, gestiones: 0 }; dias.push(idx[k]); }
      cohN.forEach((l) => { const d = idx[entrada(l)]; if (d) d.leads++; });
      cohR.forEach((l) => { const d = idx[entrada(l)]; if (d) d.react++; });
      logs.forEach((x) => { if (TIPOS.indexOf(x.action) !== -1 && idx[x.day]) idx[x.day].gestiones++; });
      // por canal
      const can = {};
      cohN.forEach((l) => { const c = str(l.canal).trim() || 'Sin canal'; const o = can[c] = can[c] || { canal: c, leads: 0, citas: 0 }; o.leads++; if (conCita(l)) o.citas++; });
      const canales = Object.keys(can).map((c) => can[c]).sort((a, b) => b.leads - a.leads);
      // pipeline actual
      const etapas = CONFIG.STAGES.map((e) => ({ etapa: e, n: leadsAll.filter((l) => l.etapa === e).length }));
      // lo que dicen los clientes: notas del equipo y respuestas con comentario
      const comentarios = [], citas = [];
      logs.slice().reverse().forEach((x) => {
        if (x.action === 'Nota' && str(x.detail).trim()) comentarios.push({ day: x.day, lead: x.lead, tipo: 'Nota', texto: x.detail, user: x.user });
        else if (TIPOS.indexOf(x.action) !== -1) {
          const i = str(x.detail).indexOf('. ');
          if (i > 0 && EFECTIVO.test(x.detail)) comentarios.push({ day: x.day, lead: x.lead, tipo: x.action, texto: x.detail.substring(i + 2), user: x.user });
        } else if (x.action === 'Cambio de etapa' && /→ Confirmación de cita$/.test(x.detail)) citas.push({ day: x.day, lead: x.lead });
      });
      const corto = (n) => { const p = str(n).trim().split(/\s+/); return (p[0] || '—') + (p[1] ? ' ' + p[1][0].toUpperCase() + '.' : ''); }; // en la vista pública solo nombre e inicial
      const pub = opts && opts.publico;
      const fin = (arr) => arr.map((c) => (pub ? Object.assign({}, c, { lead: corto(c.lead), user: undefined }) : c));
      return { desde, hasta, embudo, reactivacion: { embudo: embudoReact, actividad: actR, recibidos: cohR.length }, actividadNuevos: actN, recibidos: { total: cohorte.length, nuevos: cohN.length, reactivacion: cohR.length }, actividad: act, dias, canales, etapas, comentarios: fin(comentarios.slice(0, 40)), citas: fin(citas.slice(0, 20)), totalLeads: leadsAll.length };
    },

    /** Enlace público de la vista de lectura: la clave va en el enlace (no hay que iniciar sesión). */
    async vistaPublicaToken() { return { token: await tokenVista(true) }; },
    async regenerarVistaPublica() {
      const viejo = await tokenVista(false), nuevo = nuevoToken();
      const ops = [['set', doc(db, 'config', 'vista'), { token: nuevo }]];
      if (viejo) (await getDocs(query(collection(db, 'publico')))).docs.forEach((d) => { if (d.id === viejo || d.id.indexOf(viejo + '_l') === 0) ops.push(['delete', doc(db, 'publico', d.id)]); });
      await commit(ops);
      return { token: nuevo, publicado: (await api.publicarVistaPublica()).publicado };
    },
    /** Guarda un resumen sin datos personales (sin teléfonos ni correos; nombres abreviados) que la página pública lee sin iniciar sesión. */
    async publicarVistaPublica() {
      await loadLeads(); // una sola lectura completa (por si otra persona cambió algo) y de ahí salen los 4 periodos
      const token = await tokenVista(true), hoy = dayKey(new Date());
      const rangos = { hoy: hoy, '7': addDays(hoy, -6), '30': addDays(hoy, -29), mes: hoy.substring(0, 8) + '01' };
      const periodos = {};
      const logs = await logsBetween(Object.keys(rangos).map((k) => rangos[k]).sort()[0], hoy);
      for (const k of Object.keys(rangos)) periodos[k] = await api.getResumenCliente(rangos[k], hoy, { publico: true, logs });
      // lista de solo lectura para la dueña: nombre, teléfono, canal y estatus (sin correo ni historial), lo más reciente primero
      const ent = (l) => (/^\d{4}-\d{2}-\d{2}/.test(str(l.cargado)) ? str(l.cargado).substring(0, 10) : fechaToKey(l.fecha));
      // historial de notas y gestiones (lo más reciente primero, máx. 10 líneas de 200 caracteres por lead)
      const hist = (txt) => str(txt).split('\n').filter((x) => x.trim()).slice(0, 10).map((x) => {
        const m = /^\[([^\]]+)\]\s*([^:]+):\s*([\s\S]*)$/.exec(x);
        return m ? { d: m[1], u: m[2].trim(), x: m[3].substring(0, 200) } : { d: '', u: '', x: x.substring(0, 200) };
      });
      const leads = Array.from(cache.values()).sort((a, b) => (ent(b) < ent(a) ? -1 : ent(b) > ent(a) ? 1 : 0)).slice(0, 3000)
        .map((l) => { const f = fechaToKey(l.fecha), e = ent(l);
          return { n: str(l.nombre), t: str(l.whatsapp || l.telefono || l.telefono2), c: str(l.canal), e: str(l.etapa), d: e, k: !f || !e || f.substring(0, 7) === e.substring(0, 7) ? 'n' : 'r', h: hist(l.historial) }; });
      const publicado = new Date().toISOString(), CH = 150, prefijo = token + '_l'; // los leads van en trozos para no pasar el límite de tamaño de un documento
      const trozos = []; for (let i = 0; i < leads.length; i += CH) trozos.push(leads.slice(i, i + CH));
      const ops = trozos.map((c, i) => ['set', doc(db, 'publico', prefijo + i), { json: JSON.stringify(c), publicado }]);
      (await getDocs(query(collection(db, 'publico')))).docs.forEach((d) => { if (d.id.indexOf(prefijo) === 0 && +d.id.slice(prefijo.length) >= trozos.length) ops.push(['delete', doc(db, 'publico', d.id)]); });
      ops.push(['set', doc(db, 'publico', token), { json: JSON.stringify({ publicado, cliente: CONFIG.CLIENT_NAME, periodos, trozos: trozos.length, totalLeads: leads.length }), publicado }]);
      await commit(ops);
      return { token, publicado };
    },

    async getSemanal(dateStr, opts) { const d = await datosSemanal(dayOr(dateStr), opts || {}); d.texto = textoSemanal(d); return d; },
    async getReport(tipo, dateStr, opts) {
      return buildReport(tipo, dateStr, opts || {});
    }
  };

  // Las escrituras se aplican una tras otra: dos cambios casi simultáneos al mismo lead no pisan la caché local con datos viejos
  let chain = Promise.resolve();
  ['getBootstrap', 'setSecuencias', 'setAjustes', 'reactivarLeads', 'updateLead', 'addTarea', 'setTarea', 'deleteTarea', 'bulkUpdate', 'addNote', 'logActivity', 'completarCola', 'bulkLog', 'createLead', 'importDesdeHoja', 'importDeMeta', 'importCsv', 'deleteLeads'].forEach((k) => {
    const fn = api[k];
    api[k] = (...a) => { const r = chain.then(() => fn(...a)); chain = r.catch(() => {}); return r; };
  });

  // La Cola del día lee los registros de varios días: se guarda 2 minutos y se descarta con cualquier escritura
  let colaCache = null;
  const colaFn = api.getCola;
  api.getCola = async (...a) => {
    const hoy = dayKey(new Date());
    if (colaCache && colaCache.day === hoy && Date.now() - colaCache.t < 120000) return colaCache.v;
    const gen = colaCache ? colaCache.gen : 0;
    const v = await colaFn(...a);
    if (!colaCache || colaCache.gen === gen) colaCache = { day: hoy, t: Date.now(), v, gen };
    return v;
  };
  let colaGen = 0, semCache = new Map();
  alCambiar = () => { colaGen++; colaCache = { gen: colaGen, t: 0 }; semCache = new Map(); };
  const semFn = api.getSemanal;
  api.getSemanal = async (dateStr, opts) => {
    const k = [dateStr || '', (opts && opts.hasta) || '', (opts && opts.usuario) || '', (opts && opts.asesor) || '', opts && opts.prev ? 1 : '', dayKey(new Date())].join('|'), c = semCache.get(k), g = colaGen;
    if (c && Date.now() - c.t < 120000) return c.v;
    const v = await semFn(dateStr, opts);
    if (g === colaGen) semCache.set(k, { t: Date.now(), v });
    return v;
  };
  ['getBootstrap', 'setSecuencias', 'reactivarLeads', 'updateLead', 'addTarea', 'setTarea', 'deleteTarea', 'bulkUpdate', 'addNote', 'logActivity', 'registrarIntento', 'completarCola', 'bulkLog', 'createLead', 'importDesdeHoja', 'importDeMeta', 'importCsv', 'deleteLeads'].forEach((k) => {
    const fn = api[k];
    if (!fn) return;
    api[k] = async (...a) => {
      colaGen++; colaCache = { gen: colaGen, t: 0 }; semCache = new Map();
      try { return await fn(...a); } finally { colaGen++; colaCache = { gen: colaGen, t: 0 }; semCache = new Map(); }
    };
  });

  /** "2 llamadas (Buzón de voz, No contestó), 1 WhatsApp (Sin respuesta)" */
  function detalleIntentos(arr) {
    const por = {}, orden = [], lab = { Llamada: ['llamada', 'llamadas'], WhatsApp: ['WhatsApp', 'WhatsApp'], Email: ['email', 'emails'] };
    arr.forEach((a) => { if (!por[a.canal]) { por[a.canal] = []; orden.push(a.canal); } por[a.canal].push(a.res); });
    return orden.map((c) => {
      const rs = por[c], n = rs.length, l = lab[c] || [c, c], res = rs.filter(Boolean);
      return n + ' ' + (n > 1 ? l[1] : l[0]) + (res.length ? ' (' + [...new Set(res)].map((r) => { const k = res.filter((x) => x === r).length; return r + (k > 1 ? ' ×' + k : ''); }).join(', ') + ')' : '');
    }).join(', ');
  }

  async function fdlCalc(mes) {
    mes = /^\d{4}-\d{2}$/.test(mes || '') ? mes : dayKey(new Date()).substring(0, 7);
    await ensureLeads();
    const todos = await logsTodos('0000-00-00', mes + '-31'), logs = todos.filter((x) => cache.has(String(x.id))); // un lead eliminado deja de contar
    const first = {}, agendDia = {};
    logs.forEach((x) => {
      if (TOUCH_FDL[x.action] && (!first[x.id] || x.day < first[x.id])) first[x.id] = x.day;
      if (x.action === 'Cambio de etapa' && /→ Confirmación de cita$/.test(x.detail) && !agendDia[x.id]) agendDia[x.id] = x.day;
    });
    const days = {};
    logs.forEach((x) => {
      if (x.day.substring(0, 7) !== mes) return;
      const d = days[x.day] = days[x.day] || { nuevos: {}, seg: {}, prop: {}, agend: {} };
      if (TOUCH_FDL[x.action]) (first[x.id] === x.day ? d.nuevos : d.seg)[x.id] = 1;
      if (x.action === 'Cambio de etapa') {
        const to = x.detail.split(' → ')[1];
        if (PROPUESTAS.indexOf(to) !== -1) d.prop[x.id] = 1;
        const l = cache.get(x.id);
        if (to === CONFIG.STAGE_CITA && l && AGENDADAS.indexOf(l.etapa) !== -1) d.agend[x.id] = 1;
      }
    });
    const dias = {};
    Object.keys(days).forEach((k) => {
      const d = days[k], c = { nuevos: Object.keys(d.nuevos).length, seg: Object.keys(d.seg).length,
        prop: Object.keys(d.prop).length, agend: Object.keys(d.agend).length };
      if (c.nuevos || c.seg || c.prop || c.agend) dias[k] = c;
    });
    // día en el que solo se trabajaron leads ya eliminados: va en cero, para que la hoja no se quede con el número viejo
    todos.forEach((x) => { if (TOUCH_FDL[x.action] && x.day.substring(0, 7) === mes && !dias[x.day]) dias[x.day] = { nuevos: 0, seg: 0, prop: 0, agend: 0, cero: true }; });
    return { mes, dias, agendDia };
  }

  // La bitácora de días ya cerrados no cambia (cada acción se registra con el día en que ocurre): se lee una vez y se reutiliza.
  // Solo se consulta en vivo desde «hoy». «Recargar» y las 6 horas vacían esta memoria (al cambiar de día la clave cambia sola).
  // Antes se vaciaba cada 10 minutos y cada vez que se volvía a la pestaña: releía miles de registros que ya no cambian.
  const pasados = new Map();
  let pasadosTs = 0;
  async function leerLogs(from, to) {
    const snap = await getDocs(query(logCol(), where('day', '>=', from), where('day', '<=', to)));
    return snap.docs.map((d) => d.data());
  }
  /**
   * Los cambios de estatus hechos en lote (edición masiva) no son gestión de cada lead: se quitan de los reportes.
   * Los nuevos traen masivo:true; los de antes se reconocen por ráfaga: 5 o más cambios de estatus del mismo usuario
   * con menos de 1 s entre uno y otro, sin una llamada, WhatsApp o email de ese lead a ±5 s (esos los hace el propio intento).
   * En esos antiguos solo se quitan los cambios a estatus intermedios (Intentando contacto, Contactado, Por agendar…), nunca un resultado.
   */
  function sinMasivos(logs) {
    const RESULTADO = /→ (Confirmación de cita|En proceso de documentos|Ganado|Perdido)$/; // un resultado nunca se descarta por ráfaga
    const etapa = logs.filter((x) => x.action === 'Cambio de etapa' && !x.masivo && !RESULTADO.test(str(x.detail))), fuera = new Set();
    const intentoCerca = {}; logs.forEach((x) => { if (TIPOS.indexOf(x.action) !== -1) (intentoCerca[x.id] = intentoCerca[x.id] || []).push(x.ts); });
    const porUser = {}; etapa.forEach((x) => { (porUser[x.user] = porUser[x.user] || []).push(x); });
    Object.keys(porUser).forEach((u) => {
      const arr = porUser[u].sort((a, b) => a.ts - b.ts);
      let ini = 0;
      for (let i = 1; i <= arr.length; i++) {
        if (i < arr.length && arr[i].ts - arr[i - 1].ts <= 1000) continue;
        if (i - ini >= 5) arr.slice(ini, i).forEach((x) => { if (!(intentoCerca[x.id] || []).some((t) => Math.abs(t - x.ts) <= 5000)) fuera.add(x); });
        ini = i;
      }
    });
    return logs.filter((x) => !(x.action === 'Cambio de etapa' && (x.masivo || fuera.has(x))));
  }
  /** Bitácora de los leads que siguen en el CRM: lo que se hizo con uno que después se eliminó ya no cuenta en los números ni en los reportes. */
  async function logsBetween(from, to) {
    const logs = await logsTodos(from, to);
    await ensureLeads();
    return logs.filter((x) => cache.has(String(x.id)));
  }
  async function logsTodos(from, to) {
    const hoy = dayKey(new Date());
    if (Date.now() - pasadosTs > 6 * 36e5) { pasados.clear(); pasadosTs = Date.now(); }
    let docs = [];
    if (from < hoy) {
      const ayer = addDays(hoy, -1), corte = to < ayer ? to : ayer;
      let k = Array.from(pasados.keys()).find((x) => { const p = x.split('|'); return p[0] <= from && p[1] >= corte; }); // ya se leyó un periodo que contiene a este
      if (!k) { k = from + '|' + corte; if (pasados.size > 30) pasados.clear(); pasados.set(k, leerLogs(from, corte).catch((e) => { pasados.delete(k); throw e; })); }
      docs = (await pasados.get(k)).filter((x) => x.day >= from && x.day <= corte);
    }
    if (to >= hoy) docs = docs.concat(await leerVivo(from > hoy ? from : hoy, to));
    return sinMasivos(docs.slice().sort((a, b) => a.ts - b.ts));
  }
  /** Lo de hoy se relee cada vez; si dos partes de la misma pantalla lo piden a la vez, comparten la lectura. Cualquier cambio la descarta. */
  let vivo = null;
  function leerVivo(from, to) {
    const k = [from, to, colaGen].join('|');
    if (!vivo || vivo.k !== k || Date.now() - vivo.t > 4000) { const v = vivo = { k, t: Date.now(), p: leerLogs(from, to) }; v.p.catch(() => { if (vivo === v) vivo = null; }); }
    return vivo.p;
  }

  const newAgg = () => ({ intentos: 0, llamadas: 0, whatsapp: 0, emails: 0, leads: {}, contactados: {}, agend: 0 });
  function addAgg(a, x) {
    if (TIPOS.indexOf(x.action) !== -1) {
      a.intentos++;
      if (x.action === 'Llamada') a.llamadas++; else if (x.action === 'WhatsApp') a.whatsapp++; else a.emails++;
      a.leads[x.id] = 1;
      if (EFECTIVO.test(x.detail)) a.contactados[x.id] = 1;
    } else if (x.action === 'Nota') a.leads[x.id] = 1;
    else if (x.action === 'Cambio de etapa' && /→ Confirmación de cita$/.test(x.detail)) a.agend++;
  }
  const finAgg = (a) => ({ intentos: a.intentos, llamadas: a.llamadas, whatsapp: a.whatsapp, emails: a.emails,
    leads: Object.keys(a.leads).length, contactados: Object.keys(a.contactados).length, agend: a.agend });

  /** Gestiones y resultados de una bitácora: la misma cuenta para el periodo del reporte y para el anterior con el que se compara. */
  function cuentaLogs(logs) {
    const tot = { Llamada: 0, WhatsApp: 0, Email: 0 }, dia = {}, trab = {}, resp = {}, perd = {}, agend = {}, ventas = {}; // cada lead cuenta una vez, en su último día
    const D = (k) => dia[k] || (dia[k] = { Llamada: 0, WhatsApp: 0, Email: 0, ids: {}, resp: {}, agend: 0, ventas: 0, perd: 0 });
    logs.forEach((x) => {
      if (TIPOS.indexOf(x.action) !== -1) {
        tot[x.action]++; trab[x.id] = 1; D(x.day)[x.action]++; D(x.day).ids[x.id] = 1;
        if (EFECTIVO.test(str(x.detail))) { resp[x.id] = 1; D(x.day).resp[x.id] = 1; }
      }
      if (x.action === 'Cambio de etapa') {
        if (/→ Perdido$/.test(x.detail)) perd[x.id] = x.day;
        if (/→ Confirmación de cita$/.test(x.detail)) agend[x.id] = x.day;
        if (/→ Ganado$/.test(x.detail)) ventas[x.id] = x.day;
      }
    });
    const vale = (m, k, ok) => Object.keys(m).forEach((id) => { const l = cache.get(id); if (l && ok(l.etapa)) D(m[id])[k]++; else delete m[id]; }); // solo si sigue en esa etapa
    vale(agend, 'agend', (e) => AGENDADAS.indexOf(e) !== -1); vale(ventas, 'ventas', (e) => e === 'Ganado'); vale(perd, 'perd', (e) => e === 'Perdido');
    const trabajados = Object.keys(trab).concat(Object.keys(perd).filter((id) => !trab[id])), nTrab = trabajados.length, nResp = Object.keys(resp).filter((id) => !perd[id]).length;
    return { tot, dia, trab, resp, perd, trabajados, nGest: tot.Llamada + tot.WhatsApp + tot.Email, nTrab, nResp, nSinResp: Object.keys(trab).filter((id) => !resp[id] && !perd[id]).length,
      pctResp: nTrab ? Math.round((nResp / nTrab) * 100) : 0, agend: Object.keys(agend).length, ventas: Object.keys(ventas).length, perdSem: Object.keys(perd).length };
  }

  // ---------- reportes de WhatsApp ----------
  const VACIO = '—';

  // Reporte semanal: solo números (lunes a domingo de la semana de la fecha elegida; si es la semana en curso, hasta hoy)
  const dayOr = (d) => d || dayKey(new Date());
  async function datosSemanal(day, opts) {
    await ensureLeads();
    const asesor = str(opts.asesor || CONFIG.AGENT_NAME).trim();
    const p = day.split('-'), dow = new Date(+p[0], +p[1] - 1, +p[2]).getDay();
    const hoy = dayKey(new Date());
    // por defecto lunes a domingo de la semana de esa fecha; con opts.hasta se arma un rango libre (máx. 62 días)
    const personal = !!(opts.hasta && /^\d{4}-\d{2}-\d{2}$/.test(opts.hasta) && opts.hasta >= day);
    const lunes = personal ? day : addDays(day, -((dow + 6) % 7)), domingo = personal ? (opts.hasta > addDays(day, 61) ? addDays(day, 61) : opts.hasta) : addDays(lunes, 6);
    const hasta = domingo < hoy ? domingo : hoy;
    const suyos = async (a, b) => (await logsBetween(a, b)).filter((x) => opts.usuario === 'all' || x.user === me());
    const logs = await suyos(lunes, hasta), c = cuentaLogs(logs), { tot, trab, trabajados, nGest, nTrab, nResp, nSinResp } = c;
    const leadById = cache;
    const DN = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'], nada = { Llamada: 0, WhatsApp: 0, Email: 0, ids: {}, resp: {}, agend: 0, ventas: 0, perd: 0 };
    const porDia = (x, k) => { const d = x.dia[k] || nada; return { leads: Object.keys(d.ids).length, Llamada: d.Llamada, WhatsApp: d.WhatsApp, Email: d.Email, resp: Object.keys(d.resp).length, agend: d.agend, ventas: d.ventas, perd: d.perd }; };
    const dias = []; for (let k = lunes; k <= hasta; k = addDays(k, 1)) { const q = new Date(+k.substring(0, 4), +k.substring(5, 7) - 1, +k.substring(8, 10)).getDay(); dias.push(Object.assign({ k, dn: DN[(q + 6) % 7], fecha: dmy(k).substring(0, 5) }, porDia(c, k))); }
    // para comparar en pantalla (opts.prev): los mismos días de la semana anterior o, si es un rango libre, los días que van justo antes.
    // Si el periodo llega hasta hoy, los totales de antes también se cortan a esta misma hora: un día a medias no se compara con uno completo.
    let prev = null;
    if (opts.prev && dias.length && dias.length <= 31) {
      const n = personal ? dias.length : 7, a = addDays(lunes, -n), b = addDays(hasta, -n), L = await suyos(a, b), p = cuentaLogs(L), parcial = hasta === hoy;
      const ah = new Date(), hora = new Date(ah.getFullYear(), ah.getMonth(), ah.getDate() - n, ah.getHours(), ah.getMinutes(), ah.getSeconds()).getTime();
      const q = parcial ? cuentaLogs(L.filter((x) => x.day < b || x.ts <= hora)) : p;
      prev = { desde: a, hasta: b, parcial, nGest: q.nGest, nTrab: q.nTrab, pctResp: q.pctResp, agend: q.agend, ventas: q.ventas, perdSem: q.perdSem, dias: dias.map((d) => { const k = addDays(d.k, -n); return Object.assign({ k }, porDia(p, k)); }) };
    }
    const mesRef = hasta.substring(0, 7);
    const esNuevo = (id) => { const l = leadById.get(id), f = l && fechaToKey(l.fecha); return !f || f.substring(0, 7) === mesRef; };
    const todos = Array.from(leadById.values());
    const activos = todos.filter((l) => ACTIVAS.indexOf(l.etapa) !== -1);
    const citas = todos.filter((l) => { const k = /^\d{4}-\d{2}-\d{2}/.test(str(l.citaFecha)) ? str(l.citaFecha).substring(0, 10) : ''; return k && k >= lunes && k <= hasta && l.etapa !== 'Perdido'; });
    const asist = citas.filter((l) => /^s[ií]/.test(normName(l.asistencia))).length, noAs = citas.filter((l) => /^no/.test(normName(l.asistencia))).length;
    const porIngreso = {};
    trabajados.forEach((id) => { const l = leadById.get(id), f = (l && fechaToKey(l.fecha)) || 'Sin fecha'; porIngreso[f] = (porIngreso[f] || 0) + 1; });
    const fechas = Object.keys(porIngreso).filter((f) => f !== 'Sin fecha').sort().reverse().concat(porIngreso['Sin fecha'] ? ['Sin fecha'] : []).map((f) => ({ f, fecha: f === 'Sin fecha' ? f : dmy(f), n: porIngreso[f] }));
    const porEtapa = {}; todos.forEach((l) => { porEtapa[l.etapa] = (porEtapa[l.etapa] || 0) + 1; });
    // velocidad de respuesta: minutos entre que entra el lead y su primer intento de contacto (solo leads que entraron en el rango)
    const primero = {}; logs.forEach((x) => { if (TIPOS.indexOf(x.action) !== -1 && x.ts && (!primero[x.id] || x.ts < primero[x.id])) primero[x.id] = x.ts; });
    const mins = []; let sinTocar = 0;
    todos.forEach((l) => { const f = fechaToKey(l.fecha); if (!f || f < lunes || f > hasta) return; const t0 = fechaTs(l.fecha);
      if (!primero[l.id]) { if (l.etapa !== 'Perdido') sinTocar++; return; }
      if (t0 && primero[l.id] >= t0) mins.push(Math.round((primero[l.id] - t0) / 60000)); });
    mins.sort((a, b) => a - b);
    const velocidad = { n: mins.length, mediana: mins.length ? mins[Math.floor((mins.length - 1) / 2)] : null,
      pct15: mins.length ? Math.round((mins.filter((m) => m <= 15).length / mins.length) * 100) : 0, sinTocar };
    return {
      asesor, cliente: CONFIG.CLIENT_NAME, lunes, hasta, personal, rango: dmy(lunes) + ' al ' + dmy(hasta),
      tot, nGest, promedio: dias.length ? Math.round((nGest / dias.length) * 10) / 10 : 0,
      dias, prev,
      nuevosSem: todos.filter((l) => { const f = fechaToKey(l.fecha); return f && f >= lunes && f <= hasta; }).length,
      nTrab, nNuevoMes: trabajados.filter(esNuevo).length, nReact: trabajados.filter((id) => !esNuevo(id)).length,
      nResp, nSinResp, nPerdTrab: nTrab - nResp - nSinResp, pctResp: c.pctResp,
      activos: activos.length, sinGestion: activos.filter((l) => !trab[l.id]).length,
      agend: c.agend, ventas: c.ventas, perdSem: c.perdSem,
      perdTotal: todos.filter((l) => l.etapa === 'Perdido').length, totalLeads: todos.length,
      velocidad,
      citas: { total: citas.length, asist, noAs, porDef: citas.length - asist - noAs },
      fechas, etapas: CONFIG.STAGES.filter((e) => porEtapa[e]).map((e) => ({ e, n: porEtapa[e] }))
    };
  }
  function textoSemanal(d) {
    const out = ['📊 *REPORTE SEMANAL | ' + d.asesor.toUpperCase() + '*', '*' + d.cliente + ' – ' + d.rango + '*', '',
      '📞 *Gestiones de la semana*', '- Total de gestiones: ' + d.nGest, '- Llamadas: ' + d.tot.Llamada + ' · WhatsApp: ' + d.tot.WhatsApp + ' · Emails: ' + d.tot.Email, '- Promedio por día: ' + d.promedio, '',
      '👥 *Leads*', '- Leads nuevos recibidos: ' + d.nuevosSem,
      '- Leads trabajados: ' + d.nTrab + ' (nuevos del mes: ' + d.nNuevoMes + ' · reactivación: ' + d.nReact + ')',
      '- Respondieron: ' + d.nResp + ' (' + d.pctResp + '%) · Sin respuesta: ' + d.nSinResp,
      '- Activos sin gestión esta semana: ' + d.sinGestion + ' de ' + d.activos, '',
      '📈 *Resultados*', '- Citas agendadas: ' + d.agend,
      '- Citas con fecha en la semana: ' + d.citas.total + ' (asistieron ' + d.citas.asist + ' · no asistieron ' + d.citas.noAs + ' · por definir ' + d.citas.porDef + ')',
      '- Ventas concretadas: ' + d.ventas, '- Perdidos de la semana: ' + d.perdSem, '- Perdidos totales en el CRM: ' + d.perdTotal + ' de ' + d.totalLeads + ' leads', '', '🗓️ *Por día*'];
    d.dias.forEach((x) => out.push('- ' + x.dn + ' ' + x.fecha + ': ' + x.leads + ' leads · ' + x.Llamada + ' llamadas · ' + x.WhatsApp + ' WhatsApp · ' + x.Email + ' emails'));
    out.push('', '📅 *Leads trabajados por fecha de ingreso*');
    if (!d.fechas.length) out.push('- Sin gestiones en la semana.');
    d.fechas.slice(0, 15).forEach((x) => out.push('- ' + x.fecha + ': ' + x.n + (x.n === 1 ? ' lead' : ' leads')));
    if (d.fechas.length > 15) out.push('- Otras ' + (d.fechas.length - 15) + ' fechas: ' + d.fechas.slice(15).reduce((n, x) => n + x.n, 0) + ' leads');
    out.push('', '🧭 *Leads por etapa hoy*', '- ' + d.etapas.map((x) => x.e + ': ' + x.n).join(' · '));
    return out.join('\n');
  }

  async function buildReport(tipo, dateStr, opts) {
    const day = dateStr || dayKey(new Date());
    const asesor = str(opts.asesor || CONFIG.AGENT_NAME).trim();
    const cliente = CONFIG.CLIENT_NAME;

    if (tipo === 'inicio') {
      return ['☀️ *Inicio de gestión | ' + asesor + ' ' + dmy(day) + '*', '', '¡Buenos días, equipo ' + cliente + '!', '', 'Para hoy estaré trabajando en:', '',
        '🚗 *Leads nuevos – Campañas de Meta*',
        '- Activación y contacto de los nuevos prospectos que ingresan por las campañas.',
        '- Seguimiento a interesados.',
        '- Gestión y confirmación de citas para visitas al concesionario.', '',
        '🔄 *Reactivación de leads*',
        '- Contacto y seguimiento a prospectos de bases de datos anteriores.',
        '- Recuperación de oportunidades comerciales.',
        '- Identificación de interesados y posibles agendamientos.', '',
        '📌 *Prioridades adicionales:*',
        '- Actualización del reporte de gestión.',
        '- Registro de resultados y próximos seguimientos.',
        '- Coordinación de citas con el equipo comercial.', '',
        'Al finalizar la jornada o durante el día les compartiré el resumen de las gestiones realizadas, los resultados obtenidos y los prospectos agendados.', '',
        '¡Que tengan un excelente día!'].join('\n');
    }

    if (tipo === 'semanal') return textoSemanal(await datosSemanal(day, opts));

    // ----- cierre de gestión -----
    await ensureLeads();
    const leadById = cache;
    const all = await logsBetween(day, day);
    const dia = opts.usuario === 'all' ? all : all.filter((x) => x.user === me());
    const TOUCH = { Llamada: 1, WhatsApp: 1, Email: 1, Nota: 1, 'Cambio de etapa': 1 };
    const orden = [], tocados = {}, contactados = {}, agend = {}, agOrden = [], ventas = {}, intentos = {}, perdidosDia = {}, notasDia = {};
    dia.forEach((x) => {
      if (TOUCH[x.action] && !tocados[x.id]) { tocados[x.id] = 1; orden.push(x.id); }
      if (TIPOS.indexOf(x.action) !== -1) { contactados[x.id] = 1; (intentos[x.id] = intentos[x.id] || []).push({ canal: x.action, res: x.detail }); }
      if (x.action === 'Cambio de etapa' && /→ Confirmación de cita$/.test(x.detail) && !agend[x.id]) { agend[x.id] = 1; agOrden.push(x.id); }
      if (x.action === 'Cambio de etapa' && /→ Ganado$/.test(x.detail)) ventas[x.id] = 1;
      if (x.action === 'Cambio de etapa' && /→ Perdido$/.test(x.detail)) perdidosDia[x.id] = 1;
      if (x.action === 'Nota' && str(x.detail).trim()) (notasDia[x.id] = notasDia[x.id] || []).push(str(x.detail).trim());
    });
    // si después se regresó el estatus (p. ej. una prueba), ya no cuenta como agendado ni como venta
    const vivo = agOrden.filter((id) => leadById.get(id) && AGENDADAS.indexOf(leadById.get(id).etapa) !== -1);
    Object.keys(ventas).forEach((id) => { if (!leadById.get(id) || leadById.get(id).etapa !== 'Ganado') delete ventas[id]; });
    const exitoDe = (id) => (intentos[id] || []).some((a) => EFECTIVO.test(a.res));
    const sinResp = Object.keys(contactados).filter((id) => !exitoDe(id)).length;
    const etapaDe = (id) => (leadById.get(id) ? leadById.get(id).etapa : CONFIG.STAGES[0]);
    const enSeg = orden.filter((id) => ['Por agendar', 'Por reagendar'].indexOf(etapaDe(id)) !== -1).length;
    const reactiv = orden.filter((id) => leadById.get(id) && /^s[ií]/i.test(normName(leadById.get(id).reactivado))).length;
    const nuevos = Array.from(leadById.values()).filter((l) => fechaToKey(l.fecha) === day).length;
    const esNuevoMes = (id) => { const l = leadById.get(id), f = l && fechaToKey(l.fecha); return !f || f.substring(0, 7) === day.substring(0, 7); };

    // negocios perdidos del día: se marcaron Perdido hoy o se contactaron hoy y están en Perdido
    const perdidosLista = () => orden.filter((id) => (perdidosDia[id] || (contactados[id] && etapaDe(id) === 'Perdido')) && etapaDe(id) === 'Perdido');
    const perdidosMemo = perdidosLista(), perdidosIds = () => perdidosMemo; // no cambia durante el reporte
    // un lead que se cerró como perdido hoy también es un contacto del día (cierre negativo), aunque no tenga llamada registrada
    const trabajados = Object.keys(contactados).concat(perdidosIds().filter((id) => !contactados[id]));
    const out = ['🌙 *CIERRE DE GESTIÓN | ' + asesor.toUpperCase() + '*', '*' + cliente + ' – ' + dmy(day) + '*', '',
      'Buenas tardes, equipo. Comparto el resumen de la gestión realizada durante el día:', '',
      '📊 *Gestión del día*',
      '- Leads nuevos recibidos: ' + nuevos,
      '- Leads trabajados: ' + trabajados.length + ' (nuevos del mes: ' + trabajados.filter(esNuevoMes).length + ' · reactivación: ' + trabajados.filter((id) => !esNuevoMes(id)).length + ')',
      '- Respondieron: ' + Object.keys(contactados).filter((id) => exitoDe(id) && perdidosIds().indexOf(id) === -1).length + ' · Sin respuesta: ' + Object.keys(contactados).filter((id) => !exitoDe(id) && perdidosIds().indexOf(id) === -1).length + ' · Negocios perdidos: ' + perdidosIds().length,
      '- Gestiones: ' + Object.keys(contactados).reduce((n, id) => n + intentos[id].filter((a) => a.canal === 'Llamada').length, 0) + ' llamadas · ' +
        Object.keys(contactados).reduce((n, id) => n + intentos[id].filter((a) => a.canal === 'WhatsApp').length, 0) + ' WhatsApp · ' +
        Object.keys(contactados).reduce((n, id) => n + intentos[id].filter((a) => a.canal === 'Email').length, 0) + ' emails', '',
      '🚗 *AGENDAMIENTOS DEL DÍA*', ''];
    if (!vivo.length) out.push('No se generaron agendamientos en el día de hoy.', '');
    else {
      vivo.forEach((id, i) => {
        const l = leadById.get(id), tel = l.whatsapp || l.telefono || l.telefono2;
        out.push((i + 1) + '. Nombre: ' + nombreRep(l), '   Teléfono: ' + (tel || VACIO), '   Vehículo de interés: ' + (l.vehiculo || VACIO),
          '   Fecha y hora de la cita: ' + (l.citaFecha ? fmtCita(l.citaFecha) : VACIO),
          '   Vendedor asignado: ' + (l.propietario && l.propietario !== 'Unassigned' ? l.propietario : 'Sin asignar'), '');
      });
    }
    // seguimiento de las citas del día (y las de mañana por confirmar)
    const todasL = Array.from(leadById.values());
    const diaCita = (l) => (/^\d{4}-\d{2}-\d{2}/.test(str(l.citaFecha)) ? str(l.citaFecha).substring(0, 10) : '');
    const hora = (l) => (/[T ](\d{2}:\d{2})/.exec(str(l.citaFecha)) || [0, '99:99'])[1];
    const hAmPm = (l) => { const m = /[T ](\d{2}):(\d{2})/.exec(str(l.citaFecha)); return m ? (+m[1] % 12 || 12) + ':' + m[2] + ' ' + (+m[1] >= 12 ? 'PM' : 'AM') : 'Sin hora'; };
    const vend = (l) => (l.propietario && l.propietario !== 'Unassigned' ? l.propietario : 'Sin asignar');
    const citasDe = (k) => todasL.filter((l) => diaCita(l) === k && l.etapa !== 'Perdido').sort((a, b) => hora(a).localeCompare(hora(b)));
    const estadoCita = (l) => {
      const a = normName(l.asistencia);
      if (/^s[ií]/.test(a)) return 'Asistió ✅';
      if (/^no/.test(a)) return 'No asistió 🚫';
      if (/reagend/.test(a) || l.etapa === 'Por reagendar') return 'Por reagendar 🔁';
      return exitoDe(l.id) ? 'Confirmó hoy' : (intentos[l.id] || []).length ? 'Se intentó confirmar, sin respuesta' : 'Pendiente de confirmar';
    };
    const citasHoy = citasDe(day), citasMan = citasDe(addDays(day, 1));
    out.push('📅 *SEGUIMIENTO DE CITAS DEL DÍA*', '');
    if (!citasHoy.length) out.push('No había citas programadas para hoy.', '');
    else {
      const asist = citasHoy.filter((l) => /^s[ií]/.test(normName(l.asistencia))).length, noAs = citasHoy.filter((l) => /^no/.test(normName(l.asistencia))).length;
      out.push('Citas del día: ' + citasHoy.length + ' · Asistieron: ' + asist + ' · No asistieron: ' + noAs + ' · Por definir: ' + (citasHoy.length - asist - noAs), '');
      citasHoy.forEach((l, i) => out.push((i + 1) + '. ' + hAmPm(l) + ' – ' + nombreRep(l) + (sinNombre(l) ? '' : ' (' + (l.whatsapp || l.telefono || l.telefono2 || VACIO) + ')'), '   Vendedor: ' + vend(l) + ' · Estado: ' + estadoCita(l), ''));
    }
    if (citasMan.length) {
      out.push('⏭️ *Citas de mañana (' + dmy(addDays(day, 1)) + ') por confirmar*');
      citasMan.forEach((l) => out.push('- ' + hAmPm(l) + ' – ' + nombreRep(l) + ' · ' + vend(l) + ' · ' + (exitoDe(l.id) ? 'Confirmó hoy' : (intentos[l.id] || []).length ? 'Se intentó confirmar, sin respuesta' : 'Pendiente de confirmar')));
      out.push('');
    }
    // una línea por lead, redactada para gerencia: qué se hizo, cómo respondió, comentario y estatus
    const marca = (id) => (esNuevoMes(id) ? '' : ' (reactivación)');
    const nombreDe = (id) => (leadById.get(id) ? nombreRep(leadById.get(id)) : id);
    const FRASE = { Llamada: { 'Contestó': 'contestó la llamada', 'Responde llamada': 'contestó la llamada', 'Buzón de voz': 'buzón de voz', 'No contestó': 'no contestó la llamada', 'Pidió agendar': 'pidió agendar', 'Llamada realizada': 'se llamó' },
      WhatsApp: { 'Respondió': 'respondió por WhatsApp', 'Sin respuesta': 'se envió WhatsApp, sin respuesta', 'Pidió agendar': 'pidió agendar por WhatsApp' },
      Email: { 'Respondió': 'respondió por correo', 'Sin respuesta': 'se envió correo, sin respuesta', 'Pidió agendar': 'pidió agendar por correo' } };
    const dedup = (arr) => arr.filter((v, i) => v && arr.indexOf(v) === i);
    const quehizo = (id) => dedup((intentos[id] || []).map((a) => {
      const t = str(a.res), i = t.indexOf('. '), first = (i > 0 ? t.substring(0, i) : t).trim();
      return (FRASE[a.canal] && FRASE[a.canal][first]) || (a.canal === 'WhatsApp' ? 'se envió WhatsApp' : a.canal === 'Email' ? 'se envió correo' : first.toLowerCase());
    }));
    const comentarioDe = (id) => {
      const det = (intentos[id] || []).map((a) => { const i = str(a.res).indexOf('. '); return i > 0 ? str(a.res).substring(i + 2).trim() : ''; });
      return dedup((notasDia[id] || []).concat(det)).map((x) => x.replace(/[.\s]+$/, '')).join(' / ');
    };
    const cap = (t) => t.charAt(0).toUpperCase() + t.substring(1);
    const lineaLead = (id, conEstatus) => {
      const l = leadById.get(id), que = quehizo(id), com = comentarioDe(id);
      return '- ' + nombreDe(id) + marca(id) + ': ' + (que.length ? cap(que.join(', ')) : 'Gestionado') + '.' + (com ? ' Comentario: ' + com + '.' : '') +
        (l && l.proxAccion ? ' Próximo paso: ' + l.proxAccion + (l.proximo ? ' (' + dmy(l.proximo) + ')' : '') + '.' : l && l.proximo ? ' Seguimiento: ' + dmy(l.proximo) + '.' : '') + (conEstatus && l ? ' [' + l.etapa + ']' : '');
    };
    const perd = perdidosIds(), esPerd = {}; perd.forEach((id) => { esPerd[id] = 1; });
    out.push('❌ *NEGOCIOS PERDIDOS* (' + perd.length + ')', '');
    if (!perd.length) out.push('Ninguno hoy.');
    perd.forEach((id) => out.push(contactados[id] ? lineaLead(id, false) : '- ' + nombreDe(id) + marca(id) + ': Cierre negativo, marcado como perdido hoy.' + (comentarioDe(id) ? ' Comentario: ' + comentarioDe(id) + '.' : '')));
    out.push('');
    const trab = Object.keys(contactados).filter((id) => !esPerd[id]);
    const conExito = trab.filter(exitoDe), sinExito = trab.filter((id) => !exitoDe(id));
    out.push('✅ *LEADS QUE RESPONDIERON* (' + conExito.length + ')', '');
    if (!conExito.length) out.push('Ninguno hoy.');
    conExito.forEach((id) => out.push(lineaLead(id, true)));
    out.push('');
    out.push('📵 *SIN RESPUESTA* (' + sinExito.length + ')', '');
    if (!sinExito.length) out.push('Ninguno.');
    sinExito.forEach((id) => out.push(lineaLead(id, false)));
    out.push('');
    // acumulado del mes (hasta el día del reporte): todos los leads gestionados, con la parte de reactivación aparte
    {
      const mesLogs = (await logsBetween(day.substring(0, 8) + '01', day)).filter((x) => TIPOS.indexOf(x.action) !== -1 && (opts.usuario === 'all' || x.user === me()));
      const tot = { leads: {}, Llamada: 0, WhatsApp: 0, Email: 0 }, rea = { leads: {}, Llamada: 0, WhatsApp: 0, Email: 0 };
      mesLogs.forEach((x) => {
        const l = leadById.get(x.id), f = l && fechaToKey(l.fecha), esR = !!(f && f.substring(0, 7) !== day.substring(0, 7));
        [tot].concat(esR ? [rea] : []).forEach((t) => { t.leads[x.id] = 1; t[x.action]++; });
      });
      out.push('', '📆 *Acumulado del mes*', '- Leads gestionados: ' + Object.keys(tot.leads).length + ' · Llamadas: ' + tot.Llamada + ' · WhatsApp: ' + tot.WhatsApp + ' · Emails: ' + tot.Email,
        '- Reactivación: ' + Object.keys(rea.leads).length + ' leads trabajados · ' + rea.Llamada + ' llamadas · ' + rea.WhatsApp + ' WhatsApp' + (rea.Email ? ' · ' + rea.Email + ' emails' : ''));
    }
    out.push('', '📈 *Resultados*', '- Total de citas agendadas: ' + vivo.length, '- Ventas concretadas: ' + Object.keys(ventas).length, '',
      'Total de contactos gestionados: ' + orden.length, '', 'Quedo atento a cualquier comentario. ¡Gracias por el apoyo!');
    // detalle estructurado para el PDF (los datos ya están en memoria: no genera lecturas)
    {
      const MOT = /Motivo de pérdida:\s*([^\n]*)/i;
      // solo los leads gestionados: los que no se tocaron no van en el cierre (los nuevos de hoy siguen marcados si se gestionaron)
      const ids = orden;
      const filas = ids.filter((id) => leadById.get(id)).map((id) => {
        const l = leadById.get(id), f = fechaToKey(l.fecha) || '', que = quehizo(id);
        const perdido = perdidosIds().indexOf(id) !== -1, mm = MOT.exec(str(l.historial));
        const motivo = perdido ? (mm ? mm[1].replace(/[.\s]+$/, '') : '') : '';
        const com = comentarioDe(id).split(' / ').filter((x) => !/^Motivo de pérdida:/i.test(x)).join(' / ');
        return { f, fecha: f ? dmy(f) : '', fechaHora: f ? dmy(f) + ((/\d{1,2}:\d{2}\s*[ap]m/i.exec(str(l.fecha)) || [''])[0] ? ' ' + /\d{1,2}:\d{2}\s*[ap]m/i.exec(str(l.fecha))[0] : '') : str(l.fecha), origen: str(l.origen), canal: str(l.canal), nombre: nombreRep(l), tipo: esNuevoMes(id) ? 'Nuevo' : 'Reactivación', gestion: que.length ? cap(que.join(', ')) : (perdido ? 'Cierre del negocio (perdido)' : tocados[id] ? 'Sin llamada ni mensaje' : 'Sin gestión aún'), nuevoHoy: fechaToKey(l.fecha) === day,
          respondio: !!exitoDe(id), etapa: l.etapa, perdido, motivo: perdido ? (motivo || (com ? '' : 'No registrado')) : '', comentario: com,
          proximo: l.proximo ? dmy(l.proximo) : '', proxAccion: str(l.proxAccion) };
      }).sort((x, y) => (x.f || '9999').localeCompare(y.f || '9999') || x.nombre.localeCompare(y.nombre));
      api.ultimoDetalle = { day, filas };
    }
    return out.join('\n').replace(/\n{3,}/g, '\n\n');
  }

  api.__sinMasivos = sinMasivos; // para las pruebas
  return api;
}
