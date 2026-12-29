# CRM Leads · Bebo y Mike

Sitio estático en Vercel + login con Firebase (correo y contraseña) + datos en Firestore.
No hay servidor propio ni cuenta de servicio: solo dos funciones de Vercel, una que lee el inventario público del dealer y otra para el asistente de la ficha.

- `public/index.html` interfaz (Resumen, Pipeline, Leads, Cola del día, Reporte, Reporte Invicta)
- `public/tema.css` toda la visual: colores, tarjetas, barra lateral, celular. Los reportes en PDF llevan su propio estilo dentro de `index.html` y no dependen de este archivo
- `public/marco.js` título de cada vista, buscador, campana de alertas, menú de la cuenta y tarjeta «Cola de hoy» (todo sale de lo que ya está en memoria)
- `public/graficas.js` gráficas en SVG, sin librerías: curva, barras, dona, línea pequeña y etiqueta de cambio
- `public/core.js` lógica: datos, métricas, cola y reportes de WhatsApp
- `public/app.js` conexión con Firebase y login
- `firestore.rules` reglas: solo los correos de la lista pueden leer y escribir
- `public/sheet.js` envío de actualizaciones a la hoja de Invicta (cola, reintentos, estado)
- `apps-script/Code.gs` script que vive en la hoja de Invicta y recibe lo que manda el CRM
- `api/inventario.mjs` función de Vercel (se publica sola): lee https://www.beboymike.com/inventario y devuelve las unidades. Una lectura al día: se guarda hasta las 4:00 am de Puerto Rico
- `api/asistente.mjs` función de Vercel: comprueba la sesión, quita los datos personales y consulta a Gemini. `public/asistente.js` es la sección «Asistente» de la ficha
- `public/inventario.js` copia del inventario en el navegador (hasta las 4:00 am), Guía → Inventario y lista de «Vehículo de interés»
- `public/llamar.js` llamada con un toque, solo en el celular (enlace `tel:` que abre la app de Phone.com; sin API ni tokens): normaliza el número, pregunta el resultado al volver y pasa al siguiente lead
- `test/` pruebas (`node test/run.mjs`, `node test/marco.mjs`, `node test/llamar.mjs`, `node test/sheet.mjs`, `node test/inventario.mjs [--real]`, `node test/asistente.mjs [--real]`, `node test/ui.mjs`)

## Puesta en marcha (una sola vez)
1. Firebase → Build → **Firestore Database** → Crear base de datos (modo producción, región cercana).
2. Firestore → **Reglas** → pega el contenido de `firestore.rules` → Publicar.
3. Firebase → Authentication → Usuarios → agrega tu correo y contraseña.
4. Vercel despliega solo con cada push a `main`.
5. En la app: **Importar CSV** con el archivo descargado de tu hoja (Archivo → Descargar → CSV). Reimportar no duplica.

## Dar acceso a otra persona
Crea su usuario en Authentication y agrega su correo en la lista de `firestore.rules`; publica las reglas.

## Conectar el CRM con la hoja de Invicta (una sola vez)
El CRM manda a la hoja **todos los leads** (marca "SI ✅" en Agendamiento a los agendados) y los conteos del **Reporte FDL**.
1. Abre el archivo "Reporte Bebo & Mike - Invicta" → Extensiones → Apps Script → pega `apps-script/Code.gs` (revisa `ALLOWED_EMAILS`).
2. Implementar → Nueva implementación → Aplicación web → Ejecutar como **Yo**, acceso **Cualquier persona** → copia la URL que termina en `/exec`.
3. En el CRM pulsa **Hoja: conectar** y pega la URL (se guarda en ese navegador; o ponla en `public/hoja-url.js`, que también la usa la página del dealer).
4. Desde ahí cada cambio se envía solo a los pocos segundos. El botón **Hoja** hace una sincronización completa y muestra el estado.

