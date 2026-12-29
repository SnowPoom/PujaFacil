# Contratos base del 2B

Hito J0. Reproduce las secciones de arquitectura, tipos, rutas y eventos de la guía común del equipo. **Los nombres son exactos**: un cambio exige acuerdo del equipo, no una edición unilateral.

| Contrato | Implementación |
|---|---|
| Tipos, estados, paginación, `ApiResult`, `Actor` | `packages/contracts/src/common.ts` |
| Sobre y payload de eventos | `packages/contracts/src/events.ts` (JSON Schema: `packages/contracts/schemas/event-envelope.schema.json`) |
| Fragmentos por dominio | `packages/contracts/src/{identity,messaging,audit}.ts` y `packages/contracts/src/commercial/*.ts` |
| IDs y roles comunes para seeds | `packages/contracts/src/demo-fixtures.ts` |
| Rutas y su estado | `services/*/openapi.yaml`, `services/commercial/openapi/*.yaml`; `npm run check:pending` lista los stubs |

Cada servicio tiene una prueba que falla si una ruta registrada no está en su OpenAPI, o al revés.

## Arquitectura

~~~text
PujaFacil/
  package.json / package-lock.json          # npm workspaces; propietario Jonathan
  compose.yml / .env.example
  apps/web/                               # Svelte, Vite, SPA
    src/{App.svelte,style.css,lib/,components/,pages/,features/}
    Dockerfile
  services/{identity,commercial,messaging,audit}/
    package.json, tsconfig.json, Dockerfile
    prisma/{schema.prisma,migrations/,seed.ts}
    src/{app.ts,server.ts,modules/,infrastructure/}
    tests/
    openapi.yaml
  packages/contracts/src/{identity,commercial,messaging,audit,events}.ts
  packages/server/src/                    # infraestructura y autorización reutilizable
  infra/{traefik,postgres,keycloak,rabbitmq,observability,k8s}/
  scripts/
  docs/{apps,security,architecture,evidence}/
~~~

Fastify tiene instancia por proceso; `app.ts` exporta `buildApp()` para pruebas y `server.ts` solo arranca. Cada dominio registra sus rutas vía función explícita (no tareas globales autoejecutadas). Por servicio: `src/modules/<dominio>/{routes.ts,service.ts,repository.ts,schemas.ts}` (repository solo si hay persistencia). `src/infrastructure/prisma.ts` único cliente local, no importes Prisma ajeno. Pruebas en `tests/<dominio>.test.ts`; integración con BD real en `tests/integration/`. Cada servicio tiene Dockerfile propio, `/health`, `/ready`, `/metrics` internos; logs JSON. La SPA no importa código Node/Prisma. Sus peticiones usan solo URLs relativas al gateway.

### Mapa de propiedad (para impedir conflictos)

| Responsable | Propiedad de archivos (no se solapan) |
|---|---|
| Jonathan | Infraestructura, creación automática de las cuatro BD, lockfile, scripts, gateway, Docker/Compose, Kubernetes, CI/CD, observabilidad, servicio audit y su esquema/contrato, frontend features/audit, diagramas, README y permisos GitHub. |
| Christian | Todo identity y su esquema/contrato, features/identity, `apps/web/src/lib/auth.ts`, `packages/server/src/security/`, services/commercial/src/modules/security y files; pruebas de seguridad estática y backlog. |
| Leonel | `apps/web/src/App.svelte`, `style.css`, `lib/api.ts` (salvo auth), `components/`, `pages/` de catálogo/panel, `features/articles/`, `features/messaging/`; services/commercial/src/modules/articles; contratos y fragmentos OpenAPI de artículos. |
| Antony | Dueño único del esquema y migraciones commercial, services/commercial/src/modules/reviews, auctions (salvo bids), fulfillment, orders, reports; features/reviews, auctions, orders, fulfillment, reports; presentación Apps. |
| Kevin | services/commercial/src/modules/bids, payments, composición/security de pujas y pagos, todo messaging y su esquema/contrato, `apps/web/src/lib/realtime.ts`, `features/auctions/BidPanel.svelte`, `features/orders/CheckoutButton.svelte`, `apps/web/src/lib/bid-signing.ts`; pruebas dinámicas. |

