# fudd

**See where your money goes each month.** Add a payment in two taps, pick a category, and fudd shows the month's total and what each category took. You run it on your own server, so your payments stay with you.

Status: **first public release**. It is small on purpose: payments, categories and a monthly view. No budgets, no bank sync, no accounts.

![The fudd web app: the month's total, spending by category and the payment list](docs/images/web.png)

<p>
  <img src="docs/images/android-add.png" alt="The Android app's add payment screen with a number pad" width="260">
  <img src="docs/images/android-history.png" alt="The Android app's history screen with the month's total and payments" width="260">
</p>

## What you get

- **A web app and an Android app** that show the same data. A change in one shows in the other within a second, with no refresh.
- **An MCP endpoint**, so an AI app such as Claude can add and read payments for you ("add 480 for lunch").
- **One person, one sign-in key.** No accounts, no email. You choose the key at setup.
- **Your currency.** Pick one of 36 at setup.
- **One file.** Everything is in one SQLite database, and one command [backs it up](docs/self-host.md#back-up-and-restore) while fudd runs.
- **Dark and light themes.**

## Install

You need a machine that stays on (a small VPS, a home server, a Raspberry Pi 4) and Docker with Compose 2.24 or newer.

```sh
git clone https://github.com/stack127labs/fudd.git && cd fudd
docker compose up -d --build
docker compose logs fudd | grep "setup code"
```

Open `http://127.0.0.1:8787`, enter the setup code, choose your sign-in key and your currency. That is the whole setup.

The full guide is **[docs/self-host.md](docs/self-host.md)**: install without Docker, HTTPS or a private network such as Tailscale, updates, backup and restore, and what to do when you forget the sign-in key.

## Android app

Download `fudd.apk` from the [latest release](https://github.com/stack127labs/fudd/releases/latest) and install it. Open it, enter your server's address and your sign-in key. The app tells you when a newer version is out and installs it for you.

The app needs your server to be reachable from your phone: a domain with HTTPS, or a private network.

## AI apps (MCP)

In the web app, open Settings and make a key under "Keys for AI apps". Then add `https://your-fudd-address/mcp` to your AI app as a remote MCP server with the header `Authorization: Bearer <your key>`. The tools are listed in [docs/api.md](docs/api.md#mcp).

## How it is built

| Part | Folder | What it is |
| --- | --- | --- |
| Server | `apps/api` | Node 22, TypeScript, Hono, SQLite (better-sqlite3). Serves the JSON API at `/api`, MCP at `POST /mcp` and the built web app at `/`. |
| Web app | `apps/web` | React and TanStack Query, plain CSS. Built into `apps/web/dist`, which the server serves. |
| Android app | `apps/android` | Kotlin and Jetpack Compose. Talks to the server's API. |

- [docs/api.md](docs/api.md) is the API contract: sign-in, routes, objects, errors, MCP tools.
- [docs/ui-rules.md](docs/ui-rules.md) is the UI rules both apps follow.
- `design/` holds the mockups the apps are built to match.

## Develop

Needs Node 22 and pnpm 10. The Android app also needs JDK 17 and the Android SDK (platform 36).

```sh
pnpm -C apps/api install
pnpm -C apps/web install
pnpm -C apps/api dev        # server with reload on http://127.0.0.1:8787; prints the setup code
pnpm -C apps/web dev        # web app with reload; sends /api calls to the server
```

Sample data, into a database file of your choice (point the server at it with `FUDD_DB_PATH`):

```sh
pnpm -C apps/api seed:demo --db ./data/demo.db
```

Run it the way an install does:

```sh
pnpm -C apps/web build && pnpm -C apps/api build
pnpm -C apps/api start      # http://127.0.0.1:8787
```

Tests:

```sh
pnpm -C apps/api test && pnpm -C apps/api typecheck
pnpm -C apps/web test && pnpm -C apps/web test:e2e && pnpm -C apps/web typecheck
cd apps/android && ./gradlew testDebugUnitTest lintDebug
```

### Android

```sh
cd apps/android
cp local.properties.example local.properties   # set sdk.dir
./gradlew assembleDebug
```

The APK is `apps/android/app/build/outputs/apk/debug/app-debug.apk`. From the emulator, a server on your computer is `http://10.0.2.2:8787`.

Android only installs an update that is signed with the same key as the app already on the phone. So a phone with the official build cannot take a build you signed, and the other way round: uninstall first when you switch. To publish your own builds, make a signing key, set the `fudd.store*` lines in `local.properties`, set `fudd.releaseRepo` to your fork, and run `node publish.mjs`. It writes `fudd.apk` and `android.json` to `apps/android/build/release/` for a GitHub Release, and to the server's `FUDD_APP_DIR` so your own server can offer the build.

## Licence

fudd is free software under the [GNU Affero General Public License v3.0](LICENSE).

The look of the Android app is inspired by [Buckwheat](https://github.com/danilkinkin/buckwheat). fudd shares no code with it.
