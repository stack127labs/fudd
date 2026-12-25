import type { Page, Route } from '@playwright/test'

// In-memory stand-in for apps/api (docs/api.md), filled with the mockup data
// (December 2026, today 24 December, Asia/Kolkata). Used only by the Playwright tests.

export interface MockCategory {
  id: string
  name: string
  emoji: string
  color: string
  isDefault: boolean
  position: number
  recentCount: number
}

export interface MockPayment {
  id: string
  amountMinor: number
  categoryId: string
  note: string
  paidAt: string
  createdAt: string
  updatedAt: string
}

const IST_OFFSET_MIN = 330

/** Local IST wall time → ISO UTC string. */
export function ist(y: number, mo: number, d: number, h: number, mi: number): string {
  return new Date(Date.UTC(y, mo - 1, d, h, mi) - IST_OFFSET_MIN * 60_000).toISOString()
}

export const NOW = '2026-12-24T13:42:00+05:30'

function seedCategories(): MockCategory[] {
  // recentCount chosen so the editor chips match the mockup order.
  const rows: [string, string, string, string, number][] = [
    ['rent', 'Rent', '🏠', '#8E6BC1', 20],
    ['groc', 'Groceries', '🛒', '#6FA644', 30],
    ['food', 'Food', '🍔', '#F0803C', 40],
    ['bill', 'Bills', '🧾', '#D9A520', 12],
    ['shop', 'Shopping', '🛍️', '#D9588C', 10],
    ['tran', 'Transport', '🚌', '#4A86D9', 25],
    ['heal', 'Health', '💊', '#2FA39A', 5],
    ['othr', 'Other', '📦', '#9A8F8A', 0],
  ]
  return rows.map(([id, name, emoji, color, recentCount], position) => ({
    id,
    name,
    emoji,
    color,
    isDefault: id === 'othr',
    position,
    recentCount,
  }))
}

function seedPayments(): MockPayment[] {
  const out: MockPayment[] = []
  let n = 0
  const add = (cat: string, whole: number, note: string, d: number, h: number, mi: number) => {
    n += 1
    const paidAt = ist(2026, 12, d, h, mi)
    out.push({ id: `p${n}`, amountMinor: whole * 100, categoryId: cat, note, paidAt, createdAt: paidAt, updatedAt: paidAt })
  }
  // Rows visible in the mockup.
  add('food', 480, 'Lunch', 24, 13, 10)
  add('groc', 1250, 'Vegetables', 24, 10, 42)
  add('tran', 60, 'Metro', 24, 9, 5)
  add('shop', 899, 'Phone case', 23, 19, 30)
  add('food', 220, 'Tea and snacks', 23, 16, 15)
  add('tran', 140, 'Auto', 23, 9, 20)
  add('bill', 1460, 'Electricity', 22, 18, 5)
  add('groc', 460, 'Fruits', 22, 11, 15)
  add('food', 180, 'Breakfast', 22, 9, 30)
  add('rent', 18000, 'December rent', 1, 10, 0)
  add('heal', 700, 'Medicines', 12, 18, 40)
  add('heal', 500, 'Checkup', 5, 11, 0)

  // Filler on 2–21 December so the month totals match the mockup.
  const fill: [string, number, number, string][] = [
    // category, count, total, note
    ['groc', 7, 7240 - 1250 - 460, 'Groceries run'],
    ['food', 11, 5860 - 480 - 220 - 180, 'Meal'],
    ['bill', 3, 4120 - 1460, 'Bill'],
    ['shop', 4, 3650 - 899, 'Shopping'],
    ['tran', 9, 2310 - 60 - 140, 'Ride'],
  ]
  let day = 2
  for (const [cat, count, total, note] of fill) {
    const base = Math.floor(total / count)
    for (let i = 0; i < count; i++) {
      const amt = i === count - 1 ? total - base * (count - 1) : base
      add(cat, amt, note, day, 8 + (i % 12), 5 * (i % 12))
      day = day >= 21 ? 2 : day + 1
    }
  }
  return out
}

function json(route: Route, status: number, body?: unknown) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: body === undefined ? '' : JSON.stringify(body),
  })
}

function err(route: Route, status: number, code: string, message: string) {
  return json(route, status, { error: { code, message } })
}

export interface MockKey {
  id: string
  name: string
  start: string
  createdAt: string
  lastUsedAt: string | null
  key: string
}

/** Where a test starts: a set-up install with the browser signed in, unless it says otherwise. */
export interface MockStart {
  setup?: boolean
  signedIn?: boolean
  currency?: string | null
}

