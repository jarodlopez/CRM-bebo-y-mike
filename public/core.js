// Lógica del CRM (sin dependencias del navegador): datos en Firestore, métricas y reportes.
// `fs` recibe las funciones de Firestore (collection, doc, getDocs, query, where, writeBatch, increment)
// para poder probar todo con una base en memoria.

export const CONFIG = {
  STAGES: ['Nuevo', 'Por agendar', 'Por reagendar', 'Confirmación de cita', 'En proceso de documentos', 'Ganado', 'Perdido'],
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
  REPORT_START_HOUR: 8,
  REPORT_END_HOUR: 17,
  DIAS_HABILES: [1, 2, 3, 4, 5] // 0=dom ... 6=sáb
};

const AGENDADAS = ['Confirmación de cita', 'En proceso de documentos', 'Ganado']; // viven en "Agendamientos <Mes>" de la hoja
const PROPUESTAS = ['Por agendar', 'Por reagendar', 'Confirmación de cita']; // pasar a estos estatus = "llamada propuesta" del FDL
const TOUCH_FDL = { Llamada: 1, WhatsApp: 1, Email: 1, Nota: 1, 'Cambio de etapa': 1 }; // acciones que cuentan como "gestión" del día
const EFECTIVO = /^(Responde llamada|Pidió que lo llamen|Respondió)/i; // resultados que cuentan como "contactado"
const TIPOS = ['Llamada', 'WhatsApp', 'Email'];
// campos que guarda cada lead
const FIELDS = ['fecha', 'nombre', 'correo', 'origen', 'formulario', 'canal', 'etapa', 'propietario', 'etiquetas',
  'telefono', 'telefono2', 'whatsapp', 'prioridad', 'ultimoContacto', 'proximo', 'historial'];
// campos que se pueden editar desde la interfaz
const EDITABLE = ['nombre', 'correo', 'origen', 'canal', 'etapa', 'propietario', 'telefono', 'telefono2',
  'whatsapp', 'prioridad', 'ultimoContacto', 'proximo', 'etiquetas'];
// encabezados de la hoja de Google (CSV) -> campo
export const CSV_HEADERS = {
  'Fecha de creación': 'fecha', 'Nombre': 'nombre', 'Correo electrónico': 'correo', 'Origen': 'origen',
  'Formulario': 'formulario', 'Canal': 'canal', 'Etapa': 'etapa', 'Propietario': 'propietario',
  'Etiquetas': 'etiquetas', 'Teléfono': 'telefono', 'Número de teléfono secundario': 'telefono2',
  'Número de WhatsApp': 'whatsapp', 'Prioridad': 'prioridad', 'Último contacto': 'ultimoContacto',
  'Próximo seguimiento': 'proximo', 'Historial': 'historial', 'CRM ID': 'id'
};

// ---------- fechas ----------
const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const stampDMY = (d) => pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
export function fechaFmt(d) {
  const h = d.getHours();
  return pad(d.getMonth() + 1) + '/' + pad(d.getDate()) + '/' + d.getFullYear() + ' ' + (h % 12 || 12) + ':' + pad(d.getMinutes()) + (h >= 12 ? 'pm' : 'am');
}
/** "12/09/2026 1:14am" (mm/dd/yyyy) -> "2026-12-09" */
export function fechaToKey(s) {
  const m = /(\d+)\/(\d+)\/(\d+)/.exec(String(s || ''));
  return m ? m[3] + '-' + pad(+m[1]) + '-' + pad(+m[2]) : '';
}
const addDays = (key, n) => { const p = key.split('-'); return dayKey(new Date(+p[0], +p[1] - 1, +p[2] + n)); };
const dmy = (key) => { const p = key.split('-'); return p[2] + '-' + p[1] + '-' + p[0]; };

export const normStage = (s) => { s = String(s || '').trim(); return (!s || s === 'Registrado') ? CONFIG.STAGES[0] : s; };
const str = (v) => (v === null || v === undefined) ? '' : String(v);

// ---------- CSV ----------
export function parseCsv(text) {
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const first = text.split(/\r?\n/, 1)[0] || '';
  const sep = (first.split(';').length > first.split(',').length) ? ';' : ',';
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
    proximo: l.proximo, ultimo: l.ultimoContacto, notas: str(l.historial).split('\n')[0]
  };
}

