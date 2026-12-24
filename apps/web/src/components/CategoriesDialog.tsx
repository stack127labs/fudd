import { useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { api } from '../api'
import { byPosition } from '../logic'
import type { Theme } from '../theme'
import { useToast } from '../toast'
import type { Category } from '../types'
import { CategoryEditor } from './CategoryEditor'
import { Dot } from './Dot'
import { Dialog } from './Dialog'
import { Icon } from './Icon'
import { useRefreshAll } from './useRefreshAll'

interface Props {
  categories: Category[]
  theme: Theme
  onToggleTheme: () => void
  onClose: () => void
}

export function CategoriesDialog({ categories, theme, onToggleTheme, onClose }: Props) {
  const toast = useToast()
  const refresh = useRefreshAll()
  const [editing, setEditing] = useState<Category | 'new' | null>(null)

  // Ids already being deleted, so a second click on the same row does nothing.
  const deleting = useRef(new Set<string>())
  const remove = useMutation({
    mutationFn: (id: string) => api.deleteCategory(id),
    onSuccess: () => refresh(),
    onError: (e: Error, id) => {
      deleting.current.delete(id)
      toast(e.message)
    },
  })
  const deleteRow = (id: string) => {
    if (deleting.current.has(id)) return
    deleting.current.add(id)
    remove.mutate(id)
  }

  const header = (
    <div className="hd-acts">
      <button
        type="button"
        className="icon-btn"
        aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        onClick={onToggleTheme}
      >
        <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
      </button>
      <button type="button" className="btn ghost" onClick={() => setEditing('new')}>
        <Icon name="plus" />
        New
      </button>
    </div>
  )

  return (
    <>
      <Dialog title="Categories" className="cats-dialog" onClose={onClose} header={header}>
        <ul className="crows">
          {byPosition(categories).map((c) => (
            <li className="crow" key={c.id} style={{ '--c': c.color } as React.CSSProperties}>
              <Dot emoji={c.emoji} />
              <div className="mid nm">{c.name}</div>
              {c.isDefault ? (
                <span className="badge">Default</span>
              ) : (
                <div className="ic">
                  <button type="button" className="ic-btn" aria-label={`Edit ${c.name}`} onClick={() => setEditing(c)}>
                    <Icon name="pen" />
                  </button>
                  <button
                    type="button"
                    className="ic-btn"
                    aria-label={`Delete ${c.name}`}
                    onClick={() => deleteRow(c.id)}
                  >
                    <Icon name="trash" />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </Dialog>
      {editing && (
        <CategoryEditor category={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />
      )}
    </>
  )
}
