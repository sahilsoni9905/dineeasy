import { Headset, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api'
import { keepFresh } from '../lib/live'
import { Button } from './ui'

type Plan = { ends_on: string | null; days_left: number | null }

/** Shown to the owner in the last days of the plan. It can't be closed, only renewed away. */
export function PlanWarning({ onContact }: { onContact: () => void }) {
  const [plan, setPlan] = useState<Plan>()
  const load = useCallback(() => {
    api<Plan>('/restaurant/plan').then(setPlan).catch(() => {})
  }, [])
  useEffect(() => keepFresh('announce', load), [load])

  if (!plan?.ends_on || plan.days_left == null) return null
  const days = plan.days_left
  const when = days === 0 ? 'today' : `in ${days} day${days > 1 ? 's' : ''}`
  const date = new Date(`${plan.ends_on}T00:00`).toLocaleDateString(undefined, { dateStyle: 'long' })
  return (
    <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-red-900">
      <TriangleAlert className="size-6 shrink-0" />
      <p className="min-w-0 flex-1">
        <b className="block">Your software plan ends {when}</b>
        <span className="text-sm">Last day: {date}. Renew to keep using it.</span>
      </p>
      <Button variant="secondary" className="w-full sm:w-auto" onClick={onContact}><Headset className="size-4" /> Message support</Button>
    </div>
  )
}
