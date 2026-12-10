# cal-diy-image

A small container image of [cal.diy](https://github.com/calcom/cal.diy) (MIT; the community fork of Cal.com), which
publishes no image of its own. Upstream's Dockerfile builds the app as is; its last two stages are replaced
(`runner.Dockerfile`) so the image holds only Next's standalone server, not the monorepo's node_modules.

- Image: `ghcr.io/benjmhart/cal.diy:<upstream commit>` (and `:latest`). About 400 MB compressed, 1.5 GB on disk
  (upstream's layout on `node:22-slim` was 1.24 GB / 6.2 GB).
- Contents: `node:22-slim` with Debian updates applied (`apt-get upgrade`), running as the non-root `node` user;
  `/calcom` = `apps/web/.next/standalone` plus `.next/static` and `public`, owned by `node`; the Prisma schema and
  migrations in `/calcom/prisma`; the Prisma CLI (same version as upstream) in `/opt/prisma-cli`; upstream's
  `scripts/seed-app-store.ts` bundled with esbuild into one file, `/calcom/scripts/seed-app-store.js`.
- Start (`start.sh`, upstream's `scripts/start.sh` for this layout): rewrite the built URL if
  `NEXT_PUBLIC_WEBAPP_URL` changed, wait for `DATABASE_HOST`, `prisma migrate deploy`, seed the app store (idempotent:
  creates or updates the `App` rows), then `node apps/web/server.js` on port 3000. Migrations and seed run on every
  start, in the same container; nothing else to run.
- Environment: as upstream: `DATABASE_URL`, `DATABASE_DIRECT_URL`, `DATABASE_HOST` (`host:port`, for the wait),
  `NEXTAUTH_SECRET`, `CALENDSO_ENCRYPTION_KEY`, `NEXT_PUBLIC_WEBAPP_URL`; app keys (Google, Microsoft, ...) as in
  upstream's `.env.appStore`. If `NEXT_PUBLIC_WEBAPP_URL` differs from the built `http://localhost:3000`, the files
  under `/calcom/apps/web/.next` and `public` are rewritten at start, so do not mount `/calcom` read-only.
- Bump: put a new upstream commit in `CALDIY_COMMIT` and push. CI builds it, boots it against Postgres and checks that
  `/auth/login` answers, every migration is applied, the `App` table is seeded and a `/_next/static` asset loads;
  prints a Trivy report (HIGH/CRITICAL with a fix; report only) with totals, then pushes.

Upstream says cal.diy is for personal, non-production use.
