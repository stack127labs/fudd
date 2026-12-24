# fudd design reference

These mockups are the agreed target for the app's look. The built app should match them.

| File | What it shows |
| --- | --- |
| `android-dark.html` | Android screens 1 to 6, dark theme (the main theme) |
| `android-light.html` | Android screens 1 to 6, light theme |
| `web-dark.html` | Web screens 7 to 9, dark theme (the main theme) |
| `web-light.html` | Web screens 7 to 9, light theme |

Open any file in a browser. Colours are the CSS variables at the top of each file (`--bg`, `--editor`, `--card`, `--tonal`, `--key`, `--ink`, `--mute`, `--line`, `--brand`, `--danger`, `--danger-bg`) plus the eight category colours at the bottom of the `<style>` block. The font is Manrope.

## Screens

1. Add payment (Android home screen): amount keypad, category chips, date and note.
2. History, top: month total, stacked bar, total per category. Opens from the "Spent in …" pill.
3. History, scrolled: payments grouped by day with day totals, category filter chips, swipe to edit or delete.
4. Edit payment: same layout as Add, prefilled, with a delete button.
5. Categories list. Opens from the gear icon.
6. New / edit category sheet: name, emoji, colour.
7. Web main page: month summary and categories on the left, payment list on the right.
8. Web add / edit payment dialog.
9. Web categories.

## Decisions

- Dark is the default theme on Android and web. Light is an option in settings.
- Look is inspired by Buckwheat (GPL v3). The code is written fresh; none of Buckwheat's code is used.
- Currency is ₹. The app name is "fudd".
- A payment has an amount, a category, a date and time, and an optional note.
- Deleting a category moves its payments to "Other". "Other" cannot be deleted.
- The numbers in the mockups are sample data.
