# fudd UI rules

These rules apply to the Android app and the web app. The mockups in `design/` are the target. Where a mockup and this file disagree, the mockup wins for looks and this file wins for behaviour.

## The hard rule

Build exactly what the mockups show. Do not add labels, headings, helper text, empty-state messages, hints, tooltips with new wording, confirmation dialogs, loading text, banners or inline error messages.

- Every error (network, server, validation) is shown only as a small toast. Bottom-right on desktop web. Top-centre on mobile web (viewport up to 760px wide) and on Android.
- A toast shows one short sentence: the `error.message` from the API, or `Can't reach the server.` when there is no response, or `Enter an amount.` when saving a payment with amount 0, or `Enter a name.` when saving a category with no name. It disappears by itself after 4 seconds. Only one toast is visible at a time; a new one replaces the old one.
- Toast look: a pill with `--ink` background, `--bg` text, 13px weight 700, radius 20px, padding 10px 16px, soft shadow.
- Nothing else in the UI reports errors. No red field borders, no messages under inputs.
- Successful actions show no message. The screen just updates.
- While data loads, keep showing what is already on screen, or leave the area empty. No spinners with text, no "Loading…".
- A month with no payments shows the summary card with `₹0`, `0 payments`, `₹0 a day`, an empty stacked bar track, and nothing below it except the `All` filter chip on its own. No "nothing here" text.
- The mockup captions and sub-captions above each frame (for example "1 · Add payment (home screen)") are notes for people. They are not part of the UI.

## Theme

- Dark is the default theme on both apps. Light is the alternative.
- The exact colours are the CSS variables at the top of each mockup file (`--bg`, `--editor`, `--card`, `--tonal`, `--key`, `--ink`, `--mute`, `--line`, `--brand`, `--danger`, `--danger-bg`) plus the few literal colours used next to them. Take both sets from the dark and light files and use them unchanged.
- Category colours are data (each category has its own `color`). The tinted circle behind a category emoji is that colour mixed into the page background: 30% colour on `#1A1411` in dark, 20% colour on white in light.
- The font is Manrope (weights 400 to 800). Numbers use tabular figures.
- The only control that is not in the mockups: one icon-only theme button (sun in dark mode, moon in light mode, no text) in the header of the Categories screen (Android: right end of the app bar; web: in the Categories panel header, left of the `New` button). It switches theme at once and the choice is remembered on the device.

## Size

The mockups are small drawings, so their pixel sizes are not used as they are. Each app scales the whole layout to the screen, which keeps the drawn proportions.

- Android: the layout is 360 units wide on every phone (`DesignScale` in `ui/theme/Scale.kt`). The scale is the screen's short side divided by 360, between 1 and 1.4. Text is never smaller than drawn; a larger system font setting still applies. The system date and time pickers keep the device's own size.
- Web, up to 760px wide: the layout is 360 wide, zoomed by the viewport width divided by 360, between 1 and 1.5.
- Web, wider than 760px: zoomed by the viewport width divided by 920, between 1 and 1.4 (`scaleFor` in `src/scale.ts`).
- On web the zoom is the CSS `zoom` on `<html>`, with the same number in `--zoom`. Viewport units (`vh`, `vw`) are zoomed too, so divide them by `var(--zoom, 1)`.

## Formatting

- Money: the install's currency symbol (`currency` from `GET /api/session`, symbols in `docs/api.md` Currencies), then the amount. A symbol that ends in a letter is followed by a space: `₹42,380`, `$42,380`, `CHF 42,380`, `kr 42,380`. Digit grouping is Indian (`1,00,000`) for `INR`, `PKR`, `BDT` and `NPR`, and thousands (`100,000`) for every other currency. Show decimals only when they are not zero, with trailing zeros removed: `₹4.2`, `₹59.75`. The per-day average is rounded to a whole number: `₹1,766 a day`. The mockups show `₹`; every other currency follows the same layout. The big amount on the Android add screen and the web amount field show the same symbol.
- Share: one decimal, `42.5%`.
- Counts: `46 payments`, `1 payment`.
- Month title: `December 2026`. Summary label and home pill: `Spent in December`.
- Day header: `24 December`, and for today `24 December · Today`. Add the year only when it is not the current year: `24 December 2025`.
- Time: `1:10 pm` (12-hour, lower-case am/pm, no leading zero).
- Date chip / date field: `Today, 1:42 pm` for today, otherwise `23 Dec, 7:30 pm`, with the year when it is not the current year: `23 Dec 2025, 7:30 pm`.
- All dates and months use the device's time zone. Send it as `tz` on `GET /api/payments` and `GET /api/summary`.

