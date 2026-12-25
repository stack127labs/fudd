# fudd API contract

One Node server (`apps/api`) serves the JSON API, the MCP endpoint and the built web app. The Android app, the web app and the MCP tools all use the same data through it.

## Configuration

Read from the environment. In development the server loads `../../.env` (the repo root `.env`) if the variables are not already set. Nothing is required: a fresh install starts with no settings at all.

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8787` | Listen port. |
| `HOST` | `127.0.0.1` | Listen address. Set `0.0.0.0` to accept connections from other devices. |
| `FUDD_DB_PATH` | `./data/fudd.db` | SQLite file, relative to `apps/api`. Created on first start. |
| `FUDD_TIMEZONE` | the server machine's time zone | IANA time zone used when a request sends no `tz` (MCP tools mostly). |
| `FUDD_TRUST_PROXY` | `0` | Set `1` when a reverse proxy sits in front. The server then reads the visitor's address from `X-Forwarded-For` (last entry) and https from `X-Forwarded-Proto`. Leave `0` otherwise: anyone could fake those headers. |
| `FUDD_WEB_DIST` | `../web/dist` | Built web app to serve. If the folder is missing, only the API is served. |
| `FUDD_APP_DIR` | `./data/app` | Optional folder with an Android build this server offers (`android.apk` and `android.json`), relative to `apps/api`. Written by `apps/android/publish.mjs`. Empty for most installs: the app updates from GitHub Releases. |

There is no secret in the environment. The sign-in key is chosen in the browser at setup and stored hashed in the database.

## Auth

fudd is for one person. There are no accounts, names or emails: one install has one **sign-in key** (a password the person chooses).

### Setup

A new install has no sign-in key. While that is so:

- At every start the server prints `fudd: setup code XXXX-XXXX` in its log. The code is 8 characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, shown with a dash in the middle, made once and kept in the database until it is used. The dash and letter case do not matter when it is typed.
- Every route that needs sign-in answers `401` `unauthorized`.

`POST /api/setup` (no sign-in needed) finishes setup:

```json
{ "code": "K7QM-2XPA", "password": "a sign-in key", "currency": "INR" }
```

- `password`: 8 to 200 characters. `currency`: a code from [Currencies](#currencies). When the install already has a currency (after `reset-key`), `currency` may be left out and is ignored if sent.
- `201`: setup is done and the caller is signed in exactly as after `POST /api/sign-in` with the same extra fields (`app`).
- `403` `wrong_setup_code` (`That setup code is wrong.`), `409` `already_set_up` (`This fudd is already set up.`), `400` `validation_error`.

The password is stored only as a salted scrypt hash. The setup code is deleted when setup succeeds.

### Session state

`GET /api/session` needs no sign-in. The apps call it first.

```json
{ "setup": true, "signedIn": true, "currency": "INR", "version": "1.8.0" }
```

- `setup`: false until the sign-in key has been chosen.
- `signedIn`: whether this request carried a valid session or key.
- `currency`: the install's currency, or `null` before setup. Not secret.
- `version`: the server's version (`version` in `apps/api/package.json`).

### Sign in

`POST /api/sign-in` (no sign-in needed):

```json
{ "password": "a sign-in key" }
```

- From a browser (no `app` field): `200` `{ "signedIn": true }` and a cookie `fudd_session`, `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age` 90 days, and `Secure` when the request came over https. The web app never sees the token.
- From an app, send `"app": "android"` (any name of 1 to 40 characters): `200` `{ "token": "fudd_s_…" }` and no cookie. The app sends it as `Authorization: Bearer <token>`.
- `401` `wrong_password` (`That sign-in key is wrong.`). `409` `not_set_up` (`Finish setup in the browser first.`) before setup.

A session is 32 random bytes; the server stores only its SHA-256. Using a session keeps it alive; one that is unused for 90 days stops working. At most 20 sessions exist; the oldest unused one is dropped for a new one. A browser in use gets the cookie again with a new `Max-Age` (at most once a minute), so the cookie lasts as long as the session.

A sign-in or a key change is checked against the stored key once more at the moment it takes effect: one that was still being checked when the key changed or `reset-key` ran gets `401` `wrong_password`.

`POST /api/sign-out`: ends the session that made the request and clears the cookie. `204`, also when not signed in.

`POST /api/password` (session only) changes the sign-in key:

```json
{ "current": "the old key", "new": "the new key" }
```

`204`. Every other session ends; the one that made the request stays. Keys for AI apps stay. `401` `wrong_password` when `current` is wrong.

### Limits on guessing

`POST /api/setup`, `POST /api/sign-in` and `POST /api/password` together allow 5 failed tries a minute per visitor address and 30 a minute in total. Past that: `429` `too_many_tries` (`Too many tries. Wait a minute.`) with `Retry-After`. Successful calls do not count.

### Every other route

Every route except `GET /api/health`, `GET /api/session`, `POST /api/setup`, `POST /api/sign-in`, `POST /api/sign-out` and the web app's own pages and files needs one of:

- the `fudd_session` cookie (browsers), or
- `Authorization: Bearer <token>` with a session token (`fudd_s_…`) or a key (`fudd_k_…`).

Otherwise `401` `unauthorized` (`Sign in first.`), with no `WWW-Authenticate` header. The web app's pages and files are served to anyone: they hold no data, and the web app shows its own sign-in screen.

Sign-in is checked when a request's headers arrive and again once its body is here, right before the write. A request whose session or key ended in between (sign-out, a key change, `reset-key`, a deleted key) gets `401` `unauthorized` and changes nothing. An MCP tool call in that state answers with the tool error `Sign in first.`

Compare secrets in constant time.

### Keys for AI apps and scripts

A key lets an MCP client or a script use fudd without the sign-in key. It can do everything a signed-in person can, on `/mcp` and on `/api`, except the routes marked "session only": those answer a key with `403` `key_not_allowed` (`Use the app for this.`).

- `GET /api/keys` (session only): `200` `{ "keys": [{ "id": "…", "name": "Claude", "start": "fudd_k_ab12", "createdAt": "…", "lastUsedAt": "…" | null }] }`, newest first.
- `POST /api/keys` (session only) `{ "name": "Claude" }` (1 to 40 characters): `201` with the same object plus `"key": "fudd_k_…"`. This is the only time the key is shown; the server stores only its SHA-256. At most 10 keys: `409` `too_many_keys` (`Delete a key first.`).
- `DELETE /api/keys/:id` (session only): `204`. The key stops working at once.

### Settings

- `GET /api/settings`: `200` `{ "currency": "INR" }`.
- `PATCH /api/settings` (session only) `{ "currency": "USD" }`: `200` with the new settings. It only changes how amounts are shown; stored amounts are not converted. Counts as a write for [live updates](#get-apievents).

### Browsers and other websites

Every request that is not `GET`, `HEAD` or `OPTIONS` is refused with `403 forbidden` when the browser marks it as coming from another site: a `Sec-Fetch-Site` header other than `same-origin` or `none`, or, when that header is absent, an `Origin` whose host is not the request's `Host`. Clients that are not browsers send neither header and are not affected.

### Server commands

Run from `apps/api` (in Docker: `docker compose exec fudd node dist/cli.js …`):

- `node dist/cli.js reset-key`: for a forgotten sign-in key. Removes the sign-in key and every session, keeps payments, categories, settings and keys for AI apps, and prints a new setup code. Works while the server runs.
- `node dist/cli.js backup <file>`: writes a consistent copy of the database to `<file>` while the server runs. Refuses to overwrite an existing file.

## Conventions

- JSON in, JSON out, UTF-8. A request with a body must send `Content-Type: application/json`; anything else is a `400`. Bodies larger than 64 KB (1 MB on `/mcp`) are refused with `413`.
- Ids are UUID strings made by the server.
- Money is `amountMinor`: a whole number of hundredths of the install's currency (1.00 = 100), whatever the currency. Always greater than 0 and at most 99,999,999,999.
- Times are ISO 8601 strings. The server accepts any offset and always returns UTC with milliseconds, for example `2026-12-24T07:40:00.000Z`.
- Years must be 1970 or later, in `paidAt` and in `month`. Earlier values are a `400`.
- `month` is `YYYY-MM`. `tz` is an IANA zone such as `Asia/Kolkata`. A month runs from 00:00 on its first day to 00:00 on the first day of the next month, in `tz`. If `tz` is missing, `FUDD_TIMEZONE` is used. If `month` is missing, the current month in that zone is used.
- Unknown fields in a request body are rejected with `400`.

### Errors

Every error has this body, with a matching HTTP status:

```json
{ "error": { "code": "validation_error", "message": "Amount must be more than zero." } }
```

`message` is one short sentence a person can read. The apps show it as-is in a toast.

| Status | `code` | When |
| --- | --- | --- |
| 400 | `validation_error` | Bad body, query or id. |
| 401 | `unauthorized` | Not signed in: no session or key, or one that no longer works. |
| 401 | `wrong_password` | The sign-in key given to `POST /api/sign-in` or `POST /api/password` is wrong. |
| 403 | `forbidden` | A write that a browser sent from another website. |
| 403 | `wrong_setup_code` | `POST /api/setup` with the wrong code. |
| 403 | `key_not_allowed` | A key for AI apps used on a session-only route. |
| 404 | `not_found` | No such payment, category or route. |
| 405 | `method_not_allowed` | `GET`, `DELETE` or another non-POST method on `/mcp`. |
| 409 | `category_name_taken` | Another category already has this name (case-insensitive). |
| 409 | `default_category` | Tried to delete the default category. |
| 409 | `already_set_up` | `POST /api/setup` after setup. |
| 409 | `not_set_up` | `POST /api/sign-in` before setup. |
| 409 | `too_many_keys` | `POST /api/keys` when 10 keys exist. |
| 413 | `payload_too_large` | The request body is over the size limit. |
| 429 | `too_many_tries` | Too many failed sign-in, setup or change-key tries. |
| 500 | `internal_error` | Anything unexpected. The message is always `Something went wrong.` |
| 503 | `too_many_streams` | `GET /api/events` when 32 streams are already open, or while the server is shutting down. |

## Currencies

One install has one currency. It only decides how amounts are shown. Every currency is handled the same way: amounts have up to 2 decimals and are stored as hundredths.

| Code | Symbol | Code | Symbol | Code | Symbol | Code | Symbol |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `INR` | `₹` | `USD` | `$` | `EUR` | `€` | `GBP` | `£` |
| `JPY` | `¥` | `CNY` | `¥` | `AUD` | `A$` | `CAD` | `C$` |
| `NZD` | `NZ$` | `SGD` | `S$` | `HKD` | `HK$` | `CHF` | `CHF` |
| `SEK` | `kr` | `NOK` | `kr` | `DKK` | `kr` | `PLN` | `zł` |
| `AED` | `AED` | `SAR` | `SAR` | `ILS` | `₪` | `TRY` | `₺` |
| `ZAR` | `R` | `NGN` | `₦` | `KES` | `KSh` | `EGP` | `E£` |
| `BRL` | `R$` | `MXN` | `MX$` | `IDR` | `Rp` | `MYR` | `RM` |
| `PHP` | `₱` | `THB` | `฿` | `VND` | `₫` | `KRW` | `₩` |
| `PKR` | `Rs` | `BDT` | `৳` | `LKR` | `Rs` | `NPR` | `Rs` |

Any other code is a `400`. How the apps write an amount with these is in `docs/ui-rules.md` (Formatting).

## Objects

### Category

```json
{
  "id": "0b0f6f0e-6f6b-4f0e-9d59-0d2e3b6a5c11",
  "name": "Food",
  "emoji": "🍔",
  "color": "#F0803C",
  "isDefault": false,
  "position": 2,
  "recentCount": 14
}
```

- `name`: 1 to 24 characters after trimming. Unique, ignoring case.
- `emoji`: 1 to 16 characters. Not checked further.
- `color`: `#RRGGBB`, stored upper-case.
- `isDefault`: true for exactly one category, "Other". It can be edited but never deleted.
- `position`: sort order, 0 first. New categories go just before the default one. The default category is always last.
- `recentCount`: how many payments of this category have a `paidAt` between 90 days ago and now. Read-only.

