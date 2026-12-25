import type { ApiKey, Category, Payment, Session, Settings, Summary } from './types'

export const NO_SERVER = "Can't reach the server."

export class ApiError extends Error {
  /** The API's `error.code`; empty when there was no real answer. */
  readonly code: string
  constructor(message: string, code = '') {
    super(message)
    this.code = code
  }
}

/** The session ended or never existed: the app shows Sign in instead of a toast. */
export const isSignedOut = (e: unknown) => e instanceof ApiError && e.code === 'unauthorized'

let onSignedOut: () => void = () => {}
/** Called on every `401 unauthorized`, from any request. */
export function whenSignedOut(fn: () => void) {
  onSignedOut = fn
}

async function request<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method: init.method ?? 'GET',
      credentials: 'same-origin',
      // A request that never answers must not leave a dialog waiting for ever.
      signal: AbortSignal.timeout(15_000),
      headers: init.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    })
  } catch {
    throw new ApiError(NO_SERVER)
  }
  if (res.status === 204) return undefined as T
  let data: unknown = null
  try {
    data = await res.json()
  } catch {
    data = null
  }
  if (!res.ok) {
    const error = (data as { error?: { message?: unknown; code?: unknown } } | null)?.error
    const code = typeof error?.code === 'string' ? error.code : ''
    if (res.status === 401 && code === 'unauthorized') onSignedOut()
    // A non-JSON error (for example a proxy that could not reach the API) means no real answer.
    if (typeof error?.message !== 'string' || !error.message) throw new ApiError(NO_SERVER)
    throw new ApiError(error.message, code)
  }
  if (data === null) throw new ApiError(NO_SERVER)
  return data as T
}

const q = (params: Record<string, string | undefined>) => {
  const s = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v) s.set(k, v)
  return s.toString()
}

export const api = {
  // The session is an HttpOnly cookie (`fudd_session`) that the browser keeps; the page never sees it.
  session: () => request<Session>('/api/session'),
  setup: (body: { code: string; password: string; currency: string }) => request<unknown>('/api/setup', { method: 'POST', body }),
  signIn: (password: string) => request<unknown>('/api/sign-in', { method: 'POST', body: { password } }),
  signOut: () => request<void>('/api/sign-out', { method: 'POST' }),
  changePassword: (current: string, next: string) =>
    request<void>('/api/password', { method: 'POST', body: { current, new: next } }),

  keys: () => request<{ keys: ApiKey[] }>('/api/keys').then((r) => r.keys),
  createKey: (name: string) => request<ApiKey & { key: string }>('/api/keys', { method: 'POST', body: { name } }),
  deleteKey: (id: string) => request<void>(`/api/keys/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  updateSettings: (body: Partial<Settings>) => request<Settings>('/api/settings', { method: 'PATCH', body }),

  categories: () => request<{ categories: Category[] }>('/api/categories').then((r) => r.categories),
  createCategory: (body: { name: string; emoji: string; color: string }) =>
    request<Category>('/api/categories', { method: 'POST', body }),
  updateCategory: (id: string, body: Partial<{ name: string; emoji: string; color: string }>) =>
    request<Category>(`/api/categories/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  deleteCategory: (id: string) => request<void>(`/api/categories/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  payments: (month: string, tz: string) =>
    request<{ payments: Payment[] }>(`/api/payments?${q({ month, tz })}`).then((r) => r.payments),
  createPayment: (body: { amountMinor: number; categoryId: string; note: string; paidAt: string }) =>
    request<Payment>('/api/payments', { method: 'POST', body }),
  updatePayment: (id: string, body: Partial<{ amountMinor: number; categoryId: string; note: string; paidAt: string }>) =>
    request<Payment>(`/api/payments/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  deletePayment: (id: string) => request<void>(`/api/payments/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  summary: (month: string, tz: string) => request<Summary>(`/api/summary?${q({ month, tz })}`),
}
