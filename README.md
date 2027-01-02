# PujaFácil — Casa de subastas en línea

PujaFácil es la plataforma de **Casa de Subastas Áurea**, una PYME ecuatoriana que comercializa artículos exclusivos y de alto valor. Reemplaza una operación manual, con expedientes, ofertas y conversaciones dispersas, por un proceso único: publicación, verificación de autenticidad, subasta con pujas concurrentes, pago y entrega, manteniendo la confidencialidad de los participantes.

En el segundo bimestre (2B) la aplicación pasa de un monolito a una **SPA Svelte con cuatro servicios**, cada uno con su propia base de datos. El monolito del 1B se conserva en el historial: ver [referencia histórica](docs/architecture/monolito-referencia.md).

> Todos los datos, documentos y fotografías del repositorio y de las demostraciones son ficticios o de uso académico.

## Estado actual

El 2B está en desarrollo.

| Área | Disponible |
|---|---|
| Infraestructura local | Compose con gateway, TLS interno, una base por servicio, Keycloak y RabbitMQ |
| Identity | API de registro con documento cifrado, y consulta y edición del perfil propio |
| Commercial | Esquema, migración y datos ficticios; las rutas aún no están implementadas |
| SPA | Componentes comunes, navegación, catálogo, panel y formulario de artículos; los datos dependen de APIs pendientes |
| Diseño | C4, comparativo con el monolito y DFD L0, L1-A y L1-B |

El resto son **stubs**: las APIs pendientes responden `501` y las pantallas indican responsable e hito. La lista exacta se obtiene con `npm run check:pending`.

## Arquitectura

| Componente | Responsabilidad | Workspace |
|---|---|---|
| SPA | Interfaz Svelte + Vite, sin SSR | `@pf/web` |
| Identity | Cuentas, MFA, JWT, alias y cifrado | `@pf/identity` |
| Commercial | Expedientes, subastas, pujas, órdenes y entregas | `@pf/commercial` |
| Messaging | Chat, presencia, avisos y correo | `@pf/messaging` |
| Audit | Eventos, firmas y alertas | `@pf/audit` |
| Contratos | Tipos, esquemas Zod y eventos | `@pf/contracts` |
| Servidor común | Configuración, errores, salud, métricas, broker, outbox y OpenAPI | `@pf/server` |

Cada servicio consulta solo su base; entre servicios se usan REST interno y eventos. Los nombres de rutas, estados y eventos están en [contratos base](docs/apps/contratos-base.md).

**Stack:** Node.js 24, TypeScript 5, Svelte 5 + Vite, Fastify 5, PostgreSQL 16, Prisma 6, Zod, Vitest, OpenAPI/Swagger, Traefik, `ws`, RabbitMQ, Keycloak y Docker Compose.

## Instalación

Requisitos: Node.js 24 LTS y Docker Desktop en ejecución. En PowerShell usa `npm.cmd` si la política local impide ejecutar scripts.

```bash
git clone https://github.com/SnowPoom/PujaFacil.git
cd PujaFacil
npm ci
```

`npm ci` también genera los cuatro clientes Prisma y compila los paquetes compartidos.

## Entorno completo con Docker Compose

```bash
npm run env:init              # crea .env con secretos aleatorios; no sobrescribe uno existente
docker compose up --build -d  # crea certificados, bases, roles y colas; migra y levanta todo
npm run smoke:compose         # comprueba el resultado
```

Abre `https://localhost`. El certificado lo emite una CA local: `npm run tls:export` la copia a `.local/tls/ca.crt` para importarla en el navegador, o acepta la advertencia. No hay que crear ninguna base a mano.

- La primera construcción descarga varias imágenes; reserva unos 8 GB de disco y cierra aplicaciones pesadas si el equipo tiene 8 GB de RAM.
- El primer arranque de Keycloak puede tardar un par de minutos; `smoke:compose` lo espera.
- `docker compose down` detiene el entorno y **conserva** los datos. `down -v` los borra: no lo uses sobre volúmenes compartidos.
- Si Windows indica que el puerto 80 no está disponible, pon `HTTP_PORT=8080` en `.env`; la aplicación sigue en `https://localhost`.
- `DEMO_SEED=true` en `.env` carga los datos ficticios de cada servicio después de migrar.
- Swagger: `https://localhost/api/<servicio>/docs`.

Redes, roles, límites del gateway, colas y desarrollo parcial: [infra/README.md](infra/README.md).

## Comandos

| Comando (desde la raíz) | Qué hace |
|---|---|
| `npm run dev --workspace=@pf/web` | SPA en `http://localhost:5173` |
| `npm run dev --workspace=@pf/identity` | Servicio con recarga (igual para `commercial`, `messaging`, `audit`) |
| `npm run build` | Genera Prisma y compila los siete workspaces |
| `npm run build:packages` | Recompila `contracts` y `server`; ejecútalo al modificarlos |
| `npm run lint` | ESLint y comprobación de tipos |
| `npm test` | Pruebas unitarias de todos los workspaces |
| `npm run test:stack:up` / `down` | Levanta o elimina PostgreSQL y RabbitMQ desechables para integración |
| `npm run test:integration` | Pruebas con BD y broker reales; por servicio con `--workspace=@pf/<servicio>` |
| `npm run db:migration --workspace=@pf/<servicio> -- <nombre>` | Genera el SQL de una migración |
| `npm run check:pending` | Lista los stubs; con `-- --release` falla si queda alguno |
| `npm run check:tracked` | Falla si hay entornos reales, claves o archivos privados por versionar |

Para añadir una ruta: elimínala de la lista de `registerPending` de su módulo, impleméntala en `routes.ts` y actualiza el OpenAPI del módulo; una prueba comprueba que coincidan.

## Documentación

- [Contratos base: arquitectura, tipos, rutas y eventos](docs/apps/contratos-base.md)
- [Referencia histórica del monolito](docs/architecture/monolito-referencia.md)
- [C4 de contexto](docs/architecture/c4-context.png) y [C4 de componentes](docs/architecture/c4-components.png)
- [Comparativo entre el monolito y los microservicios](docs/apps/comparativo.png)
- [Modelado de amenazas: DFD e inventario de flujos](docs/security/threat-model/README.md)
- [Infraestructura local](infra/README.md)
- [Uso de @pf/server: eventos, outbox y salud](packages/server/README.md)
- [Recursos de despliegue](docs/architecture/recursos-despliegue.md)

## Equipo

| Integrante | Responsabilidad en el 2B |
|---|---|
| Jonathan | Infraestructura, gateway, CI/CD, observabilidad y auditoría |
| Christian | Identidad, seguridad compartida y archivos |
| Leonel | SPA, componentes comunes, artículos y pantallas de mensajería |
| Antony | Esquema comercial, revisiones, subastas, órdenes y entregas |
| Kevin | Pujas, pagos, mensajería y tiempo real |

## Uso de IA

| Integrante | Herramienta | Propósito |
|---|---|---|
| Jonathan | Claude Code | Generación del esqueleto 2B, configuración y pruebas de J0 y J1, y diagramas e inventarios de J2, a partir de la guía del equipo; el resultado requiere revisión humana antes de publicarse |

Cada integrante añade su línea con el uso real. El uso declarado en el 1B consta en el README histórico.
