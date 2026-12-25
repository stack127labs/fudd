import { useMemo, useRef, useState } from 'react'
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { api } from './api'
import { CategoriesDialog } from './components/CategoriesDialog'
import { Dot } from './components/Dot'
import { Icon } from './components/Icon'
import { PaymentDialog } from './components/PaymentDialog'
import { SettingsDialog } from './components/SettingsDialog'
import { useRefreshAll } from './components/useRefreshAll'
import {
  formatCount,
  formatDayHeader,
  formatMoney,
  formatMonthTitle,
  formatPerDay,
  formatShare,
  formatSpentIn,
  formatTime,
} from './format'
import { browserTimeZone, categoryStats, groupByDay, monthOf, shiftMonth } from './logic'
import { useCurrency } from './session'
import { useTheme } from './theme'
import { useToast } from './toast'
import type { Category, Payment } from './types'

const tz = browserTimeZone()

type Css = React.CSSProperties & Record<`--${string}`, string>

export function App() {
  const toast = useToast()
  const refresh = useRefreshAll()
  const [theme, toggleTheme] = useTheme()
  const currency = useCurrency()
  const [month, setMonth] = useState(() => monthOf(new Date()))
  const [filter, setFilter] = useState<string>('all')
  const [dialog, setDialog] = useState<
    { kind: 'add' } | { kind: 'edit'; payment: Payment } | { kind: 'cats' } | { kind: 'settings' } | null
  >(null)

  const categoriesQ = useQuery({ queryKey: ['categories'], queryFn: api.categories })
  const summaryQ = useQuery({ queryKey: ['summary', month, tz], queryFn: () => api.summary(month, tz), placeholderData: keepPreviousData })
  const paymentsQ = useQuery({ queryKey: ['payments', month, tz], queryFn: () => api.payments(month, tz), placeholderData: keepPreviousData })

  const categories = categoriesQ.data ?? []
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])
  const summary = summaryQ.data
  const stats = useMemo(() => categoryStats(summary?.byCategory ?? [], categories), [summary, categories])

  const activeFilter = filter !== 'all' && stats.some((s) => s.categoryId === filter) ? filter : 'all'
  const shown = useMemo(() => {
    const all = paymentsQ.data ?? []
    return activeFilter === 'all' ? all : all.filter((p) => p.categoryId === activeFilter)
  }, [paymentsQ.data, activeFilter])
  const days = useMemo(() => groupByDay(shown), [shown])

  // Ids already being deleted, so a second click on the same row does nothing.
  const deleting = useRef(new Set<string>())
  const removePayment = useMutation({
    mutationFn: (id: string) => api.deletePayment(id),
    onSuccess: () => refresh(),
    onError: (e: Error, id) => {
      deleting.current.delete(id)
      toast(e)
    },
  })
  const deleteRow = (id: string) => {
    if (deleting.current.has(id)) return
    deleting.current.add(id)
    removePayment.mutate(id)
  }

  const goMonth = (delta: number) => {
    setMonth((m) => shiftMonth(m, delta))
    setFilter('all')
  }

  const now = new Date()

  return (
    <div className="page">
      <header className="top">
        <div className="logo">
          <b aria-hidden="true">f</b>fudd
        </div>
        <div className="month">
          <button type="button" className="nav" aria-label="Previous month" onClick={() => goMonth(-1)}>
            <Icon name="left" />
          </button>
          <span aria-live="polite">{formatMonthTitle(month)}</span>
          <button type="button" className="nav" aria-label="Next month" onClick={() => goMonth(1)}>
            <Icon name="right" />
          </button>
        </div>
        <div className="acts">
          <button type="button" className="btn ghost" onClick={() => setDialog({ kind: 'cats' })}>
            Categories
          </button>
          <button type="button" className="btn brand" onClick={() => setDialog({ kind: 'add' })}>
            <Icon name="plus" />
            Add payment
          </button>
          <button type="button" className="icon-btn" aria-label="Settings" onClick={() => setDialog({ kind: 'settings' })}>
            <Icon name="gear" />
          </button>
        </div>
      </header>

      <main className="body">
        <section className="left">
          {summary && (
            <>
              <div className="sum">
                <div className="big">{formatMoney(summary.totalMinor, currency)}</div>
                <div className="lbl">{formatSpentIn(month)}</div>
                <div className="stack">
                  {stats.map((s) => (
                    <i key={s.categoryId} style={{ flex: s.share * 100, '--c': s.category.color } as Css} />
                  ))}
                </div>
                <div className="facts">
                  <span>{formatCount(summary.paymentCount)}</span>
                  <span>{formatPerDay(summary.averagePerDayMinor, currency)}</span>
                </div>
              </div>
              {stats.length > 0 && <div className="h">By category</div>}
              {stats.map((s) => (
                <button
                  type="button"
                  key={s.categoryId}
                  className="cat"
                  aria-pressed={activeFilter === s.categoryId}
                  style={{ '--c': s.category.color } as Css}
                  onClick={() => setFilter(s.categoryId)}
                >
                  <Dot emoji={s.category.emoji} />
                  <div className="mid">
                    <div className="nm">{s.category.name}</div>
                    <div className="track">
                      <i style={{ width: `${s.ratio * 100}%` }} />
                    </div>
                  </div>
                  <div className="amt">
                    {formatMoney(s.totalMinor, currency)}
                    <small>{formatShare(s.share)}</small>
                  </div>
                </button>
              ))}
            </>
          )}
        </section>

        <section className="right">
          {summary && (
            <div className="filters">
              <button type="button" className={`f${activeFilter === 'all' ? ' on' : ''}`} aria-pressed={activeFilter === 'all'} onClick={() => setFilter('all')}>
                All
              </button>
              {stats.map((s) => (
                <button
                  type="button"
                  key={s.categoryId}
                  className={`f${activeFilter === s.categoryId ? ' on' : ''}`}
                  aria-pressed={activeFilter === s.categoryId}
                  onClick={() => setFilter(s.categoryId)}
                >
                  {s.category.emoji} {s.category.name}
                </button>
              ))}
            </div>
          )}
          {days.map((d) => (
            <div key={d.key} className="daygroup">
              <div className="day">
                <span>{formatDayHeader(d.date, now)}</span>
                <span>
                  Day total: <b>{formatMoney(d.totalMinor, currency)}</b>
                </span>
              </div>
              {d.payments.map((p) => (
                <PaymentRow
                  key={p.id}
                  payment={p}
                  category={catMap.get(p.categoryId)}
                  currency={currency}
                  onEdit={() => setDialog({ kind: 'edit', payment: p })}
                  onDelete={() => deleteRow(p.id)}
                />
              ))}
            </div>
          ))}
        </section>
      </main>

      {(dialog?.kind === 'add' || dialog?.kind === 'edit') && (
        <PaymentDialog
          categories={categories}
          payment={dialog.kind === 'edit' ? dialog.payment : undefined}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'settings' && <SettingsDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === 'cats' && (
        <CategoriesDialog categories={categories} theme={theme} onToggleTheme={toggleTheme} onClose={() => setDialog(null)} />
      )}
    </div>
  )
}

function PaymentRow({
  payment,
  category,
  currency,
  onEdit,
  onDelete,
}: {
  payment: Payment
  category?: Category
  currency: string
  onEdit: () => void
  onDelete: () => void
}) {
  const name = category?.name ?? ''
  const title = payment.note || name
  return (
    <div className="row" style={{ '--c': category?.color ?? '#9A8F8A' } as Css}>
      <Dot emoji={category?.emoji ?? '📦'} />
      <div className="mid">
        <div className="nm">{title}</div>
        {payment.note && <div className="ct">{name}</div>}
      </div>
      <div className="t">{formatTime(new Date(payment.paidAt))}</div>
      <div className="a">{formatMoney(payment.amountMinor, currency)}</div>
      <div className="ic">
        <button type="button" className="ic-btn" aria-label="Edit payment" onClick={onEdit}>
          <Icon name="pen" />
        </button>
        <button type="button" className="ic-btn d" aria-label="Delete payment" onClick={onDelete}>
          <Icon name="trash" />
        </button>
      </div>
    </div>
  )
}
