// Trae una foto de catálogo del inventario: ese sitio no deja que el navegador la copie directo. Las fotos del dealer sí lo permiten y no pasan por aquí.
// Solo acepta las de catálogo que usa el website del dealer. Función de Vercel: /api/foto?u=<dirección de la foto>
import { tipoFoto } from './inventario.mjs';

const MAX = 4 * 1024 * 1024; // Vercel no deja responder más de 4.5 MB
export default async function handler(req, res) {
  const falla = (c, t) => { res.statusCode = c; res.setHeader('Vercel-CDN-Cache-Control', 'no-store'); res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end(t); };
  const u = new URL(req.url || '/', 'http://x').searchParams.get('u') || '';
  if (tipoFoto(u) !== 'cat') return falla(400, 'Foto no permitida');
  try {
    const r = await fetch(u.replace(/^http:/, 'https:'), { redirect: 'error', signal: AbortSignal.timeout(9000) }), t = String(r.headers.get('content-type') || '').split(';')[0].toLowerCase();
    if (!r.ok || !/^image\/(jpeg|jpg|png|webp)$/.test(t)) return falla(502, 'La foto no está disponible');
    const b = Buffer.from(await r.arrayBuffer());
    if (b.length > MAX) return falla(502, 'La foto es demasiado grande');
    res.statusCode = 200;
    res.setHeader('Content-Type', t); res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=2592000'); // las fotos no cambian de dirección: se guardan 30 días
    res.end(b);
  } catch (e) { falla(502, 'No se pudo traer la foto'); }
}
