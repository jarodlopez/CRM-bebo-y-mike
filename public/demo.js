// Modo demostración: una base de datos de mentira en este navegador (localStorage), con leads inventados.
// Se usa solo mientras config.js no tiene los datos de Firebase. No manda nada a ningún servidor.
const CLAVE = 'crm_demo_1', USUARIO = 'demo';
let data = null, n = 0;

const pad = (x) => String(x).padStart(2, '0');
const dia = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const sello = (d) => pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
const fecha = (d) => pad(d.getMonth() + 1) + '/' + pad(d.getDate()) + '/' + d.getFullYear() + ' ' + (d.getHours() % 12 || 12) + ':' + pad(d.getMinutes()) + (d.getHours() < 12 ? 'am' : 'pm');

/** Leads inventados, con fechas contadas desde hoy para que la cola, la agenda y los reportes tengan qué mostrar. */
function semilla() {
  const N = window.NEGOCIO || {}, V = N.vendedores && N.vendedores.length ? N.vendedores : ['Vendedor 1'], C = N.canales && N.canales.length ? N.canales : ['Página web'], M = N.motivosPerdida && N.motivosPerdida.length ? N.motivosPerdida : ['Otro'];
  const T = Object.assign({ prefijo: '1', digitos: 10 }, N.telefono), hoy = new Date();
  const en = (dias, h, m) => new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + dias, h, m || 0);
  const NOM = ['Ana', 'Luis', 'Carmen', 'Pedro', 'Marta', 'José', 'Elena', 'Raúl', 'Sofía', 'Iván', 'Clara', 'Hugo'], APE = ['Ejemplo', 'Prueba', 'Muestra', 'Demo'], INT = ['Plan básico', 'Plan completo', 'Asesoría', 'Servicio a domicilio', 'Paquete anual', ''];
  // [días desde que entró, etapa, contactos (días desde que entró, canal, resultado), cita en días, asistencia, próximo seguimiento en días]
  const L = 'Llamada', W = 'WhatsApp', E = 'Email', SR = 'Sin respuesta', NC = 'No contestó', BV = 'Buzón de voz', OK = 'Contestó', RE = 'Respondió', PA = 'Pidió agendar';
  const G = [
    [0, 'Nuevo', []], [0, 'Nuevo', []], [0, 'Nuevo', []], [1, 'Nuevo', []], [2, 'Nuevo', []],
    [1, 'Intentando contacto', [[0, W, SR], [0, L, NC]]], [2, 'Intentando contacto', [[0, W, SR], [2, L, NC]]], [3, 'Intentando contacto', [[0, W, SR], [0, L, BV], [1, L, NC]]], [4, 'Intentando contacto', [[0, L, NC], [0, W, SR]]],
    [5, 'Intentando contacto', [[0, W, SR], [0, L, NC], [2, L, BV], [4, L, NC]]], [6, 'Intentando contacto', [[0, L, BV], [1, W, SR], [3, E, SR]]],
    [2, 'Contactado', [[0, W, SR], [2, W, RE]]], [3, 'Contactado', [[0, W, SR], [3, L, OK]]], [5, 'Contactado', [[0, L, NC], [1, W, RE], [3, L, OK]]], [6, 'Contactado', [[0, L, OK]], 0, '', -1], [7, 'Contactado', [[0, W, RE], [4, W, SR]], 0, '', 0],
    [4, 'Por agendar', [[0, W, SR], [3, L, PA]]], [6, 'Por agendar', [[0, L, OK], [3, W, PA]]], [9, 'Por reagendar', [[0, L, PA], [5, W, RE]], -3, 'No'],
    [5, 'Cita agendada', [[0, W, RE], [2, L, PA]], 0.1], [6, 'Cita agendada', [[0, L, OK], [4, W, PA]], 0.2], [4, 'Cita agendada', [[0, L, PA]], 1], [8, 'Cita agendada', [[0, W, SR], [2, L, PA]], 1], [7, 'Cita agendada', [[1, L, PA]], 3], [10, 'Cita agendada', [[0, W, RE], [3, L, PA]], -1],
    [12, 'En negociación', [[0, L, OK], [2, W, PA], [9, L, OK]], -4, 'Sí'], [15, 'En negociación', [[0, W, RE], [3, L, PA], [9, L, OK]], -7, 'Sí'],
    [14, 'Ganado', [[0, L, PA], [6, W, RE]], -9, 'Sí'], [18, 'Ganado', [[0, W, RE], [2, L, PA]], -10, 'Sí'], [11, 'Ganado', [[0, L, PA], [8, L, OK]], -5, 'Sí'],
    [10, 'Perdido', [[0, L, NC], [1, W, RE]]], [13, 'Perdido', [[0, W, SR], [0, L, OK]]], [16, 'Perdido', [[0, L, BV], [1, W, SR], [5, L, OK]]], [9, 'Perdido', [[0, L, OK]]],
    [24, 'Reactivación', [[0, L, NC], [1, W, SR], [5, L, NC]]], [30, 'Reactivación', [[0, W, RE], [4, L, NC]]], [27, 'Reactivación', [[0, L, PA]], -20, 'No'], [21, 'Reactivación', [[0, W, SR], [3, L, BV]]]
  ];
  const leads = {}, log = {}; let q = 0;
  const anota = (d, id, nombre, action, detail) => { log['d' + (q++)] = { ts: d.getTime() + q, day: dia(d), user: USUARIO, id, lead: nombre, action, detail }; };
  G.forEach((g, i) => {
    const [hace, etapa, con, cita, asistencia, prox] = g, id = 'demo' + pad(i + 1), nombre = NOM[i % NOM.length] + ' ' + APE[(i + Math.floor(i / NOM.length)) % APE.length];
    // los de hoy, hace un rato; los demás, en horario de trabajo
    const creado = hace ? en(-hace, 9 + (i % 8), (i * 13) % 60) : new Date(Math.max(hoy.getTime() - (i + 1) * 17 * 6e4, en(0, 0, 1).getTime()));
    const tel = (T.digitos > 7 ? '7875'.slice(0, T.digitos - 7) : '') + '55501' + pad(i + 10), hist = [];
    const l = { nombre, fecha: fecha(creado), cargado: dia(creado), correo: i % 3 ? NOM[i % NOM.length].normalize('NFD').replace(/[^a-z]/gi, '').toLowerCase() + (i + 1) + '@example.com' : '', telefono: '+' + T.prefijo + tel, telefono2: '', whatsapp: i % 4 ? '+' + T.prefijo + tel : '',
      canal: C[(i * 3) % Math.min(C.length, 6)], etapa, propietario: i % 6 === 0 ? 'Unassigned' : V[i % V.length], etiquetas: '', prioridad: etapa === 'En negociación' ? 'Alta' : '', interes: INT[i % INT.length], proxAccion: '', proximo: '', citaFecha: '', asistencia: '',
      intentos: 0, llamadas: 0, whatsapps: 0, emails: 0, intentosDia: 0, tareas: [], secuencia: '', ultimoContacto: '', ultIntento: '', ultResultado: '', ultRespuesta: '', etapaDesde: dia(creado) };
    anota(creado, id, nombre, 'Lead creado', l.canal);
    con.forEach(([d, canal, res], j) => {
      const c = new Date(Math.min(en(-hace + d, canal === W ? 10 : [11, 15, 9, 16][(i + j) % 4], (i * 7 + j * 11) % 60).getTime(), Date.now() - 36e5 / (j + 1)));
      const cuando = c < creado ? new Date(creado.getTime() + 25 * 6e4 * (j + 1)) : c, k = dia(cuando), efectivo = [OK, RE, PA].indexOf(res) !== -1;
      hist.unshift('[' + sello(cuando) + '] ' + USUARIO + ': ' + canal + ': ' + res);
      anota(cuando, id, nombre, canal, res);
      l.intentosDia = l.ultIntento === k ? l.intentosDia + 1 : 1; l.intentos++; l[canal === L ? 'llamadas' : canal === W ? 'whatsapps' : 'emails']++;
      l.ultimoContacto = l.ultIntento = k; l.ultResultado = canal + ': ' + res; if (efectivo) l.ultRespuesta = k;
    });
    const ult = l.ultimoContacto ? new Date(l.ultimoContacto + 'T17:00') : creado;
    if (l.ultimoContacto && etapa !== 'Nuevo') l.etapaDesde = l.ultimoContacto;
    if (['Cita agendada', 'En negociación', 'Ganado', 'Perdido'].indexOf(etapa) !== -1) anota(ult > hoy ? hoy : ult, id, nombre, 'Cambio de etapa', (etapa === 'Cita agendada' ? 'Por agendar' : etapa === 'Perdido' ? 'Contactado' : 'Cita agendada') + ' → ' + etapa);
    if (cita) l.citaFecha = dia(en(Math.trunc(cita), 12)) + 'T' + (cita === 0.1 ? '11:00' : cita === 0.2 ? '15:30' : pad(9 + (i % 7)) + ':00');
    if (asistencia) l.asistencia = asistencia;
    if (prox !== undefined) { l.proximo = dia(en(prox, 12)); l.proxAccion = 'Enviar propuesta'; }
    if (etapa === 'Perdido') hist.unshift('[' + sello(ult) + '] ' + USUARIO + ': Motivo de pérdida: ' + M[i % M.length]);
    if (etapa === 'Contactado' && i % 2) hist.unshift('[' + sello(ult) + '] ' + USUARIO + ': Quiere comparar opciones antes de decidir');
    if (etapa === 'Reactivación') { l.reactivacionFecha = dia(en(-2, 12)); l.reactivacionMotivo = l.citaFecha ? 'Cita' : l.ultRespuesta ? 'Contactado' : 'No contacto'; l.etapaDesde = l.reactivacionFecha; }
    l.historial = hist.join('\n'); leads[id] = l;
  });
  leads.demo14.tareas = [{ id: 'dt1', tipo: 'Llamada', fecha: dia(hoy), hora: '', nota: 'Confirmar si recibió la información', hecha: false, por: USUARIO }];
  return { leads, log, config: {}, publico: {}, kb: {} };
}
function guarda() { try { localStorage.setItem(CLAVE, JSON.stringify(data)); } catch (e) { /* sin espacio o bloqueado: queda en memoria */ } }
function carga() {
  if (data) return;
  try { data = JSON.parse(localStorage.getItem(CLAVE) || 'null'); } catch (e) { data = null; }
  if (!data || !data.leads) { data = semilla(); guarda(); }
}
const col = (c) => { carga(); return (data[c] = data[c] || {}); };
export function reinicia() { data = semilla(); guarda(); }

