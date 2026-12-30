# Uso de la política comercial

Registra `registerSecurity(app)` en el ámbito de las rutas que la necesitan. Usa `requireActor(request)` en las rutas privadas y `optionalActor(request)` cuando la ruta admita visitantes. El guard consulta la sesión vigente en Identity. La configuración de J1 autentica al consumidor por mTLS y utiliza el DNS interno. Si el destino tiene otro nombre, configura `IDENTITY_INTERNAL_URL` con un origen HTTPS cubierto por su certificado.

`authorizeCommercial(actor, action, resource)` lanza HTTP 403 cuando la operación está denegada. Pasa la propiedad, asignación y estado leídos de Commercial. Al crear un artículo usa `{ ownerId: actor.userId, status: 'BORRADOR' }`. Para una lista de artículos propios, fija el filtro de propietario con `actor.userId`. Para fotos y certificados, pasa el estado del artículo en `status` y el estado y tipo del archivo en `fileStatus` y `fileKind`.

En una escritura de artículo, vuelve a comprobar la autorización y `assertEditableArticle(article, expectedVersion)` dentro de la transacción. Aplica una condición atómica por ID, propietario, estado y versión al actualizar o eliminar. Si no se afectó la fila esperada, responde 409. En una revisión usa el estado de la revisión para decidir y el del artículo para asignar. Los cambios administrativos requieren MFA. Las partes pueden abrir una disputa después de validar `DELIVERY_READ` y comprobar su participación en la entrega. Resolverla requiere `DISPUTE_MANAGE`.

Incluye `recordCommercialAudit` en la misma transacción que la operación. Pasa `request.id` como `correlationId` y solo identificadores internos, códigos de acción y motivos del catálogo. Un fallo al guardar el evento debe revertir la operación.
