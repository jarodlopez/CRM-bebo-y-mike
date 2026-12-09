# CRM Leads · Bebo y Mike

Interfaz en **Vercel** (`public/index.html`) + API en **Google Apps Script** (`apps-script/Code.gs`) que lee y
escribe la hoja de Google Sheets. El login es con **Firebase Auth** (correo y contraseña): la API solo responde si
el token de Firebase es válido y el correo está en `ALLOWED_EMAILS`.

## Puesta en marcha

1. **Firebase** (proyecto `crmbeboymike`) → Authentication → activa *Correo electrónico/contraseña* y crea los usuarios.
2. **Apps Script** (el proyecto de la hoja): pega `apps-script/Code.gs` (reemplaza todo, y puedes borrar `Index.html`).
   - Edita `ALLOWED_EMAILS` con los correos de los usuarios de Firebase.
   - **Implementar → Administrar implementaciones → ✏️ Editar** la existente: *Ejecutar como*: **Yo** · *Quién tiene acceso*: **Cualquier persona** · Versión: **Nueva versión** → Implementar.
   - La URL no cambia. Si creas una implementación nueva, pega la URL en `API_URL` dentro de `public/index.html`.
3. **Vercel** → Add New → Project → importa este repo (sin variables ni build). Cada `git push` se despliega solo.

## Notas
- Si cambias `Code.gs`, pégalo en Apps Script y crea una **nueva versión** de la implementación.
- Los reportes automáticos por correo (8:00 / 17:00) siguen funcionando: ejecuta `instalarTriggers` una vez.
- Pruebas: `node test/run.js` (API) y `python3 test/ui.py` (interfaz); usan una hoja simulada.
