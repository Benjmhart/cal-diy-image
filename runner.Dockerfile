# Replaces upstream's stages from "FROM node:22 AS builder-two" on: only Next's standalone server, its static files,
# a bundled app-store seed and the Prisma CLI for migrations go into the image, not the monorepo node_modules.
FROM builder AS assemble
ARG NEXT_PUBLIC_WEBAPP_URL=http://localhost:3000
WORKDIR /calcom
COPY --chmod=755 scripts scripts
RUN set -e; o=/out; s=apps/web/.next/standalone; \
  cp -a $s $o; cp -a apps/web/.next/static $o/apps/web/.next/static; cp -a apps/web/public $o/apps/web/public; \
  mkdir $o/prisma $o/scripts; cp -a packages/prisma/schema.prisma packages/prisma/migrations $o/prisma/; \
  cp scripts/wait-for-it.sh scripts/replace-placeholder.sh $o/scripts/; \
  node_modules/.bin/esbuild scripts/seed-app-store.ts --bundle --platform=node --target=node22 --format=cjs \
    --external:pg-native --log-level=warning --outfile=$o/scripts/seed-app-store.js; \
  npm install --prefix /prisma-cli --omit=dev --no-audit --no-fund --loglevel=error \
    prisma@$(node -p "require(\"./packages/prisma/package.json\").dependencies.prisma"); \
  cd $o && scripts/replace-placeholder.sh http://NEXT_PUBLIC_WEBAPP_URL_PLACEHOLDER $NEXT_PUBLIC_WEBAPP_URL; \
  grep -c localhost:3000 apps/web/server.js apps/web/.next/required-server-files.json || true; \
  du -sh $o $o/node_modules $o/apps/web/.next $o/apps/web/public /prisma-cli; ls $o $o/apps/web

FROM node:22-slim AS runner
RUN apt-get update && apt-get upgrade -y && apt-get install -y --no-install-recommends netcat-openbsd wget openssl \
  ca-certificates && rm -rf /var/lib/apt/lists/* && \
  rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /usr/local/bin/npm /usr/local/bin/npx \
    /usr/local/bin/corepack
WORKDIR /calcom
COPY --from=assemble --chown=node:node /out ./
COPY --from=assemble /prisma-cli /opt/prisma-cli
COPY --chmod=755 start.sh /calcom/start.sh
ARG NEXT_PUBLIC_WEBAPP_URL=http://localhost:3000
ENV NEXT_PUBLIC_WEBAPP_URL=$NEXT_PUBLIC_WEBAPP_URL \
  BUILT_NEXT_PUBLIC_WEBAPP_URL=$NEXT_PUBLIC_WEBAPP_URL \
  NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 PRISMA_HIDE_UPDATE_MESSAGE=1
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=30s --retries=5 CMD wget -q --spider http://localhost:3000 || exit 1
CMD ["/calcom/start.sh"]
