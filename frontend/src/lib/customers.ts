export type Customer = {
  id: string
  name: string
  phone: string
  marketing_consent: boolean
  visits: number
  last_visit_on: string | null
  days_since: number | null
  messaged_on: string | null
  messaged_since_visit: boolean
}

export type FollowUp = { days: number; percent: number; message: string }
export type CustomerList = { settings: FollowUp; customers: Customer[] }

/** Put the name, restaurant and discount into the owner's message. No name reads as "there". */
export const fillMessage = ({ message, percent }: Pick<FollowUp, 'message' | 'percent'>, name: string, restaurant: string) =>
  message
    .replaceAll('{name}', () => name || 'there')
    .replaceAll('{restaurant}', () => restaurant)
    .replaceAll('{discount}', () => String(percent))

/** What the bill screen is told about a number. */
export type Visits = { name: string; visits: number; last_visit_on: string | null; days_since: number | null }

/** 1st, 2nd, 3rd, 4th … 11th, 12th, 13th … 21st. */
export function ordinal(n: number): string {
  const tens = n % 100
  const end = tens >= 11 && tens <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')
  return `${n}${end}`
}
