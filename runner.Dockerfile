# Replaces the last stage ("FROM node:22 AS runner") of upstream's Dockerfile: same files, slim base, non-root.
FROM node:22-slim AS runner
WORKDIR /calcom
RUN chown node:node /calcom   # yarn start (turbo) creates /calcom/.turbo
RUN apt-get update && apt-get install -y --no-install-recommends netcat-openbsd wget openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY --from=builder-two --chown=node:node /calcom ./
ARG NEXT_PUBLIC_WEBAPP_URL=http://localhost:3000
ENV NEXT_PUBLIC_WEBAPP_URL=$NEXT_PUBLIC_WEBAPP_URL \
  BUILT_NEXT_PUBLIC_WEBAPP_URL=$NEXT_PUBLIC_WEBAPP_URL \
  NODE_ENV=production
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=30s --retries=5 CMD wget -q --spider http://localhost:3000 || exit 1
CMD ["/calcom/scripts/start.sh"]
