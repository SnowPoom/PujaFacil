# Referencia histórica del monolito (1B)

| Dato | Valor |
|---|---|
| Último commit de `origin/main` con el monolito | `a3632831d17662edb910774f0be8b2dd8ee4cdc3` |
| Fecha del commit | 28/12/2026 |
| Registrado por | Jonathan, hito J0 (29/12/2026) |

A partir de J0, `main` contiene únicamente la arquitectura 2B. El código Next.js/Socket.IO **no se ha perdido**: permanece en el historial de Git y se consulta por su SHA, sin mantener una segunda aplicación en el árbol.

## Cómo consultarlo

```bash
# Un archivo concreto
git show a3632831d17662edb910774f0be8b2dd8ee4cdc3:src/app/globals.css

# Lista de archivos de un módulo
git ls-tree -r --name-only a3632831d17662edb910774f0be8b2dd8ee4cdc3 src/modules

# Copia de trabajo temporal, separada de la actual
git worktree add ../PujaFacil-1B a3632831d17662edb910774f0be8b2dd8ee4cdc3
```

Se portan reglas puras y escenarios de prueba. No se reutilizan sesiones, Socket.IO, Server Components ni el esquema Prisma único.

## Dónde está lo que cada módulo necesita

| Para | Ruta en el monolito |
|---|---|
| Estilos, badges y diálogos (L0) | `src/app/globals.css`, `src/components/ui/` |
| Cabecera y navegación por perfil (L0) | `src/components/layout/Header.tsx`, `src/components/layout/SessionHeader.tsx` |
| Artículos y catálogo (L2) | `src/modules/articles/` |
| Cuentas, roles y cifrado (C1–C4) | `src/lib/auth/`, `src/lib/aliases.ts` |
| Archivos privados (C5) | `src/lib/uploads.ts` |
| Revisiones y subastas (A2–A4) | `src/modules/reviews/`, `src/modules/auctions/` |
| Pujas y cierre (K2) | `src/modules/bids/` |
| Chat y avisos (K0–K1) | `src/modules/chat/`, `src/modules/notifications/`, `src/server/socket/` |
| Datos ficticios | `prisma/seed.ts` |

## Qué se conserva en el árbol

| Recurso | Ubicación actual |
|---|---|
| Diagrama de arquitectura del monolito (editable, PNG, SVG) | `docs/architecture/monolito/arquitectura.drawio`, `arquitectura-monolito.*` |
| Modelo de datos y ERD del monolito | `docs/architecture/monolito/modelo-datos.*`, `schema.prisma` |
| C4 de componentes vigente | `docs/architecture/arquitectura-microservicios-componentes.*` |
| Evidencias y rendimiento del 1B | `docs/evidence/monolito-1b/` (no mezclar con las del 2B) |
| Fotografías del catálogo con autoría y licencia | `services/commercial/prisma/assets/` |
