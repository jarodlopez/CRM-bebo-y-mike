# CRM Leads · Bebo y Mike

Sitio estático en Vercel + login con Firebase (correo y contraseña) + datos en Firestore.
No hay servidor, ni Apps Script, ni cuenta de servicio.

- `public/index.html` interfaz (Resumen, Pipeline, Leads, Cola, Reporte)
- `public/core.js` lógica: datos, métricas, cola y reportes de WhatsApp
- `public/app.js` conexión con Firebase y login
- `firestore.rules` reglas: solo los correos de la lista pueden leer y escribir
- `test/` pruebas (`node test/run.mjs`, `python3 test/ui.py`)

## Puesta en marcha (una sola vez)
1. Firebase → Build → **Firestore Database** → Crear base de datos (modo producción, región cercana).
2. Firestore → **Reglas** → pega el contenido de `firestore.rules` → Publicar.
3. Firebase → Authentication → Usuarios → agrega tu correo y contraseña.
4. Vercel despliega solo con cada push a `main`.
5. En la app: **Importar CSV** con el archivo descargado de tu hoja (Archivo → Descargar → CSV). Reimportar no duplica.

## Dar acceso a otra persona
Crea su usuario en Authentication y agrega su correo en la lista de `firestore.rules`; publica las reglas.
