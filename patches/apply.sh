#!/bin/sh
# Applies open upstream security PRs (diffs verbatim, from `gh pr diff`) to the calcom/cal.diy checkout in the current
# directory, then lets yarn settle the lockfile. Checked on ae027bb. PR heads:
#   #30675 0002b0be  cross-spawn (lockfile only)      #30467 50df22f8  20 pinned resolutions, axios
#   #30471 74480bb5  5 web dependencies               #30473 648141f1  build/test/API dependencies
#   #30627 38308942  BookingPageTagManager XSS        #30628 7dfb4543  OAuth state CSRF, credential authz, redirect,
#                                                                      availability CSRF (includes #30627 verbatim)
#   #30379 37da1152  random part in booking UIDs     #30482 d2bf1500  nodemailer 7.0.12 -> 10.1.4 (addressparser DoS:
#   (UIDs were username+slot+ms: guessable)                            booker name bypasses sanitizeDisplayName)
# Where they overlap: #30473 bumps lines next to #30467's in two package.json files, so it applies with no context
# (-C0); #30628's BookingPageTagManager files are #30627's, so they are skipped; yarn.lock hunks that clash with an
# earlier PR's are dropped and `yarn install --mode=update-lockfile` (what each PR ran) re-resolves the rest.
# Ours, not upstream's: #30628's new signOAuthState({ fromApp: false }) calls fail the build's type check on ae027bb
# (IntegrationOAuthCallbackState requires onErrorReturnTo since upstream #28083; the PR's own type-check CI was
# skipped), so signOAuthState and stripe add.ts take a Partial, and its route test builds a NextRequest
# (local-30628-types.diff; same runtime: a missing onErrorReturnTo
# falls back to the default page in getSafeRedirectUrl).
# Ours, not upstream's: websocket-driver pinned 0.7.5 -> 0.8.3 (latest on npm; CRITICAL CVE-2026-140004 and others).
# Ours: vite resolution 6.4.5 (#30473) -> 6.4.6 (CRITICAL CVE-2026-140097; found by the weekly rescan 2026-12-16).
# Ours, no upstream PR (reported privately, if Ben agrees): sanitizeDisplayName's lazy regex left everything after a
# booker name's first " <" unsanitized, and a newline in the name skipped it entirely, so a name like
# "q <x@evil.test>, y" added a recipient to the booking emails (live since Resend SMTP). Greedy name, address
# without angle brackets, [\s\S] for newlines (local-sanitize-display-name.diff).
# Ours, no upstream PR: next-auth's email (magic-link) provider was always on, so anyone could create an account by
# email and Ben's address signed in without password or TOTP; and the session cookie was SameSite=None on https, so any
# site could POST to tRPC as Ben (tRPC parses text/plain bodies as JSON; no Origin check) and frame his pages. Provider
# removed (its only caller is the post-signup verify page; signups are off), cookie Lax (local-auth-hardening.diff).
# Ours, no upstream PR: /api/integrations/intercom/get (no login needed, app need not be installed) put ?url= raw into
# an inline <script> served as text/html: reflected XSS on our origin. Handler unexported (local-intercom-get.diff).
# Ours, no upstream PRs, round-3 audit 2026-12-24 (cal-diy-security findings/2026-12-24/audit-r3-*, checks in
# audit-r3 F-fixes): guests max 10 and none via a hidden field; ics names without CR/LF/";: (ATTENDEE/VEVENT
# injection); i18n cache keyed on known locales; /api/book/event drops internal fields (noEmail, appsStatus,
# luckyUsers, recurring-only, metadata.videoCallUrl); /api/link one answer for every bad token (padding oracle);
# sendVerifyEmailCode mails only when a code is needed; reserveSlot only a future slot within the event's length.
# /api/book/recurring-event: only recurring types, at most recurringEvent.count, one type, every occurrence
# availability-checked (upstream checked only the first), recurringCount from the series length.
# Ours, not security: booking mails with an invite go through Resend's HTTP API when Resend is the mail host, because
# its SMTP relay drops method=REQUEST and empties event.ics (resend/resend-go#179); SMTP stays the fallback
# (local-resend-invite.diff, check: check-resend-invite.mjs).
# Ours, not security: the ICS feed's repeating events run from their own start, not from the day being asked about, so
# booking no longer refuses slots the page offers. Upstream #30346; PRs #30360 and #30519 (open) make the same change
# plus a rewrite and the CalDAV service, which we don't use (local-ics-feed-recurrence.diff, check: check-ics-feed.mjs).
set -e
p=$(dirname "$0")
git apply --exclude=yarn.lock "$p/30675.diff" "$p/30467.diff" "$p/30471.diff"
git apply -C0 --exclude=yarn.lock "$p/30473.diff"
git apply --exclude=yarn.lock "$p/30627.diff"
git apply --exclude=yarn.lock --exclude='packages/app-store/BookingPageTagManager*' "$p/30628.diff"
git apply "$p/local-30628-types.diff"
git apply --exclude=yarn.lock "$p/30379.diff" "$p/30482.diff"
git apply "$p/local-sanitize-display-name.diff"
git apply "$p/local-auth-hardening.diff"
git apply "$p/local-intercom-get.diff"
for n in booking-guests ics-names i18n-cache book-event-body link-oracle verify-email-relay reserve-slot-span \
  recurring-event-body resend-invite ics-feed-recurrence host-invite; do
  git apply "$p/local-$n.diff"
done
grep -q '"websocket-driver": "0.7.5"' package.json
sed -i 's/"websocket-driver": "0.7.5"/"websocket-driver": "0.8.3"/' package.json
grep -q '"vite": "6.4.5"' package.json
sed -i 's/"vite": "6.4.5",/"vite": "6.4.6",/' package.json   # root resolutions only (it ends with a comma there)
for n in 30675 30467 30471 30473 30628 30482; do
  git apply --reject --include=yarn.lock "$p/$n.diff" 2>/dev/null || true   # hunks clashing with an earlier PR: dropped
  echo "#$n yarn.lock hunks dropped: $(grep -c '^@@' yarn.lock.rej 2>/dev/null || echo 0)"; rm -f yarn.lock.rej
done
node .yarn/releases/yarn-*.cjs install --mode=update-lockfile >/dev/null
git diff --stat
