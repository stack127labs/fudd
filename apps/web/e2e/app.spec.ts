import { expect, test, type Page } from '@playwright/test'
import { ist, live, setupPage, type MockApi } from './mock-api'

let api: MockApi

test.beforeEach(async ({ page }) => {
  api = await setupPage(page)
  await page.goto('/')
  await expect(page.locator('.sum .big')).toHaveText('₹42,380')
})

const row = (page: Page, text: string) => page.locator('.row', { hasText: text })
const dayTotals = (page: Page) => page.locator('.day b')

test('renders the summary, categories and the payment list', async ({ page }) => {
  await expect(page).toHaveTitle('fudd')
  await expect(page.locator('.sum .lbl')).toHaveText('Spent in December')
  await expect(page.locator('.facts')).toHaveText('46 payments₹1,766 a day')
  await expect(page.locator('.month span')).toHaveText('December 2026')
  await expect(page.locator('.cat .nm')).toHaveText(['Rent', 'Groceries', 'Food', 'Bills', 'Shopping', 'Transport', 'Health'])
  await expect(page.locator('.cat').first().locator('.amt')).toHaveText('₹18,00042.5%')
  await expect(page.locator('.stack i')).toHaveCount(7)
  await expect(page.locator('.right .f')).toHaveText(['All', '🏠 Rent', '🛒 Groceries', '🍔 Food', '🧾 Bills', '🛍️ Shopping', '🚌 Transport', '💊 Health'])
  await expect(page.locator('.day').first()).toHaveText('24 December · TodayDay total: ₹1,790')
  await expect(page.locator('.day').nth(1)).toHaveText('23 DecemberDay total: ₹1,259')
  await expect(row(page, 'Lunch')).toContainText('Food1:10 pm₹480')
  const tz = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)
  const q = `month=2026-12&tz=${encodeURIComponent(tz)}`
  expect(api.log).toContain(`GET /api/payments?${q}`)
  expect(api.log).toContain(`GET /api/summary?${q}`)
})

