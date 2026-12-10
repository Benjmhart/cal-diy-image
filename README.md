# cal-diy-image

A smaller container image of [cal.diy](https://github.com/calcom/cal.diy) (MIT; the community fork of Cal.com), which
publishes no image of its own. Upstream's Dockerfile is used as is, except its last stage: `node:22-slim` instead of
`node:22`, running as the non-root `node` user (`runner.Dockerfile`).

- Image: `ghcr.io/benjmhart/cal.diy:<upstream commit>` (and `:latest`).
- Bump: put a new upstream commit in `CALDIY_COMMIT` and push; CI builds it, boots it against Postgres
  (`/auth/login` must answer), prints a Trivy report and pushes.
- Run: same environment as upstream (`DATABASE_URL`, `DATABASE_HOST`, `NEXTAUTH_SECRET`, `CALENDSO_ENCRYPTION_KEY`,
  `NEXT_PUBLIC_WEBAPP_URL`). If `NEXT_PUBLIC_WEBAPP_URL` differs from the built `http://localhost:3000`, the start
  script rewrites the built files once at start, so the container needs a writable `/calcom/apps/web`.

Upstream says cal.diy is for personal, non-production use.
