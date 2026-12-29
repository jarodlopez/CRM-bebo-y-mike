# CRM de leads (plantilla)

CRM para cualquier negocio que recibe leads y los trabaja por llamada, WhatsApp y email: cola del día, agenda de citas, ficha del lead, reactivación, resumen, reportes y vista compartida. Funciona en computadora y celular.

Es un sitio estático (HTML, CSS y JavaScript, sin compilar) con login de Firebase y datos en Firestore. No tiene servidor propio.

## Probarlo ya
Tal como viene, sin Firebase, abre en **modo demostración**: 38 leads inventados, sin login, y lo que cambies se guarda solo en ese navegador.

```
node test/serve.js      # http://127.0.0.1:3113
```

## Ponerlo a funcionar para un negocio
1. **`public/config.js`**: nombre del negocio, asesor, vendedores, canales, motivos de pérdida y formato del teléfono. Es el único archivo de código que hay que tocar.
2. **Logo**: reemplaza `public/logo.png` (cuadrado, fondo transparente) y los iconos `favicon.svg`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` y `apple-touch-icon.png`.
3. **`public/manifest.webmanifest`**: el nombre que sale al instalarlo en el celular.
4. **Firebase** (un proyecto nuevo por negocio):
   - Authentication → activa «Correo y contraseña» y crea los usuarios.
   - Firestore Database → Crear base de datos (modo producción).
   - `firestore.rules`: pon los correos del equipo, pega el archivo en Firestore → Reglas y publica.
   - Configuración del proyecto → Tus apps → Web: copia los datos de conexión en `firebase` dentro de `config.js`. Con eso se apaga la demostración y aparece el login.
5. **Vercel** (o cualquier hosting estático): importa el repositorio. `vercel.json` ya dice que se publica la carpeta `public`.
6. **Leads que ya tengas**: «Más» → «Importar CSV» o «Pegar datos». Reconoce los encabezados más comunes en español e inglés (Nombre, Full name, Teléfono, Phone, Correo, E-mail, Canal, Lead source, Producto, Etapa, Vendedor, Notas…), en cualquier orden. Volver a importar no duplica.
7. **Guía**: descarga `public/guia-ejemplo.json`, cámbialo por el guion, las objeciones y los mensajes del negocio y súbelo con «Cargar contenido». `[NOMBRE]`, `[INTERÉS]`, `[NEGOCIO]` y `[ASESOR]` se llenan solos.

Los colores están al principio de `public/tema.css` (`--brand` es el color de marca). Los PDF llevan los suyos en `PB_CSS`, dentro de `index.html`.

## Datos de cada lead
Nombre, teléfono, WhatsApp, segundo teléfono, correo, canal, producto o servicio de interés, etapa, propietario, prioridad, etiquetas, próximo seguimiento, próxima acción, fecha de cita, asistencia, tareas, notas e historial.

Etapas: Nuevo → Intentando contacto → Contactado → Por agendar → Cita agendada → En negociación → Ganado. Aparte: Por reagendar, Perdido (pide el motivo) y Reactivación. Están en `STAGES`, en `public/core.js`; la cola y los reportes dependen de esos nombres, así que cambiarlos pide revisar también ese archivo.

## Cómo trabaja
- **Cola del día**: a quién contactar hoy y por qué, en orden de prioridad. No repite a quien ya se contactó ayer ni a quien tiene una cita más adelante.
- **Secuencias y mensajes** («Más»): los pasos de seguimiento, los textos de WhatsApp y las reglas automáticas se editan en la app y valen para todo el equipo.
- **Reactivación**: un lead sin respuesta en 8 días sale del pipeline y queda en su propia lista.
- **Resumen**: gestiones, respuesta, citas y ventas contra el periodo anterior; costo por lead y por cita en cada canal si anotas el gasto.
- **Reportes**: inicio, cierre y semanal, listos para WhatsApp o en PDF.
- **Vista compartida** («Más»): un enlace de solo lectura, sin iniciar sesión. Muestra los resultados y también la lista de leads con **nombre, teléfono, etapa e historial**: compártelo solo con quien deba verla. «Cambiar enlace» apaga el anterior.
- **Respaldo**: «Más» → «Descargar respaldo» baja un CSV completo que se puede volver a importar. El Inicio lo recuerda.
- **Llamar con un toque**: solo en el celular, con un enlace `tel:`. El intento se guarda cuando eliges el resultado.

## Archivos
| Archivo | Qué hace |
|---|---|
| `public/config.js` | Lo que cambia por negocio |
| `public/core.js` | Datos, cola, métricas y textos de los reportes |
| `public/index.html` | Interfaz y vistas |
| `public/app.js` | Conexión con Firebase y login, o demostración |
| `public/demo.js` | Base de mentira de la demostración |
| `public/crm360.js` | Puntuación, siguiente mejor acción, alertas y embudo |
| `public/marco.js` | Menú, buscador, campana y cuenta |
| `public/graficas.js` | Gráficas en SVG |
| `public/llamar.js` | Llamada con un toque en el celular |
| `public/kb.js` | Guía |
| `public/vista.js`, `operacion.html`, `operacion.js` | Vista compartida |
| `public/tema.css` | Toda la visual |
| `extension/`, `public/puente.js` | Extensión de Chrome para WhatsApp Web (opcional) |

## Pruebas
Usan datos inventados y una base en memoria; no tocan ninguna base real. Las de pantalla necesitan Playwright.

```
node test/run.mjs         # lógica
node test/demo.mjs        # demostración, tal como viene la plantilla
node test/ui.mjs          # interfaz completa
node test/marco.mjs       # menú, buscador y gráficas
node test/llamar.mjs      # llamadas en el celular
node test/extension.mjs   # extensión de WhatsApp Web
```
