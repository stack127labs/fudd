import { expect, test, type Page } from '@playwright/test'
import { live, setupPage, SIGN_IN_KEY, type MockApi } from './mock-api'

// The Settings dialog (docs/ui-rules.md "Sign-in screens", Web): currency, sign-in key, keys for AI apps, sign out.

let api: MockApi

test.use({ permissions: ['clipboard-read', 'clipboard-write'] })

test.beforeEach(async ({ page }) => {
  api = await setupPage(page)
  await page.goto('/')
  await expect(page.locator('.sum .big')).toHaveText('₹42,380')
})

const settings = (page: Page) => page.getByRole('dialog', { name: 'Settings' })
async function openSettings(page: Page) {
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(settings(page)).toBeVisible()
}

test('the gear sits at the right end of the top bar and opens Settings', async ({ page }) => {
  const acts = page.locator('.top .acts button')
  await expect(acts).toHaveCount(3)
  await expect(acts.last()).toHaveAccessibleName('Settings')
  await openSettings(page)
  await expect(settings(page).locator('.srow .nm')).toHaveText(['Currency', 'Sign-in key', 'Keys for AI apps'])
  await expect(settings(page).getByRole('button')).toHaveText(['Change', 'New', 'Sign out'])
  await expect(settings(page).getByLabel('Currency')).toHaveValue('INR')
  await page.keyboard.press('Escape')
  await expect(settings(page)).toBeHidden()
  await expect(page.getByRole('button', { name: 'Settings' })).toBeFocused()
})

test('changing the currency reformats every amount at once, and a change elsewhere arrives live', async ({ page }) => {
  await openSettings(page)
  await settings(page).getByLabel('Currency').selectOption('USD')
  await expect(page.locator('.sum .big')).toHaveText('$42,380')
  expect(api.currency).toBe('USD')
  await page.keyboard.press('Escape')
  await expect(page.locator('.facts')).toHaveText('46 payments$1,766 a day')
  await expect(page.locator('.cat').first().locator('.amt')).toHaveText('$18,00042.5%')
  await expect(page.locator('.day').first()).toHaveText('24 December · TodayDay total: $1,790')
  await expect(page.locator('.row', { hasText: 'Lunch' })).toContainText('$480')
  await page.getByRole('button', { name: 'Add payment' }).click()
  await expect(page.locator('.amt-in i')).toHaveText('$')
  await page.keyboard.press('Escape')

  // A symbol ending in a letter gets a space; Indian grouping only for INR, PKR, BDT and NPR.
  await openSettings(page)
  await settings(page).getByLabel('Currency').selectOption('CHF')
  await expect(page.locator('.sum .big')).toHaveText('CHF 42,380')
  await page.keyboard.press('Escape')
  await expect(page.locator('.cat').first().locator('.amt')).toHaveText('CHF 18,00042.5%')

  // Another device switches to Swedish kronor.
  api.currency = 'SEK'
  await live(page, 'changed')
  await expect(page.locator('.sum .big')).toHaveText('kr 42,380')
  await expect(page.locator('.facts')).toHaveText('46 paymentskr 1,766 a day')
})

test('a failed currency change keeps the old one and shows the toast', async ({ page }) => {
  await openSettings(page)
  api.failNext = { method: 'PATCH', path: '/api/settings', status: 400, message: 'Unknown currency.' }
  await settings(page).getByLabel('Currency').selectOption('EUR')
  await expect(page.getByRole('alert')).toHaveText('Unknown currency.')
  await expect(settings(page).getByLabel('Currency')).toHaveValue('INR')
  await expect(page.locator('.sum .big')).toHaveText('₹42,380')
})

test('changes the sign-in key', async ({ page }) => {
  await openSettings(page)
  await settings(page).getByRole('button', { name: 'Change' }).click()
  const dialog = page.getByRole('dialog', { name: 'Sign-in key' })
  await expect(dialog.getByLabel('Current key')).toBeFocused()
  await expect(dialog.getByLabel('Current key')).toHaveAttribute('type', 'password')
  await expect(dialog.getByLabel('New key')).toHaveAttribute('type', 'password')
  await expect(dialog.getByRole('button')).toHaveText(['Cancel', 'Save'])

  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('alert')).toHaveText('Enter a sign-in key.')
  await dialog.getByLabel('Current key').fill('wrong key here')
  await dialog.getByLabel('New key').fill('a brand new key')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alert')).toHaveText('That sign-in key is wrong.')
  await expect(dialog).toBeVisible()

  await dialog.getByLabel('Current key').fill(SIGN_IN_KEY)
  await page.keyboard.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(settings(page)).toBeVisible()
  expect(api.password).toBe('a brand new key')

  // Escape closes only the small dialog.
  await settings(page).getByRole('button', { name: 'Change' }).click()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(settings(page)).toBeVisible()
})

test('creates a key, shows it once to copy, and deletes it', async ({ page }) => {
  await openSettings(page)
  await expect(settings(page).locator('.krow')).toHaveCount(0)
  await settings(page).getByRole('button', { name: 'New' }).click()
  const dialog = page.getByRole('dialog', { name: 'New key' })
  await expect(dialog.getByLabel('Name')).toBeFocused()
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('alert')).toHaveText('Enter a name.')

  await dialog.getByLabel('Name').fill('Claude')
  await page.keyboard.press('Enter')
  const key = api.keys[0].key
  const field = dialog.getByRole('textbox', { name: 'Claude' })
  await expect(field).toHaveValue(key)
  await expect(field).toHaveAttribute('readonly', '')
  await expect(dialog.getByRole('button')).toHaveText(['Copy', 'Done'])
  await expect(dialog.getByRole('button', { name: 'Copy' })).toBeFocused()
  await dialog.getByRole('button', { name: 'Copy' }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(key)
  // The list behind already has it, by name and first characters only.
  await expect(settings(page).locator('.krow')).toHaveText([`Claude${key.slice(0, 11)}…`])
  await expect(settings(page)).not.toContainText(key)

  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(dialog).toBeHidden()
  // Opening New again starts from the name: the key is never shown again.
  await settings(page).getByRole('button', { name: 'New' }).click()
  await expect(dialog.getByLabel('Name')).toHaveValue('')
  await page.keyboard.press('Escape')

  await settings(page).getByRole('button', { name: 'Delete Claude' }).click()
  await expect(settings(page).locator('.krow')).toHaveCount(0)
  expect(api.keys).toEqual([])
})

test('Copy still works where the browser has no clipboard API (plain http)', async ({ page }) => {
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }))
  await openSettings(page)
  await settings(page).getByRole('button', { name: 'New' }).click()
  const dialog = page.getByRole('dialog', { name: 'New key' })
  await dialog.getByLabel('Name').fill('Script')
  await page.keyboard.press('Enter')
  await dialog.getByRole('button', { name: 'Copy' }).click()
  const selected = await page.evaluate(() => {
    const el = document.activeElement as HTMLInputElement
    return el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0)
  })
  expect(selected).toBe(api.keys[0].key)
})

test('signs out', async ({ page }) => {
  expect(await live(page, 'ready')).toBe(1)
  await openSettings(page)
  await settings(page).getByRole('button', { name: 'Sign out' }).click()
  await expect(page.locator('.gate-card')).toBeVisible()
  await expect(page.getByLabel('Sign-in key')).toBeFocused()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(api.signedIn).toBe(false)
  expect(await live(page, 'changed')).toBe(0)
  await expect(page.getByRole('alert')).toHaveCount(0)
})
