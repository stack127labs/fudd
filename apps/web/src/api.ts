import type { Category, Payment, Summary } from './types'

export const NO_SERVER = "Can't reach the server."

export class ApiError extends Error {}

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
    const message = (data as { error?: { message?: unknown } } | null)?.error?.message
    // A non-JSON error (for example a proxy that could not reach the API) means no real answer.
    throw new ApiError(typeof message === 'string' && message ? message : NO_SERVER)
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
