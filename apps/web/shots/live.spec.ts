import { expect, test, type Page } from '@playwright/test'

// Behaviour check against the real (demo) API. Run with SHOTS_API=real.
// Leaves the data as it found it: only deletes what it creates and reverts its edits.
test.skip(process.env.SHOTS_API !== 'real', 'needs SHOTS_API=real')

const row = (page: Page, text: string) => page.locator('.row', { hasText: text })

async function snapshot(page: Page) {
  return page.evaluate(async () => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
    const get = (u: string) => fetch(u).then((r) => r.json())
    const cats = (await get('/api/categories')).categories
    const pays = []
    for (const m of ['2026-10', '2026-11', '2026-12', '2027-01']) pays.push(...(await get(`/api/payments?month=${m}&tz=${tz}`)).payments)
    const strip = (p: Record<string, unknown>) => ({ ...p, updatedAt: undefined })
    return JSON.stringify({ cats, pays: pays.map(strip) })
  })
}

test('live behaviour', async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
  await expect(page.locator('.sum .big')).toHaveText('₹42,380')
  const before = await snapshot(page)

  // Add with decimals, a note and a changed date.
  await page.getByRole('button', { name: 'Add payment' }).click()
  await page.keyboard.type('59.755')
  await expect(page.getByLabel('Amount')).toHaveValue('59.75')
  await page.getByRole('radio', { name: /Groceries/ }).click()
  await page.locator('.field-btn').click()
  await page.getByRole('button', { name: '23 December 2026', exact: true }).click()
  await page.getByLabel('Hour').fill('7')
  await page.getByLabel('Minute').fill('31')
  await page.getByRole('radio', { name: 'pm' }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByLabel('Note (optional)').fill('Zz live test')
  await page.keyboard.press('Enter')
  await expect(row(page, 'Zz live test')).toContainText('Groceries7:31 pm₹59.75')
  await expect(page.locator('.sum .big')).toHaveText('₹42,439.75')
  await expect(page.locator('.day').nth(1)).toContainText('₹1,318.75')

  // Edit it.
  await row(page, 'Zz live test').hover()
  await row(page, 'Zz live test').getByRole('button', { name: 'Edit payment' }).click()
  await expect(page.getByRole('dialog', { name: 'Edit payment' })).toBeVisible()
  await expect(page.locator('.dialog .f').first()).toHaveText('🛒 Groceries')
  await page.getByLabel('Amount').fill('100.5')
  await page.getByRole('button', { name: 'Save payment' }).click()
  await expect(row(page, 'Zz live test')).toContainText('₹100.5')

  // Delete from the dialog.
  await row(page, 'Zz live test').getByRole('button', { name: 'Edit payment' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await expect(row(page, 'Zz live test')).toHaveCount(0)
  await expect(page.locator('.sum .big')).toHaveText('₹42,380')

  // Add another (keyboard only) and delete it from the row.
  await page.getByRole('button', { name: 'Add payment' }).focus()
  await page.keyboard.press('Enter')
  await page.keyboard.type('7')
  await page.keyboard.press('Tab') // first chip
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Space') // pick the third chip
  await page.getByLabel('Note (optional)').focus()
  await page.keyboard.type('Zz row delete')
  await page.keyboard.press('Enter')
  await expect(row(page, 'Zz row delete')).toBeVisible()
  await row(page, 'Zz row delete').hover()
  await row(page, 'Zz row delete').getByRole('button', { name: 'Delete payment' }).click()
  await expect(row(page, 'Zz row delete')).toHaveCount(0)

  // Month switching and filters.
  await page.locator('.right .f', { hasText: 'Transport' }).click()
  await expect(page.locator('.row .ct').first()).toHaveText('Transport')
  await page.locator('.cat', { hasText: 'Bills' }).click()
  await expect(page.locator('.right .f.on')).toHaveText('🧾 Bills')
  await page.getByRole('button', { name: 'Previous month' }).click()
  await expect(page.locator('.month span')).toHaveText('November 2026')
  await expect(page.locator('.right .f.on')).toHaveText('All')
  await page.getByRole('button', { name: 'Next month' }).click()
  await page.getByRole('button', { name: 'Next month' }).click()
  await expect(page.locator('.month span')).toHaveText('January 2027')
  await expect(page.locator('.sum .big')).toHaveText('₹0')
  await expect(page.locator('.right .f')).toHaveText(['All'])
  await page.getByRole('button', { name: 'Previous month' }).click()
  await expect(page.locator('.sum .big')).toHaveText('₹42,380')

  // Category create / edit / delete; payments move to Other.
  await page.getByRole('button', { name: 'Categories' }).click()
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByLabel('Name').fill('Zz Pets')
  await page.getByRole('radio', { name: '🎁' }).click()
  await page.getByRole('radio', { name: '#2FA39A' }).click()
  await page.keyboard.press('Enter')
  await expect(page.locator('.crow', { hasText: 'Zz Pets' })).toBeVisible()
  await page.getByRole('button', { name: 'Edit Zz Pets' }).click()
  await page.getByLabel('Name').fill('Zz Pet care')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('.crow', { hasText: 'Zz Pet care' })).toBeVisible()
  // Duplicate name shows the API message as a toast only.
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByLabel('Name').fill('food')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  console.log('duplicate name toast:', await page.getByRole('alert').innerText())
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Add payment' }).click()
  await page.getByLabel('Amount').fill('11')
  await page.getByRole('radio', { name: /Zz Pet care/ }).click()
  await page.getByLabel('Note (optional)').fill('Zz moved')
  await page.keyboard.press('Enter')
  await expect(row(page, 'Zz moved')).toContainText('Zz Pet care')
  await page.getByRole('button', { name: 'Categories' }).click()
  await page.getByRole('button', { name: 'Delete Zz Pet care' }).click()
  await expect(page.locator('.crow', { hasText: 'Zz Pet care' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(row(page, 'Zz moved')).toContainText('Other')
  await expect(page.locator('.cat', { hasText: 'Other' })).toContainText('₹11')
  await row(page, 'Zz moved').getByRole('button', { name: 'Delete payment' }).click()
  await expect(row(page, 'Zz moved')).toHaveCount(0)

  // Errors: only a toast, bottom-right on desktop.
  await expect(page.getByRole('alert')).toHaveCount(0, { timeout: 6000 })
  const text = await page.locator('body').innerText()
  await page.route('**/api/payments/**', (r) => r.abort('failed'), { times: 1 })
  await row(page, 'Lunch').first().getByRole('button', { name: 'Delete payment' }).click()
  await expect(page.getByRole('alert')).toHaveText("Can't reach the server.")
  let box = (await page.getByRole('alert').boundingBox())!
  expect(box.x + box.width).toBeGreaterThan(1240)
  expect(box.y + box.height).toBeGreaterThan(760)
  expect((await page.locator('body').innerText()).replace("Can't reach the server.", '').trim()).toBe(text.trim())
  await page.screenshot({ path: 'screenshots/error-toast-dark-1280.png' })

  // ...and at the top on mobile.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**/api/payments/**', (r) => r.abort('failed'), { times: 1 })
  await row(page, 'Lunch').first().getByRole('button', { name: 'Delete payment' }).click()
  box = (await page.getByRole('alert').boundingBox())!
  expect(box.y).toBeLessThan(40)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await page.screenshot({ path: 'screenshots/error-toast-dark-390.png' })
  await expect(row(page, 'Lunch')).toHaveCount(4)

  // Theme button and reload.
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.getByRole('button', { name: 'Categories' }).click()
  await page.getByRole('button', { name: 'Switch to light theme' }).click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.getByRole('button', { name: 'Categories' }).click()
  await page.getByRole('button', { name: 'Switch to dark theme' }).click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')

  expect(await snapshot(page)).toBe(before)
})
