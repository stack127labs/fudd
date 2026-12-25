import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { App } from './App'
import { SetupScreen, SignInScreen } from './components/SignInScreens'
import { sessionQuery } from './session'
import { useToast } from './toast'

/** Setup, Sign in or the app, by what `GET /api/session` says. Nothing at all until it answers. */
export function Gate() {
  const toast = useToast()
  const session = useQuery(sessionQuery)

  // The session check retries by itself; only its first failure in a row is worth a toast.
  const failures = session.failureCount
  const reason = session.failureReason
  useEffect(() => {
    if (failures === 1 && reason) toast(reason)
  }, [failures, reason, toast])

  const s = session.data
  if (!s) return null
  if (!s.setup) return <SetupScreen session={s} />
  if (!s.signedIn) return <SignInScreen />
  return <App />
}
