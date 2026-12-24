import type { KeyboardEvent } from 'react'

/** Enter on a chip or swatch (role="radio" buttons) saves the form, like real radio inputs do. Space still picks. */
export function enterSubmits(e: KeyboardEvent<HTMLFormElement>) {
  const t = e.target as HTMLElement
  if (e.key === 'Enter' && t.getAttribute('role') === 'radio') {
    e.preventDefault()
    e.currentTarget.requestSubmit()
  }
}
