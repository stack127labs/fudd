#!/usr/bin/env bash
# Deploys the fudd server and web app to the homelab. Run it on the MacBook Pro, from any folder:
#
#   deploy/homelab/deploy.sh
#
# It builds here (the homelab has little memory), then on the homelab: pulls the checkout to
# the pushed commit, copies the two build folders, installs the server's packages, installs
# the systemd unit and restarts the service. Push your commits first: the homelab pulls them.
# The Android app is published separately with apps/android/publish.mjs.
set -euo pipefail

HOST="${FUDD_DEPLOY_HOST:-homelab}"
DIR="${FUDD_DEPLOY_DIR:-/srv/data/projects/fudd}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SSH=(ssh -o BatchMode=yes -o ConnectTimeout=15 "$HOST")

echo "deploy: building the server and the web app"
pnpm -C "$ROOT/apps/api" install --frozen-lockfile >/dev/null
pnpm -C "$ROOT/apps/api" build
pnpm -C "$ROOT/apps/web" install --frozen-lockfile >/dev/null
pnpm -C "$ROOT/apps/web" build >/dev/null

echo "deploy: updating the checkout on $HOST"
"${SSH[@]}" "GIT_TERMINAL_PROMPT=0 git -C '$DIR' pull --ff-only --quiet && git -C '$DIR' log --oneline -1"

echo "deploy: copying the builds"
rsync -az --delete -e "ssh -o BatchMode=yes" "$ROOT/apps/api/dist/" "$HOST:$DIR/apps/api/dist/"
rsync -az --delete -e "ssh -o BatchMode=yes" "$ROOT/apps/web/dist/" "$HOST:$DIR/apps/web/dist/"

echo "deploy: installing packages, the unit, and restarting"
"${SSH[@]}" "set -e
  export XDG_RUNTIME_DIR=/run/user/\$(id -u) CI=true
  cd '$DIR/apps/api'
  nice -n 10 corepack pnpm@10 install --prod --frozen-lockfile >/dev/null
  mkdir -p ~/.config/systemd/user
  if ! cmp -s '$DIR/deploy/homelab/fudd.service' ~/.config/systemd/user/fudd.service; then
    cp '$DIR/deploy/homelab/fudd.service' ~/.config/systemd/user/fudd.service
    systemctl --user daemon-reload
  fi
  systemctl --user enable --quiet fudd.service
  systemctl --user restart fudd.service
  for i in 1 2 3 4 5 6 7 8 9 10; do
    sleep 1
    if curl -fsS -m 3 \"http://\$(grep -E '^HOST=' '$DIR/.env' | cut -d= -f2):\$(grep -E '^PORT=' '$DIR/.env' | cut -d= -f2)/api/health\" >/dev/null 2>&1; then
      echo 'deploy: the server answers'; exit 0
    fi
  done
  echo 'deploy: the server did not answer within 10 seconds' >&2
  systemctl --user status fudd.service --no-pager -n 15 >&2 || true
  exit 1"
