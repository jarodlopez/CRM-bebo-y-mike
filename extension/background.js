// Registra el puente en la dirección del CRM (la que se elige en Opciones) y reenvía los pedidos de WhatsApp a esa pestaña.
const ID = 'bm-puente';
let cadena = Promise.resolve();
function registrar() { cadena = cadena.then(registrarYa, registrarYa); return cadena; } // en serie: varios avisos a la vez no chocan
async function registrarYa() {
  const { crmUrl } = await chrome.storage.local.get('crmUrl');
  try { await chrome.scripting.unregisterContentScripts({ ids: [ID] }); } catch (e) {}
  if (!crmUrl) return;
  let o; try { o = new URL(crmUrl).origin; } catch (e) { return; }
  if (!(await chrome.permissions.contains({ origins: [o + '/*'] }))) return;
  try { await chrome.scripting.registerContentScripts([{ id: ID, matches: [o + '/*'], js: ['bridge.js'], runAt: 'document_idle', allFrames: false }]); } catch (e) {}
}
chrome.runtime.onInstalled.addListener(registrar);
chrome.runtime.onStartup.addListener(registrar);
chrome.storage.onChanged.addListener((c) => { if (c.crmUrl) registrar(); });
chrome.permissions.onAdded.addListener(registrar);

async function pestanaCrm() {
  const { crmUrl } = await chrome.storage.local.get('crmUrl');
  if (!crmUrl) return { error: 'Falta la dirección del CRM. Ábrela en Opciones de la extensión' };
  let o; try { o = new URL(crmUrl).origin; } catch (e) { return { error: 'La dirección del CRM no es válida' }; }
  const tabs = await chrome.tabs.query({ url: o + '/*' });
  if (!tabs.length) return { error: 'Abre el CRM en otra pestaña e inicia sesión', abrir: crmUrl };
  return { tab: tabs.sort((a, b) => (b.active ? 1 : 0) - (a.active ? 1 : 0))[0] };
}
chrome.runtime.onMessage.addListener((msg, _s, send) => {
  if (!msg || msg.para !== 'bg') return;
  (async () => {
    const p = await pestanaCrm();
    if (p.error) return send({ ok: false, error: p.error, abrir: p.abrir });
    try { send(await chrome.tabs.sendMessage(p.tab.id, { para: 'crm', pedido: msg.pedido })); }
    catch (e) { send({ ok: false, error: 'No pude hablar con el CRM. Recarga la pestaña del CRM e inténtalo otra vez' }); }
  })();
  return true;
});
