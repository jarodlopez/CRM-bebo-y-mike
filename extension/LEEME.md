# CRM Bebo & Mike · WhatsApp (extensión de Chrome)

Panel junto a WhatsApp Web: muestra el lead del chat abierto y deja registrar «¿Cómo salió?», cambiar el estatus, poner etiquetas y guardar notas en el CRM. **No envía, ni programa, ni automatiza mensajes**: tú sigues escribiendo y enviando a mano.

## Instalar (Chromebook / Chrome)
1. Descomprime la carpeta `extension`.
2. Abre `chrome://extensions`, activa **Modo de desarrollador**.
3. **Cargar descomprimida** y elige la carpeta.
4. Clic en el icono de la extensión: escribe la dirección del CRM, ajusta las etiquetas rápidas y **Guardar** (acepta el permiso).
5. Abre el CRM en una pestaña (con tu sesión) y déjala abierta. Abre `web.whatsapp.com`.

## Cómo encuentra el lead
Por el teléfono del chat (últimos 10 dígitos contra teléfono, teléfono 2 y WhatsApp del lead). Si el chat no muestra número (contactos con identificador interno de WhatsApp), prueba con el nombre exacto.

## Límites
- Necesita la pestaña del CRM abierta. Lee los leads que el CRM ya tiene cargados (no hace lecturas extra a Firestore).
- Depende de cómo WhatsApp Web arma su página; si WhatsApp la cambia, puede dejar de detectar el chat.
- WhatsApp no permite herramientas no oficiales en sus términos. Esta solo lee el chat abierto, pero el riesgo no es cero.

## Novedades 1.1
- **Crear lead desde el chat** si el contacto no está en el CRM (con el teléfono del chat; si ya existe, lo abre en vez de duplicarlo).
- **Seguimiento:** crea una tarea (llamada, WhatsApp o email) para mañana, en 3 días o en 1 semana, y muestra las pendientes.
- **Robustez:** el panel muestra «Lectura OK» o «No pude leer WhatsApp» (si WhatsApp cambia su página) y el botón **Copiar diagnóstico**, que no incluye teléfonos ni nombres.