test('adds a payment with decimals, a note and a changed date', async ({ page }) => {
  await page.getByRole('button', { name: 'Add payment' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add payment' })
  await expect(dialog).toBeVisible()
  // The first chip (highest recentCount) starts selected.
  await expect(dialog.locator('.f.on')).toHaveText('🍔 Food')
  await expect(dialog.getByLabel('Amount')).toBeFocused()
  await expect(dialog.locator('.field-btn')).toHaveText('Today, 1:42 pm')

  await page.keyboard.type('59.755x')
  await expect(dialog.getByLabel('Amount')).toHaveValue('59.75')
  await dialog.getByRole('radio', { name: '🛒 Groceries' }).click()
  // The date field opens the app's own picker. Nothing changes until Done.
  await dialog.locator('.field-btn').click()
  const picker = page.getByRole('dialog', { name: 'Date and time' })
  await expect(picker.locator('.dp-head span')).toHaveText('December 2026')
  await expect(picker.getByRole('button', { name: '24 December 2026', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(picker.getByRole('button', { name: '24 December 2026', exact: true })).toBeFocused()
  await picker.getByRole('button', { name: '10 December 2026', exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(picker).toBeHidden()
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('.field-btn')).toHaveText('Today, 1:42 pm')

  await dialog.locator('.field-btn').click()
  await picker.getByRole('button', { name: '23 December 2026', exact: true }).click()
  await picker.getByLabel('Hour').fill('7')
  await picker.getByLabel('Minute').fill('30')
  await expect(picker.getByRole('radio', { name: 'pm' })).toHaveAttribute('aria-checked', 'true')
  await picker.getByRole('radio', { name: 'am', exact: true }).click()
  await picker.getByRole('radio', { name: 'pm' }).click()
  if (process.env.FUDD_SCALE_SHOTS) await page.screenshot({ path: `${process.env.FUDD_SCALE_SHOTS}/web-picker-1280.png` })
  await picker.getByRole('button', { name: 'Done' }).click()
  await expect(picker).toBeHidden()
  await expect(dialog.locator('.field-btn')).toHaveText('23 Dec, 7:30 pm')
  // Another month: 5 January 2027, then back.
  await dialog.locator('.field-btn').click()
  await picker.getByRole('button', { name: 'Next month' }).click()
  await expect(picker.locator('.dp-head span')).toHaveText('January 2027')
  await picker.getByRole('button', { name: '5 January 2027', exact: true }).click()
  await picker.getByRole('button', { name: 'Done' }).click()
  await expect(dialog.locator('.field-btn')).toHaveText('5 Jan 2027, 7:30 pm')
  await dialog.locator('.field-btn').click()
  await expect(picker.locator('.dp-head span')).toHaveText('January 2027')
  await picker.getByRole('button', { name: 'Previous month' }).click()
  await picker.getByRole('button', { name: '23 December 2026', exact: true }).click()
  // Enter in a time box is the same as Done.
  await picker.getByLabel('Minute').press('Enter')
  await expect(picker).toBeHidden()
  await expect(dialog.locator('.field-btn')).toHaveText('23 Dec, 7:30 pm')
  await dialog.getByLabel('Note (optional)').fill('Milk')
  await page.keyboard.press('Enter')

  await expect(dialog).toBeHidden()
  await expect(row(page, 'Milk')).toContainText('Groceries7:30 pm₹59.75')
  const created = api.payments.find((p) => p.note === 'Milk')!
  expect(created.amountMinor).toBe(5975)
  expect(created.categoryId).toBe('groc')
  expect(created.paidAt).toBe(ist(2026, 12, 23, 19, 30))
  await expect(page.locator('.day').nth(1)).toContainText('₹1,318.75')
  await expect(page.locator('.facts')).toContainText('47 payments')
})

test('edits a payment', async ({ page }) => {
  await row(page, 'Phone case').hover()
  await row(page, 'Phone case').getByRole('button', { name: 'Edit payment' }).click()
  const dialog = page.getByRole('dialog', { name: 'Edit payment' })
  await expect(dialog.getByLabel('Amount')).toHaveValue('899')
  await expect(dialog.locator('.f').first()).toHaveText('🛍️ Shopping')
  await expect(dialog.locator('.f.on')).toHaveText('🛍️ Shopping')
  await expect(dialog.locator('.field-btn')).toHaveText('23 Dec, 7:30 pm')
  await expect(dialog.getByLabel('Note (optional)')).toHaveValue('Phone case')
  await expect(dialog.getByRole('button', { name: 'Save payment' })).toBeVisible()

  await dialog.getByLabel('Amount').fill('999')
  await dialog.getByLabel('Note (optional)').fill('Phone cover')
  await dialog.getByRole('button', { name: 'Save payment' }).click()
  await expect(dialog).toBeHidden()
  await expect(row(page, 'Phone cover')).toContainText('₹999')
  await expect(page.locator('.sum .big')).toHaveText('₹42,480')
})

test('deletes a payment from the dialog and from the row', async ({ page }) => {
  await row(page, 'Lunch').getByRole('button', { name: 'Edit payment' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(row(page, 'Lunch')).toHaveCount(0)
  await expect(dayTotals(page).first()).toHaveText('₹1,310')

  await row(page, 'Metro').hover()
  await row(page, 'Metro').getByRole('button', { name: 'Delete payment' }).click()
  await expect(row(page, 'Metro')).toHaveCount(0)
  await expect(dayTotals(page).first()).toHaveText('₹1,250')
  await expect(page.locator('.facts')).toContainText('44 payments')
})

test('filters by category from a chip and from the By category list', async ({ page }) => {
  await page.locator('.right .f', { hasText: 'Transport' }).click()
  await expect(page.locator('.right .f.on')).toHaveText('🚌 Transport')
  await expect(row(page, 'Lunch')).toHaveCount(0)
  await expect(row(page, 'Metro')).toBeVisible()
  await expect(dayTotals(page).first()).toHaveText('₹60')
  // Summary is unchanged.
  await expect(page.locator('.sum .big')).toHaveText('₹42,380')
  await expect(page.locator('.cat')).toHaveCount(7)

  await page.locator('.cat', { hasText: 'Food' }).click()
  await expect(page.locator('.right .f.on')).toHaveText('🍔 Food')
  await expect(page.locator('.day').first()).toHaveText('24 December · TodayDay total: ₹480')

  await page.locator('.right .f', { hasText: 'All' }).click()
  await expect(dayTotals(page).first()).toHaveText('₹1,790')
})

test('switches months and resets the filter', async ({ page }) => {
  await page.locator('.right .f', { hasText: 'Rent' }).click()
  await page.getByRole('button', { name: 'Next month' }).click()
  await expect(page.locator('.month span')).toHaveText('January 2027')
  await expect(page.locator('.sum .big')).toHaveText('₹0')
  await expect(page.locator('.facts')).toHaveText('0 payments₹0 a day')
  await expect(page.locator('.stack i')).toHaveCount(0)
  await expect(page.locator('.h')).toHaveCount(0)
  await expect(page.locator('.right .f')).toHaveText(['All'])
  await expect(page.locator('.row')).toHaveCount(0)

  await page.getByRole('button', { name: 'Previous month' }).click()
  await expect(page.locator('.month span')).toHaveText('December 2026')
  await expect(page.locator('.right .f.on')).toHaveText('All')
  await page.getByRole('button', { name: 'Previous month' }).click()
  await expect(page.locator('.month span')).toHaveText('November 2026')
  expect(api.log.some((l) => l.includes('month=2026-11'))).toBe(true)
})

test('creates, edits and deletes a category; its payments move to Other', async ({ page }) => {
  await page.getByRole('button', { name: 'Categories' }).click()
  const panel = page.getByRole('dialog', { name: 'Categories' })
  await expect(panel.locator('.crow .nm')).toHaveText(['Rent', 'Groceries', 'Food', 'Bills', 'Shopping', 'Transport', 'Health', 'Other'])
  await expect(panel.locator('.crow', { hasText: 'Other' }).locator('.badge')).toHaveText('Default')
  await expect(panel.locator('.crow', { hasText: 'Other' }).getByRole('button')).toHaveCount(0)

  // New
  await panel.getByRole('button', { name: 'New', exact: true }).click()
  const editor = page.getByRole('dialog', { name: 'New category' })
  await expect(editor.getByRole('button', { name: 'Delete' })).toHaveCount(0)
  await expect(editor.locator('.emo .on')).toHaveText('🍔')
  await expect(editor.getByRole('radio', { name: '#F0803C' })).toHaveAttribute('aria-checked', 'true')
  await editor.getByLabel('Name').fill('Pets')
  await editor.getByRole('radio', { name: '🎁' }).click()
  await editor.getByRole('radio', { name: '#2FA39A' }).click()
  await editor.getByRole('button', { name: 'Save' }).click()
  await expect(editor).toBeHidden()
  await expect(panel.locator('.crow .nm')).toHaveText(['Rent', 'Groceries', 'Food', 'Bills', 'Shopping', 'Transport', 'Health', 'Pets', 'Other'])
  const pets = api.categories.find((c) => c.name === 'Pets')!
  expect(pets.emoji).toBe('🎁')
  expect(pets.color).toBe('#2FA39A')

  // Edit
  await panel.getByRole('button', { name: 'Edit Health' }).click()
  const edit = page.getByRole('dialog', { name: 'Edit category' })
  await expect(edit.getByLabel('Name')).toHaveValue('Health')
  await expect(edit.locator('.emo .on')).toHaveText('💊')
  await edit.getByLabel('Name').fill('Medical')
  await page.keyboard.press('Enter')
  await expect(edit).toBeHidden()
  await expect(panel.locator('.crow', { hasText: 'Medical' })).toBeVisible()

  // Delete from the row: Transport payments move to Other.
  await panel.getByRole('button', { name: 'Delete Transport' }).click()
  await expect(panel.locator('.crow', { hasText: 'Transport' })).toHaveCount(0)
  // Delete from the editor.
  await panel.getByRole('button', { name: 'Edit Pets' }).click()
  await page.getByRole('dialog', { name: 'Edit category' }).getByRole('button', { name: 'Delete' }).click()
  await expect(panel.locator('.crow', { hasText: 'Pets' })).toHaveCount(0)

  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
  await expect(row(page, 'Metro')).toContainText('Other')
  await expect(page.locator('.cat', { hasText: 'Other' })).toContainText('₹2,310')
  await expect(page.locator('.cat', { hasText: 'Medical' })).toBeVisible()
})

test('a change made in another app shows up without a reload, and typing survives it', async ({ page }) => {
  expect(await live(page, 'ready')).toBe(1)
  // Half-way through adding a payment here...
  await page.getByRole('button', { name: 'Add payment' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add payment' })
  await page.keyboard.type('250')
  await dialog.getByLabel('Note').fill('Half typed')
  await dialog.getByRole('radio', { name: '🛒 Groceries' }).click()

  // ...the phone adds one, renames a category and deletes a payment.
  const now = new Date().toISOString()
  api.payments.push({ id: 'p-phone', amountMinor: 62_000, categoryId: 'tran', note: 'Cab from the phone', paidAt: ist(2026, 12, 24, 13, 30), createdAt: now, updatedAt: now })
  api.categories.find((c) => c.id === 'food')!.name = 'Eating out'
  const lunch = api.payments.find((p) => p.note === 'Lunch')!
  api.payments = api.payments.filter((p) => p !== lunch)
  api.log.length = 0
  await live(page, 'changed')

  await expect(row(page, 'Cab from the phone')).toContainText('Transport1:30 pm₹620')
  await expect(row(page, 'Lunch')).toHaveCount(0)
  await expect(page.locator('.sum .big')).toHaveText('₹42,520')
  await expect(page.locator('.cat .nm').nth(2)).toHaveText('Eating out')
  expect(api.log.some((l) => l.startsWith('GET /api/payments'))).toBe(true)
  expect(api.log.some((l) => l.startsWith('GET /api/summary'))).toBe(true)
  expect(api.log.some((l) => l.startsWith('GET /api/categories'))).toBe(true)

  // What was being typed is still there, and saves as typed.
  await expect(dialog.getByLabel('Amount')).toHaveValue('250')
  await expect(dialog.getByLabel('Note')).toHaveValue('Half typed')
  await expect(dialog.locator('.f.on')).toHaveText('🛒 Groceries')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toBeHidden()
  await expect(row(page, 'Half typed')).toContainText('₹250')
})

test('a new connection reloads, because changes before it were missed', async ({ page }) => {
  const now = new Date().toISOString()
  api.payments.push({ id: 'p-missed', amountMinor: 10_000, categoryId: 'food', note: 'Missed while away', paidAt: ist(2026, 12, 24, 12, 0), createdAt: now, updatedAt: now })
  await live(page, 'ready')
  await expect(row(page, 'Missed while away')).toContainText('₹100')
})

test('theme button switches theme and the choice survives a reload', async ({ page }) => {
  const html = page.locator('html')
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: 'Categories' }).click()
  await page.getByRole('button', { name: 'Switch to light theme' }).click()
  await expect(html).toHaveAttribute('data-theme', 'light')
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 251, 249)')
  await expect(page.getByRole('button', { name: 'Switch to dark theme' })).toBeVisible()
  await page.reload()
  await expect(html).toHaveAttribute('data-theme', 'light')
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 251, 249)')
})

test('dialogs work from the keyboard', async ({ page }) => {
  await page.getByRole('button', { name: 'Add payment' }).focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Add payment' })
  await expect(dialog.getByLabel('Amount')).toBeFocused()
  // Focus stays inside the dialog.
  for (let i = 0; i < 20; i++) await page.keyboard.press('Tab')
  expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true)
  await page.keyboard.press('Shift+Tab')
  expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('button', { name: 'Add payment' })).toBeFocused()

  // Escape closes only the top dialog.
  await page.getByRole('button', { name: 'Categories' }).click()
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'New category' })).toBeHidden()
  await expect(page.getByRole('dialog', { name: 'Categories' })).toBeVisible()
  // Clicking the dimmed area closes.
  await page.mouse.click(5, 5)
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('errors show only a toast', async ({ page }) => {
  const before = await page.locator('body').innerText()

  // Validation error from the API.
  api.failNext = { method: 'DELETE', path: '/api/payments/', status: 400, message: 'Payment is locked.' }
  await row(page, 'Lunch').getByRole('button', { name: 'Delete payment' }).click()
  const toast = page.getByRole('alert')
  await expect(toast).toHaveText('Payment is locked.')
  await expect(page.locator('.toast-host')).toHaveCSS('position', 'fixed')
  const box = (await toast.boundingBox())!
  expect(box.x + box.width).toBeGreaterThan(1280 - 40)
  expect(box.y + box.height).toBeGreaterThan(800 - 40)
  expect((await page.locator('body').innerText()).replace('Payment is locked.', '').trim()).toBe(before.trim())

  // No response at all.
  api.failNext = { method: 'POST', path: '/api/payments', status: 0, message: '' }
  await page.getByRole('button', { name: 'Add payment' }).click()
  await page.getByLabel('Amount').fill('10')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alert')).toHaveText("Can't reach the server.")
  await expect(page.getByRole('alert')).toHaveCount(1)
  await expect(page.getByRole('dialog')).toBeVisible()

  // Client-side checks.
  await page.getByLabel('Amount').fill('')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alert')).toHaveText('Enter an amount.')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Categories' }).click()
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('alert')).toHaveText('Enter a name.')
  await expect(page.getByLabel('Name')).toHaveCSS('color', 'rgb(245, 230, 222)')

  // The toast goes away by itself.
  await page.clock.runFor(4100).catch(() => {})
  await expect(page.getByRole('alert')).toHaveCount(0, { timeout: 6000 })
})

