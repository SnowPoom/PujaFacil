# Infraestructura local

`docker compose up --build -d` levanta el entorno completo. Orden, sin pasos manuales:

1. `init-certs` crea la CA de desarrollo y un certificado por componente; `init-rabbitmq` genera usuarios, permisos y colas.
2. Cada PostgreSQL crea su base y sus roles con `infra/postgres/<servicio>/01-init.sh`.
3. `migrate-<servicio>` ejecuta `prisma migrate deploy` con el rol migrador, y el seed si `DEMO_SEED=true`.
4. Cada API arranca solo si su migrador terminó con código 0. El gateway es el único que publica puertos.

## Redes y puertos

| Componente | Puerto interno | Redes |
|---|---|---|
| `gateway` (Traefik) | 80 (redirige), 443 — **publicados** | `edge` |
| `web` | 8443 | `edge` |
| `identity` / `commercial` / `messaging` / `audit` | 4101 / 4102 / 4103 / 4104 | `edge`, `broker`, `db-<servicio>` |
| `db-<servicio>` | 5432 | `db-<servicio>` (interna) |
| `rabbitmq` | 5671 (AMQPS) | `broker` (interna) |
| `keycloak` | 8443 | `edge`, `db-keycloak` |

Un servicio no resuelve ni alcanza la base de otro: cada una vive en su propia red.

## TLS

- Todo canal interno usa TLS: HTTPS mutuo entre gateway y servicios, AMQPS con certificado de cliente y PostgreSQL con `hostssl`. La verificación nunca se desactiva; en producción un servicio no arranca con una URL sin TLS verificado.
- El CN del certificado identifica al componente. `/internal/*` admite solo a los servicios del contrato y `/metrics` solo a `prometheus`. Es una barrera de infraestructura: la autorización de servicio y de usuario la implementa `serviceClient`/`requireActor` (Christian, C0).
- Las claves existen solo en volúmenes, uno por componente. La de la CA únicamente la monta `init-certs`.
- `npm run tls:export` copia la CA **pública** a `.local/tls/ca.crt` para importarla en el navegador.
- En la nube, el certificado público (`public.crt`) se reemplaza por uno de ACME en J7; los internos se inyectan como Secrets.

## Gateway

Rutas públicas en `traefik/dynamic/routes.yml`. Los prefijos llegan íntegros al servicio. `/internal`, `/metrics`, `/health`, `/ready` y rutas de API desconocidas responden 404. De Keycloak se publica solo el realm `pujafacil`, imprescindible para OIDC; su consola no.

Límites por IP de origen (429 al superarlos):

| Límite | Rutas | Media / ráfaga | Motivo |
|---|---|---|---|
| `rate-auth` | registro, login, MFA, recuperación y verificación | 10/min / 10 | Fuerza bruta; se suma al bloqueo por cuenta de Identity |
| `rate-api` | resto de APIs y Keycloak | 120/min / 60 | Una pantalla hace varias consultas; 60/min cortaba la navegación normal |
| `rate-files` | archivos comerciales | 600/min / 100 | Cada página del catálogo carga varias fotos |
| `rate-ws` | conexión a `/ws` | 30/min / 10 | Solo cuenta aperturas, no mensajes |
| `rate-static` | SPA | 600/min / 200 | Archivos estáticos |

Tamaño máximo: 1 MiB en JSON y 22 MiB en registro y archivos. En Docker Desktop todos los clientes locales comparten IP y, por tanto, límite.

Los logs de acceso omiten todas las cabeceras (incluidas `Authorization`, `Cookie` y `Sec-WebSocket-Protocol`) y la ruta con su query string.

## Bases de datos

| Rol | Permisos |
|---|---|
| `postgres` | Administración; rechazado por red |
| `pf_<servicio>_migrator` | Propietario del esquema; solo lo usa el migrador |
| `pf_<servicio>_app` | SELECT, INSERT, UPDATE, DELETE. En **audit**, solo INSERT |
| `pf_audit_reader` | Solo SELECT |

Las contraseñas se fijan al crear el volumen: cambiar `.env` después no las modifica.

### Crear una migración

```bash
npm run test:stack:up
npm run db:migration --workspace=@pf/commercial -- articles_and_reviews
```

Genera el SQL en `prisma/migrations/` comparándolo con las migraciones existentes en una base desechable. Revísalo; se aplica con `docker compose up --build -d` o en las pruebas de integración. No edites una migración ya fusionada ni uses `db push`.

## RabbitMQ

`rabbitmq/topology.json` es la única definición de exchanges, colas y permisos. Los servicios no pueden crear ni modificar topología.

| Cola | Eventos | Consumidor |
|---|---|---|
| `messaging.events` | `identity.account.changed`, `commercial.*` | Messaging |
| `messaging.mail` | `identity.mail.requested`, por el exchange privado `pf.mail.v1` | Messaging |
| `audit.events` | `security.audit.recorded` | Audit |
| `audit.evidence` | `security.bid.evidence` | Audit |

Cada cola tiene `<cola>.retry` (espera de 10 s) y `<cola>.dlq`. Para ver el estado:

```bash
docker compose exec rabbitmq rabbitmqctl -p pujafacil list_queues name messages
```

## Desarrollo parcial desde el host

```bash
docker compose -f compose.yml -f compose.dev.yml up -d db-identity
docker compose -f compose.yml -f compose.dev.yml run --rm migrate-identity
npm run tls:export
npm run dev --workspace=@pf/identity
```

Publica en `127.0.0.1` las bases (5433–5436) y la consola de Keycloak (8444). Sin broker, los eventos quedan en el outbox y `/ready` informa `degraded`.

## Consultar salud y métricas

Exigen certificado interno, así que se consultan desde el contenedor:

```bash
docker compose exec identity node ../../packages/server/dist/healthcheck.js 4101 /ready && echo listo
docker compose exec web sh -c 'curl -s --cacert /tls/ca.crt --cert /tls/tls.crt --key /tls/tls.key https://identity:4101/ready'
docker compose logs identity | grep '"route"'
```
