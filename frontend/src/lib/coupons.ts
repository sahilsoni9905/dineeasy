import { formatMoney } from './money'

export type Coupon = {
  code: string
  phone: string | null
  amount: number
  use_min: number
  expires_on: string
  status: 'active' | 'used' | 'expired'
  earned_bill: number
  used_bill: number | null
  used_on: string | null
}

export type CouponSettings = { enabled: boolean; earn_min: number; amount: number; use_min: number }
export type CouponList = { settings: CouponSettings; currency: string; valid_days: number; coupons: Coupon[] }

export type NewCoupon = { code: string; amount: number; use_min: number; expires_on: string }

/** "2027-01-31" as "31 Jan 2027". */
export const day = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** The lines added to the WhatsApp message. */
export function couponText(c: NewCoupon, currency: string): string {
  const minimum = c.use_min > 0 ? ` on a bill of ${formatMoney(c.use_min, currency)} or more` : ''
  return `🎁 Your coupon: ${c.code}\n${formatMoney(c.amount, currency)} off your next visit${minimum}. Valid till ${day(c.expires_on)}.`
}
