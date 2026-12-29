# Contexto de construcción: raíz del repositorio.
FROM node:24.24.0-bookworm-slim AS base
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /repo

# Capa idéntica en los cinco Dockerfile: Docker la construye una vez y la comparte.
FROM base AS deps
COPY package.json package-lock.json ./
COPY packages/contracts/package.json packages/contracts/
COPY packages/server/package.json packages/server/
COPY services/identity/package.json services/identity/
COPY services/commercial/package.json services/commercial/
COPY services/messaging/package.json services/messaging/
COPY services/audit/package.json services/audit/
COPY apps/web/package.json apps/web/
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --no-audit --no-fund

# También sirve de imagen de migración: conserva Prisma CLI, migraciones y seed.
FROM deps AS build
COPY tsconfig.base.json ./
COPY packages ./packages
COPY services/identity ./services/identity
# `prisma version` descarga los motores aquí: el contenedor de migración no tiene salida a Internet.
RUN npx prisma version \
  && npm run build:packages \
  && npm run generate --workspace=@pf/identity \
  && npm run build --workspace=@pf/identity

FROM build AS migrate
ENV NODE_ENV=production
WORKDIR /repo/services/identity
USER node
CMD ["node", "../../node_modules/prisma/build/index.js", "migrate", "deploy"]

FROM base AS prod-deps
COPY package.json package-lock.json ./
COPY packages/contracts/package.json packages/contracts/
COPY packages/server/package.json packages/server/
COPY services/identity/package.json services/identity/
COPY services/commercial/package.json services/commercial/
COPY services/messaging/package.json services/messaging/
COPY services/audit/package.json services/audit/
COPY apps/web/package.json apps/web/
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --omit=peer --ignore-scripts --no-audit --no-fund \
  --workspace=@pf/identity --workspace=@pf/server --workspace=@pf/contracts

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=prod-deps /repo ./
COPY --from=build /repo/packages/contracts/dist ./packages/contracts/dist
COPY --from=build /repo/packages/server/dist ./packages/server/dist
COPY --from=build /repo/services/identity/dist ./services/identity/dist
COPY --from=build /repo/services/identity/generated ./services/identity/generated
COPY services/identity/openapi.yaml ./services/identity/
# Volumen privado del servicio; el propietario node se hereda al crear el volumen.
RUN mkdir -p /data/private && chown node:node /data/private && chmod 700 /data/private
WORKDIR /repo/services/identity
USER node
CMD ["node", "dist/server.js"]
