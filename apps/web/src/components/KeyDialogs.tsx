import { useEffect, useId, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api'
import { useToast } from '../toast'
import { Dialog } from './Dialog'

/** `Sign-in key`: change it. Every other session ends; this one stays. */
export function KeyDialog({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const ids = { current: useId(), next: useId() }
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')

  const save = useMutation({
    mutationFn: () => api.changePassword(current, next),
    onSuccess: () => onClose(),
    onError: (e: Error) => toast(e),
  })
  const close = () => {
    if (!save.isPending) onClose()
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (save.isPending) return
    if (!current || !next) return toast('Enter a sign-in key.')
    save.mutate()
  }

  return (
    <Dialog title="Sign-in key" className="small-dialog" onClose={close}>
      <form onSubmit={submit} noValidate>
        <label className="lab" htmlFor={ids.current}>Current key</label>
        <div className="field">
          <input id={ids.current} type="password" autoComplete="current-password" maxLength={200} value={current} onChange={(e) => setCurrent(e.target.value)} />
        </div>
        <label className="lab" htmlFor={ids.next}>New key</label>
        <div className="field">
          <input id={ids.next} type="password" autoComplete="new-password" maxLength={200} value={next} onChange={(e) => setNext(e.target.value)} />
        </div>
        <div className="foot">
          <button type="button" className="btn text" onClick={close}>
            Cancel
          </button>
          <button type="submit" className="btn brand">
            Save
          </button>
        </div>
      </form>
    </Dialog>
  )
}

/** `New key`: a name, then the key itself, shown this once. */
export function NewKeyDialog({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const qc = useQueryClient()
  const nameId = useId()
  const [name, setName] = useState('')
  const [made, setMade] = useState<{ name: string; key: string } | null>(null)
  const keyRef = useRef<HTMLInputElement>(null)
  const copyRef = useRef<HTMLButtonElement>(null)

  const save = useMutation({
    mutationFn: () => api.createKey(name.trim()),
    onSuccess: (k) => {
      setMade({ name: k.name, key: k.key })
      void qc.invalidateQueries({ queryKey: ['keys'] })
    },
    onError: (e: Error) => toast(e),
  })
  const close = () => {
    if (!save.isPending) onClose()
  }

  // The name field goes away once the key is shown; Copy is the next thing to do.
  useEffect(() => {
    if (made) copyRef.current?.focus({ preventScroll: true })
  }, [made])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (made) return onClose()
    if (save.isPending) return
    if (!name.trim()) return toast('Enter a name.')
    save.mutate()
  }

  const copy = async () => {
    if (!made) return
    // The selection shows what was copied, and lets the key be copied by hand if the browser refuses.
    keyRef.current?.select()
    try {
      await navigator.clipboard.writeText(made.key)
    } catch {
      // No clipboard API on plain http (an install on a home network): the older command still works there.
      document.execCommand('copy')
    }
  }

  return (
    <Dialog title="New key" className="small-dialog" onClose={close}>
      <form onSubmit={submit} noValidate>
        {made ? (
          <div className="field key-field">
            <input ref={keyRef} aria-label={made.name} readOnly spellCheck={false} value={made.key} onFocus={(e) => e.target.select()} />
            <button ref={copyRef} type="button" className="btn ghost" onClick={() => void copy()}>
              Copy
            </button>
          </div>
        ) : (
          <>
            <label className="lab" htmlFor={nameId}>Name</label>
            <div className="field">
              <input id={nameId} autoComplete="off" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
          </>
        )}
        <div className="foot">
          {made ? (
            <button type="submit" className="btn brand">
              Done
            </button>
          ) : (
            <>
              <button type="button" className="btn text" onClick={close}>
                Cancel
              </button>
              <button type="submit" className="btn brand">
                Save
              </button>
            </>
          )}
        </div>
      </form>
    </Dialog>
  )
}