// ---------- API ----------
export function createApi({ fs, db, getEmail }) {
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
    o.intentos = Number(d.intentos) || 0;
    return o;
  }

  async function loadLeads() {
    const snap = await getDocs(leadsCol());
    cache.clear();
    snap.docs.forEach((d) => cache.set(d.id, toLead(d.id, d.data())));
  }
  async function ensureLeads() { if (!cache.size) await loadLeads(); }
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
      ops.slice(i, i + 450).forEach((o) => { if (o[0] === 'set') b.set(o[1], o[2]); else b.update(o[1], o[2]); });
      await b.commit();
    }
  }
  const logOp = (id, nombre, action, detail) => ['set', doc(logCol()), {
    ts: nextTs(), day: dayKey(new Date()), user: me(), id: String(id), lead: str(nombre), action, detail: str(detail)
  }];
  function changeOps(before, after, patch) {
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
      ops.push(logOp(after.id, after.nombre, action, detail));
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

  const api = {
    async getBootstrap() {
      await loadLeads();
      return {
        leads: Array.from(cache.values()),
        stages: CONFIG.STAGES, owners: CONFIG.OWNERS, priorities: CONFIG.PRIORITIES, presets: CONFIG.PRESETS,
        user: String(getEmail() || '')
      };
    },

    async updateLead(id, patch) {
      await ensureLeads();
      const before = getLead(id);
      const p = pick(patch);
      if (p.etapa && p.etapa !== CONFIG.STAGES[0] && !('ultimoContacto' in (patch || {}))) p.ultimoContacto = dayKey(new Date());
      const after = Object.assign({}, before, p);
      const ops = [];
      if (Object.keys(p).length) ops.push(['update', doc(db, 'leads', before.id), p]);
      changeOps(before, after, p).forEach((o) => ops.push(o));
      await commit(ops);
      cache.set(after.id, after);
      return after;
    },

    async bulkUpdate(ids, patch) {
      await ensureLeads();
      const p = pick(patch);
      let count = 0;
      for (let i = 0; i < ids.length; i += 150) {
        const ops = [], done = [];
        ids.slice(i, i + 150).forEach((id) => {
          const before = cache.get(String(id));
          if (!before) return;
          const after = Object.assign({}, before, p);
          if (Object.keys(p).length) ops.push(['update', doc(db, 'leads', before.id), p]);
          changeOps(before, after, p).forEach((o) => ops.push(o));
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
      const line = '[' + stampDMY(new Date()) + '] ' + user() + ': ' + tipo + ': ' + texto;
      const upd = Object.assign({}, p, { historial: prepend(before.historial, line), ultimoContacto: dayKey(new Date()) });
      const after = Object.assign({}, before, upd, { intentos: before.intentos + 1 });
      const ops = [['update', doc(db, 'leads', before.id), Object.assign({}, upd, { intentos: increment(1) })],
        logOp(before.id, before.nombre, tipo, texto)];
      changeOps(before, after, p).forEach((o) => ops.push(o));
      await commit(ops);
      cache.set(after.id, after);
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
          const upd = { historial: prepend(before.historial, line), ultimoContacto: today };
          ops.push(['update', doc(db, 'leads', before.id), Object.assign({}, upd, { intentos: increment(1) })]);
          ops.push(logOp(before.id, before.nombre, tipo, texto));
          done.push(Object.assign({}, before, upd, { intentos: before.intentos + 1 }));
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
      const lead = toLead(ref.id, {
        fecha: fechaFmt(new Date()), nombre: str(data.nombre).trim(), correo: str(data.correo).trim(),
        origen: str(data.origen) || 'Orgánica', canal: str(data.canal), etapa: CONFIG.STAGES[0],
        propietario: str(data.propietario) || 'Unassigned', telefono: str(data.telefono).trim(),
        whatsapp: str(data.whatsapp).trim(), prioridad: str(data.prioridad), intentos: 0
      });
      const body = Object.assign({}, lead); delete body.id;
      await commit([['set', ref, body], logOp(lead.id, lead.nombre, 'Lead creado', lead.canal || '')]);
      cache.set(lead.id, lead);
      return lead;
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
      const ops = [];
      let importados = 0, omitidos = 0, vacios = 0;
      const seen = new Set();
      rows.slice(1).forEach((r) => {
        const g = (k) => (k in colOf ? str(r[colOf[k]]).trim() : '');
        if (!g('nombre') && !g('correo') && !g('telefono') && !g('whatsapp')) { vacios++; return; }
        const id = g('id') || 'i' + hash([g('fecha'), g('nombre'), g('correo'), g('telefono'), g('whatsapp')].join('|'), 5381) +
          hash([g('nombre'), g('fecha'), g('whatsapp'), g('correo')].join('~'), 52711);
        if (cache.has(id) || seen.has(id)) { omitidos++; return; }
        seen.add(id);
        const d = {};
        FIELDS.forEach((k) => { d[k] = g(k); });
        d.etapa = normStage(d.etapa);
        d.intentos = (d.historial.match(/\] [^:\n]+: (Llamada|WhatsApp|Email): /g) || []).length;
        ops.push(['set', doc(db, 'leads', id), d]);
        importados++;
      });
      await commit(ops);
      return { importados, omitidos, vacios, total: rows.length - 1 };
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

    /** Todos los leads que ya están agendados (para la sincronización completa). */
    async sheetAgendadas() {
      await ensureLeads();
      return Array.from(cache.values()).filter((l) => AGENDADAS.indexOf(l.etapa) !== -1).map(sheetLead);
    },

    /**
     * Conteos diarios del mes para el "Reporte FDL <Mes>" (toda la actividad, de todos los usuarios), desde la bitácora:
     *  nuevos = leads gestionados por primera vez ese día · seg = gestionados ese día que ya se habían gestionado antes
     *  prop = pasaron a Por agendar / Por reagendar / Confirmación de cita · agend = pasaron a Confirmación de cita (y siguen agendados)
     * Devuelve { mes, dias: { 'yyyy-MM-dd': {nuevos, seg, prop, agend} } } solo con los días que tuvieron actividad.
     */
    async getFdl(mes) {
      mes = /^\d{4}-\d{2}$/.test(mes || '') ? mes : dayKey(new Date()).substring(0, 7);
      await ensureLeads();
      const logs = await logsBetween('0000-00-00', mes + '-31');
      const first = {};
      logs.forEach((x) => { if (TOUCH_FDL[x.action] && (!first[x.id] || x.day < first[x.id])) first[x.id] = x.day; });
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
      return { mes, dias };
    },

    async getReport(tipo, dateStr, opts) {
      return buildReport(tipo, dateStr, opts || {});
    }
  };

  async function logsBetween(from, to) {
    const snap = await getDocs(query(logCol(), where('day', '>=', from), where('day', '<=', to)));
    return snap.docs.map((d) => d.data()).sort((a, b) => a.ts - b.ts);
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

  // ---------- reportes de WhatsApp ----------
  const COUNT_LABELS = [['Nuevo', 'Nuevos'], ['Por agendar', 'Por Agendar'], ['Por reagendar', 'Por Reagendar'],
    ['En proceso de documentos', 'En Proceso de Documentos'], ['Confirmación de cita', 'Confirmación de cita']];
  const SEC_AGENDAR = ['Nuevo', 'Por agendar', 'Por reagendar'];
  const SEC_CITAS = ['Confirmación de cita'];
  const SEC_DOCS = ['En proceso de documentos'];
  const topLines = (arr, fmt, max) => {
    const out = arr.slice(0, max).map(fmt);
    if (arr.length > max) out.push('… y ' + (arr.length - max) + ' más');
    return out;
  };

  async function buildReport(tipo, dateStr, opts) {
    const day = dateStr || dayKey(new Date());
    const asesor = str(opts.asesor || CONFIG.AGENT_NAME).trim();
    const equipo = str(opts.equipo || CONFIG.TEAM_NAME).trim();
    await ensureLeads();
    const leads = Array.from(cache.values());
    const leadById = cache;
    const isOpen = (l) => l.etapa !== 'Ganado' && l.etapa !== 'Perdido';
    let out = [];

    if (tipo === 'inicio') {
      const stock = {};
      leads.forEach((l) => { stock[l.etapa] = (stock[l.etapa] || 0) + 1; });
      const dueToday = leads.filter((l) => isOpen(l) && l.proximo === day);
      const overdue = leads.filter((l) => isOpen(l) && l.proximo && l.proximo < day);
      const ayer = leads.filter((l) => fechaToKey(l.fecha) === addDays(day, -1)).length;
      const nombreDe = (l) => '* ' + (l.nombre || '(sin nombre)') + '. ' + l.etapa;
      out.push('☀️ Inicio de gestión | ' + asesor, '', 'Equipo *' + equipo + '*, comparto el plan de hoy ' + dmy(day), '',
        '📊 Leads de campañas por gestionar', '');
      COUNT_LABELS.forEach((x) => out.push('* ' + x[1] + ': ' + (stock[x[0]] || 0)));
      out.push('', '🆕 Ingresaron ayer: ' + ayer, '📅 Seguimientos programados para hoy: ' + dueToday.length,
        '⏰ Seguimientos vencidos: ' + overdue.length);
      if (dueToday.length) out = out.concat(['', 'Seguimientos de hoy:', ''], topLines(dueToday, nombreDe, 15));
      if (overdue.length) out = out.concat(['', 'Seguimientos vencidos:', ''],
        topLines(overdue, (l) => nombreDe(l) + ' (' + dmy(l.proximo) + ')', 10));
      return out.join('\n');
    }

    // ----- cierre -----
    const all = await logsBetween(day, day);
    const mine = opts.usuario === 'all' ? all : all.filter((x) => x.user === me());
    const TOUCH = { Llamada: 1, WhatsApp: 1, Email: 1, Nota: 1 };
    const startStage = {};
    all.forEach((x) => {
      if (x.action === 'Cambio de etapa' && !(x.id in startStage)) startStage[x.id] = normStage(x.detail.split(' → ')[0]);
    });
    const stageOf = (id) => startStage[id] || (leadById.get(id) ? leadById.get(id).etapa : CONFIG.STAGES[0]);

    const order = [], byLead = {};
    mine.forEach((x) => {
      if (!TOUCH[x.action]) return;
      if (!byLead[x.id]) {
        byLead[x.id] = { nombre: x.lead || (leadById.get(x.id) ? leadById.get(x.id).nombre : ''), parts: [] };
        order.push(x.id);
      }
      const txt = x.detail.replace(/[.\s]+$/, '');
      if (txt && byLead[x.id].parts.indexOf(txt) === -1) byLead[x.id].parts.push(txt);
    });
    let agend = 0;
    mine.forEach((x) => {
      if (x.action === 'Cambio de etapa' && /→ Confirmación de cita$/.test(x.detail)) {
        agend++;
        if (byLead[x.id] && byLead[x.id].parts.indexOf('Cita agendada') === -1) byLead[x.id].parts.push('Cita agendada');
      }
    });
    const counts = {};
    order.forEach((id) => { const s = stageOf(id); counts[s] = (counts[s] || 0) + 1; });
    const nAct = (a) => mine.filter((x) => x.action === a).length;

    out.push('🌙 Cierre de gestión | ' + asesor, '', 'Equipo *' + equipo + '*, comparto el resumen de hoy ' + dmy(day), '',
      '📊 Gestión de Leads de campañas', '');
    COUNT_LABELS.forEach((x) => out.push('* ' + x[1] + ': ' + (counts[x[0]] || 0)));
    out.push('', '📞 Llamadas realizadas: ' + nAct('Llamada'), '💬 WhatsApp enviados: ' + nAct('WhatsApp'),
      '📧 Emails enviados: ' + nAct('Email'), '📅 Agendamientos: ' + agend);

    if (opts.ext) {
      const intentos = nAct('Llamada') + nAct('WhatsApp') + nAct('Email');
      const cont = {};
      mine.forEach((x) => { if (TIPOS.indexOf(x.action) !== -1 && EFECTIVO.test(x.detail)) cont[x.id] = 1; });
      const nCont = Object.keys(cont).length;
      const now = new Date();
      const hora = now.getHours() + now.getMinutes() / 60;
      const span = CONFIG.REPORT_END_HOUR - CONFIG.REPORT_START_HOUR;
      const horas = day === dayKey(now) ? Math.min(Math.max(hora - CONFIG.REPORT_START_HOUR, 1), span) : span;
      const meta = Number(opts.metaIntentos) || 0;
      out.push('', '📈 Indicadores del día', '');
      out.push('* Intentos de contacto: ' + intentos + (meta ? ' (meta ' + meta + ', ' + Math.round(intentos / meta * 100) + '%)' : ''));
      out.push('* Leads gestionados: ' + order.length);
      out.push('* Contactados (respondieron): ' + nCont + (order.length ? ' (' + Math.round(nCont / order.length * 100) + '%)' : ''));
      out.push('* Promedio de intentos por lead: ' + (order.length ? (intentos / order.length).toFixed(1) : '0'));
      if (nCont) out.push('* Agendamientos sobre contactados: ' + agend + ' de ' + nCont + ' (' + Math.round(agend / nCont * 100) + '%)');
      out.push('* Ritmo: ' + (intentos / horas).toFixed(1) + ' intentos por hora');
    }
    out.push('');

    const section = (title, stages, fmt) => {
      const ids = order.filter((id) => stages.indexOf(stageOf(id)) !== -1);
      if (!ids.length) return;
      out.push(title, '');
      ids.forEach((id) => out.push('* ' + fmt(byLead[id])));
      out.push('');
    };
    const plain = (b) => b.nombre + (b.parts.length ? '. ' + b.parts.join('. ') : '');
    const paren = (b) => b.nombre + (b.parts.length ? ' (' + b.parts.join('. ') + ')' : '');
    section('Leads de seguimiento para agendar y reagendar:', SEC_AGENDAR, plain);
    section('Gestión de Leads con citas:', SEC_CITAS, plain);
    section('Gestión de Leads con reunión ejecutada y precualificados:', SEC_DOCS, paren);
    out.push('Total de contactos: ' + order.length);
    if (!order.length) out.push('', '_No hay gestiones registradas hoy en el CRM._');
    return out.join('\n');
  }

  return api;
}