Jonathan crea las cuatro bases, roles y scripts de inicialización automática en J1 (Compose). Cada dueño define las tablas, restricciones, índices, migraciones Prisma y seed de su dominio: Christian Identity, Antony Commercial, Kevin Messaging y Jonathan Audit. Cada dueño registra helpers de autorización y observabilidad en su buildApp, con una sola instancia de Prisma local. Los archivos de enrutamiento raíz de cada servicio se inicializan el primer día con registro **explícito de todos sus módulos** y stubs por módulo que devuelvan 501 únicamente en desarrollo, todos se reemplazan antes del build de release. Dueño del servicio: Identity Christian, Commercial Antony, Messaging Kevin, Audit Jonathan. Cada responsable reemplaza únicamente sus stubs. Antes del build final no debe quedar ningún 501 ni stub de producción. Las rutas comerciales van en fragmentos `packages/contracts/src/commercial/{articles,reviews,auctions,bids,orders,payments,fulfillment,reports,files}.ts` y `services/commercial/openapi/<módulo>.yaml`; Antony integra `commercial/openapi.yaml` y barrel `commercial.ts` sin editar los fragmentos. Jonathan crea inicialmente las entradas y scripts de cada workspace; los propietarios conservan dependencias ya fijadas, si deben añadir una las solicitan con la razón y Jonathan actualiza lockfile una sola vez.

## Tipos y datos

### Base de datos (un modelo por microservicio; prohibido duplicar bases)

Las cuatro bases se crean e inicializan mediante Compose. **Cada servicio consulta solo su BD**. No hay relaciones entre esquemas de servicios: los userId/actorId son referencias opacas externas a identidad, no FK cruzadas. FK dentro de un servicio sí se exigen. Sin copiar PII. Tablas técnicas mínimas donde correspondan: OutboxEvent (id, type, payload, occurredAt, publishedAt?, attempts, nextAttemptAt, correlationId), ProcessedEvent (eventId único, processedAt). Los schemas pueden añadir columnas internas necesarias sin romper el DTO; el dueño de cada schema crea las migraciones.

| Servicio | Modelos y campos de negocio (mínimo) |
|---|---|
| Identity | User(id,status,emailLookup,emailEncrypted,emailVerifiedAt?,nameEncrypted,cedulaEncrypted,phoneEncrypted?,addressEncrypted?,passwordHash?,authVersion,termsVersion,termsAcceptedAt,createdAt), UserRole(userId,role único), IdentityDocument(id,userId,version,storageKey,status,hash), AccountReview(userId,documentVersion,reviewerId,outcome,reason,reviewedAt), RefreshSession(id,userId,tokenHash,expiresAt,revokedAt?), PasswordReset(userId,tokenHash,expiresAt,usedAt?), EmailVerification(userId,tokenHash,expiresAt,usedAt?), FederatedIdentity(userId,issuer,subject únicos), MfaCredential(userId,encryptedSecret,enabledAt), LoginAttempt/lock, AuctionAlias(auctionId,userId,alias; unicidad por par y alias dentro de subasta), RevealGrant(id,userId,adminId,auctionId,reasonCode,openedAt,expiresAt,closedAt?), BidSigningKey(id,userId,publicKey,status,createdAt), OutboxEvent. |
| Commercial | Article(id,ownerId,title,description,category,condition,provenance,initialPrice,status,version,createdAt,updatedAt); CommercialFile(id,articleId,kind,version,hash,storageKey,mimeType,status,signature?,keyId?,approvedAt?); Review(id,articleId,articleVersion,verifierId,status,comments,assignedAt,decidedAt?); Auction(id,articleId,startingPrice,minIncrement,opensAt,closesAt,status,version,createdById,winnerBidId?,suspensionReason?,closedAt?,paymentHours,buyerFee,sellerCommission,deliveryTerms); Bid(id,auctionId,buyerId,alias,amount,requestId,receivedAt,acceptedAt,sequence); BidOperation(id,auctionId,buyerId,requestId,amount,result,reasonCode,originEvidence,receiptEvidence,receivedAt; unique buyerId+auctionId+requestId); Award(id,auctionId único,bidId,buyerId,status,createdAt); PaymentOrder(id,awardId único,buyerId,amount,currency,dueAt,status,providerRef?); PaymentOperation(id,orderId,requestId,kind,provider,providerTransactionId?,amount,currency,status,createdAt; unique orderId+kind+requestId y provider+providerTransactionId cuando exista); Delivery(id,awardId,reference,status,scheduledAt?,receivedAt?,receiptRef?); Dispute(id,deliveryId,reason,status,resolvedAt?); OutboxEvent. Índices title/category/status, ownerId, auction status/closesAt, bids auctionId+sequence y userId, orders status+dueAt, revisión asignada+status. |
| Messaging | Conversation(id,kind,auctionId?,customerId?,status), ChatMessage(id,roomId,authorId,alias,text,requestId,sequence,hiddenAt?,createdAt), Notification(id,userId,type,lotId?,title,body,url,createdAt,readAt?,eventId), ProcessedEvent, OutboxEvent. Índices roomId+sequence, userId+readAt+createdAt, unicidad roomId+authorId+requestId y eventId+userId+type. Presencia efímera, historial durable. |
| Audit | AuditEvent(eventId único,sequence,source,actorId?,action,resourceType,resourceId?,result,reasonCode?,correlationId,occurredAt,receivedAt,previousHash,hash,signature?,keyId?), Evidence(eventId,kind,canonicalPayload,signature,keyId,verified,createdAt), Alert(id,ruleCode,actorId?,status,relatedEventIds,createdAt), Checkpoint(sequence,hash,signature,keyId,createdAt). |