On first start the server creates these, in this order:

| position | name | emoji | color | isDefault |
| --- | --- | --- | --- | --- |
| 0 | Rent | 🏠 | `#8E6BC1` | false |
| 1 | Groceries | 🛒 | `#6FA644` | false |
| 2 | Food | 🍔 | `#F0803C` | false |
| 3 | Bills | 🧾 | `#D9A520` | false |
| 4 | Shopping | 🛍️ | `#D9588C` | false |
| 5 | Transport | 🚌 | `#4A86D9` | false |
| 6 | Health | 💊 | `#2FA39A` | false |
| 7 | Other | 📦 | `#9A8F8A` | true |

### Payment

```json
{
  "id": "5c1d2a55-0b55-4a39-8f0b-3f6c7f0f9a10",
  "amountMinor": 48000,
  "categoryId": "0b0f6f0e-6f6b-4f0e-9d59-0d2e3b6a5c11",
  "note": "Lunch",
  "paidAt": "2026-12-24T07:40:00.000Z",
  "createdAt": "2026-12-24T07:40:12.345Z",
  "updatedAt": "2026-12-24T07:40:12.345Z"
}
```

- `note`: 0 to 140 characters after trimming. Empty string when there is no note.
- `paidAt`: when the money was spent.

## Routes

### `GET /api/health`

