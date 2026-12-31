import { useEffect, useState } from 'react'
import { Columns, Stat } from '../components/charts'
import { Button } from '../components/ui'
import { api } from '../lib/api'
import { dayLabel } from '../lib/reports'
import type { Traffic } from '../lib/site'

/** Who is opening the home page. */
export default function WebsiteSection() {
  const [days, setDays] = useState(30)
  const [traffic, setTraffic] = useState<Traffic>()
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    setTraffic(undefined)
    api<Traffic>(`/admin/site?days=${days}`)
      .then((t) => current && (setTraffic(t), setError('')))
      .catch((e: Error) => current && setError(e.message))
    return () => {
      current = false
    }
  }, [days])

  const points = (key: 'visitors' | 'views') => traffic!.days.map((d) => ({ label: dayLabel(d.day), value: d[key] }))

  return (
    <>
      <h1 className="text-2xl font-bold">Website</h1>
      <p className="mt-1 text-sm text-muted">People who opened your home page.</p>
      <div role="group" aria-label="Period" className="mt-3 flex gap-2 sm:max-w-md">
        {[7, 30, 90].map((n) => <Button key={n} className="flex-1" variant={days === n ? 'primary' : 'secondary'} aria-pressed={days === n} onClick={() => setDays(n)}>{n} days</Button>)}
      </div>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {!traffic && !error && <p role="status" className="mt-4 text-muted">Loading…</p>}

      {traffic && (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Visitors today" value={traffic.today.visitors} />
            <Stat label="Visitors" value={traffic.visitors} hint={`Last ${days} days`} />
            <Stat label="Tapped WhatsApp" value={traffic.whatsapp} hint={`Last ${days} days`} />
            <Stat label="Tapped email" value={traffic.email} hint={`Last ${days} days`} />
          </div>
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <Columns title="Visitors per day" points={points('visitors')} />
            <Columns title="Page opens per day" points={points('views')} />
          </div>
          <p className="mt-3 text-xs text-muted">
            A visitor is counted once a day, so someone returning on another day counts again. Days follow India time. Signed-in users are not counted.
          </p>
        </>
      )}
    </>
  )
}