export const SETUP_CODE = 'K7QM-2XPA'
export const SIGN_IN_KEY = 'correct horse battery'

const CURRENCY_CODES = new Set([
  'INR', 'USD', 'EUR', 'GBP', 'JPY', 'CNY', 'AUD', 'CAD', 'NZD', 'SGD', 'HKD', 'CHF', 'SEK', 'NOK', 'DKK', 'PLN', 'AED', 'SAR',
  'ILS', 'TRY', 'ZAR', 'NGN', 'KES', 'EGP', 'BRL', 'MXN', 'IDR', 'MYR', 'PHP', 'THB', 'VND', 'KRW', 'PKR', 'BDT', 'LKR', 'NPR',
])

export class MockApi {
  categories = seedCategories()
  payments = seedPayments()
  /** Whether the sign-in key has been chosen (`POST /api/setup` done). */
  setup = true
  /** Stands in for the `fudd_session` cookie: true while this browser has a working session. */
  signedIn = true
  password = SIGN_IN_KEY
  currency: string | null = 'INR'
  keys: MockKey[] = []
  /** Paths hit, e.g. "GET /api/summary?month=2026-12&tz=Asia/Kolkata". */
  log: string[] = []
  /** Next request matching this method+path prefix fails with this error. */
  failNext: { method: string; path: string; status: number; message: string } | null = null
  seq = 1000

  constructor(start: MockStart = {}) {
    if (start.setup === false) {
      this.setup = false
      this.signedIn = false
      this.currency = null
    }
    if (start.signedIn !== undefined) this.signedIn = start.signedIn
    if (start.currency !== undefined) this.currency = start.currency
  }

  async install(page: Page) {
    await page.route('**/api/**', (route) => this.handle(route))
  }

  private monthRange(month: string): [number, number] {
    const [y, m] = month.split('-').map(Number)
    const start = Date.UTC(y, m - 1, 1) - IST_OFFSET_MIN * 60_000
    const end = Date.UTC(y, m, 1) - IST_OFFSET_MIN * 60_000
    return [start, end]
  }

  inMonth(month: string): MockPayment[] {
    const [s, e] = this.monthRange(month)
    return this.payments
      .filter((p) => {
        const t = Date.parse(p.paidAt)
        return t >= s && t < e
      })
      .sort((a, b) => Date.parse(b.paidAt) - Date.parse(a.paidAt) || Date.parse(b.createdAt) - Date.parse(a.createdAt))
  }

  summary(month: string) {
    const list = this.inMonth(month)
    const total = list.reduce((s, p) => s + p.amountMinor, 0)
    const [y, m] = month.split('-').map(Number)
    const daysCounted = month === '2026-12' ? 24 : month < '2026-12' ? new Date(Date.UTC(y, m, 0)).getUTCDate() : 0
    const per = new Map<string, { totalMinor: number; paymentCount: number }>()
    for (const p of list) {
      const c = per.get(p.categoryId) ?? { totalMinor: 0, paymentCount: 0 }
      c.totalMinor += p.amountMinor
      c.paymentCount += 1
      per.set(p.categoryId, c)
    }
    const pos = new Map(this.categories.map((c) => [c.id, c.position]))
    const byCategory = [...per.entries()]
      .map(([categoryId, v]) => ({ categoryId, ...v, share: Math.round((v.totalMinor / total) * 10000) / 10000 }))
      .sort((a, b) => b.totalMinor - a.totalMinor || (pos.get(a.categoryId) ?? 0) - (pos.get(b.categoryId) ?? 0))
    return {
      month,
      tz: 'Asia/Kolkata',
      totalMinor: total,
      paymentCount: list.length,
      daysCounted,
      averagePerDayMinor: daysCounted ? Math.round(total / daysCounted) : 0,
      byCategory,
    }
  }

