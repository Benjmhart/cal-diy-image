#!/bin/bash
# Boot test for the image: start it against the Postgres container "database" on the docker network "stack" (as
# upstream's docker-compose), then check: /auth/login answers, every migration is applied, the App table is seeded,
# a /_next/static asset loads, and a booking completes (a user and event type inserted by SQL, booked through
# POST /api/book/event, the Booking row read back). Usage: boot-test.sh IMAGE. Leaves the container "cal" running.
set -euo pipefail
img=$1
: "${PGUSER:=unicorn_user}" "${PGPASS:=magical_password}" "${PGDB:=calendso}"
port=${HOSTPORT:-3000}; url=http://localhost:$port
q() { docker exec database psql -U "$PGUSER" -d "$PGDB" -v ON_ERROR_STOP=1 -qtAc "$1"; }

docker run -d --name cal --network stack -p $port:3000 \
  -e DATABASE_HOST=database:5432 \
  -e DATABASE_URL="postgresql://$PGUSER:$PGPASS@database/$PGDB" \
  -e DATABASE_DIRECT_URL="postgresql://$PGUSER:$PGPASS@database/$PGDB" \
  -e NEXTAUTH_SECRET="$(openssl rand -hex 32)" -e CALENDSO_ENCRYPTION_KEY="$(openssl rand -hex 16)" \
  "$img"
up=
for i in $(seq 1 90); do
  code=$(curl -o /dev/null -s -w '%{http_code}' $url/auth/login || true)
  if [ "$code" = 200 ] || [ "$code" = 307 ]; then up=1; echo "up after $((i*5)) s"; break; fi
  sleep 5
done
docker logs cal 2>&1 | tail -40
[ -n "$up" ]

m=$(q 'select count(*) from _prisma_migrations where finished_at is not null')
pending=$(q 'select count(*) from _prisma_migrations where finished_at is null')
dirs=$(docker run --rm --entrypoint sh "$img" -c 'ls -d /calcom/prisma/migrations/*/ | wc -l')
apps=$(q 'select count(*) from "App"')
echo "migrations applied: $m of $dirs (unfinished: $pending); app-store rows: $apps"
[ "$m" = "$dirs" ] && [ "$pending" = 0 ] && [ "$apps" -gt 0 ]

asset=$(curl -sL $url/auth/login | grep -o '/_next/static/[^"]*\.js' | head -1)
code=$(curl -o /dev/null -s -w '%{http_code}' "$url$asset")
echo "static asset $asset: $code"
[ -n "$asset" ] && [ "$code" = 200 ]

# A booking: user with Mon-Fri 09:00-17:00 (Europe/London) working hours and a 30-minute event type, as upstream's
# scripts/seed-utils.ts createUserAndEventType does; booked for 12:00 UTC on a weekday at least two days ahead.
uid=$(q "insert into users (uuid, email, username, name, \"emailVerified\", \"completedOnboarding\", locale, \"timeZone\")
  values (gen_random_uuid(), 'boot@example.com', 'boot', 'Boot Test', now(), true, 'en', 'Europe/London') returning id")
sid=$(q "insert into \"Schedule\" (\"userId\", name) values ($uid, 'Working Hours') returning id")
q "insert into \"Availability\" (\"scheduleId\", days, \"startTime\", \"endTime\")
  values ($sid, '{1,2,3,4,5}', '09:00', '17:00'); update users set \"defaultScheduleId\" = $sid where id = $uid" >/dev/null
eid=$(q "insert into \"EventType\" (title, slug, length, \"userId\") values ('Boot', 'boot', 30, $uid) returning id")
q "insert into \"_user_eventtype\" (\"A\", \"B\") values ($eid, $uid)" >/dev/null
code=$(curl -o /dev/null -s -w '%{http_code}' $url/boot/boot)
echo "booking page /boot/boot: $code"
[ "$code" = 200 ]
day=2; while [ "$(date -u -d "+$day days" +%u)" -gt 5 ]; do day=$((day+1)); done
start=$(date -u -d "+$day days" +%Y-%m-%dT12:00:00.000Z); end=$(date -u -d "+$day days" +%Y-%m-%dT12:30:00.000Z)
resp=$(curl -s -w '\n%{http_code}' -H 'Content-Type: application/json' $url/api/book/event -d "{\"eventTypeId\": $eid,
  \"start\": \"$start\", \"end\": \"$end\", \"timeZone\": \"Europe/London\", \"language\": \"en\", \"metadata\": {},
  \"responses\": {\"name\": \"Boot Guest\", \"email\": \"guest@example.com\"}}")
echo "booking $start: ${resp: -3} ${resp:0:300}"
[ "${resp: -3}" = 200 ]
b=$(q "select status from \"Booking\" where \"eventTypeId\" = $eid and \"startTime\" = '$start'")
echo "Booking row status: $b"
[ "$b" = accepted ]
