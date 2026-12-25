import type { KeyboardEvent } from 'react'

/**
 * Enter on a chip or swatch (role="radio" buttons) or on a select saves the form, like real radio
 * inputs and text fields do. Space still picks.
 */
export function enterSubmits(e: KeyboardEvent<HTMLFormElement>) {
  const t = e.target as HTMLElement
  if (e.key === 'Enter' && (t.getAttribute('role') === 'radio' || t.tagName === 'SELECT')) {
    e.preventDefault()
    e.currentTarget.requestSubmit()
  }
}
