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
