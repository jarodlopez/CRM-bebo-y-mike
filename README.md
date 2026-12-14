# CRM Leads · Bebo y Mike

Sitio estático en Vercel + login con Firebase (correo y contraseña) + datos en Firestore.
No hay servidor, ni Apps Script, ni cuenta de servicio.

- `public/index.html` interfaz (Resumen, Pipeline, Leads, Cola, Reporte)
- `public/core.js` lógica: datos, métricas, cola y reportes de WhatsApp
- `public/app.js` conexión con Firebase y login
- `firestore.rules` reglas: solo los correos de la lista pueden leer y escribir
- `public/sheet.js` envío de actualizaciones a la hoja de Invicta (cola, reintentos, estado)
- `apps-script/Code.gs` script que vive en la hoja de Invicta y recibe lo que manda el CRM
- `test/` pruebas (`node test/run.mjs`, `node test/sheet.mjs`, `python3 test/ui.py`)

## Puesta en marcha (una sola vez)
1. Firebase → Build → **Firestore Database** → Crear base de datos (modo producción, región cercana).
2. Firestore → **Reglas** → pega el contenido de `firestore.rules` → Publicar.
3. Firebase → Authentication → Usuarios → agrega tu correo y contraseña.
4. Vercel despliega solo con cada push a `main`.
5. En la app: **Importar CSV** con el archivo descargado de tu hoja (Archivo → Descargar → CSV). Reimportar no duplica.

## Dar acceso a otra persona
Crea su usuario en Authentication y agrega su correo en la lista de `firestore.rules`; publica las reglas.

## Conectar el CRM con la hoja de Invicta (una sola vez)
El CRM manda a la hoja los leads **agendados** (Confirmación de cita, En proceso de documentos, Ganado) y los conteos del **Reporte FDL**.
1. Abre el archivo "Reporte Bebo & Mike - Invicta" → Extensiones → Apps Script → pega `apps-script/Code.gs` (revisa `ALLOWED_EMAILS`).
2. Implementar → Nueva implementación → Aplicación web → Ejecutar como **Yo**, acceso **Cualquier persona** → copia la URL que termina en `/exec`.
3. En el CRM pulsa **Hoja: conectar** y pega la URL (se guarda en ese navegador; o ponla en `SHEET_URL` de `public/app.js`).
4. Desde ahí cada cambio se envía solo a los pocos segundos. El botón **Hoja** hace una sincronización completa y muestra el estado.

Cómo escribe: cada lead agendado va a la primera fila en blanco de "Agendamientos <Mes>" (según la columna Prospecto) con las 8 columnas de Invicta;
si ya existe (por CRM ID, o por nombre en una fila sin ID) actualiza esa fila. **Asistencia y Cierre - Pago nunca se tocan.**
El FDL solo escribe los días con actividad. Si cambias el script, vuelve a Implementar → Administrar implementaciones → editar → nueva versión.