Cómo escribe: cada lead va a la primera fila en blanco de "Agendamientos <Mes>" (según la columna Prospecto) con las 8 columnas de Invicta;
si ya existe (por CRM ID, o por nombre en una fila sin ID) actualiza esa fila. **Asistencia y Cierre - Pago solo se escriben si el CRM trae un valor o si el dealer los marca desde su enlace.**
Dos clientes con el mismo nombre y distinto teléfono o correo van en filas distintas.
El FDL solo escribe los días con actividad. Un lead eliminado deja de contar en todos los reportes. Si cambias el script, vuelve a Implementar → Administrar implementaciones → editar → nueva versión.

## Conectar el asistente (una sola vez)
1. En Google AI Studio crea una llave de API en un **proyecto nuevo y sin facturación**. No uses el proyecto `crmbeboymike`: la clave web de Firebase es pública, y si Gemini se activa en ese proyecto cualquiera podría gastar el cupo con ella.
2. Vercel → el proyecto → Settings → Environment Variables → `GEMINI_API_KEY`. La llave nunca va en este repositorio.
3. Vuelve a publicar (Deployments → Redeploy). Mientras falte la llave, el asistente lo dice y el resto del CRM funciona igual.

Los correos que pueden usarlo están en `CORREOS` (`api/asistente.mjs`) y son los mismos de `firestore.rules`. `GEMINI_MODEL` (opcional) cambia los modelos, separados por coma.

**Privacidad:** con el plan gratis Google puede usar lo que recibe para mejorar sus productos, y pide no enviarle datos personales. Antes de enviar se quitan el nombre del cliente, los teléfonos, los correos, los enlaces y los números largos; el crédito y las notas de la hoja tampoco salen. Lo que no se puede reconocer solo es lo que esté escrito en las notas, como el nombre de un familiar o una dirección. «Ver lo que se envió» enseña el texto exacto.

## Funciones del flujo de gestión
- **Intentos de contacto:** en cada lead, «WhatsApp» y «Correo» abren el chat o el correo con el mensaje listo y preguntan cómo salió; «Llamé» anota una llamada. No se guarda nada hasta elegir el resultado (Contestó, Buzón de voz, Pidió agendar…). Meta: 3 por lead al día (2 llamadas + 1 WhatsApp).
- **Cola del día:** por contactar, contactados hoy a los que les falta un paso, con éxito, listos por hoy y sin tarea. Sugiere el siguiente paso.
  - No salen los leads con una cita más adelante (solo el recordatorio del día antes y la confirmación del mismo día) ni los contactados ayer (regla «No repetir a quien contacté ayer», en Secuencias). Un seguimiento o una tarea puestos para hoy sí salen.
  - «Completar» guarda `colaHecha` en el lead: sale de la cola de hoy en todos los dispositivos y no cuenta como intento en los reportes. Registrar un contacto cierra las tareas de ese canal que ya tocaban.
  - **Tope de llamadas:** con 3 llamadas seguidas sin respuesta la cola sigue por WhatsApp. Si responde, la cuenta vuelve a cero.
  - **WhatsApp primero (prueba):** a los leads nuevos del mes se les escribe antes de llamarlos, y se llama el mismo día solo si no responden. El resultado se compara en Resumen → «Cómo contactar mejor».
  - **Mejor hora:** si una llamada no tuvo respuesta, la cola sugiere otra franja del día; cuando hay suficientes llamadas, la que mejor contesta.
  - Las dos primeras se apagan en Secuencias y mensajes → Reglas automáticas.
