#!/bin/sh
# Contenedor migrate-<servicio>: aplica migraciones con el rol migrador y, si se pide, el seed.
# Se ejecuta en el directorio del servicio. No usa `db push` ni corre en las réplicas de la aplicación.
set -eu
node ../../node_modules/prisma/build/index.js migrate deploy
if [ "${DEMO_SEED:-false}" = "true" ]; then
  node --import tsx prisma/seed.ts
fi
