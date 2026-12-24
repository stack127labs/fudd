import { test, type Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { NOW, setupPage } from '../e2e/mock-api'

const real = process.env.SHOTS_API === 'real'
const out = (name: string) => fileURLToPath(new URL(`../screenshots/${name}.png`, import.meta.url))
const design = (file: string) => new URL(`../../../design/${file}`, import.meta.url).href

test('mockups', async ({ page }) => {
  for (const theme of ['dark', 'light']) {
    await page.setViewportSize({ width: 760, height: 800 })
    await page.goto(design(`web-${theme}.html`))
    // The mockups read --font-sans/--foreground from the page that hosted them; define them here.
    await page.addStyleTag({ content: ':root{--font-sans:system-ui,sans-serif;--foreground:#888;--muted-foreground:#888}' })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(500)
    await page.screenshot({ path: out(`mockup-web-${theme}`), fullPage: true })
  }
})

async function open(page: Page, theme: string, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await page.addInitScript((t) => localStorage.setItem('fudd-theme', t), theme)
  if (real) await page.clock.setFixedTime(new Date(NOW))
  else await setupPage(page)
  await page.goto('/')
  await page.getByText('Day total').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
}

for (const theme of ['dark', 'light']) {
  for (const [w, h] of [[1280, 800], [390, 844]]) {
    test(`app ${theme} ${w}`, async ({ page }) => {
      const tag = `${theme}-${w}`
      await open(page, theme, w, h)
      await page.mouse.move(0, 0)
      await page.screenshot({ path: out(`main-${tag}`), })

      const row = page.locator('.row', { hasText: 'Vegetables' }).first()
      await row.scrollIntoViewIfNeeded()
      await row.hover()
      await page.screenshot({ path: out(`row-hover-${tag}`) })
      await page.mouse.move(0, 0)

      await page.getByRole('button', { name: 'Add payment' }).click()
      await page.getByLabel('Amount').fill('350')
      await page.screenshot({ path: out(`add-dialog-${tag}`) })
      await page.keyboard.press('Escape')

      await page.locator('.row', { hasText: 'Phone case' }).first().getByRole('button', { name: 'Edit payment' }).click()
      await page.screenshot({ path: out(`edit-dialog-${tag}`) })
      await page.keyboard.press('Escape')

      await page.getByRole('button', { name: 'Categories' }).click()
      await page.getByRole('dialog', { name: 'Categories' }).waitFor()
      await page.screenshot({ path: out(`categories-${tag}`) })

      await page.getByRole('button', { name: 'New', exact: true }).click()
      await page.screenshot({ path: out(`category-new-${tag}`) })
      await page.keyboard.press('Escape')

      await page.getByRole('button', { name: 'Edit Food' }).click()
      await page.screenshot({ path: out(`category-edit-${tag}`) })
    })
  }
}

// Side-by-side helper: the app at a width close to the mockup frame (not a final screenshot).
test('compare 800', async ({ page }) => {
  const dir = process.env.SHOTS_COMPARE_DIR
  test.skip(!dir, 'set SHOTS_COMPARE_DIR')
  for (const theme of ['dark', 'light']) {
    await page.context().clearCookies()
    const p = await page.context().newPage()
    await open(p, theme, 800, 760)
    await p.mouse.move(0, 0)
    await p.locator('.row', { hasText: 'Vegetables' }).first().hover()
    await p.screenshot({ path: `${dir}/cmp-main-${theme}.png` })
    await p.getByRole('button', { name: 'Add payment' }).click()
    await p.getByLabel('Amount').fill('350')
    await p.getByLabel('Amount').blur()
    await p.locator('.dialog').screenshot({ path: `${dir}/cmp-add-${theme}.png` })
    await p.keyboard.press('Escape')
    await p.getByRole('button', { name: 'Categories' }).click()
    await p.locator('.dialog').screenshot({ path: `${dir}/cmp-cats-${theme}.png` })
    await p.getByRole('button', { name: 'Edit Food' }).click()
    await p.locator('.dialog').last().screenshot({ path: `${dir}/cmp-cated-${theme}.png` })
    await p.close()
  }
})