  private async handle(route: Route) {
    const req = route.request()
    const url = new URL(req.url())
    const method = req.method()
    const path = url.pathname
    this.log.push(`${method} ${path}${url.search}`)

    if (this.failNext && this.failNext.method === method && path.startsWith(this.failNext.path)) {
      const f = this.failNext
      this.failNext = null
      if (f.status === 0) return route.abort('failed')
      return err(route, f.status, 'validation_error', f.message)
    }

    const body = req.postData() ? JSON.parse(req.postData()!) : undefined
    const now = new Date().toISOString()

    if (path === '/api/health') return json(route, 200, { ok: true })

    // ---- Auth (docs/api.md "Auth"): these routes need no sign-in.
    if (path === '/api/session' && method === 'GET') {
      return json(route, 200, { setup: this.setup, signedIn: this.signedIn, currency: this.currency, version: '1.8' })
    }
    if (path === '/api/setup' && method === 'POST') {
      if (this.setup) return err(route, 409, 'already_set_up', 'This fudd is already set up.')
      if (String(body.code ?? '').replace(/-/g, '').toUpperCase() !== SETUP_CODE.replace('-', ''))
        return err(route, 403, 'wrong_setup_code', 'That setup code is wrong.')
      const password = String(body.password ?? '')
      if (password.length < 8) return err(route, 400, 'validation_error', 'The sign-in key must be at least 8 characters.')
      if (this.currency === null) {
        if (!CURRENCY_CODES.has(body.currency)) return err(route, 400, 'validation_error', 'Unknown currency.')
        this.currency = body.currency
      }
      this.setup = true
      this.password = password
      this.signedIn = true
      return json(route, 201, { signedIn: true })
    }
    if (path === '/api/sign-in' && method === 'POST') {
      if (!this.setup) return err(route, 409, 'not_set_up', 'Finish setup in the browser first.')
      if (body.password !== this.password) return err(route, 401, 'wrong_password', 'That sign-in key is wrong.')
      this.signedIn = true
      return json(route, 200, { signedIn: true })
    }
    if (path === '/api/sign-out' && method === 'POST') {
      this.signedIn = false
      return json(route, 204)
    }

    // Every other route needs the session.
    if (!this.signedIn) return err(route, 401, 'unauthorized', 'Sign in first.')

    if (path === '/api/password' && method === 'POST') {
      if (body.current !== this.password) return err(route, 401, 'wrong_password', 'That sign-in key is wrong.')
      if (String(body.new ?? '').length < 8) return err(route, 400, 'validation_error', 'The sign-in key must be at least 8 characters.')
      this.password = body.new
      return json(route, 204)
    }
    if (path === '/api/keys' && method === 'GET') {
      return json(route, 200, { keys: this.keys.map(({ key: _, ...k }) => k) })
    }
    if (path === '/api/keys' && method === 'POST') {
      const name = String(body.name ?? '').trim()
      if (!name || name.length > 40) return err(route, 400, 'validation_error', 'Name must be 1 to 40 characters.')
      if (this.keys.length >= 10) return err(route, 409, 'too_many_keys', 'Delete a key first.')
      const n = this.seq++
      const key = `fudd_k_${n.toString(16).padStart(4, '0')}x7Qp2LmZ9vR4tB8wK3nY6cH1dF5g`
      const made: MockKey = { id: `k${n}`, name, start: key.slice(0, 11), createdAt: now, lastUsedAt: null, key }
      this.keys.unshift(made)
      return json(route, 201, made)
    }
    const keyMatch = /^\/api\/keys\/([^/]+)$/.exec(path)
    if (keyMatch && method === 'DELETE') {
      const before = this.keys.length
      this.keys = this.keys.filter((k) => k.id !== decodeURIComponent(keyMatch[1]))
      if (this.keys.length === before) return err(route, 404, 'not_found', 'Key not found.')
      return json(route, 204)
    }
    if (path === '/api/settings' && method === 'GET') return json(route, 200, { currency: this.currency })
    if (path === '/api/settings' && method === 'PATCH') {
      if (!CURRENCY_CODES.has(body.currency)) return err(route, 400, 'validation_error', 'Unknown currency.')
      this.currency = body.currency
      return json(route, 200, { currency: this.currency })
    }

    if (path === '/api/categories' && method === 'GET') {
      return json(route, 200, { categories: [...this.categories].sort((a, b) => a.position - b.position) })
    }
    if (path === '/api/categories' && method === 'POST') {
      const name = String(body.name ?? '').trim()
      if (!name) return err(route, 400, 'validation_error', 'Name is required.')
      if (this.categories.some((c) => c.name.toLowerCase() === name.toLowerCase()))
        return err(route, 409, 'category_name_taken', 'A category with this name already exists.')
      const def = this.categories.find((c) => c.isDefault)!
      const cat: MockCategory = {
        id: `c${this.seq++}`,
        name,
        emoji: body.emoji,
        color: String(body.color).toUpperCase(),
        isDefault: false,
        position: def.position,
        recentCount: 0,
      }
      def.position += 1
      this.categories.push(cat)
      return json(route, 201, cat)
    }
    const catMatch = /^\/api\/categories\/([^/]+)$/.exec(path)
    if (catMatch) {
      const cat = this.categories.find((c) => c.id === decodeURIComponent(catMatch[1]))
      if (!cat) return err(route, 404, 'not_found', 'Category not found.')
      if (method === 'PATCH') {
        if (body.name !== undefined) {
          const name = String(body.name).trim()
          if (this.categories.some((c) => c.id !== cat.id && c.name.toLowerCase() === name.toLowerCase()))
            return err(route, 409, 'category_name_taken', 'A category with this name already exists.')
          cat.name = name
        }
        if (body.emoji !== undefined) cat.emoji = body.emoji
        if (body.color !== undefined) cat.color = String(body.color).toUpperCase()
        return json(route, 200, cat)
      }
      if (method === 'DELETE') {
        if (cat.isDefault) return err(route, 409, 'default_category', 'The default category cannot be deleted.')
        const def = this.categories.find((c) => c.isDefault)!
        for (const p of this.payments) if (p.categoryId === cat.id) p.categoryId = def.id
        this.categories = this.categories.filter((c) => c.id !== cat.id)
        this.categories.sort((a, b) => a.position - b.position).forEach((c, i) => (c.position = i))
        return json(route, 204)
      }
    }

    if (path === '/api/payments' && method === 'GET') {
      const month = url.searchParams.get('month') ?? '2026-12'
      return json(route, 200, { month, tz: url.searchParams.get('tz'), payments: this.inMonth(month) })
    }
    if (path === '/api/payments' && method === 'POST') {
      if (!(body.amountMinor > 0)) return err(route, 400, 'validation_error', 'Amount must be more than zero.')
      if (!this.categories.some((c) => c.id === body.categoryId)) return err(route, 400, 'validation_error', 'Unknown category.')
      const p: MockPayment = {
        id: `p${this.seq++}`,
        amountMinor: body.amountMinor,
        categoryId: body.categoryId,
        note: String(body.note ?? '').trim(),
        paidAt: new Date(body.paidAt ?? now).toISOString(),
        createdAt: now,
        updatedAt: now,
      }
      this.payments.push(p)
      return json(route, 201, p)
    }
    const payMatch = /^\/api\/payments\/([^/]+)$/.exec(path)
    if (payMatch) {
      const p = this.payments.find((x) => x.id === decodeURIComponent(payMatch[1]))
      if (!p) return err(route, 404, 'not_found', 'Payment not found.')
      if (method === 'PATCH') {
        if (body.amountMinor !== undefined) p.amountMinor = body.amountMinor
        if (body.categoryId !== undefined) p.categoryId = body.categoryId
        if (body.note !== undefined) p.note = String(body.note).trim()
        if (body.paidAt !== undefined) p.paidAt = new Date(body.paidAt).toISOString()
        p.updatedAt = now
        return json(route, 200, p)
      }
      if (method === 'DELETE') {
        this.payments = this.payments.filter((x) => x !== p)
        return json(route, 204)
      }
    }

    if (path === '/api/summary' && method === 'GET') {
      return json(route, 200, this.summary(url.searchParams.get('month') ?? '2026-12'))
    }

    return err(route, 404, 'not_found', 'Not found.')
  }
}

