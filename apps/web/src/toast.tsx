import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { isSignedOut } from './api'

/** A sentence, or an error whose message is shown. A `401 unauthorized` shows Sign in instead, never a toast. */
type ShowToast = (message: string | Error) => void

const ToastContext = createContext<ShowToast>(() => {})

/** Module-level hook so non-React code (the query cache) can raise a toast. */
let external: ShowToast = () => {}
export function showToast(message: string | Error) {
  external(message)
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const seq = useRef(0)

  const show = useCallback<ShowToast>((what) => {
    if (isSignedOut(what)) return
    const message = typeof what === 'string' ? what : what.message
    window.clearTimeout(timer.current)
    seq.current += 1
    setToast({ id: seq.current, message })
    timer.current = window.setTimeout(() => setToast(null), 4000)
  }, [])

  useEffect(() => {
    external = show
    return () => {
      external = () => {}
      window.clearTimeout(timer.current)
    }
  }, [show])

  return (
    <ToastContext.Provider value={show}>
      {children}
      {createPortal(
        <div className="toast-host">
          {toast && (
            <div key={toast.id} className="toast" role="alert">
              {toast.message}
            </div>
          )}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  )
}

export function useToast(): ShowToast {
  return useContext(ToastContext)
}
