# fudd API contract

One Node server (`apps/api`) serves the JSON API, the MCP endpoint and the built web app. The Android app, the web app and the MCP tools all use the same data through it.

## Configuration

Read from the environment. In development the server loads `../../.env` (the repo root `.env`) if the variables are not already set.

| Variable | Default | Meaning |
| --- | --- | --- |
| `FUDD_API_TOKEN` | none, required | The one secret. The server refuses to start without it. |
| `PORT` | `8787` | Listen port. |
| `HOST` | `127.0.0.1` | Listen address. Set `0.0.0.0` to accept connections from other devices. |
| `FUDD_DB_PATH` | `./data/fudd.db` | SQLite file, relative to `apps/api`. Created on first start. |
| `FUDD_TIMEZONE` | `Asia/Kolkata` | IANA time zone used when a request sends no `tz`. |
| `FUDD_WEB_DIST` | `../web/dist` | Built web app to serve. If the folder is missing, only the API is served. |
| `FUDD_APP_DIR` | `./data/app` | Folder with the published Android build (`android.apk` and `android.json`), relative to `apps/api`. Written by `apps/android/publish.mjs`. |

## Auth

Every route except `GET /api/health` needs the token.

- `Authorization: Bearer <token>`: used by the Android app and MCP clients.
- `Authorization: Basic <base64(anything:token)>`: used by browsers. Any username, the password is the token.

Missing or wrong token:

- `/api/*` and `/mcp`: `401` with the JSON error body below, and no `WWW-Authenticate` header.
- any other path (the web app's pages and files): `401` with `WWW-Authenticate: Basic realm="fudd", charset="UTF-8"`, so the browser shows its own sign-in box. The web app has no sign-in screen of its own.

Compare tokens in constant time.

Browsers attach saved Basic credentials to requests made by other websites, so every request that is not `GET`, `HEAD` or `OPTIONS` is refused with `403 forbidden` when the browser marks it as coming from another site: a `Sec-Fetch-Site` header other than `same-origin` or `none`, or, when that header is absent, an `Origin` whose host is not the request's `Host`. Clients that are not browsers send neither header and are not affected.

## Conventions

- JSON in, JSON out, UTF-8. A request with a body must send `Content-Type: application/json`; anything else is a `400`. Bodies larger than 64 KB (1 MB on `/mcp`) are refused with `413`.
- Ids are UUID strings made by the server.
- Money is `amountMinor`: a whole number of paise (₹1 = 100). Always greater than 0 and at most 99,999,999,999.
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
| 401 | `unauthorized` | Missing or wrong token. |
| 403 | `forbidden` | A write that a browser sent from another website. |
| 404 | `not_found` | No such payment, category or route. |
| 405 | `method_not_allowed` | `GET`, `DELETE` or another non-POST method on `/mcp`. |
| 409 | `category_name_taken` | Another category already has this name (case-insensitive). |
| 409 | `default_category` | Tried to delete the default category. |
| 413 | `payload_too_large` | The request body is over the size limit. |
| 500 | `internal_error` | Anything unexpected. The message is always `Something went wrong.` |
| 503 | `too_many_streams` | `GET /api/events` when 32 streams are already open, or while the server is shutting down. |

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

`503` `too_many_streams` when 32 streams are already open or the server is shutting down; try again later. An app must treat a stream that fails as a reason to retry quietly, never as an error to show.

### `GET /api/app/android`

The Android build the app can update itself to. `200`:

```json
{ "versionCode": 2, "versionName": "1.2", "sizeBytes": 9294193, "sha256": "021ad7…" }
```

`sha256` is the lowercase hex SHA-256 of the APK. `404` `not_found` when no build is published, or while a new one is being copied in (the APK's size does not match `sizeBytes` yet). The app offers the update when `versionCode` is higher than its own.

### `GET /api/app/android/apk`

The APK itself, as `application/vnd.android.package-archive` with `Content-Length`. `404` `not_found` as above. Like every route it needs the token: the APK has the server address and the token built in.

## MCP

`POST /mcp` is a Model Context Protocol endpoint (Streamable HTTP transport, stateless, plain JSON responses). It uses the same Bearer token. `GET` and `DELETE` on `/mcp` answer `405`.

The tools call the same service code as the REST routes. They are written for an AI assistant, so they take rupees and category names instead of paise and ids:

- `amount` is rupees as a number with at most 2 decimals, for example `480` or `59.5`.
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

Tool results are JSON text. Amounts in results are rupees (`amount`), and times are also given in `FUDD_TIMEZONE` as `paid_at_local` (`2026-12-24 13:10`). Tool errors come back as MCP tool errors (`isError: true`) with the same one-sentence message the REST API would give. The one exception is an argument of the wrong type (for example text where a number is expected): the MCP layer rejects it before the tool runs, with its own standard validation message.
