import { useId, useMemo, useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { api } from '../api'
import { currencySymbol, formatDateField } from '../format'
import { amountToMinor, chipOrder, minorToAmount, nextAmount } from '../logic'
import { useCurrency } from '../session'
import { useToast } from '../toast'
import type { Category, Payment } from '../types'
import { DateTimePicker } from './DateTimePicker'
import { Dialog } from './Dialog'
import { enterSubmits } from './enterSubmits'
import { Icon } from './Icon'
import { useRefreshAll } from './useRefreshAll'

interface Props {
  categories: Category[]
  payment?: Payment
  onClose: () => void
}

export function PaymentDialog({ categories, payment, onClose }: Props) {
  const toast = useToast()
  const refresh = useRefreshAll()
  const ids = { amount: useId(), cat: useId(), date: useId(), note: useId() }
  const amountRef = useRef<HTMLInputElement>(null)
  const symbol = currencySymbol(useCurrency())
  const [pickerOpen, setPickerOpen] = useState(false)

  // Chip order is fixed when the dialog opens.
  const chips = useMemo(() => chipOrder(categories, payment?.categoryId), [categories, payment])
  const [amount, setAmount] = useState(payment ? minorToAmount(payment.amountMinor) : '')
  const [pickedId, setCategoryId] = useState(payment?.categoryId ?? '')
  // Falls back to the first chip, also when the categories arrive after the dialog opened.
  const categoryId = chips.some((c) => c.id === pickedId) ? pickedId : (chips[0]?.id ?? '')
  // The time shown in the field is the time that is saved.
  const [paidAt, setPaidAt] = useState<Date>(() => (payment ? new Date(payment.paidAt) : new Date()))
  const [note, setNote] = useState(payment?.note ?? '')

  const save = useMutation({
    mutationFn: async () => {
      const amountMinor = amountToMinor(amount)
      const body = { amountMinor, categoryId, note: note.trim(), paidAt: paidAt.toISOString() }
      return payment ? api.updatePayment(payment.id, body) : api.createPayment(body)
    },
    onSuccess: () => {
      refresh()
      onClose()
    },
    onError: (e: Error) => toast(e),
  })

  const remove = useMutation({
    mutationFn: () => api.deletePayment(payment!.id),
    onSuccess: () => {
      refresh()
      onClose()
    },
    onError: (e: Error) => toast(e),
  })

  // While a save or delete is on its way, nothing else can start and the dialog
  // stays open, so a late answer can never close some other dialog.
  const busy = save.isPending || remove.isPending
  const close = () => {
    if (!busy) onClose()
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (busy || !categoryId) return
    if (amountToMinor(amount) === 0) {
      toast('Enter an amount.')
      return
    }
    save.mutate()
  }

  return (
    <Dialog title={payment ? 'Edit payment' : 'Add payment'} className="pay-dialog" onClose={close} initialFocus={amountRef}>
      <form onSubmit={submit} onKeyDown={enterSubmits} noValidate>
        <div className="amt-in">
          <i aria-hidden="true">{symbol}</i>
          <input
            ref={amountRef}
            id={ids.amount}
            aria-label="Amount"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            value={amount}
            onChange={(e) => setAmount(nextAmount(e.target.value, amount))}
          />
        </div>
        <p className="lab" id={ids.cat}>Category</p>
        <div className="filters chips" role="radiogroup" aria-labelledby={ids.cat}>
          {chips.map((c) => (
            <button
              type="button"
              key={c.id}
              role="radio"
              aria-checked={c.id === categoryId}
              className={`f${c.id === categoryId ? ' on' : ''}`}
              onClick={() => setCategoryId(c.id)}
            >
              {c.emoji} {c.name}
            </button>
          ))}
        </div>
        <div className="fields">
          <div>
            <label className="lab" htmlFor={ids.date}>Date and time</label>
            <div className="field">
              <Icon name="cal" />
              <button type="button" id={ids.date} className="field-btn" aria-haspopup="dialog" onClick={() => setPickerOpen(true)}>
                {formatDateField(paidAt)}
              </button>
            </div>
          </div>
          <div>
            <label className="lab" htmlFor={ids.note}>Note (optional)</label>
            <div className="field">
              <Icon name="note" />
              <input id={ids.note} placeholder="Add note" maxLength={140} autoComplete="off" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
        </div>
        <div className="foot">
          {payment && (
            <button type="button" className="btn del" onClick={() => !busy && remove.mutate()}>
              <Icon name="trash" />
              Delete
            </button>
          )}
          <button type="button" className="btn text" onClick={close}>
            Cancel
          </button>
          <button type="submit" className="btn brand">
            Save payment
          </button>
        </div>
      </form>
      {/* Outside the form, so keys and submits in the picker stay in the picker. */}
      {pickerOpen && <DateTimePicker value={paidAt} onPick={setPaidAt} onClose={() => setPickerOpen(false)} />}
    </Dialog>
  )
}