Estados (exactos):
- Roles: COMPRADOR, VENDEDOR, VERIFICADOR, ADMIN_SUBASTAS, AUDITOR. User: PENDIENTE, ACTIVA, SUSPENDIDA, CERRADA.
- Article: BORRADOR, PENDIENTE_REVISION, REQUIERE_CORRECCIONES, APROBADO, RECHAZADO, ASOCIADO_SUBASTA, ARCHIVADO. Review: PENDIENTE, APROBADO, RECHAZADO, REQUIERE_CORRECCIONES. File: CUARENTENA, DISPONIBLE, APROBADO, COMPROMETIDO, RECHAZADO. Kind: IDENTIDAD, FOTO, CERTIFICADO.
- Auction: BORRADOR, PROGRAMADA, ACTIVA, SUSPENDIDA, CERRADA_SIN_OFERTAS, ADJUDICADA, PENDIENTE_PAGO, PAGADA, CANCELADA, FINALIZADA. Award: ADJUDICADA, CANCELADA, COMPLETADA. PaymentOrder: PENDIENTE, EN_PROCESO, CONFIRMADO, FALLIDO, VENCIDO, REEMBOLSADO, ANULADO. Delivery: PENDIENTE_COORDINACION, ENTREGA_PROGRAMADA, ENTREGADO_CASA, ENTREGADO_COMPRADOR, INCIDENCIA, COMPLETADO. Dispute: ABIERTA, RESUELTA.
- Auction.version crece con cada cambio confirmado (incluye pujas); orden de puja por sequence local creciente y reloj servidor. Pago y entrega son estados independientes; el estado general de subasta refleja ciclo sin eliminar adjudicación ni historial. Las imágenes y certificados de una revisión corresponden a una versión del expediente; un archivo no es una FK a identidad.

## Rutas

### API JSON acordada (contrato para todas las guías)

Gateway único `https://<host>/` con SPA, `/api/identity/*` → Identity, `/api/commercial/*` → Commercial, `/api/messaging/*` y `/ws` → Messaging, `/api/audit/*` → Audit. Puertos privados propuestos 4101, 4102, 4103, 4104 respectivamente; en el navegador nunca construir URLs directas. Las rutas de esta tabla son **relativas a su prefijo íntegro**; por ejemplo GET identity/me = `GET /api/identity/me`. Las rutas `/internal/*` de cada servicio no se publican por Traefik; comunicación por DNS interno.

Éxito: `{ok:true,data:...}`; error: `{ok:false,error:{code,message}}`. HTTP 200, 201 creación, 400 validación, 401 autenticación, 403 permiso, 404 recurso inexistente/no accesible, 409 conflicto/estado/puja, 429 límites, 503 dependencia no disponible; 204 solo si explícitamente se indica (preferir JSON). El backend nunca devuelve errores Prisma/stack al cliente. Las operaciones admin reciben `reason` donde corresponda (motivos sin PII). `GET` paginados aceptan filtros `q,category,status,page,pageSize` donde corresponda. RFC: rutas JSON salvo multipart, bytes de archivo y callbacks del proveedor. `X-Request-Id` se propaga entre servicios, generado si falta.