No auth. `200 { "ok": true }`.

### `GET /api/categories`

`200 { "categories": [Category, ...] }`, ordered by `position`.

### `POST /api/categories`

Body: `{ "name": string, "emoji": string, "color": string }`, all required.
`201 Category`. Errors: `400`, `409 category_name_taken`.

### `PATCH /api/categories/:id`

Body: any of `name`, `emoji`, `color`. At least one.
`200 Category`. Errors: `400`, `404`, `409 category_name_taken`.

### `DELETE /api/categories/:id`

Moves every payment of this category to the default category, then deletes it, in one transaction.
`204`, no body. Errors: `404`, `409 default_category`.

### `GET /api/payments?month=&tz=&categoryId=`

Payments whose `paidAt` falls inside the month, newest first (`paidAt` descending, then `createdAt` descending). `categoryId` is optional and narrows the list.
`200 { "month": "2026-12", "tz": "Asia/Kolkata", "payments": [Payment, ...] }`. Errors: `400`.

### `POST /api/payments`

Body: `{ "amountMinor": number, "categoryId": string, "note"?: string, "paidAt"?: string }`. `note` defaults to `""`, `paidAt` to now.
`201 Payment`. Errors: `400` (including an unknown `categoryId`).

### `PATCH /api/payments/:id`

