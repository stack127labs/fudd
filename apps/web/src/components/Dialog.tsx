import { useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

// Open dialogs, innermost last. Only the top one reacts to Escape and Tab.
const stack: symbol[] = []

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([tabindex="-1"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

interface Props {
  title: string
  className?: string
  onClose: () => void
  /** Element to focus first; defaults to the first focusable element. */
  initialFocus?: React.RefObject<HTMLElement | null>
  header?: ReactNode
  children: ReactNode
}

export function Dialog({ title, className, onClose, initialFocus, header, children }: Props) {
  const panel = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    const me = Symbol('dialog')
    stack.push(me)
    const opener = document.activeElement as HTMLElement | null
    const el = panel.current!
    const first = initialFocus?.current ?? el.querySelector<HTMLElement>(FOCUSABLE) ?? el
    first.focus({ preventScroll: true })
    document.body.classList.add('modal-open')

    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== me) return
      if (e.key === 'Escape') {
        e.preventDefault()
        closeRef.current()
        return
      }
      if (e.key === 'Tab') {
        const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => n.offsetParent !== null || n === document.activeElement)
        if (items.length === 0) {
          e.preventDefault()
          el.focus()
          return
        }
        const firstItem = items[0]
        const lastItem = items[items.length - 1]
        const active = document.activeElement
        if (e.shiftKey && (active === firstItem || !el.contains(active))) {
          e.preventDefault()
          lastItem.focus()
        } else if (!e.shiftKey && (active === lastItem || !el.contains(active))) {
          e.preventDefault()
          firstItem.focus()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      const i = stack.indexOf(me)
      if (i >= 0) stack.splice(i, 1)
      if (stack.length === 0) document.body.classList.remove('modal-open')
      if (opener && document.contains(opener)) opener.focus({ preventScroll: true })
    }
    // Runs once per open dialog.
  }, [])

  return createPortal(
    <div
      className="scrim"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) closeRef.current()
      }}
    >
      <div ref={panel} className={`dialog ${className ?? ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <div className="hd">
          <h3 id={titleId}>{title}</h3>
          {header}
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}
