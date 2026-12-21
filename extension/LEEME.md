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

## Novedades 1.2
- **Riel de iconos** a la derecha: Lead, Cola del día, Agenda, Pipeline y esconder el panel (queda solo el riel).
- **Barra de estatus** sobre la lista de chats con contadores (Citas hoy, Citas mañana, Nuevo, Intentando…). Al tocar uno, la lista resalta esos chats y el panel muestra los leads.
- **Insignias** con el estatus del lead en cada chat de la lista (por número o por nombre exacto si es único).
- **Encabezado del chat:** estatus, «Agendar» y «Siguiente ›» (abre el próximo lead de la cola).
- **Cita:** fecha y hora + «Se agendó» (pasa a Confirmación de cita). **Historial** reciente del lead.
- **Pipeline** dentro de WhatsApp: arrastra la tarjeta para cambiar el estatus.
- Abrir un chat desde el panel usa la búsqueda de WhatsApp: escribe el número en el buscador, nunca en el chat.
- **Liviana:** un solo índice de leads en memoria (se renueva cada 3 min), la lista se revisa como mucho 2 veces por segundo y solo las filas visibles, y nada corre con la pestaña en segundo plano. **Modo ligero** en Opciones apaga la barra y las insignias.

## 1.2.1
- Reconoce los números como los escribe WhatsApp (con caracteres invisibles y guiones especiales).
- Nombres sin importar tildes ni espacios raros.
- Si no encuentra el lead: sugiere parecidos, deja **buscar en el CRM** y **vincular** con «Es este». Si el chat tiene número, queda guardado como WhatsApp del lead; si no (contactos sin número visible), el vínculo se recuerda en este equipo.
