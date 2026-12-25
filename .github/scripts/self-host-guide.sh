#!/usr/bin/env bash
# Follows the Docker path of docs/self-host.md on a clean machine, command for command:
# install, setup code, setup, backup, restore, update, reset-key. Run from the repo root.
# (`-T` on exec and run only because CI has no terminal.)
set -euo pipefail

BASE=http://127.0.0.1:8787
say() { echo; echo "--- $*"; }
trap 'echo; echo "--- FAILED; the server log:"; docker compose logs fudd | grep -v "setup code" | tail -40' ERR

wait_for_server() {
  for _ in $(seq 1 60); do
    curl -fsS "$BASE/api/health" >/dev/null 2>&1 && return 0
    sleep 1
  done
  echo "the server did not answer within 60 seconds" >&2
  return 1
}
setup_code() { grep "setup code" | tail -1 | sed -E 's/.*setup code ([A-Z0-9]{4}-[A-Z0-9]{4}).*/\1/'; }
post() { curl -fsS -H "Content-Type: application/json" -X POST "$@"; }
status() { curl -s -o /dev/null -w "%{http_code}" "$@"; }

say "Install: docker compose up -d --build"
docker compose up -d --build
wait_for_server
[ "$(curl -fsS "$BASE/api/session" | jq -r .setup)" = false ]
[ "$(status "$BASE/")" = 200 ]

say "The server does not run as root, and only this machine can reach it"
[ "$(docker compose exec -T fudd id -u)" != 0 ]
docker compose port fudd 8787 | grep -q '^127\.0\.0\.1:8787$'

say "Setup code: docker compose logs fudd | grep \"setup code\""
code=$(docker compose logs fudd | setup_code)
[ -n "$code" ]
password="ci-$(openssl rand -hex 8)"
token=$(post "$BASE/api/setup" -d "{\"code\":\"$code\",\"password\":\"$password\",\"currency\":\"USD\",\"app\":\"ci\"}" | jq -r .token)
auth=(-H "Authorization: Bearer $token")
[ "$(curl -fsS "$BASE/api/session" | jq -r '.setup, .currency' | tr '\n' ' ')" = "true USD " ]
[ "$(status "$BASE/api/categories")" = 401 ]

category=$(curl -fsS "${auth[@]}" "$BASE/api/categories" | jq -r '.categories[0].id')
add() { post "${auth[@]}" "$BASE/api/payments" -d "{\"amountMinor\":$1,\"categoryId\":\"$category\"}" >/dev/null; }
payments() { curl -fsS "${auth[@]}" "$BASE/api/payments" | jq '.payments | length'; }

say "Back up with Docker"
add 100
docker compose exec -T fudd node dist/cli.js backup /data/fudd-backup.db
docker compose cp fudd:/data/fudd-backup.db ./fudd-guide-test.db
docker compose exec -T fudd rm /data/fudd-backup.db
[ -s ./fudd-guide-test.db ]
add 200
[ "$(payments)" = 2 ]

say "Restore"
docker compose stop fudd
docker compose run --rm --no-deps -T -v "$PWD/fudd-guide-test.db:/restore.db:ro" --entrypoint sh fudd \
  -c 'cp /restore.db /data/fudd.db && rm -f /data/fudd.db-wal /data/fudd.db-shm'
docker compose start fudd
wait_for_server
[ "$(payments)" = 1 ]

say "Update to a new version: docker compose up -d --build keeps the data"
docker compose up -d --build --force-recreate
wait_for_server
[ "$(payments)" = 1 ]

say "Forgot the sign-in key: reset-key"
code=$(docker compose exec -T fudd node dist/cli.js reset-key | setup_code)
[ -n "$code" ]
[ "$(curl -fsS "$BASE/api/session" | jq -r .setup)" = false ]
[ "$(status "${auth[@]}" "$BASE/api/categories")" = 401 ]
token=$(post "$BASE/api/setup" -d "{\"code\":\"$code\",\"password\":\"$password-2\",\"app\":\"ci\"}" | jq -r .token)
auth=(-H "Authorization: Bearer $token")
[ "$(curl -fsS "$BASE/api/session" | jq -r .currency)" = USD ]
[ "$(payments)" = 1 ]

say "The container's own health check"
id=$(docker compose ps -q fudd)
for _ in $(seq 1 90); do
  [ "$(docker inspect --format '{{.State.Health.Status}}' "$id")" = healthy ] && break
  sleep 1
done
[ "$(docker inspect --format '{{.State.Health.Status}}' "$id")" = healthy ]

docker compose down -v >/dev/null 2>&1
rm -f ./fudd-guide-test.db
say "The guide's Docker steps all work"
