import { expect, test, type Page } from '@playwright/test'
import { live, setupPage, SETUP_CODE, SIGN_IN_KEY } from './mock-api'

// Setup, Sign in, and what happens when the session ends (docs/ui-rules.md "Sign-in screens").

const card = (page: Page) => page.locator('.gate-card')
const app = (page: Page) => page.locator('.sum .big')
/** Every word on the card: labels, buttons and the logo. Nothing else may be there. */
const words = (page: Page) =>
  card(page).evaluate((el) => {
    const out: string[] = []
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      // A select shows only its chosen option.
      if (n instanceof HTMLSelectElement) out.push(n.selectedOptions[0]?.text ?? '')
      else if (n.nodeType === Node.TEXT_NODE && !n.parentElement?.closest('select') && n.textContent?.trim()) out.push(n.textContent.trim())
    }
    return out
  })

test('first run: Setup opens the app without a reload', async ({ page }) => {
  const api = await setupPage(page, { setup: false })
  await page.goto('/')
  await expect(card(page)).toBeVisible()
  expect(await words(page)).toEqual(['fudd', 'Setup code', 'Sign-in key', 'Currency', 'INR ₹', 'Start'])
  // The mark is a drawing, not a letter.
  await expect(card(page).locator('.logo b svg')).toBeVisible()
  await expect(page.getByLabel('Setup code')).toBeFocused()
  await expect(page.getByLabel('Sign-in key')).toHaveAttribute('type', 'password')
  await expect(page.getByLabel('Currency')).toHaveValue('INR')
  expect(await page.getByLabel('Currency').locator('option').count()).toBe(36)
  await expect(page.getByLabel('Currency').locator('option').nth(1)).toHaveText('USD $')

  await page.evaluate(() => ((window as unknown as { before: boolean }).before = true))
  // Case and the dash do not matter in the code.
  await page.getByLabel('Setup code').fill(SETUP_CODE.replace('-', '').toLowerCase())
  await page.getByLabel('Sign-in key').fill('a long new sign-in key')
  await page.getByLabel('Currency').selectOption('USD')
  await page.getByLabel('Currency').press('Enter')

  await expect(app(page)).toHaveText('$42,380')
  await expect(card(page)).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { before?: boolean }).before)).toBe(true)
  expect(api.setup).toBe(true)
  expect(api.currency).toBe('USD')
  expect(api.password).toBe('a long new sign-in key')
  await expect(page.getByRole('alert')).toHaveCount(0)
  // Live updates start once signed in.
  expect(await live(page, 'ready')).toBe(1)
})

test('Setup: missing fields and a wrong code show only a toast', async ({ page }) => {
  await setupPage(page, { setup: false })
  await page.goto('/')
  await page.getByRole('button', { name: 'Start' }).click()
  await expect(page.getByRole('alert')).toHaveText('Enter the setup code.')
  await page.getByLabel('Setup code').fill('ABCD-EFGH')
  await page.getByLabel('Setup code').press('Enter')
  await expect(page.getByRole('alert')).toHaveText('Enter a sign-in key.')
  await page.getByLabel('Sign-in key').fill('a long new sign-in key')
  await page.getByLabel('Sign-in key').press('Enter')
  await expect(page.getByRole('alert')).toHaveText('That setup code is wrong.')
  await expect(page.getByRole('alert')).toHaveCount(1)
  await expect(card(page)).toBeVisible()
  expect((await words(page)).join(' ')).toBe('fudd Setup code Sign-in key Currency INR ₹ Start')
})

test('after reset-key, Setup starts from the install currency', async ({ page }) => {
  const api = await setupPage(page, { setup: false, currency: 'EUR' })
  await page.goto('/')
  await expect(page.getByLabel('Currency')).toHaveValue('EUR')
  await page.getByLabel('Setup code').fill(SETUP_CODE)
  await page.getByLabel('Sign-in key').fill('a long new sign-in key')
  await page.getByLabel('Currency').selectOption('GBP')
  await page.getByRole('button', { name: 'Start' }).click()
  await expect(app(page)).toHaveText('£42,380')
  expect(api.currency).toBe('GBP')
})

test('Sign in: a wrong key shows a toast, the right one opens the app', async ({ page }) => {
  const api = await setupPage(page, { signedIn: false })
  await page.goto('/')
  await expect(card(page)).toBeVisible()
  expect(await words(page)).toEqual(['fudd', 'Sign-in key', 'Sign in'])
  const key = page.getByLabel('Sign-in key')
  await expect(key).toBeFocused()
  await expect(key).toHaveAttribute('type', 'password')
  // Nothing that needs sign-in was asked for.
  expect(api.log.filter((l) => !l.startsWith('GET /api/session'))).toEqual([])

  await key.press('Enter')
  await expect(page.getByRole('alert')).toHaveText('Enter a sign-in key.')
  await key.fill('not the key')
  await key.press('Enter')
  await expect(page.getByRole('alert')).toHaveText('That sign-in key is wrong.')
  await expect(card(page)).toBeVisible()
  await key.fill(SIGN_IN_KEY)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(app(page)).toHaveText('₹42,380')
  expect(api.signedIn).toBe(true)
})

test('a 401 in the middle of use returns to Sign in and stops live updates', async ({ page }) => {
  const api = await setupPage(page)
  await page.goto('/')
  await expect(app(page)).toHaveText('₹42,380')
  expect(await live(page, 'ready')).toBe(1)
  await page.getByRole('button', { name: 'Add payment' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()

  // The session ends elsewhere (the sign-in key was changed on another device).
  api.signedIn = false
  await page.getByLabel('Amount').fill('120')
  await page.keyboard.press('Enter')

  await expect(card(page)).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByLabel('Sign-in key')).toBeFocused()
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(await live(page, 'changed')).toBe(0)
  expect(await page.evaluate(() => document.body.classList.contains('modal-open'))).toBe(false)

  await page.getByLabel('Sign-in key').fill(SIGN_IN_KEY)
  await page.keyboard.press('Enter')
  await expect(app(page)).toHaveText('₹42,380')
  expect(await live(page, 'ready')).toBe(1)
})

test('shows nothing until the session answers, and keeps trying when the server is away', async ({ page }) => {
  await setupPage(page)
  let fails = 1
  let release: () => void = () => {}
  const held = new Promise<void>((r) => (release = r))
  await page.route('**/api/session', async (route) => {
    if (fails-- > 0) return route.abort('failed')
    await held
    return route.fallback()
  })
  await page.goto('/')
  await expect(page.getByRole('alert')).toHaveText("Can't reach the server.")
  await expect(page.locator('#root')).toBeEmpty()
  // The quiet retry is under way and not answered yet: still nothing on screen.
  await page.waitForTimeout(2500)
  await expect(page.locator('#root')).toBeEmpty()
  release()
  await expect(app(page)).toHaveText('₹42,380')
})
