import { useId, useMemo, useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { api } from '../api'
import { COLORS, emojiChoices } from '../logic'
import { useToast } from '../toast'
import type { Category } from '../types'
import { Dialog } from './Dialog'
import { enterSubmits } from './enterSubmits'
import { Icon } from './Icon'
import { useRefreshAll } from './useRefreshAll'

interface Props {
  category?: Category
  onClose: () => void
}

export function CategoryEditor({ category, onClose }: Props) {
  const toast = useToast()
  const refresh = useRefreshAll()
  const ids = { name: useId(), emoji: useId(), colour: useId() }
  const nameRef = useRef<HTMLInputElement>(null)
  const emojis = useMemo(() => emojiChoices(category?.emoji), [category])
  const [name, setName] = useState(category?.name ?? '')
  const [emoji, setEmoji] = useState(category?.emoji ?? '🍔')
  const [color, setColor] = useState((category?.color ?? '#F0803C').toUpperCase())

  const save = useMutation({
    mutationFn: () => {
      const body = { name: name.trim(), emoji, color }
      return category ? api.updateCategory(category.id, body) : api.createCategory(body)
    },
    onSuccess: () => {
      refresh()
      onClose()
    },
    onError: (e: Error) => toast(e.message),
  })

  const remove = useMutation({
    mutationFn: () => api.deleteCategory(category!.id),
    onSuccess: () => {
      refresh()
      onClose()
    },
    onError: (e: Error) => toast(e.message),
  })

  // While a save or delete is on its way, nothing else can start and the dialog
  // stays open, so a late answer can never close some other dialog.
  const busy = save.isPending || remove.isPending
  const close = () => {
    if (!busy) onClose()
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (!name.trim()) {
      toast('Enter a name.')
      return
    }
    save.mutate()
  }

  return (
    <Dialog title={category ? 'Edit category' : 'New category'} className="cat-editor" onClose={close} initialFocus={nameRef}>
      <form onSubmit={submit} onKeyDown={enterSubmits} noValidate>
        <div className="sfield">
          <label htmlFor={ids.name}>Name</label>
          <input ref={nameRef} id={ids.name} maxLength={24} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="slab" id={ids.emoji}>Emoji</div>
        <div className="emo" role="radiogroup" aria-labelledby={ids.emoji}>
          {emojis.map((em) => (
            <button
              type="button"
              key={em}
              role="radio"
              aria-checked={em === emoji}
              className={em === emoji ? 'on' : undefined}
              onClick={() => setEmoji(em)}
            >
              {em}
            </button>
          ))}
        </div>
        <div className="slab" id={ids.colour}>Colour</div>
        <div className="sw" role="radiogroup" aria-labelledby={ids.colour}>
          {COLORS.map((c) => (
            <button
              type="button"
              key={c}
              role="radio"
              aria-checked={c === color}
              aria-label={c}
              className={c === color ? 'on' : undefined}
              style={{ '--c': c } as React.CSSProperties}
              onClick={() => setColor(c)}
            />
          ))}
        </div>
        <div className="btns">
          {category && (
            <button type="button" className="sbtn del" onClick={() => !busy && remove.mutate()}>
              <Icon name="trash" />
              Delete
            </button>
          )}
          <button type="submit" className="sbtn save">
            Save
          </button>
        </div>
      </form>
    </Dialog>
  )
}
