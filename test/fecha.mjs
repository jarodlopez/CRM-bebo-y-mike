// Las pruebas traen leads con fechas de diciembre de 2026: el reloj arranca siempre el 30 de ese mes a las 3 pm, y corre normal desde ahí.
export function fijaFecha(ini) {
  const R = Date, d = ini - R.now();
  globalThis.Date = class extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + d); } static now() { return R.now() + d; } };
}
export const INICIO = new Date(2026, 11, 30, 15).getTime();
fijaFecha(INICIO);
/** La misma fecha en el navegador de la prueba. */
export async function fijaEnPagina(pg) { await pg.addInitScript('(' + fijaFecha + ')(' + Date.now() + ')'); return pg; }