test('toast sits at the top on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  api.failNext = { method: 'DELETE', path: '/api/payments/', status: 404, message: 'Payment not found.' }
  await row(page, 'Lunch').getByRole('button', { name: 'Delete payment' }).click()
  const box = (await page.getByRole('alert').boundingBox())!
  expect(box.y).toBeLessThan(40)
  expect(Math.abs(box.x + box.width / 2 - 195)).toBeLessThan(2)
  // No sideways scrolling.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
})

test('a slow save blocks delete, cancel and a second save', async ({ page }) => {
  let patches = 0
  let deletes = 0
  await page.route('**/api/payments/*', async (route) => {
    const method = route.request().method()
    if (method === 'PATCH') {
      patches++
      await new Promise((r) => setTimeout(r, 700))
    }
    if (method === 'DELETE') deletes++
    await route.fallback()
  })
  await row(page, 'Lunch').getByRole('button', { name: 'Edit payment' }).click()
  const dialog = page.getByRole('dialog', { name: 'Edit payment' })
  await dialog.getByLabel('Amount').fill('500')
  await dialog.getByRole('button', { name: 'Save payment' }).click()
  await dialog.getByRole('button', { name: 'Delete' }).click()
  await dialog.getByRole('button', { name: 'Save payment' }).click()
  await page.keyboard.press('Escape')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeVisible()
  await expect(dialog).toBeHidden({ timeout: 4000 })
  expect(patches).toBe(1)
  expect(deletes).toBe(0)
  await expect(row(page, 'Lunch')).toContainText('₹500')
})

