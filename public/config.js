/* ===================================================================
   DATOS DEL NEGOCIO: lo único que hay que cambiar para usar este CRM en otro negocio.
   Además de esto: tu logo (public/logo.png), el nombre de la app en manifest.webmanifest
   y los correos con acceso en firestore.rules. Los pasos están en el README.
   =================================================================== */
window.NEGOCIO = {
  nombre: 'Tu negocio',            // sale en el menú, el login, los mensajes y los reportes
  asesor: 'Tu nombre',             // quien firma los mensajes y los reportes (cada persona lo puede cambiar en Reporte)
  logo: 'logo.png',

  vendedores: ['Vendedor 1', 'Vendedor 2', 'Vendedor 3'],   // a quién se le asignan los leads

  // por dónde llegan los leads
  canales: ['Página web', 'Facebook', 'Instagram', 'WhatsApp', 'Llamada', 'Correo', 'Referido', 'Otro'],

  // por qué se pierde un negocio (se pide al pasar un lead a Perdido)
  motivosPerdida: ['Precio', 'No le interesa', 'Eligió a otro', 'No contesta', 'Solo estaba averiguando', 'Otro'],

  // código del país y cuántos dígitos tiene un número local.
  // Puerto Rico, Estados Unidos y República Dominicana: '1' y 10 · México: '52' y 10 · Nicaragua: '505' y 8 · España: '34' y 9
  telefono: { prefijo: '1', digitos: 10 },

  // Firebase → Configuración del proyecto → Tus apps → Configuración del SDK.
  // Mientras esté vacío, el CRM abre en modo demostración: sin login y con leads inventados que se guardan solo en ese navegador.
  firebase: {
    apiKey: '',
    authDomain: '',
    projectId: '',
    storageBucket: '',
    messagingSenderId: '',
    appId: ''
  }
};
