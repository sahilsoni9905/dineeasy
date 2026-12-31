export type UsageDay = { day: string; qr_orders: number; bills: number }

export type ShopUsage = {
  id: string
  name: string
  state: 'active' | 'suspended' | 'expired'
  currency: string
  qr_orders: number
  bills: number
  sales: number
  menu_items: number
  tables: number
  staff: number
  customers: number
  last_used_on: string | null
  days: UsageDay[]
}

export type Usage = { days: UsageDay[]; qr_orders: number; bills: number; restaurants_used: number; restaurants: ShopUsage[] }