## Data rules

- Categories in the add/edit payment editor (the chips on web, the category sheet on Android): sorted by `recentCount`, highest first, ties by `position`. A new payment starts with the first one selected. When editing, the payment's category is moved to the front and selected.
- "By category" list: `summary.byCategory` order (largest first). Only categories that have payments in the month. The bar under a name is its total divided by the largest category total. The stacked bar in the summary card uses the same order with widths by share.
- Filter chips: `All`, then the same categories in the same order as "By category". Picking one shows only that category's payments in the list below; the summary card and "By category" list do not change. Tapping a row in "By category" picks the same filter. The filter resets to `All` when the month changes.
- Payment list: grouped by day, newest day first, newest payment first inside a day. `Day total` is the sum of the rows shown for that day.
- Categories list: `position` order. On Android each row shows how many payments the category has in the current month (`summary.byCategory[].paymentCount`, 0 when absent), as in screen 5. The web panel (screen 9) shows the name only. The default category shows the `Default` badge and has no edit or delete control.
- Category editor emoji choices, in this order: 🍔 🍕 ☕ 🛒 🏠 🚌 ⛽ 🧾 🛍️ 💊 🎬 ✈️ 🎁 📦. If the category's current emoji is not in the list, show it in place of the last one. Colour choices, in this order: `#F0803C` `#6FA644` `#4A86D9` `#8E6BC1` `#D9A520` `#D9588C` `#2FA39A` `#9A8F8A`. A new category starts with name empty, 🍔 and `#F0803C`.
- Deleting a payment or a category happens at once, with no confirmation. Deleting a category moves its payments to "Other" (the server does this).
- After any change, refresh what is on screen from the server (list, summary, home total, categories).
- Live updates: a change made in another app (web, Android or MCP) refreshes what is on screen the same way, without the person doing anything (`GET /api/events`). Only what is shown reloads: an open editor or dialog keeps what was typed in it. The connection is open only while the app is on screen; every time it connects (app opened, back on screen, or reconnected) the app reloads once. A connection that stays silent for a minute is replaced. A live connection that fails is retried quietly and never shows a toast.
- Amount entry: digits and one decimal point, at most 2 decimals and 9 digits before the point. An empty amount shows `0`.

## Sign-in screens (no mockup; built from the existing parts)

These screens exist because every install is someone's own server. They use the same fonts, colours, fields, buttons and toast as the rest of the app, and the hard rule applies: the only words on them are the ones listed here, and every error is a toast with the server's sentence.

**Web**

