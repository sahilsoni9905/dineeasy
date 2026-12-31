import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { ordinal, type Visits } from '../lib/customers'
import { Button } from './ui'

const offers = [5, 10, 15]

/**
 * Tells whoever is billing how often this number has come, with quick discounts
 * for a returning customer if they are allowed to give one.
 */
export function CustomerVisits({ phone, discount, onDiscount }: { phone: string; discount: number; onDiscount?: (percent: number) => void }) {
  const [found, setFound] = useState<Visits & { phone: string }>()

  useEffect(() => {
    let current = true
    // Wait for the typing to stop.
    const timer = setTimeout(() => {
      api<Visits>('/customers/visits', 'POST', { phone })
        .then((v) => current && setFound({ ...v, phone }))
        .catch(() => {}) // only a hint: the bill works without it
    }, 500)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [phone])

  if (found?.phone !== phone) return null
  if (found.visits === 0) return <p role="status" className="mt-2 rounded-xl bg-canvas p-3 text-sm">New customer: this is their first visit.</p>

  const days = found.days_since
  const last = days === null ? '' : days === 0 ? 'Last visit: today' : `Last visit: ${days} ${days === 1 ? 'day' : 'days'} ago`
  return (
    <div role="status" className="mt-2 rounded-xl bg-amber-100 p-3 text-amber-900">
      <p className="font-bold break-words">🎉 {found.name ? `${found.name} is` : 'This customer is'} here for the {ordinal(found.visits + 1)} time!</p>
      {last && <p className="text-sm">{last}</p>}
      {onDiscount && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm font-semibold">
          Give extra off:
          {offers.map((n) => <Button key={n} variant={discount === n ? 'primary' : 'secondary'} aria-pressed={discount === n} onClick={() => onDiscount(discount === n ? 0 : n)}>{n}%</Button>)}
        </div>
      )}
    </div>
  )
}
