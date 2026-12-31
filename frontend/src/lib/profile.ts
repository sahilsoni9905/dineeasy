export type Hours = { day: number; opens: string; closes: string; closed: boolean }

export type Profile = {
  name: string
  slug: string
  description: string
  logo_url: string | null
  cover_url: string | null
  gallery_urls: string[]
  address: string
  map_url: string | null
  phone: string | null
  hours: Hours[]
  is_open: boolean
  country: string
  currency: string
  timezone: string
}

export const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** Always seven rows, filling in the days that were never set. */
export const fullWeek = (saved: Hours[]): Hours[] =>
  days.map((_, day) => saved.find((h) => h.day === day) ?? { day, opens: '09:00', closes: '22:00', closed: false })
