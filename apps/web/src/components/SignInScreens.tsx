import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api'
import { DEFAULT_CURRENCY } from '../format'
import { markSignedIn } from '../session'
import { useToast } from '../toast'
import type { Session } from '../types'
import { CurrencySelect } from './CurrencySelect'
import { enterSubmits } from './enterSubmits'

/** The page background with one centred card that looks like a dialog but cannot be closed. */
function GateCard({ onSubmit, children }: { onSubmit: (e: React.FormEvent) => void; children: ReactNode }) {
  return (
    <main className="gate">
      <form className="gate-card" onSubmit={onSubmit} onKeyDown={enterSubmits} noValidate>
        <div className="logo">
          <b aria-hidden="true">f</b>fudd
        </div>
        {children}
      </form>
    </main>
  )
}

/** Focuses the field once the screen is shown. */
function useFocusFirst() {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => ref.current?.focus({ preventScroll: true }), [])
  return ref
}

/** First run: the setup code from the server's log, a sign-in key and the currency. */
export function SetupScreen({ session }: { session: Session }) {
  const toast = useToast()
  const qc = useQueryClient()
  const ids = { code: useId(), key: useId(), currency: useId() }
  const codeRef = useFocusFirst()
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  // After `reset-key` the install already has a currency; start from it.
  const [currency, setCurrency] = useState(session.currency ?? DEFAULT_CURRENCY)

  const start = useMutation({
    mutationFn: async () => {
      await api.setup({ code: code.trim(), password, currency })
      // The server keeps an existing currency and ignores the one sent, so a new choice is saved on its own.
      if (session.currency && currency !== session.currency) {
        try {
          return (await api.updateSettings({ currency })).currency
        } catch (e) {
          toast(e as Error)
          return session.currency
        }
      }
      return currency
    },
    onSuccess: (saved) => markSignedIn(qc, saved),
    onError: (e: Error) => toast(e),
  })

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (start.isPending) return
    if (!code.trim()) return toast('Enter the setup code.')
    if (!password) return toast('Enter a sign-in key.')
    start.mutate()
  }

  return (
    <GateCard onSubmit={submit}>
      <label className="lab" htmlFor={ids.code}>Setup code</label>
      <div className="field">
        <input
          ref={codeRef}
          id={ids.code}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={20}
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
      </div>
      <label className="lab" htmlFor={ids.key}>Sign-in key</label>
      <div className="field">
        <input id={ids.key} type="password" autoComplete="new-password" maxLength={200} value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <label className="lab" htmlFor={ids.currency}>Currency</label>
      <CurrencySelect id={ids.currency} value={currency} onChange={setCurrency} />
      <button type="submit" className="btn brand wide">
        Start
      </button>
    </GateCard>
  )
}

/** One field: the sign-in key. */
export function SignInScreen() {
  const toast = useToast()
  const qc = useQueryClient()
  const id = useId()
  const keyRef = useFocusFirst()
  const [password, setPassword] = useState('')

  const signIn = useMutation({
    mutationFn: () => api.signIn(password),
    onSuccess: () => markSignedIn(qc),
    onError: (e: Error) => toast(e),
  })

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (signIn.isPending) return
    if (!password) return toast('Enter a sign-in key.')
    signIn.mutate()
  }

  return (
    <GateCard onSubmit={submit}>
      <label className="lab" htmlFor={id}>Sign-in key</label>
      <div className="field">
        <input ref={keyRef} id={id} type="password" autoComplete="current-password" maxLength={200} value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <button type="submit" className="btn brand wide">
        Sign in
      </button>
    </GateCard>
  )
}