- **Avisos de Inicio:** una sola franja, lo urgente primero; al tocar uno se abre su lista debajo.
- **Leads:** la búsqueda siempre está a la vista y los demás filtros detrás de «Filtros (n)». «Guardar vista» aparece cuando hay un filtro puesto.
- **Resumen:** arriba lo esencial (indicadores, gestiones por día, resultado y velocidad). Campañas, Cómo contactar mejor, Detalle, Metas y Embudo van plegados con su dato principal; en cada dispositivo se recuerda lo que dejas abierto.
- **Asistente** (ficha): pega lo que contestó el cliente y prepara un resumen, el siguiente paso, la respuesta de WhatsApp (con el inventario real) y los datos que dio. No envía nada, no cuenta como gestión y solo guarda los datos que dejes marcados al pulsar «Guardar en el lead». Si la respuesta trae una cifra que no está en el lead ni en el inventario, avisa.
- **Se agendó / No agendó:** un clic en el lead. Completa vehículo de interés y fecha de la cita para que salgan en el cierre.
- **Pegar formulario** (nuevo lead): pega el formulario de Meta y detecta nombre, teléfono, correo, vehículo y notas.
- **Reporte:** cierre de gestión (agendamientos del día, seguimientos pendientes, resultados) e inicio de gestión.
- **Reporte Invicta:** tabla FDL del mes + agendados; «Publicar» la escribe en la hoja.
- **Enlace para el dealer (Agenda):** página para el celular (`public/citas.html`) donde el dealer ve las citas de los últimos 14 días y los próximos 7 y marca «Asistió», «Compró» o «No asistió», sin iniciar sesión y sin abrir la hoja. No muestra teléfonos ni correos.
  - Lo marcado se escribe en Asistencia y Cierre - Pago, y llega solo al CRM (al abrirlo y cada 5 minutos). «No asistió» pasa el lead a Por reagendar con su tarea; «Compró» avisa para pasarlo a Ganado. No cuenta como gestión tuya.
  - Si después de marcar se reagenda la cita, la nueva vuelve a salir sin marcar. «Cambiar enlace» crea otro y el anterior deja de funcionar.
  - La clave y las marcas se guardan en las propiedades del Apps Script (hace falta la versión `v5` o superior).
- **Respaldo automático:** la primera vez que se abre el CRM en el día, guarda una copia de todos los leads en «Respaldo CRM Bebo y Mike», un archivo privado de Google en el Drive de la cuenta que implementó el Apps Script. Una pestaña por día, se conservan las últimas 20. No consume lecturas ni toca el archivo de Invicta. Se abre desde «Más» → «Ver respaldo automático».
  - Para recuperar leads borrados: en la pestaña de ese día, Archivo → Descargar → CSV, y luego «Importar CSV» en el CRM. Vuelven solo los que falten, completos (tareas, contadores e historial); los que ya están no cambian. La bitácora que alimenta los reportes no va en el respaldo: sigue en Firestore.
- **Leads de Meta automáticos** (`public/meta.js`; se conecta en «Más» → «Leads de Meta»): Meta anota cada lead de los formularios en una hoja de Google aparte y el CRM los recoge solo al abrirlo y cada 3 minutos mientras está abierto. Entran como Nuevo, con la fecha del formulario, y las respuestas quedan en el historial.
  - Para conectarlo: en Meta Business Suite, Formularios instantáneos → Configuración de CRM → Google Sheets, con una hoja nueva (no la de Invicta); enviar un lead de prueba y pegar el enlace de la hoja en el CRM. La hoja tiene que estar en la cuenta de Google que implementó el Apps Script, o compartida con ella.
  - La primera vez dice cuántos leads de esa hoja faltan en el CRM y no agrega ninguno hasta que escojas: agregarlos, o empezar solo con los que lleguen desde ese momento.
  - No repite a quien ya está (por teléfono, correo o nombre). Si alguien que ya estaba vuelve a llenar el formulario otro día, se anota en su historial y queda una tarea para hoy. Un lead que borres no vuelve a entrar.
  - El Apps Script solo lee esa hoja y recuerda qué filas ya se recogieron; el significado de cada columna está en `core.js` (`leadsDeMeta`). Los leads de Messenger no pasan por los formularios: esos se siguen pegando.
- **Traer de Invicta:** incorpora al CRM las filas nuevas que agregue el dealer en «Agendamientos <Mes>» y trae Asistencia y Cierre - Pago. Las filas nuevas vuelven a la hoja con su CRM ID, sin duplicarse.
Tras actualizar `apps-script/Code.gs` hay que volver a implementar (Administrar implementaciones → editar → nueva versión).

## Sin vista pública de leads
La vista que se abría con un enlace sin iniciar sesión se quitó por seguridad. Al abrir el CRM se borra sola la copia de los leads que leía (colección `publico` de Firestore); los leads no se tocan.
Para dejarlo cerrado del todo, publica `firestore.rules` (Firestore → Reglas): ya no permite leer nada sin iniciar sesión.
