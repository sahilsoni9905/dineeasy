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
