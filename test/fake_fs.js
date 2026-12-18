// Firestore en memoria con la misma interfaz mínima que usa core.js (sirve en Node y en el navegador de pruebas)
export const store = { data: {}, reads: 0, commits: 0 };
let n = 0;
const col = (name) => (store.data[name] = store.data[name] || {});
export function collection(db, ...segs) { return { kind: 'col', name: segs.join('/') }; }
export function doc(a, ...segs) {
  if (a.kind === 'col' && !segs.length) return { kind: 'doc', col: a.name, id: 'auto' + (++n) };
  return { kind: 'doc', col: segs.slice(0, -1).join('/'), id: segs[segs.length - 1] };
}
export const increment = (v) => ({ __inc: v });
export function where(f, op, v) { return { f, op, v }; }
export function query(c, ...cons) { return { kind: 'q', col: c.name, cons }; }
export async function getDocs(q) {
  store.reads++;
  const name = q.name || q.col, cons = q.cons || [];
  return { docs: Object.entries(col(name)).filter(([, d]) => cons.every((c) =>
    c.op === '>=' ? d[c.f] >= c.v : c.op === '<=' ? d[c.f] <= c.v : d[c.f] === c.v))
    .map(([id, d]) => ({ id, data: () => JSON.parse(JSON.stringify(d)) })) };
}
const apply = (cur, upd) => { const o = Object.assign({}, cur); for (const k in upd) { const v = upd[k];
  o[k] = v && v.__inc !== undefined ? (Number(cur[k]) || 0) + v.__inc : v; } return o; };
export function writeBatch() {
  const ops = [];
  return {
    set: (r, d) => ops.push(() => { col(r.col)[r.id] = apply({}, d); }),
    delete: (r) => ops.push(() => { delete col(r.col)[r.id]; }),
    update: (r, d) => ops.push(() => { if (!col(r.col)[r.id]) throw new Error('no existe'); col(r.col)[r.id] = apply(col(r.col)[r.id], d); }),
    commit: async () => { if (ops.length > 500) throw new Error('lote > 500'); store.commits++; ops.forEach((f) => f()); }
  };
}