| Método y ruta (prefijo) | Entrada → dato de respuesta | Dueño |
|---|---|---|
| POST identity/auth/register | multipart nombreCompleto,email,password,cedula,telefono?,direccion?,roles (JSON array),identidad,acceptTerms=true,termsVersion → {id,status} | C |
| POST identity/auth/login | {email,password,mfaCode?} → {accessToken,user} o {mfaRequired:true,challengeId}; POST auth/mfa/verify {challengeId,code} | C |
| POST identity/auth/refresh, auth/logout | cookie refresh → {accessToken,user} / {loggedOut:true} | C |
| POST identity/auth/forgot, auth/reset | {email} / {token,password} → confirmación genérica | C |
| POST identity/auth/verify-email, auth/resend-verification | {token} / {email} → confirmación genérica | C |
| GET identity/auth/oidc/start, auth/oidc/callback | redirección Keycloak code+state y regreso a SPA; la SPA hace refresh | C |
| GET/PATCH identity/me | → UserSelf {id,roles,status,nombreCompleto,email,telefono?,direccion?}; patch {telefono?,direccion?} | C |
| GET identity/admin/users, GET admin/users/:id/document | lista restringida o bytes autorizados; revisión devuelve reviewTicket por header | C |
| POST identity/admin/users/:id/review, /status, /roles | {reviewTicket,outcome,reason} / {status,reason} / {roles,reason} → {id,status,roles} | C |
| POST identity/admin/aliases/reveal | {auctionId,alias,reason,mfaCode} → {grantId,expiresAt,identity}; POST admin/aliases/:grantId/close → {closed:true} | C |
| POST identity/me/bid-keys, DELETE identity/me/bid-keys/:id | {publicKey} → {keyId}; revocación → {revoked:true} | C |
| POST identity/me/mfa/enroll, /confirm | despliegue seguro del secreto de enrolamiento tras reautenticación, {code} confirma | C |
| GET commercial/articles, articles/:id | propios (lista/detalle ArticlePrivate); POST articles {title,description,category,condition,provenance,initialPrice} → ArticlePrivate; PATCH articles/:id mismos campos+version; DELETE articles/:id?version → {deleted:true} | L |
| POST commercial/articles/:id/submit | {version} → ArticlePrivate (PENDIENTE_REVISION) | L |
| GET commercial/public/articles, public/articles/:id | ArticlePublic: id,title,description,category,condition,provenance,initialPrice,status,photos; sin ownerId | L |
| POST commercial/articles/:id/files | multipart kind,file,version → {id,kind,status,version}; GET commercial/files/:id → bytes; DELETE articles/:id/files/:fileId?version → {deleted:true} | C |
| POST commercial/reviews | {articleId,verifierId,articleVersion} → Review; GET reviews?scope=assigned/admin, reviews/:id → RevisionDetail con expediente | A |
| POST commercial/reviews/:id/decision | {status,comments,articleVersion} → Review; GET articles/:id/reviews → historial permitido | A |
| GET commercial/auctions, auctions/:id | lista/detalle AuctionView para público o sesión, filtros; GET my/auctions y admin/auctions → listas permitidas | A; K compone detail |
| POST commercial/auctions | {articleId,startingPrice,minIncrement,opensAt,closesAt,paymentHours,buyerFee,sellerCommission,deliveryTerms,publish} → AuctionView | A |
| POST commercial/auctions/:id/actions | {action:PUBLISH/SUSPEND/RESUME/CANCEL/REAPPROVE,reason?,closesAt?,articleVersion?} → AuctionView | A |
| POST commercial/auctions/:id/bids | {amount,requestId,keyId,issuedAt,originSignature,confirmed:true} → BidDecision {accepted,bidId?,amount,reasonCode?,receipt,auctionVersion} | K |
| GET commercial/auctions/:id/bids | lista pública BidView {alias,amount,acceptedAt,sequence}; GET my/bids → ofertas propias con auctionId y resultado; GET my/bid-operations/:requestId?auctionId → comprobante privado | K |
| GET commercial/orders, orders/:id | propios/gestión admin, {id,auctionId,amount,currency,dueAt,status,buyerFee}; GET admin/orders → gestión | A |
| POST commercial/orders/:id/checkout | {requestId} → {checkoutUrl,operationId,status}; POST payments/webhook/kushki → confirmación validada del proveedor; POST orders/:id/refund {reason,requestId} | K |
| POST commercial/orders/:id/actions | {action:CANCEL_AWARD/REAUCTION,reason} → orden/adjudicación actualizada | A |
| GET commercial/deliveries, deliveries/:id | entrega propia/admin, {id,reference,auctionId,status,scheduledAt,receiptRef?}; POST deliveries/:id/actions {action,reason?,scheduledAt?,receiptRef?}; POST deliveries/:id/disputes {reason}; POST disputes/:id/resolve {reason} | A |
| GET commercial/admin/summary, admin/reports | agregados lotes, pujas, activos, adjudicaciones, pagos, comisiones | A |
| GET messaging/rooms, rooms/:id/messages | listados autorizados; POST rooms/private {auctionId?,subject} → sala de atención; POST rooms/:id/messages/:messageId/hide {reason} | K |
| GET messaging/notifications | paginada; PATCH notifications/:id/read → {id,readAt} | K |
| GET audit/events, alerts, evidence/:id | auditoría paginada/filtrada, alertas, verificación evidencia; sin PII | J |