- The web app first asks `GET /api/session`. `setup: false` shows Setup; `signedIn: false` shows Sign in; otherwise the app. A `401` `unauthorized` from any later request shows Sign in again.
- **Setup**: the page background with one centred card, styled like a dialog (it cannot be closed). The logo (the mark and `fudd`) at the top, then three fields with the usual field labels: `Setup code`, `Sign-in key` (hidden text), `Currency` (a select showing code and symbol, for example `INR ₹`, `INR` chosen first), then one brand button `Start`. Enter submits. On success the app opens.
- **Sign in**: the same card with the logo, one field `Sign-in key` (hidden text, focused) and one brand button `Sign in`. Enter submits.
- **Settings**: a gear icon button at the right end of the top bar, after `Add payment`, opens a dialog titled `Settings` with, top to bottom: `Currency` (the same select; changing it saves at once), `Sign-in key` with a ghost button `Change`, `Keys for AI apps` with a ghost button `New` and one row per key (name, the key's first characters, a bin that deletes it at once), and in the footer a ghost button `Sign out`.
  - `Change` opens a small dialog titled `Sign-in key` with fields `Current key` and `New key` (hidden text) and `Cancel` / `Save`.
  - `New` opens a small dialog titled `New key` with the field `Name` and `Cancel` / `Save`. After saving, the same dialog shows the key once in a read-only field with a `Copy` button and `Done`.
- Client-side toasts for these screens: `Enter the setup code.`, `Enter a sign-in key.`, `Enter a name.` Everything else is the server's message.

**Android**

- The app keeps the server address and its session token on the phone (private app storage, left out of backups). With no token it opens the **Connect** screen; with one it opens Add payment.
- **Connect**: the logo at the top, two fields `Server address` (starts as `https://`, URL keyboard) and `Sign-in key` (hidden text), and one brand pill button `Sign in` at the bottom above the keyboard. It calls `GET /api/session` at that address, then `POST /api/sign-in` with `"app": "android"`. An address with no scheme gets `https://`. `setup: false` shows the toast `Finish setup in the browser first.`; no answer shows `Can't reach the server.`; an answer that is not fudd's shows `That address is not a fudd server.` The app never follows a redirect, so the sign-in key only goes to the address that was typed: an address that redirects (for example `http://` to `https://`) is such an answer.
- A `401` `unauthorized` from any request forgets the token and opens Connect with the address still filled in.
- **Sign out**: on the Categories screen's app bar, one more icon button (a door with an arrow) after the theme button. It signs out at once (`POST /api/sign-out`, then forgets the token even if that fails) and opens Connect with the address still filled in.
- Setup, changing the sign-in key, the currency and keys for AI apps are done in the web app, which every install has.

**App updates (Android)**

- The app looks for a newer build in two places when it comes on screen: the official releases at `https://github.com/<repo>/releases/latest/download/android.json` (the repo is a build setting, `fudd.releaseRepo`, default `stack127labs/fudd`; at most one look every 6 hours), and its own server's `GET /api/app/android` when signed in. Both answer the same JSON. It offers the higher `versionCode` if that is above its own, downloads the APK from the same place (`…/download/fudd.apk` or `/api/app/android/apk`), checks size and SHA-256, and installs as before. A place that does not answer is skipped quietly.

## Android screens (`design/android-dark.html`, `design/android-light.html`)

1. **Add payment** is the start screen. When the server has a newer build of the app, one more round button (download arrow, brand colour, no text) sits between the pill and the gear; it is not in the mockups. Tapping it downloads the build (the arrow becomes a progress ring) and Android installs it; the app closes when the install finishes. The first time, Android's own `Install unknown apps` screen opens instead, and the button is tapped again after allowing it. With no newer build the button is not there. The keypad rows are `1 2 3`, `4 5 6`, `7 8 9`, then `0` and `.`. The keys grow with the screen: upright, the keypad may take up to 55% of the screen height and a key is at most 1.1 times as tall as it is wide and never under 58dp; the digits and icons grow with the key, up to 1.25 times. On its side the keys stay 58dp. The pill shows the current month's total and opens History. The gear opens Categories. The tick saves; after a save the amount goes back to `0`, the note clears and the date goes back to "now". Backspace removes one character; long-press clears the amount. Under the amount sits one row of three pills: the category at the left edge, so it does not move when the name changes length, and the date and the note at the right. The category pill shows the chosen category's emoji and name. Tapping it opens a sheet with every category as a row (emoji dot and name; the chosen one has the tonal background and a brand-coloured tick; no title). The list scrolls and is at most 60% of the screen tall. Tapping a row picks it and closes the sheet. Tapping the date pill opens the system-style date picker, then the time picker. Tapping the note pill, or swiping down anywhere on the top panel (it fires once the finger has moved 40dp down), opens a small sheet with one text field (placeholder `Add note`, no label, no title) and the keyboard; closing it keeps the text. With no note the note pill is the icon alone; with a note it shows the text. The date pill is never cut. When the row is too narrow the category name and the note are cut off with an ellipsis, the note first (down to 72dp).
2. **History** (screens 2 and 3 are one scrolling screen): app bar with back arrow and the month switcher, summary card, `By category` list, filter chips, then the days. A payment row is the category's emoji dot, then the note as the main line with `Category · time` under it, then the amount on the right. A payment with no note shows the category name as the main line and the time alone under it, the same rule as the web row. The filter chips stick under the app bar once scrolled to. Swiping a payment left reveals the edit and delete actions exactly as in screen 3; tapping a payment opens Edit. A swiped row always ends fully open or fully closed, never in between: a quick flick decides by its direction; a slow drag flips the row once it has moved 30% of the way and otherwise goes back. Only one row is open at a time. Tapping an open row closes it.
3. **Edit payment**: the Add layout with a back arrow, the title, and the bin. It opens filled with the payment's values. The tick saves and goes back. The bin deletes and goes back.
4. **Categories**: opens from the gear. Tapping a row opens the sheet in screen 6 filled in, titled `Edit category`. `New category` opens the same sheet titled `New category` with no `Delete` button and `Save` at full width.
5. The system back button and back gesture work everywhere and close sheets first. A sheet also closes on a tap outside it, or when it is pulled down by a third of its height or flicked down; pulled less, it goes back up. A list inside a sheet has no stretch effect: once the list is at its top, pulling further down moves the whole sheet.
6. Touch feedback (short vibrations, through the system so they follow the phone's own touch-feedback setting): a keyboard tap the moment a keypad key is pressed (digits, `.`, backspace, the tick); the long-press buzz when backspace clears the amount; a `confirm` pulse after every change the server accepted (payment or category saved or deleted); a `reject` pulse with every toast; a light tick when a different category is picked in the category sheet and when a swipe down opens the note; on a payment row in History, a tick when a swipe opens it, a lighter one when a swipe or a tap closes it, and a key tap on the pen and the bin. Nothing else vibrates.

## Web screens (`design/web-dark.html`, `design/web-light.html`)

- One page (screen 7). The browser frame drawn around it in the mockup (dots and address pill) is not part of the app.
- `Add payment` opens the dialog in screen 8 over a dimmed page. Editing opens the same dialog titled `Edit payment`, filled in, with a `Delete` button (style `.btn.del`) at the left end of the footer and the save button still reading `Save payment`. Enter saves, Escape or a click on the dimmed area closes.
- The amount is a text input styled as in the mockup. The date field shows the formatted text and opens the app's own picker in a small dialog titled `Date and time`: a month calendar (Sunday first, the chosen day in the brand colour, today in brand-coloured text), then hour and minute boxes and `am` / `pm` chips, then `Cancel` and `Done`. The payment's date changes only on `Done` (or Enter in a time box); `Cancel`, Escape and a click outside leave it as it was. The note is a plain text input with the placeholder `Add note`.
- Hovering a payment row shows the pen and bin as in the mockup. The pen opens the edit dialog; the bin deletes. On touch screens and on viewports up to 760px wide the two icons are always visible.
- `Categories` opens the panel in screen 9 as a dialog over a dimmed page. `New` and the pen open the category editor as a second dialog with the same parts as Android screen 6 (title, `Name` field, `Emoji` grid, `Colour` swatches, `Delete` and `Save`). The bin deletes the category at once.
- On viewports up to 760px wide the left column sits above the right one, each at full width, and the top bar wraps onto two rows (logo and buttons, then the month switcher). Up to 600px wide the logo is the mark alone, without the word, so the three buttons fit beside it.
- Page title `fudd`. Favicon: the mark from the logo.
- **The logo** is the mark and the word `fudd`. The mark is an orange (`brand`) rounded square with the two d's of `fudd` in white: two rings, each with a tall stem on its right, drawn with round-ended lines. It is the same shape in the web app's top bar and sign-in card, the favicon, the Android Connect screen and the Android app icon.
