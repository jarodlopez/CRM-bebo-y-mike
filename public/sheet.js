// Envío de actualizaciones del CRM a la hoja de Invicta (Apps Script apps-script/Code.gs).
// Cada cambio marca leads como "pendientes"; unos segundos después se mandan juntos (syncLeads) y se actualiza el Reporte FDL.
// Lo pendiente se guarda en el navegador: si falla el envío o cierras la pestaña, se reintenta al volver.

export function createSheetSync({ getUrl, getToken, api, storage, onStatus, fetchFn, delay = 4000, chunk = 100 }) {
  const KEY = 'sheetDirty';
  const doFetch = fetchFn || ((...a) => fetch(...a));
  const read = () => { try { return JSON.parse(storage.getItem(KEY) || '[]'); } catch (e) { return []; } };
  const write = () => { try { storage.setItem(KEY, JSON.stringify(Array.from(dirty))); } catch (e) { /* sin almacenamiento */ } };
  const status = (state, text) => { if (onStatus) onStatus(state, text || '', dirty.size); };
  const DKEY = 'sheetDel';
  const readDel = () => { try { return JSON.parse(storage.getItem(DKEY) || '[]'); } catch (e) { return []; } };
  const del = new Set(readDel());
  const writeDel = () => { try { storage.setItem(DKEY, JSON.stringify(Array.from(del))); } catch (e) { /* sin almacenamiento */ } };
  const dirty = new Set(read());
  let timer = null, running = false, again = false;

  async function call(url, action, body) {
    const token = await getToken();
    // text/plain evita el preflight de CORS que Apps Script no soporta
    const res = await doFetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({ token, action }, body)) });
    const j = await res.json();
    if (!j.ok) throw new Error(j.error || 'Error en la hoja');
    return j.result;
  }

  /** full = true: además de lo pendiente manda todos los leads (sincronización completa). */
  async function flush(full) {
    clearTimeout(timer); timer = null;
    const url = getUrl();
    if (!url) { status('off'); return null; }
    if (running) { again = true; return null; }
    running = true; status('sync');
    const sent = Array.from(dirty);
    const out = { nuevos: 0, actualizados: 0, omitidos: 0, dias: 0 };
    try {
      if (del.size) { // leads eliminados en el CRM: se vacía su fila en la hoja
        const borrar = Array.from(del);
        try { await call(url, 'borrarLeads', { ids: borrar }); borrar.forEach((id) => del.delete(id)); writeDel(); }
        catch (e) { /* script de la hoja sin actualizar: queda pendiente y no frena el resto */ }
      }
      const byId = {};
      (await api.sheetLeads(sent)).forEach((l) => { byId[l.id] = l; });
      if (full) (await api.sheetTodos()).forEach((l) => { byId[l.id] = l; });
      const leads = Object.keys(byId).map((k) => byId[k]);
      for (let i = 0; i < leads.length; i += chunk) {
        const r = await call(url, 'syncLeads', { leads: leads.slice(i, i + chunk) });
        out.nuevos += r.nuevos; out.actualizados += r.actualizados; out.omitidos += r.omitidos;
      }
      if (sent.length || full) {
        const f = await api.getFdl();
        const r = await call(url, 'publicarFdl', f);
        out.dias = r.diasEscritos;
      }
      sent.forEach((id) => dirty.delete(id)); write(); // los que se marcaron durante el envío siguen pendientes
      status('ok', new Date().toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' }));
      return out;
    } catch (e) {
      status('error', (e && e.message) || String(e));
      throw e;
    } finally {
      running = false;
      if (again) { again = false; schedule(); }
    }
  }
  /** Trae lo que haya en las tablas de la hoja (p. ej. filas que agregó el dealer) y lo incorpora al CRM. */
  async function traer() {
    const url = getUrl();
    if (!url) throw new Error('Falta conectar la hoja');
    status('sync');
    try {
      const r = await call(url, 'pullLeads', {});
      const x = await api.importDesdeHoja(r.filas);
      if (x.ids.length) { x.ids.forEach((id) => dirty.add(id)); write(); schedule(); } // se mandan a la hoja para que queden con su CRM ID
      status(dirty.size ? 'pending' : 'ok', new Date().toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' }));
      return x;
    } catch (e) { status('error', (e && e.message) || String(e)); throw e; }
  }
  /** Llena el Reporte FDL del mes en la hoja (solo los días con actividad). */
  async function publicar(mes) {
    const url = getUrl();
    if (!url) throw new Error('Falta conectar la hoja');
    const f = await api.getFdl(mes);
    return call(url, 'publicarFdl', f);
  }
  /** Mueve en la hoja los leads de meses anteriores de «Agendamientos <Mes>» a «Reactivación Leads <Mes>». dryRun = solo contar. */
  async function moverReactivacion(dryRun) {
    const url = getUrl();
    if (!url) throw new Error('Falta conectar la hoja');
    return call(url, 'moverReactivacion', { dryRun: !!dryRun });
  }
  /** Cualquier otra acción del script (enlace del dealer, respaldo, leads de Meta). */
  async function accion(action, body) {
    const url = getUrl();
    if (!url) throw new Error('Falta conectar la hoja');
    return call(url, action, body);
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => { flush(false).catch(() => {}); }, delay);
  }
  return {
    borrar(ids) {
      (ids || []).forEach((id) => { if (id) { del.add(String(id)); dirty.delete(String(id)); } });
      write(); writeDel();
      if (getUrl()) schedule();
    },
    mark(ids) {
      (ids || []).forEach((id) => { if (id) dirty.add(String(id)); });
      write(); status(getUrl() ? 'pending' : 'off');
      if (getUrl()) schedule();
    },
    flush, traer, publicar, moverReactivacion, accion,
    pending: () => dirty.size + del.size,
    start() { if (dirty.size && getUrl()) schedule(); else status(getUrl() ? 'ok' : 'off'); }
  };
}
