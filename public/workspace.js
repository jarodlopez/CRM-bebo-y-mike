// Espacio de trabajo de esta copia del CRM. Es el ÚNICO archivo que hay que editar para montar otra copia:
//  - id: carpeta de datos dentro del mismo Firebase (orgs/<id>/leads, orgs/<id>/log...). Cada id queda aislado de los demás.
//  - nombre / cliente / equipo / asesor: textos que salen en la pantalla, los mensajes y los reportes.
//  - sheetUrl: URL de la aplicación web de Apps Script de la hoja de Google. Vacío = sin hoja (el botón «Hoja» la pide cuando la tengas).
//  - demo: muestra el botón para cargar y quitar datos de ejemplo.
window.WS = {
  id: 'demo',
  nombre: 'CRM Demo',
  cliente: 'Cliente Demo',
  equipo: 'Equipo Demo',
  asesor: '',
  propietarios: ['Asesor 1', 'Asesor 2'],
  sheetUrl: '',
  demo: true
};
