#!/bin/sh
# One check per patch of ours, on the real source after apply.sh. Usage: sh run.sh <src> (node 24; npm ci here first).
# Not run here: ../check-host-invite-flow.test.ts (vitest, needs the whole monorepo installed).
export REPO=$(cd "$1" && pwd) || exit 1
cd "$(dirname "$0")" || exit 1
bad=0
c() { echo "== $*"; node --experimental-transform-types "$@" || { echo "FAILED: $*"; bad=1; }; }
for f in check-*.cjs; do c "$f"; done
c check-ics-feed.mjs "$REPO/packages/app-store/ics-feedcalendar/lib/CalendarService.ts"
c check-resend-invite.mjs "$REPO/packages/emails/lib/resendInviteTransport.ts"
c check-host-invite.mjs "$REPO/packages/emails/lib"
exit $bad
