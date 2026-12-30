# Contexto de construcción: raíz del repositorio.
FROM node:24.24.0-bookworm-slim AS base
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /repo

# Las etapas deps, packages, prod-deps y services son idénticas en todos los Dockerfile: BuildKit las
# ejecuta una sola vez y las comparte. Compilar en paralelo por servicio agota la memoria de un portátil.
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

FROM deps AS packages
# `prisma version` descarga los motores: el contenedor de migración no tiene salida a Internet.
RUN npx prisma version
COPY tsconfig.base.json ./
COPY packages ./packages
RUN npm run build:packages

# Dependencias de producción de cada servicio, por separado: ninguna imagen incluye las de otro.
FROM deps AS prod-deps
RUN --mount=type=cache,target=/root/.npm for service in identity commercial messaging audit; do \
    mkdir -p "/out/$service" \
    && tar --exclude=node_modules -cf - . | tar -xf - -C "/out/$service" \
    && (cd "/out/$service" && npm ci --omit=dev --omit=peer --ignore-scripts --no-audit --no-fund \
      --workspace="@pf/$service" --workspace=@pf/server --workspace=@pf/contracts) \
    || exit 1; \
  done

FROM packages AS services
COPY scripts/migrate.sh ./scripts/
COPY services ./services
RUN npm run generate && for service in identity commercial messaging audit; do \
    npm run build --workspace="@pf/$service" || exit 1; \
  done

# Contenedor de un solo uso: conserva Prisma CLI, migraciones y seed.
FROM services AS migrate
ENV NODE_ENV=production
WORKDIR /repo/services/commercial
USER node
CMD ["sh", "../../scripts/migrate.sh"]

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=prod-deps /out/commercial ./
COPY --from=packages /repo/packages/contracts/dist ./packages/contracts/dist
COPY --from=packages /repo/packages/server/dist ./packages/server/dist
COPY --from=services /repo/services/commercial/dist ./services/commercial/dist
COPY --from=services /repo/services/commercial/generated ./services/commercial/generated
COPY services/commercial/openapi.yaml ./services/commercial/
COPY services/commercial/openapi ./services/commercial/openapi
# Volumen privado del servicio; el propietario node se hereda al crear el volumen.
RUN mkdir -p /data/private && chown node:node /data/private && chmod 700 /data/private
WORKDIR /repo/services/commercial
USER node
CMD ["node", "dist/server.js"]
