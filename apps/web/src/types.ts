export interface Category {
  id: string
  name: string
  emoji: string
  color: string
  isDefault: boolean
  position: number
  recentCount: number
}

export interface Payment {
  id: string
  amountMinor: number
  categoryId: string
  note: string
  paidAt: string
  createdAt: string
  updatedAt: string
}

export interface CategoryTotal {
  categoryId: string
  totalMinor: number
  paymentCount: number
  share: number
}

export interface Summary {
  month: string
  tz: string
  totalMinor: number
  paymentCount: number
  daysCounted: number
  averagePerDayMinor: number
  byCategory: CategoryTotal[]
}

/** `GET /api/session`: asked first, before anything that needs sign-in. */
export interface Session {
  setup: boolean
  signedIn: boolean
  /** `null` before setup. */
  currency: string | null
  version: string
}

/** A key for AI apps and scripts. The key itself is shown only once, when it is made. */
export interface ApiKey {
  id: string
  name: string
  /** The key's first characters, e.g. `fudd_k_ab12`. */
  start: string
  createdAt: string
  lastUsedAt: string | null
}

export interface Settings {
  currency: string
}