Body: any of `amountMinor`, `categoryId`, `note`, `paidAt`. At least one.
`200 Payment`. Errors: `400`, `404`.

### `DELETE /api/payments/:id`

`204`, no body. Errors: `404`.

### `GET /api/summary?month=&tz=`

```json
{
  "month": "2026-12",
  "tz": "Asia/Kolkata",
  "totalMinor": 4238000,
  "paymentCount": 46,
  "daysCounted": 24,
  "averagePerDayMinor": 176583,
  "byCategory": [
    { "categoryId": "…", "totalMinor": 1800000, "paymentCount": 1, "share": 0.4247 }
  ]
}
```

- `daysCounted`: for the current month, today's day of the month in `tz`. For a past month, the number of days in it. For a future month, 0.
- `averagePerDayMinor`: `totalMinor / daysCounted`, rounded to a whole number. 0 when `daysCounted` is 0.
- `byCategory`: only categories with at least one payment in the month, largest `totalMinor` first, ties by category `position`. `share` is `totalMinor / month totalMinor`, rounded to 4 decimals.

### `GET /api/events`

Live updates. A stream of [Server-Sent Events](https://html.spec.whatwg.org/multipage/server-sent-events.html) that stays open, so an app can reload when another app changes the data. The web app and the Android app each keep one open while they are on screen.

```
retry: 3000
event: ready
data: 0

event: changed
data: 1

event: ping
data: 1
```

- `ready`: sent once, when the stream opens. An app should reload on every `ready`, because it missed whatever changed before the stream was open.
- `changed`: sent after every successful write to a category or a payment, whether it came through the REST routes or through MCP. It also goes to the app that made the change. It says nothing about what changed: the app reloads what it is showing. `data` is a counter with no meaning.
- `ping`: sent every 25 seconds, so a dead connection is noticed. An app that hears nothing for a minute should reconnect.
- Reads and failed writes send nothing.
- A stream whose session or key ended (sign-out, a key change, `reset-key`, a deleted key) is closed by the server before its next message, at the latest with the next `ping`. The app's reconnect then gets `401`.

`503` `too_many_streams` when 32 streams are already open or the server is shutting down; try again later. An app must treat a stream that fails as a reason to retry quietly, never as an error to show.

### `GET /api/app/android`

The Android build the app can update itself to. `200`:

```json
{ "versionCode": 2, "versionName": "1.2", "sizeBytes": 9294193, "sha256": "021ad7…" }
```

`sha256` is the lowercase hex SHA-256 of the APK. `404` `not_found` when no build is published, or while a new one is being copied in (the APK's size does not match `sizeBytes` yet). The app offers the update when `versionCode` is higher than its own.

### `GET /api/app/android/apk`

The APK itself, as `application/vnd.android.package-archive` with `Content-Length`. `404` `not_found` as above.

These two routes are for a person who builds their own APK. The official app is published on GitHub Releases, and the Android app looks in both places: see `docs/ui-rules.md`.

## MCP

`POST /mcp` is a Model Context Protocol endpoint (Streamable HTTP transport, stateless, plain JSON responses). It takes `Authorization: Bearer` with a key for AI apps (`fudd_k_…`, see [Keys](#keys-for-ai-apps-and-scripts)) or a session token (`fudd_s_…`). `GET` and `DELETE` on `/mcp` answer `405`.

The tools call the same service code as the REST routes. They are written for an AI assistant, so they take amounts in the currency's main unit and category names instead of hundredths and ids. Tool descriptions and results name the install's currency code:

- `amount` is a number in the install's currency with at most 2 decimals, for example `480` or `59.5`.
- `category` accepts a category id or a category name (case-insensitive). An unknown name is an error that lists the valid names.
- `month` is `YYYY-MM`, default the current month. Months use `FUDD_TIMEZONE`.
- `paid_at` is ISO 8601. A value with no offset is read as a time in `FUDD_TIMEZONE`. Default now.

| Tool | Input | Returns |
| --- | --- | --- |
| `list_categories` | none | Every category with id, name, emoji, color, is_default. |
| `create_category` | `name`, `emoji`?, `color`? | The new category. Defaults: emoji `📦`, color `#9A8F8A`. |
| `update_category` | `category`, `name`?, `emoji`?, `color`? | The changed category. |
| `delete_category` | `category` | Confirmation, and how many payments moved to the default category. |
| `add_payment` | `amount`, `category`, `note`?, `paid_at`? | The new payment. |
| `list_payments` | `month`?, `category`?, `limit`? (default 100, max 500) | Payments newest first, each with id, amount, category name, note, paid_at. |
| `update_payment` | `id`, `amount`?, `category`?, `note`?, `paid_at`? | The changed payment. |
| `delete_payment` | `id` | Confirmation. |
| `get_month_summary` | `month`? | Total, payment count, average per day, and total, count and share per category by name. |

Tool results are JSON text. Amounts in results are in the install's currency (`amount`, `total`), and every result with amounts also has `currency` (the code, for example `INR`). Times are also given in `FUDD_TIMEZONE` as `paid_at_local` (`2026-12-24 13:10`). Tool errors come back as MCP tool errors (`isError: true`) with the same one-sentence message the REST API would give. The one exception is an argument of the wrong type (for example text where a number is expected): the MCP layer rejects it before the tool runs, with its own standard validation message.
