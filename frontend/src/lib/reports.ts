import { fromMinor } from './money'

export type Report = {
  currency: string
  start: string
  end: string
  today: string
  totals: {
    sales: number
    bills: number
    average: number
    discount: number
    unpaid: number
    unpaid_bills: number
    qr_orders: number
    cancelled: number
    other_currency_bills: number
  }
  days: { day: string; sales: number; bills: number }[]
  items: { name: string; quantity: number; amount: number }[]
  hours: number[]
  customers: { known: number; returning: number }
}

export type BillRow = {
  number: number
  day: string
  time: string
  table: string
  items: string
  currency: string
  subtotal: number
  discount: number
  charges: number
  total: number
  paid: boolean
}

export type Period = 'today' | '7' | '30' | 'month' | 'last-month' | '365'
export const periods: [Period, string][] = [
  ['today', 'Today'],
  ['7', 'Last 7 days'],
  ['30', 'Last 30 days'],
  ['month', 'This month'],
  ['last-month', 'Last month'],
  ['365', 'Last 12 months'],
]

const iso = (date: Date) => date.toISOString().slice(0, 10)

/** First and last day of a period, counting back from the restaurant's today. */
export function range(period: Period, today: string): { start: string; end: string } {
  const date = new Date(`${today}T00:00:00Z`)
  const back = (days: number) => iso(new Date(date.getTime() - days * 86_400_000))
  const [year, month] = [date.getUTCFullYear(), date.getUTCMonth()]
  if (period === 'month') return { start: iso(new Date(Date.UTC(year, month, 1))), end: today }
  if (period === 'last-month') return { start: iso(new Date(Date.UTC(year, month - 1, 1))), end: iso(new Date(Date.UTC(year, month, 0))) }
  return { start: back(period === 'today' ? 0 : Number(period) - 1), end: today }
}

export const dayLabel = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

export const hourLabel = (hour: number) => `${hour % 12 || 12} ${hour < 12 ? 'am' : 'pm'}`

/** One column per day, or per month for long periods. */
export function grouped(days: Report['days']) {
  if (days.length <= 62) return { by: 'day' as const, rows: days.map((d) => ({ ...d, label: dayLabel(d.day) })) }
  const months = new Map<string, { label: string; sales: number; bills: number }>()
  for (const d of days) {
    const key = d.day.slice(0, 7)
    const month = months.get(key) ?? { label: new Date(`${key}-01T00:00:00`).toLocaleDateString(undefined, { month: 'short', year: '2-digit' }), sales: 0, bills: 0 }
    month.sales += d.sales
    month.bills += d.bills
    months.set(key, month)
  }
  return { by: 'month' as const, rows: [...months.values()] }
}

/** A spreadsheet cell. Text that looks like a formula is defused, so opening the file runs nothing. */
export function csvCell(value: string | number): string {
  let text = String(value)
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export function billsCsv(rows: BillRow[]): string {
  const head = ['Bill', 'Date', 'Time', 'Table', 'Items', 'Currency', 'Subtotal', 'Discount', 'Tax and charges', 'Total', 'Paid']
  const body = rows.map((r) => {
    const money = (value: number) => Number(fromMinor(value, r.currency))
    return [r.number, r.day, r.time, r.table, r.items, r.currency, money(r.subtotal), money(r.discount), money(r.charges), money(r.total), r.paid ? 'Yes' : 'No']
  })
  // The mark at the start tells Excel the file is UTF-8, for ₹ and other scripts.
  return `\uFEFF${[head, ...body].map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`
}

export function downloadText(text: string, name: string, type = 'text/csv;charset=utf-8') {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text], { type }))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}