`ArticlePrivate` incluye Article sin ownerId de terceros, photos y certificates como {id,kind,status,url,version}, reviewStatus y version. `AuctionView` incluye id, article (ArticlePublic), status, opensAt, closesAt, serverNow, startingPrice, minIncrement, highestBid (BidView|null), minNextBid, bidCount, version, sellerAlias, winnerAlias?, buyerFee, sellerCommission (si autorizado), paymentHours, deliveryTerms, permissions {canBid,canChat,canManage}. `RoomView`: id, kind, auctionId?, title, canWrite. `MessageView`: id, roomId, alias,text,sequence,createdAt, own (boolean),hidden. `NotificationView`: id,type,title,body,url,readAt,createdAt. No IDs internos de otras cuentas en DTO públicas. Los DTO privados se proyectan por rol y recurso; nunca enviar objetos Prisma directamente. La UI muestra costo/compromiso antes de pujar, confirmación de borrado y toda acción irreversible.

## Eventos y comunicación interna

### Contrato REST interno, eventos y WebSocket

Los productores implementan los contratos siguientes, los consumidores usan exclusivamente APIs/eventos. Las llamadas internas tienen timeout, error tipado y correlación, no dependencia de BD ajena.

- Identity: `POST /internal/authorize` {userId,authVersion,sid,requiredRoles?} → {active,roles,authVersion}; `POST /internal/aliases` {auctionId,userIds} → {aliases:[{userId,alias}]}; `GET /internal/bid-keys/:id` → {userId,publicKey,status}; `GET /internal/users/:id/roles` → estado/roles mínimos. Para autorizar cierre de cuenta Commercial responde obligaciones; no consulta usuarios.
- Commercial: `POST /internal/rooms/authorize` {userId,auctionId,roles,operation} → {canRead,canWrite,auctionStatus}; `GET /internal/users/:id/obligations` → {pending:boolean}; `GET /internal/auctions/:id/summary` → estado y versión sin PII. La API de detalle de subasta compone Comercial+Identidad para alias/permisos y devuelve DTO único.
- Tipos de evento versionados (paquete contracts, exchange topic `pf.events.v1`): sobre `{eventId,type,version:1,source,occurredAt,correlationId,aggregateId,aggregateVersion,payload}`. `aggregateVersion` número local o 0 cuando no aplique. Fuente identity/commercial/messaging/audit. Publicación durable/outbox y confirmación/dedupe. Cada emisor usa su propia entidad/credenciales.
- Eventos identity: `identity.account.changed` {userId,status,authVersion,roles,sid?}; `identity.mail.requested` (solo canal privado/cola dedicada para Brevo; contenido protegido y mínimo, nunca en auditoría ni eventos generales); eventos comerciales: `commercial.article.reviewed` {userId,articleId,status}, `commercial.auction.changed` {auctionId,status,version,recipients[]}, `commercial.bid.accepted` {auctionId,alias,amount,bidCount,version,notifyUserIds[]}, `commercial.award.created` {auctionId,orderId,winnerId,loserIds[]}, `commercial.payment.changed` {auctionId,orderId,userId,status}, `commercial.delivery.changed` {auctionId,userIds[],status}; `security.audit.recorded` y `security.bid.evidence` hacia Auditoría (contrato ampliado en las guías de sus dueños). Estos eventos **son internos**, no se copian tal cual al navegador. Payload de correo no se replica en ninguna otra cola.
- WebSocket: URL `wss://<host>/ws`; protocolo seleccionado `pf.v1`. Christian/Kevin suministran el cliente, las páginas usan `realtime.connect()`, `join(roomId)`, `leave(roomId)`, `sendMessage(roomId,text,requestId)`, `subscribe(handler)`, `disconnect()`. Cliente envía JSON `{type,requestId?,roomId?,payload}`: `room.join`, `room.leave`, `message.send` payload {text}, `ping`. Servidor responde `room.joined`, `room.left`, `message.ack` {requestId, message}, `message.created` {message}, `presence.changed` {roomId,aliases[]}, `auction.updated` {auctionId,version,highestBid,bidCount,status}, `notification.created` {notification}, `error` {code,message,requestId?}, `pong`. Salas exactas: `general`, `auction:<id>`, `private:<conversationId>`, bandeja personal autorizada automática. No enviar userId desde cliente. El chat general muestra alias propios del contexto general, sin vincularlo con alias de subasta. Ficha usa `<BidPanel auctionId={id}/>` con refresh al evento. A la reconexión reconsultar detalle/historial/avisos; no retroceder versión/sequence; no duplicar mensajes al reenviar requestId.
