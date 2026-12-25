import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@fontsource-variable/manrope'
import './styles.css'
import { App } from './App'
import { ToastProvider, showToast } from './toast'
import { applyScale } from './scale'
import { followChanges } from './live'

applyScale()

// Field borders show the focus colour only while the keyboard is in use (inputs always match :focus-visible).
document.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') document.documentElement.classList.add('kbd')
}, true)
document.addEventListener('pointerdown', () => document.documentElement.classList.remove('kbd'), true)

const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error) => showToast(error.message),
  }),
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: true, staleTime: 5_000 },
    mutations: { retry: false },
  },
})

// A change made in any app (web, Android or MCP) reloads what is on screen.
followChanges(() => void queryClient.invalidateQueries())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <App />
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
)
