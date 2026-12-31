import type { Row } from './billPdf'
import { formatMoney } from './money'

export type Status = 'present' | 'half_day' | 'absent' | 'leave'
export type Kind = 'advance' | 'bonus' | 'deduction'
export type Entry = { id: string; kind: Kind; amount: number; note: string; day: string }

export type Salary = {
  wage: number
  wage_type: 'monthly' | 'daily'
  currency: string
  present: number
  half_day: number
  absent: number
  leave: number
  base: number
  bonus: number
  deductions: number
  advance: number
  net: number
  entries: Entry[]
  paid_at: string | null
}

export type Person = {
  id: string
  name: string
  job_title: string
  phone: string | null
  wage_type: 'monthly' | 'daily'
  wage: number
  joined_on: string | null
  is_active: boolean
  attendance: Record<string, Status>
  salary: Salary
}

export type Month = {
  month: string
  today: string
  currency: string
  days: number
  people: Person[]
  logins: { id: string; name: string; job: string }[]
}

export const statuses: [Status, string, string][] = [
  ['present', 'Present', 'bg-emerald-700 text-white'],
  ['half_day', 'Half', 'bg-amber-500 text-ink'],
  ['absent', 'Absent', 'bg-red-700 text-white'],
  ['leave', 'Leave', 'bg-sky-700 text-white'],
]

export const kinds: Record<Kind, string> = { advance: 'Advance', bonus: 'Bonus', deduction: 'Deduction' }

/** "2026-01" moved by a number of months. */
export function addMonths(month: string, by: number): string {
  const [year, number] = month.split('-').map(Number)
  const total = year * 12 + number - 1 + by
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}

export const monthName = (month: string) =>
  new Date(`${month}-01T00:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })

export const attendanceLine = (s: Salary) => `${s.present} present · ${s.half_day} half · ${s.absent} absent · ${s.leave} leave`

/** The lines of a payslip, used for the screen, print, PDF and WhatsApp alike. */
export function payslipLines(salary: Salary): [string, string][] {
  const money = (value: number) => formatMoney(value, salary.currency)
  return [
    [salary.wage_type === 'daily' ? 'Daily wage' : 'Monthly wage', money(salary.wage)],
    ['Earned', money(salary.base)],
    ...salary.entries.map((e): [string, string] => [`${kinds[e.kind]}${e.note ? ` (${e.note})` : ''}`, `${e.kind === 'bonus' ? '+' : '−'}${money(e.amount)}`]),
  ]
}

export const paidLine = (s: Salary) => (s.paid_at ? `Paid on ${new Date(s.paid_at).toLocaleDateString()}` : 'Not paid yet')

export function payslipRows(restaurant: string, month: string, person: Person): Row[] {
  const s = person.salary
  return [
    { center: restaurant, size: 34, bold: true },
    { center: `Payslip · ${monthName(month)}` },
    { rule: true },
    { left: person.name, right: person.job_title, bold: true },
    { left: attendanceLine(s) },
    { rule: true },
    ...payslipLines(s).map(([left, right]) => ({ left, right })),
    { left: 'To pay', right: formatMoney(s.net, s.currency), size: 30, bold: true },
    { rule: true },
    { center: paidLine(s), bold: true },
  ]
}
