const $ = (i) => document.getElementById(i);
chrome.storage.local.get(['crmUrl', 'etiquetas', 'ligero']).then((c) => {
  $('ligero').checked = !!c.ligero;
  $('url').value = c.crmUrl || '';
  $('tags').value = (c.etiquetas && c.etiquetas.length ? c.etiquetas : BMLib.ETIQUETAS).join('\n');
});
$('g').onclick = async () => {
  const msg = $('ok'); msg.style.color = '#1e7d4f'; msg.textContent = '';
  let url = $('url').value.trim(), o = '';
  if (url) {
    if (!/^https?:\/\//.test(url)) url = 'https://' + url;
    try { o = new URL(url).origin; } catch (e) { msg.style.color = '#a6192e'; msg.textContent = 'Esa dirección no es válida'; return; }
    const ok = await chrome.permissions.request({ origins: [o + '/*'] });
    if (!ok) { msg.style.color = '#a6192e'; msg.textContent = 'Hace falta el permiso para leer la pestaña del CRM'; return; }
  }
  const etiquetas = $('tags').value.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 12);
  await chrome.storage.local.set({ crmUrl: o ? url : '', etiquetas, ligero: $('ligero').checked });
  msg.textContent = 'Guardado. Recarga WhatsApp Web y la pestaña del CRM.';
};
