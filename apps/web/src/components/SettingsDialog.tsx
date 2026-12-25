import { useId, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api'
import { markSignedOut, SESSION_KEY, useCurrency } from '../session'
import { useToast } from '../toast'
import type { Session } from '../types'
import { CurrencySelect } from './CurrencySelect'
import { Dialog } from './Dialog'
import { Icon } from './Icon'
import { KeyDialog, NewKeyDialog } from './KeyDialogs'
import { useRefreshAll } from './useRefreshAll'

/** Currency, the sign-in key, keys for AI apps, and Sign out. */
export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const qc = useQueryClient()
  const refresh = useRefreshAll()
  const ids = { currency: useId(), key: useId(), keys: useId() }
  const currency = useCurrency()
  const [open, setOpen] = useState<'key' | 'new' | null>(null)
  const keysQ = useQuery({ queryKey: ['keys'], queryFn: api.keys })

  const saveCurrency = useMutation({
    mutationFn: (code: string) => api.updateSettings({ currency: code }),
    onSuccess: (settings) => {
      // Every amount on the page changes at once; the reload confirms it.
      qc.setQueryData<Session>(SESSION_KEY, (s) => s && { ...s, currency: settings.currency })
      refresh()
    },
    onError: (e: Error) => toast(e),
  })

  // Ids already being deleted, so a second click on the same bin does nothing.
  const deleting = useRef(new Set<string>())
  const removeKey = useMutation({
    mutationFn: (id: string) => api.deleteKey(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['keys'] }),
    onError: (e: Error, id) => {
      deleting.current.delete(id)
      toast(e)
    },
  })
  const deleteKey = (id: string) => {
    if (deleting.current.has(id)) return
    deleting.current.add(id)
    removeKey.mutate(id)
  }

  // The cookie is HttpOnly, so only the server can end the session; if it cannot be reached, stay signed in.
  const signOut = useMutation({
    mutationFn: () => api.signOut(),
    onSuccess: () => markSignedOut(qc),
    onError: (e: Error) => toast(e),
  })

  return (
    <>
      <Dialog title="Settings" className="settings-dialog" onClose={onClose}>
        <div className="srow">
          <label className="nm" htmlFor={ids.currency}>Currency</label>
          <CurrencySelect
            id={ids.currency}
            value={saveCurrency.isPending ? saveCurrency.variables : currency}
            onChange={(code) => !saveCurrency.isPending && code !== currency && saveCurrency.mutate(code)}
          />
        </div>
        <div className="srow">
          <span className="nm" id={ids.key}>Sign-in key</span>
          <button type="button" className="btn ghost" aria-describedby={ids.key} onClick={() => setOpen('key')}>
            Change
          </button>
        </div>
        <div className="srow">
          <span className="nm" id={ids.keys}>Keys for AI apps</span>
          <button type="button" className="btn ghost" aria-describedby={ids.keys} onClick={() => setOpen('new')}>
            <Icon name="plus" />
            New
          </button>
        </div>
        <ul className="krows" aria-labelledby={ids.keys}>
          {(keysQ.data ?? []).map((k) => (
            <li className="krow" key={k.id}>
              <div className="mid">
                <div className="nm">{k.name}</div>
                <div className="ct">{k.start}…</div>
              </div>
              <button type="button" className="ic-btn" aria-label={`Delete ${k.name}`} onClick={() => deleteKey(k.id)}>
                <Icon name="trash" />
              </button>
            </li>
          ))}
        </ul>
        <div className="foot sfoot">
          <button type="button" className="btn ghost" onClick={() => !signOut.isPending && signOut.mutate()}>
            Sign out
          </button>
        </div>
      </Dialog>
      {open === 'key' && <KeyDialog onClose={() => setOpen(null)} />}
      {open === 'new' && <NewKeyDialog onClose={() => setOpen(null)} />}
    </>
  )
}
