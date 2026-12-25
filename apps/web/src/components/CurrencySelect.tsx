import { CURRENCIES, currencyLabel } from '../format'
import { Icon } from './Icon'

interface Props {
  id: string
  value: string
  onChange: (code: string) => void
}

/** The install's currency: a native select in the usual field look, `INR ₹` and so on. */
export function CurrencySelect({ id, value, onChange }: Props) {
  // A code this build does not list (a newer server) still shows as chosen.
  const known = CURRENCIES.some((c) => c.code === value)
  return (
    <div className="field select">
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {!known && <option value={value}>{currencyLabel(value)}</option>}
        {CURRENCIES.map((c) => (
          <option key={c.code} value={c.code}>
            {currencyLabel(c.code)}
          </option>
        ))}
      </select>
      <Icon name="down" />
    </div>
  )
}
