import { useRef, useState } from 'react'
import { formatMonthTitle } from '../format'
import { clockParts, monthCells, withClock, withDay } from '../logic'
import { Dialog } from './Dialog'
import { enterSubmits } from './enterSubmits'
import { Icon } from './Icon'

interface Props {
  value: Date
  /** Called with the chosen date and time when `Done` is pressed. */
  onPick: (d: Date) => void
  onClose: () => void
}

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const pad = (n: number) => String(n).padStart(2, '0')
const digits = (text: string) => text.replace(/\D/g, '').slice(0, 2)
const sameDay = (d: Date, y: number, m: number, day: number) => d.getFullYear() === y && d.getMonth() === m && d.getDate() === day

/** Calendar with a 12-hour time row, in its own dialog. Nothing changes until `Done`. */
export function DateTimePicker({ value, onPick, onClose }: Props) {
  const [draft, setDraft] = useState(value)
  const [view, setView] = useState({ y: value.getFullYear(), m: value.getMonth() })
  const clock = clockParts(draft)
  const [hour, setHour] = useState(String(clock.hour))
  const [minute, setMinute] = useState(pad(clock.minute))
  const selected = useRef<HTMLButtonElement>(null)
  const today = new Date()

  const shift = (by: number) => {
    const d = new Date(view.y, view.m + by, 1)
    setView({ y: d.getFullYear(), m: d.getMonth() })
  }

  const typeHour = (text: string) => {
    const t = digits(text)
    setHour(t)
    const n = Number(t)
    if (t !== '' && n >= 1 && n <= 12) setDraft(withClock(draft, n, clock.minute, clock.pm))
  }

  const typeMinute = (text: string) => {
    const t = digits(text)
    setMinute(t)
    const n = Number(t)
    if (t !== '' && n <= 59) setDraft(withClock(draft, clock.hour, n, clock.pm))
  }

  const done = (e: React.FormEvent) => {
    e.preventDefault()
    onPick(draft)
    onClose()
  }

  return (
    <Dialog title="Date and time" className="dp-dialog" onClose={onClose} initialFocus={selected}>
      <form onSubmit={done} onKeyDown={enterSubmits} noValidate>
        <div className="dp-head">
          <button type="button" className="nav" aria-label="Previous month" onClick={() => shift(-1)}>
            <Icon name="left" />
          </button>
          <span aria-live="polite">{formatMonthTitle(`${view.y}-${pad(view.m + 1)}`)}</span>
          <button type="button" className="nav" aria-label="Next month" onClick={() => shift(1)}>
            <Icon name="right" />
          </button>
        </div>
        <div className="dp-grid">
          {WEEKDAYS.map((d, i) => (
            <i key={i} aria-hidden="true">{d}</i>
          ))}
          {monthCells(view.y, view.m).map((day, i) => {
            if (day === null) return <span key={i} />
            const on = sameDay(draft, view.y, view.m, day)
            return (
              <button
                type="button"
                key={i}
                ref={on ? selected : undefined}
                className={`dp-day${on ? ' on' : ''}${sameDay(today, view.y, view.m, day) ? ' today' : ''}`}
                aria-label={new Date(view.y, view.m, day).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}
                aria-pressed={on}
                onClick={() => setDraft(withDay(draft, view.y, view.m, day))}
              >
                {day}
              </button>
            )
          })}
        </div>
        <div className="dp-time">
          <input
            aria-label="Hour"
            inputMode="numeric"
            autoComplete="off"
            value={hour}
            onFocus={(e) => e.target.select()}
            onChange={(e) => typeHour(e.target.value)}
            onBlur={() => setHour(String(clock.hour))}
          />
          <b aria-hidden="true">:</b>
          <input
            aria-label="Minute"
            inputMode="numeric"
            autoComplete="off"
            value={minute}
            onFocus={(e) => e.target.select()}
            onChange={(e) => typeMinute(e.target.value)}
            onBlur={() => setMinute(pad(clock.minute))}
          />
          <div className="dp-ampm" role="radiogroup" aria-label="am or pm">
            {[false, true].map((pm) => (
              <button
                type="button"
                key={String(pm)}
                role="radio"
                aria-checked={clock.pm === pm}
                className={`f${clock.pm === pm ? ' on' : ''}`}
                onClick={() => setDraft(withClock(draft, clock.hour, clock.minute, pm))}
              >
                {pm ? 'pm' : 'am'}
              </button>
            ))}
          </div>
        </div>
        <div className="foot">
          <button type="button" className="btn text" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn brand">
            Done
          </button>
        </div>
      </form>
    </Dialog>
  )
}
