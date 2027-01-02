// Lee el inventario público de www.beboymike.com y lo devuelve limpio al CRM. Función de Vercel: se publica sola con cada push.
// La página /inventario trae todas las unidades en un solo bloque de datos (InstantSearchInitialResults), así que basta una lectura.
// Solo se devuelve lo que un cliente ve en la página: nada de vendedores ni de campos internos del dealer.
const FUENTE = 'https://www.beboymike.com/inventario';
const FICHA = 'https://www.beboymike.com/vehicles/';
const MARCA = 'InstantSearchInitialResults';

const txt = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/[^0-9.]/g, '')); return Number.isFinite(n) ? n : 0; };
// «ECLIPSE CROSS» → «Eclipse Cross»; «CR-V», «CX-5» y «HR-V» se quedan igual
const bonito = (s) => txt(s).replace(/[A-ZÁÉÍÓÚÑ]{4,}/g, (w) => w[0] + w.slice(1).toLowerCase());
const COLOR = { red: 'Rojo', white: 'Blanco', black: 'Negro', gray: 'Gris', grey: 'Gris', silver: 'Plateado', blue: 'Azul', green: 'Verde',
  yellow: 'Amarillo', orange: 'Anaranjado', brown: 'Marrón', tan: 'Crema', beige: 'Crema', purple: 'Violeta', gold: 'Dorado', maroon: 'Vino' };


// ---------- especificaciones para el mensaje del cliente: en español y solo lo que el website dice ----------
const FOTO = /^https:\/\/assets\.dealerappcenter\.com\/[\w\-/.]+\.(jpe?g|png|webp)$/i, CATALOGO = /^http:\/\/media\.chromedata\.com\/[\w\-/.]+\.(jpe?g|png)$/i;
/** ¿Se puede pedir esta foto? 'real' = del vehículo · 'cat' = de catálogo, igual para todos los de ese modelo · '' = de otro sitio. */
export const tipoFoto = (u) => (/\.\./.test(u) ? '' : FOTO.test(u) ? 'real' : CATALOGO.test(u) ? 'cat' : '');
function motor(a) {
  const e = txt(a.engine).replace(/^Engine:\s*/i, '').replace(/\s*-inc:.*$/i, '').replace(/\s*w\/ESS\b/i, '') || txt(a.engine_type).replace(/\bV(\d+) Cylinder\b/i, 'V$1').replace(/\s*Engine$/i, '');
  return e.replace(/(\d)[- ]?Cyl(?:inder|\.)?(?![a-z])/gi, '$1 cilindros').replace(/(\d+)-Valve/gi, '$1 válvulas').replace(/\bw\/\s*/gi, 'con ').replace(/\bTurbocharge[dr]\b/gi, 'Turbo').replace(/^(\d)L\b/, '$1.0L').trim();
}
function combustible(a) {
  const f = txt(a.fuel_type).toLowerCase();
  if (/plug/.test(f)) return 'Híbrido enchufable (plug-in)';
  // el website pone «Hybrid» o «Mild Electric» al mismo Outlander 1.5L: es gasolina con asistencia eléctrica, no un híbrido completo
  if (/mild/.test(f) || (/hybrid/.test(f) && /^outlander$/i.test(txt(a.model)) && /1\.5L/i.test(txt(a.engine)))) return 'Gasolina con asistencia eléctrica (mild hybrid)';
  return /hybrid/.test(f) ? 'Híbrido' : /gasoline/.test(f) ? 'Gasolina' : /diesel/.test(f) ? 'Diésel' : /electric/.test(f) ? 'Eléctrico' : '';
}
function traccion(a) {
  const t = txt(a.trim).toUpperCase(), d = txt(a.drivetrain).toUpperCase(), s = /\b(S-AWC|AWC|AWD|4WD|4X4|FWD|RWD|2WD)\b/.exec(t), k = s ? s[1] : '';
  if (/AWC|AWD|4WD|4X4/.test(k || d)) return 'En las 4 ruedas (' + (k || d).replace('4X4', '4x4') + ')';
  return (k === 'FWD' || d === 'FWD') ? 'Delantera (FWD)' : (k === 'RWD' || d === 'RWD') ? 'Trasera (RWD)' : k === '2WD' ? 'En 2 ruedas (2WD)' : '';
}
function specs(h, a) {
  const desc = txt(h.description), tr = txt(a.transmission), cvt = /\b(CVT|IVT)\b/.exec(txt(a.trim)), cu = txt(a.body).toLowerCase(), fo = [], o = {};
  (h.files || []).forEach((x) => { const u = txt(x && x.url); if (tipoFoto(u) && fo.indexOf(u) < 0 && fo.length < 12) fo.push(u); });
  const pon = (k, v) => { if (v) o[k] = v; };
  pon('mo', motor(a)); pon('co', combustible(a)); pon('tc', traccion(a));
  pon('tr', /auto/i.test(tr) || cvt || /transmisión automática/i.test(desc) ? 'Automática' + (cvt ? ' (' + cvt[1] + ')' : '') : /manual/i.test(tr) ? 'Manual' : '');
  pon('ca', /sedan/.test(cu) ? 'Sedán' : /pickup|truck/.test(cu) ? 'Pickup' : /suv|wagon|utility/.test(cu) ? 'SUV' : '');
  pon('pu', num((/^\d+/.exec(txt(a.door_count)) || [])[0])); pon('mc', num(a.city_miles_per_gallon)); pon('mh', num(a.highway_miles_per_gallon));
  if (fo.length) o.f = fo;
  return o;
}

