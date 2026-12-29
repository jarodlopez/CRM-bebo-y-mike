// Negocio inventado para las pruebas. En Node se importa ANTES que core.js; en el navegador reemplaza a config.js (con Firebase de mentira para entrar por el login).
globalThis.NEGOCIO = {
  nombre: 'Negocio Prueba', asesor: 'Alex', logo: 'logo.png',
  vendedores: ['Vera', 'Mateo', 'Nora Ruiz'],
  canales: ['Página web', 'Facebook', 'Instagram', 'WhatsApp', 'Llamada', 'Correo', 'Referido', 'Otro'],
  motivosPerdida: ['Precio', 'No le interesa', 'Eligió a otro', 'No contesta', 'Solo estaba averiguando', 'Otro'],
  telefono: { prefijo: '1', digitos: 10 },
  firebase: { apiKey: 'x', authDomain: 'x', projectId: 'prueba', storageBucket: 'x', messagingSenderId: 'x', appId: 'x' }
};