// ---------- la parte de Firestore que usa el CRM ----------
export const db = {};
export const collection = (_, name) => ({ col: name, cons: [] });
export const doc = (a, name, id) => (a.col ? { col: a.col, id: 'l' + Date.now().toString(36) + (n++).toString(36) } : { col: name, id });
export const increment = (v) => ({ __inc: v });
export const where = (f, op, v) => ({ f, op, v });
export const query = (c, ...cons) => ({ col: c.col, cons });
const copia = (d) => JSON.parse(JSON.stringify(d));
export async function getDocs(q) {
  return { docs: Object.entries(col(q.col)).filter(([, d]) => q.cons.every((c) => (c.op === '>=' ? d[c.f] >= c.v : c.op === '<=' ? d[c.f] <= c.v : d[c.f] === c.v))).map(([id, d]) => ({ id, data: () => copia(d) })) };
}
export async function getDoc(r) { const d = col(r.col)[r.id]; return { exists: () => !!d, data: () => copia(d) }; }
export async function setDoc(r, d) { col(r.col)[r.id] = copia(d); guarda(); }
/** aplica un cambio sobre lo que había (increment suma) */
const aplica = (antes, d) => { const o = Object.assign({}, antes); Object.keys(d).forEach((k) => { const v = d[k]; o[k] = v && v.__inc !== undefined ? (Number(o[k]) || 0) + v.__inc : v; }); return copia(o); };
export function writeBatch() {
  const ops = [];
  return {
    set: (r, d) => ops.push(() => { col(r.col)[r.id] = aplica({}, d); }),
    delete: (r) => ops.push(() => { delete col(r.col)[r.id]; }),
    update: (r, d) => ops.push(() => { const c = col(r.col); if (!c[r.id]) throw new Error('El lead ya no existe'); c[r.id] = aplica(c[r.id], d); }),
    commit: async () => { ops.forEach((f) => f()); guarda(); }
  };
}