/** Saca el objeto JSON que sigue a la marca, contando llaves (el bloque es enorme y trae texto con llaves y comillas). */
export function bloque(html) {
  const i = html.indexOf(MARCA), s = i < 0 ? -1 : html.indexOf('{', i);
  if (s < 0) return null;
  for (let j = s, d = 0, q = false; j < html.length; j++) {
    const c = html[j];
    if (q) { if (c === '\\') j++; else if (c === '"') q = false; } else if (c === '"') q = true; else if (c === '{') d++;
    else if (c === '}' && --d === 0) { try { return JSON.parse(html.slice(s, j + 1)); } catch (e) { return null; } }
  }
  return null;
}

/** HTML de la página → { total, unidades }. Lanza un error claro si la página cambió de formato. */
export function leer(html) {
  const o = bloque(String(html || ''));
  const r = o && Object.values(o).map((x) => x && x.results && x.results[0]).find((x) => x && Array.isArray(x.hits));
  if (!r) throw new Error('el website cambió de formato');
  const vistos = new Set(), unidades = [];
  r.hits.forEach((h) => {
    const v = (h.variants || [])[0] || {}, a = Object.assign({}, v.attributes, h.attributes), vin = txt(v.sku || h.slug).toUpperCase();
    if (h.is_published === false || String(a.sold) === '1' || !txt(a.model) || !vin || vistos.has(vin)) return;
    vistos.add(vin);
    const nuevo = txt(a.new).toLowerCase() === 'new';
    // el color solo viene en la descripción: «2023 KIA Rio LX IVT, Red, Unidad en…»
    const c = /,\s*([A-Za-z]+)\s*,\s*Unidad/i.exec(txt(h.description).replace(/<[^>]*>/g, '')), color = c ? c[1] : txt(a.exterior_color);
    const mk = txt(a.make);
    unidades.push({ v: vin, mk: /^kia$/i.test(mk) ? 'Kia' : bonito(mk), m: bonito(a.model), t: txt(a.trim).replace(/\s*\*[^*]*\*\s*$/, '').replace(/\s*\(Natl\)|\s*w\/o BSI/gi, ''), y: num(a.year) || null, n: nuevo,
      p: num(h.price) || num(((v.channels || [])[0] || {}).price) || 0, mi: nuevo || !txt(a.milleage) ? null : num(a.milleage), c: COLOR[color.toLowerCase().split(' ').pop()] || color,
      u: FICHA + encodeURIComponent(txt(h.slug) || vin) + '?company=' + num(h.companies_id || (h.company || {}).id), ...specs(h, a) });
  });
  if (!unidades.length) throw new Error('el website no trajo unidades');
  return { total: r.nbHits || r.hits.length, parcial: (r.nbHits || 0) > r.hits.length, unidades };
}

/** Segundos que faltan para las 4:00 am de Puerto Rico (08:00 UTC todo el año): hasta ahí vale la lectura del día. */
export function hastaCorte(ahora = Date.now()) {
  const c = new Date(ahora); c.setUTCHours(8, 0, 0, 0);
  if (c.getTime() <= ahora) c.setUTCDate(c.getUTCDate() + 1);
  return Math.max(60, Math.ceil((c.getTime() - ahora) / 1000));
}

let ultima = null; // la misma instancia no vuelve a molestar al website en menos de 2 minutos
export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    if (!ultima || Date.now() - ultima.t > 120000) {
      const r = await fetch(FUENTE, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; lector-inventario/1.0)', 'Accept-Language': 'es' }, signal: AbortSignal.timeout(9000) });
      if (!r.ok) throw new Error('el website respondió ' + r.status);
      ultima = { t: Date.now(), d: leer(await r.text()) };
    }
    // Una lectura al día: Vercel guarda la respuesta hasta las 4:00 am. Si el website falla después, sigue sirviendo la anterior.
    // Sin stale-while-revalidate a propósito: el primero de la mañana recibiría la lista de ayer.
    res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=' + hastaCorte() + ', stale-if-error=172800');
    res.statusCode = 200;
    res.end(JSON.stringify({ ok: true, leido: new Date(ultima.t).toISOString(), ...ultima.d }));
  } catch (e) {
    res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
    res.statusCode = 502;
    res.end(JSON.stringify({ ok: false, error: e && e.name === 'TimeoutError' ? 'el website tardó demasiado' : (e && e.message) || String(e) }));
  }
}