test('a second click on a row bin sends one delete', async ({ page }) => {
  let deletes = 0
  await page.route('**/api/payments/*', async (route) => {
    if (route.request().method() === 'DELETE') {
      deletes++
      await new Promise((r) => setTimeout(r, 400))
    }
    await route.fallback()
  })
  const bin = row(page, 'Lunch').getByRole('button', { name: 'Delete payment' })
  await bin.click()
  await bin.click({ force: true }).catch(() => {})
  await expect(row(page, 'Lunch')).toHaveCount(0)
  expect(deletes).toBe(1)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('on a phone the top bar is two rows: the mark and the buttons, then the month', async ({ page }) => {
  const rows = async () => {
    const tops = await page.locator('.top > *').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2)))
    const [logo, month, acts] = tops
    return { sameRow: Math.abs(logo! - acts!) <= 2, monthBelow: month! > Math.max(logo!, acts!) + 10 }
  }
  for (const width of [360, 390, 412, 446, 600]) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(rows, { message: `at ${width}px` }).toEqual({ sameRow: true, monthBelow: true })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  }
  // Wider than a phone, still narrow: the word is back and the bar is still two rows.
  await page.setViewportSize({ width: 700, height: 900 })
  await expect.poll(rows).toEqual({ sameRow: true, monthBelow: true })
  await expect(page.locator('.logo')).toHaveCSS('font-size', '18px')
})

