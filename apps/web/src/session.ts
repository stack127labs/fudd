import { useQuery, type QueryClient } from '@tanstack/react-query'
import { api } from './api'
import { DEFAULT_CURRENCY } from './format'
import type { Session } from './types'

export const SESSION_KEY = ['session'] as const

/**
 * `GET /api/session`, the first thing the app asks. It needs no sign-in, so a failure means
 * the server could not be reached: it keeps trying quietly (the first failure shows the toast).
 */
export const sessionQuery = {
  queryKey: SESSION_KEY,
  queryFn: api.session,
  retry: true,
  retryDelay: (attempt: number) => Math.min(1000 * 2 ** attempt, 15_000),
}

/** The install's currency code; every amount on screen is written in it. */
export function useCurrency(): string {
  return useQuery({ ...sessionQuery, select: (s: Session) => s.currency ?? DEFAULT_CURRENCY }).data ?? DEFAULT_CURRENCY
}

/** Setup or sign-in worked: open the app at once, then confirm with the server. */
export function markSignedIn(qc: QueryClient, currency?: string) {
  qc.setQueryData<Session>(SESSION_KEY, (s) =>
    s && { ...s, setup: true, signedIn: true, currency: currency ?? s.currency },
  )
  void qc.invalidateQueries({ queryKey: SESSION_KEY })
}

/**
 * What the query client keeps of a change: nothing once the screen that made it is gone.
 * A change can hold a sign-in key or a new key for AI apps, and the default keeps it 5 minutes.
 */
export const MUTATION_DEFAULTS = { retry: false, gcTime: 0 } as const

/** Signed out here, or the server said `401 unauthorized`: show Sign in and forget the data (removing a query also stops its fetch, quietly). */
export function markSignedOut(qc: QueryClient) {
  const s = qc.getQueryData<Session>(SESSION_KEY)
  if (s?.signedIn) {
    // A session check still on its way was asked while signed in: its answer must not reopen the app.
    void qc.cancelQueries({ queryKey: SESSION_KEY })
    qc.setQueryData<Session>(SESSION_KEY, { ...s, signedIn: false })
  }
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== SESSION_KEY[0] })
  // Finished changes too: one may still hold a key that was typed or shown.
  qc.getMutationCache().clear()
}
