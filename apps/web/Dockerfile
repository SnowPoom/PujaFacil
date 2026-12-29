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

FROM deps AS build
COPY tsconfig.base.json ./
COPY packages/contracts ./packages/contracts
COPY apps/web ./apps/web
RUN npm run build --workspace=@pf/contracts && npm run build --workspace=@pf/web

FROM nginxinc/nginx-unprivileged:1.31.7-alpine3.24 AS runtime
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