test('the page grows with the screen and still fits it', async ({ page }) => {
  const shot = process.env.FUDD_SCALE_SHOTS
  const zoom = () => page.evaluate(() => document.documentElement.style.getPropertyValue('zoom'))
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)

  // A wide desktop window: the layout is zoomed, and the page still fits sideways.
  await page.setViewportSize({ width: 1470, height: 900 })
  await expect.poll(zoom).toBe('1.4')
  const wide = (await page.locator('.page').boundingBox())!
  expect(wide.width).toBeGreaterThan(1280)
  expect(wide.width).toBeLessThanOrEqual(1470)
  expect(await fits()).toBe(true)
  if (shot) await page.screenshot({ path: `${shot}/web-1470.png` })

  // A wide phone: laid out 360 wide and zoomed to fill the screen.
  await page.setViewportSize({ width: 446, height: 990 })
  await expect.poll(zoom).toBe('1.24')
  const narrow = (await page.locator('.page').boundingBox())!
  expect(narrow.width).toBeGreaterThan(440)
  expect(await fits()).toBe(true)
  if (shot) await page.screenshot({ path: `${shot}/web-446.png` })

  // The dialog and the toast stay inside the screen.
  await page.getByRole('button', { name: 'Add payment' }).click()
  const dialog = (await page.getByRole('dialog', { name: 'Add payment' }).boundingBox())!
  expect(dialog.y).toBeGreaterThanOrEqual(0)
  expect(dialog.y + dialog.height).toBeLessThanOrEqual(990.5)
  expect(dialog.width).toBeGreaterThan(440)
  await page.keyboard.press('Enter')
  const toast = (await page.getByRole('alert').boundingBox())!
  expect(toast.x).toBeGreaterThanOrEqual(0)
  expect(toast.x + toast.width).toBeLessThanOrEqual(446)
  if (shot) await page.screenshot({ path: `${shot}/web-446-dialog.png` })
  await page.locator('.field-btn').click()
  const picker = (await page.getByRole('dialog', { name: 'Date and time' }).boundingBox())!
  expect(picker.y).toBeGreaterThanOrEqual(0)
  expect(picker.y + picker.height).toBeLessThanOrEqual(990.5)
  if (shot) await page.screenshot({ path: `${shot}/web-446-picker.png` })
})
