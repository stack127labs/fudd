import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@fontsource-variable/manrope'
import './styles.css'
import { whenSignedOut } from './api'
import { Gate } from './Gate'
import { ToastProvider, showToast } from './toast'
import { applyScale } from './scale'
import { followChanges } from './live'
import { markSignedOut, MUTATION_DEFAULTS, SESSION_KEY } from './session'
import type { Session } from './types'

applyScale()

// Field borders show the focus colour only while the keyboard is in use (inputs always match :focus-visible).
document.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') document.documentElement.classList.add('kbd')
}, true)
document.addEventListener('pointerdown', () => document.documentElement.classList.remove('kbd'), true)

const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error) => showToast(error),
  }),
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: true, staleTime: 5_000 },
    mutations: MUTATION_DEFAULTS,
  },
})

// Any `401 unauthorized` (the session ended or the key was changed elsewhere) shows Sign in again.
whenSignedOut(() => markSignedOut(queryClient))

// A change made in any app (web, Android or MCP) reloads what is on screen, the currency too.
// The live connection is open only while signed in, so it starts and stops with the session.
let stopLive: (() => void) | null = null
queryClient.getQueryCache().subscribe((event) => {
  if (event.query.queryKey[0] !== SESSION_KEY[0]) return
  const session = queryClient.getQueryData<Session>(SESSION_KEY)
  const signedIn = Boolean(session?.setup && session.signedIn)
  if (signedIn && !stopLive) stopLive = followChanges(() => void queryClient.invalidateQueries())
  if (!signedIn && stopLive) {
    stopLive()
    stopLive = null
  }
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <Gate />
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
)