export async function setupPage(page: Page, start: MockStart = {}): Promise<MockApi> {
  const api = new MockApi(start)
  await page.clock.setFixedTime(new Date(NOW))
  await api.install(page)
  // Stand-in for the live change stream (GET /api/events): a test sends the events itself with `live`.
  await page.addInitScript(() => {
    const open: { on: Map<string, () => void> }[] = []
    class FakeEventSource {
      static CLOSED = 2
      readyState = 1
      onerror: (() => void) | null = null
      on = new Map<string, () => void>()
      constructor(public url: string) {
        open.push(this)
      }
      addEventListener(name: string, fn: () => void) {
        this.on.set(name, fn)
      }
      close() {
        this.readyState = 2
        open.splice(open.indexOf(this), 1)
      }
    }
    const w = window as unknown as Record<string, unknown>
    w.EventSource = FakeEventSource
    w.__fuddLive = (name: string) => {
      open.forEach((s) => s.on.get(name)?.())
      return open.length
    }
  })
  return api
}

/** Sends one event of the live change stream to the page. Returns how many connections got it. */
export function live(page: Page, name: 'ready' | 'changed'): Promise<number> {
  return page.evaluate((n) => (window as unknown as { __fuddLive: (name: string) => number }).__fuddLive(n), name)
}
