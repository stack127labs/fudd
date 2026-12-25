import { MutationObserver, QueryClient, QueryObserver } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { markSignedOut, MUTATION_DEFAULTS, SESSION_KEY } from './session'
import type { Session } from './types'

const SIGNED_IN: Session = { setup: true, signedIn: true, currency: 'INR', version: '1.8.0' }
const tick = () => new Promise((r) => setTimeout(r, 0))

function client() {
  return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: MUTATION_DEFAULTS } })
}

describe('markSignedOut', () => {
  it('shows Sign in and forgets every other query', () => {
    const qc = client()
    qc.setQueryData(SESSION_KEY, SIGNED_IN)
    qc.setQueryData(['payments', '2026-12'], [{ id: 'p1' }])
    markSignedOut(qc)
    expect(qc.getQueryData<Session>(SESSION_KEY)).toEqual({ ...SIGNED_IN, signedIn: false })
    expect(qc.getQueryData(['payments', '2026-12'])).toBeUndefined()
  })

  it('drops the answer of a session check that was already on its way', async () => {
    const qc = client()
    qc.setQueryData(SESSION_KEY, SIGNED_IN)
    let answer!: (s: Session) => void
    const observer = new QueryObserver<Session>(qc, {
      queryKey: SESSION_KEY,
      queryFn: () => new Promise<Session>((resolve) => (answer = resolve)),
    })
    const stop = observer.subscribe(() => {})
    void qc.refetchQueries({ queryKey: SESSION_KEY })
    await tick()
    expect(qc.isFetching({ queryKey: SESSION_KEY })).toBe(1)

    markSignedOut(qc)
    answer(SIGNED_IN)
    await tick()
    expect(qc.getQueryData<Session>(SESSION_KEY)?.signedIn).toBe(false)
    expect(qc.isFetching({ queryKey: SESSION_KEY })).toBe(0)
    stop()
  })

  it('forgets finished changes, which may hold a key', async () => {
    const qc = client()
    qc.setQueryData(SESSION_KEY, SIGNED_IN)
    const observer = new MutationObserver(qc, { mutationFn: async () => ({ key: 'fudd_k_shown_once' }) })
    const stop = observer.subscribe(() => {})
    await observer.mutate()
    expect(qc.getMutationCache().getAll()).toHaveLength(1)
    markSignedOut(qc)
    expect(qc.getMutationCache().getAll()).toHaveLength(0)
    stop()
  })
})

describe('MUTATION_DEFAULTS', () => {
  it('keeps nothing of a change once its screen is gone', async () => {
    const qc = client()
    const typed = 'the sign-in key'
    const observer = new MutationObserver(qc, { mutationFn: async () => typed.length })
    const stop = observer.subscribe(() => {})
    await observer.mutate()
    expect(qc.getMutationCache().getAll()).toHaveLength(1)
    stop()
    await tick()
    expect(qc.getMutationCache().getAll()).toHaveLength(0)
  })
})
