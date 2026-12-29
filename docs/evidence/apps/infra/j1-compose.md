# Evidencia J1 — Compose, bases automáticas, TLS y mensajería

- **Fecha:** 29/12/2026 · **Entorno:** Windows 11, Docker Desktop (WSL 2, 3,7 GB para la VM), Node 24.
- **Revisión probada:** la del commit «J1» que incorpora este archivo.
- **Alcance:** infraestructura con los stubs de J0. No demuestra funciones de negocio.

## Checkout limpio

Copia de los archivos versionables en una carpeta nueva, `.env` recién generado, `DEMO_SEED=true` y volúmenes nuevos:

```bash
npm run env:init
docker compose up --build -d
npm run smoke:compose
```

`up --build` terminó con código 0 en 105 s, con las capas de las imágenes en caché; una primera construcción tarda más. Extracto de los registros (igual en los cuatro servicios):

```text
running /docker-entrypoint-initdb.d/01-init.sh
Base pf_identity: roles listos
PostgreSQL init process complete; ready for start up.
All migrations have been successfully applied.
Seed de identity: sin datos todavía (pendiente de Christian, C1)
```

## Comprobaciones automáticas (`npm run smoke:compose`)

| Comprobación | Resultado |
|---|---|
| Migradores e inicializadores con código 0; contenedores permanentes saludables | OK |
| Solo el gateway publica puertos | OK |
| Cuatro bases distintas, cada una con sus migraciones | OK |
| El rol de aplicación no crea tablas; en audit no modifica ni borra y el lector no inserta | OK |
| PostgreSQL rechaza conexiones de red sin TLS | OK |
| Un servicio no alcanza la base de otro | OK |
| TLS mutuo rechaza a un cliente sin certificado; `/internal` responde 403 a un servicio no autorizado | OK |
| SPA, fallback y prefijos de API por el gateway; `/internal`, `/metrics`, `/health`, `/ready` y la consola de Keycloak dan 404 | OK |
| Keycloak publica solo el realm `pujafacil` | OK |
| Métricas por ruta templada | OK |
| Evento guardado en transacción y publicado por AMQPS | OK |

## Pruebas manuales

| Prueba | Resultado |
|---|---|
| HTTP | 301 a HTTPS |
| 14 inicios de sesión seguidos | 10 × 501 (stub) y 4 × 429; codificar la ruta (`%6cogin`) no elude el límite; otras rutas siguen en 200 |
| JSON de 2 MB | 413 |
| Cabecera `X_Forwarded_For` (alias) | 400 |
| `Authorization`, `Cookie`, `Sec-WebSocket-Protocol` y query string con marcadores | 0 apariciones en los registros de todos los contenedores |
| `/ws` con upgrade | Llega a Messaging: 501 hasta K0 |
| CA exportada con `npm run tls:export` | `curl --cacert` valida el certificado del gateway |
| RabbitMQ detenido | El evento queda en el outbox; Identity sigue lista con broker `degraded`; Audit responde 503. Al volver RabbitMQ, el evento se publica solo |
| `down` y `up` conservando volúmenes | Mismos eventos, misma cola y misma CA; «No pending migrations to apply» |
| Desarrollo desde el host (`compose.dev.yml`, solo `db-identity`, `npm run dev`) | `/ready` 200 con TLS verificado; la base se publica solo en `127.0.0.1` |

Integración contra PostgreSQL y RabbitMQ reales (`npm run test:integration`): reintento, DLQ, rechazo de eventos suplantados y de colas ajenas, rollback conjunto de dominio y outbox, y deduplicación.

## Tablas que faltan

Hoy solo existen las tablas técnicas de outbox y deduplicación. Las de dominio las crea cada propietario con su migración; hay que repetir esta evidencia al integrarlas.

| Base | Tablas pendientes | Responsable |
|---|---|---|
| `pf_identity` | `User`, `UserRole`, `IdentityDocument`, `AccountReview`, `RefreshSession`, `PasswordReset`, `EmailVerification`, `FederatedIdentity`, `MfaCredential`, bloqueo de acceso, `AuctionAlias`, `RevealGrant`, `BidSigningKey` | Christian |
| `pf_commercial` | `Article`, `CommercialFile`, `Review`, `Auction`, `Bid`, `BidOperation`, `Award`, `PaymentOrder`, `PaymentOperation` y entregas | Antony y Kevin |
| `pf_messaging` | `Conversation`, `ChatMessage`, `Notification` | Kevin |
| `pf_audit` | `AuditEvent`, `Evidence`, `Alert`, `Checkpoint` | Jonathan (J3) |

## Límites de esta evidencia

- El certificado público es de una CA local; el real se obtiene en el despliegue en la nube.
- WebSocket, `serviceClient`, seeds y Keycloak de extremo a extremo se prueban cuando existan sus implementaciones.
- `npm audit` señala 4 vulnerabilidades altas en la CLI de Prisma 6 (`effect`, `deepmerge-ts`). La corrección exige Prisma 8, fuera del contrato; esa CLI solo está en los contenedores de migración, sin salida a Internet.
