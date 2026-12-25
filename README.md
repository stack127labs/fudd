# fudd

A personal app to record payments and see where the money goes each month.

| Part | Folder | What it is |
| --- | --- | --- |
| API + MCP | `apps/api` | Node server. Stores everything in one SQLite file. Serves the REST API at `/api`, the MCP endpoint at `POST /mcp`, and the built web app at `/`. |
| Web app | `apps/web` | React app. Built into `apps/web/dist`, which the API serves. |
| Android app | `apps/android` | Kotlin + Jetpack Compose app. Talks to the API. |

All three stay in step: a change made in one app shows in the others within a second, with no refresh (`GET /api/events` in `docs/api.md`).

- `docs/api.md` is the API contract: routes, objects, errors and MCP tools.
- `docs/ui-rules.md` is the UI rules for both apps.
- `design/` holds the approved mockups. The apps are built to match them.

## Setup

Needs Node 22 and pnpm 10. The Android app also needs JDK 17 and the Android SDK (platform 36).

```sh
cp .env.example .env        # then set FUDD_API_TOKEN to a long random value
pnpm -C apps/api install
pnpm -C apps/web install
```

`FUDD_API_TOKEN` is the one secret. It protects the API, the web app and MCP. Never commit `.env`.

## Run for real

```sh
pnpm -C apps/web build      # writes apps/web/dist
pnpm -C apps/api build
pnpm -C apps/api start      # http://127.0.0.1:8787
```

Open `http://127.0.0.1:8787`. The browser asks for a user name and password: any user name, and the token as the password.

The server listens on `127.0.0.1` only. Set `HOST=0.0.0.0` to reach it from other devices. The database is `apps/api/data/fudd.db`; back up that file to back up everything.

## Where it runs

The live copy runs on the homelab at `https://fudd.ravitejaknts.com`. The name points to the homelab's Tailscale address, so it opens only on devices connected to Tailscale. The browser asks for a user name and password: any user name, and the token as the password.

| What | Where |
| --- | --- |
| Checkout | `homelab:/srv/data/projects/fudd` |
| Service | systemd user unit `fudd.service` ([deploy/homelab/fudd.service](deploy/homelab/fudd.service)); starts at boot and restarts after a crash |
| Settings | `homelab:/srv/data/projects/fudd/.env` (mode 600, not in git): `FUDD_API_TOKEN`, `HOST=100.86.117.125`, `PORT=8790`, `FUDD_TIMEZONE` |
| Database | `homelab:/srv/data/projects/fudd/apps/api/data/fudd.db` (with its `-wal` and `-shm` files) |
| Android builds | `homelab:/srv/data/projects/fudd/apps/api/data/app` |
| Address | Caddy on the homelab (`/srv/docker/caddy/Caddyfile`) sends `fudd.ravitejaknts.com` to `100.86.117.125:8790` and refuses callers from outside Tailscale. DNS is an `A` record at Cloudflare, DNS only |

To put a change live, push it, then run this on the MacBook Pro:

```sh
deploy/homelab/deploy.sh
```

It builds the server and the web app on the Mac (the homelab has little memory), pulls the homelab checkout to the pushed commit, copies the two build folders, installs the server's packages and restarts the service. Check it with:

```sh
ssh homelab 'XDG_RUNTIME_DIR=/run/user/$(id -u) systemctl --user status fudd.service --no-pager | head -5'
ssh homelab 'journalctl --user -u fudd.service -n 30 --no-pager'
```

## Develop

```sh
pnpm -C apps/api dev        # API with reload, port 8787
pnpm -C apps/web dev        # web app with reload; sends /api calls to the API with the token from .env
```

Sample data, into a database file of your choice:

```sh
pnpm -C apps/api seed:demo --db ./data/demo.db
```

## Android

```sh
cd apps/android
cp local.properties.example local.properties   # set sdk.dir, fudd.apiBaseUrl, fudd.apiToken
./gradlew assembleDebug
```

The APK is `apps/android/app/build/outputs/apk/debug/app-debug.apk`. The server address and the token are built into the APK, so do not share the file. From the emulator, the computer is `http://10.0.2.2:8787`.

### Updating the app on the phone

The app updates itself from the server. After changing the Android code:

```sh
cd apps/android
JAVA_HOME=/path/to/jdk17 node publish.mjs
```

This raises the build number in `version.properties`, builds a signed release APK and puts it in `apps/api/data/app`. With `fudd.appRemote=homelab:/srv/data/projects/fudd/apps/api/data/app` in `local.properties` it also copies the build to the homelab, which is the server the phone uses. The next time the app opens on the phone it shows a download button next to the gear; one tap installs the new build.

Android only accepts an update signed with the same key as the installed app. The key is `apps/android/keystore/fudd-release.jks`, with its password in `local.properties` (`fudd.storeFile`, `fudd.storePassword`, `fudd.keyAlias`, `fudd.keyPassword`). Both are git-ignored, so keep a copy somewhere safe. If the key is lost, make a new one, uninstall the app from the phone once and install the new build by hand; the data is on the server, so nothing is lost.

## MCP

Point an MCP client at `https://fudd.ravitejaknts.com/mcp` (Streamable HTTP; `http://127.0.0.1:8787/mcp` for a local run) with the header `Authorization: Bearer <FUDD_API_TOKEN>`. The tools are listed in `docs/api.md`. The client has to be on a device connected to Tailscale; a cloud service cannot reach this address.

## Tests

```sh
pnpm -C apps/api test && pnpm -C apps/api typecheck
pnpm -C apps/web test && pnpm -C apps/web test:e2e && pnpm -C apps/web typecheck
cd apps/android && ./gradlew testDebugUnitTest lintDebug
```
