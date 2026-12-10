#!/bin/sh
# Upstream scripts/start.sh for the standalone layout: rewrite the built URL if it changed, migrate, seed the app store,
# start the server.
set -ex
cd /calcom
scripts/replace-placeholder.sh "$BUILT_NEXT_PUBLIC_WEBAPP_URL" "$NEXT_PUBLIC_WEBAPP_URL"
scripts/wait-for-it.sh "$DATABASE_HOST" -- echo "database is up"
node /opt/prisma-cli/node_modules/prisma/build/index.js migrate deploy --schema /calcom/prisma/schema.prisma
node scripts/seed-app-store.js
exec node apps/web/server.js
