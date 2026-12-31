import { Download } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Columns, Ranked, Stat } from '../components/charts'
import { Badge, Button, Card, Sheet } from '../components/ui'
import { api } from '../lib/api'
import { formatMoney } from '../lib/money'
import { csvCell, dayLabel, downloadText } from '../lib/reports'
import type { ShopUsage, Usage, UsageDay } from '../lib/usage'

const metrics = [
  ['qr_orders', 'QR orders'],
  ['bills', 'Bills'],
] as const
type Metric = (typeof metrics)[number][0]

const points = (days: UsageDay[], metric: Metric) => days.map((d) => ({ label: dayLabel(d.day), value: d[metric] }))
const lastUsed = (s: ShopUsage) => (s.last_used_on ? `Last order ${dayLabel(s.last_used_on)}` : 'No orders yet')

/** How the restaurants are using the software. */
export default function UsageSection() {
  const [days, setDays] = useState(30)
  const [usage, setUsage] = useState<Usage>()
  const [error, setError] = useState('')
  const [metric, setMetric] = useState<Metric>('qr_orders')
  const [openId, setOpenId] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    setUsage(undefined)
    api<Usage>(`/admin/usage?days=${days}`)
      .then((u) => current && (setUsage(u), setError('')))
      .catch((e: Error) => current && setError(e.message))
    return () => {
      current = false
    }
  }, [days])

  const open = usage?.restaurants.find((s) => s.id === openId)
  const name = metrics.find((m) => m[0] === metric)![1]

  function download(u: Usage) {
    const head = ['Restaurant', 'State', 'QR orders', 'Bills', 'Sales', 'Currency', 'Menu items', 'Tables', 'Staff', 'Customers', 'Last order']
    const rows = u.restaurants.map((s) => [s.name, s.state, s.qr_orders, s.bills, formatMoney(s.sales, s.currency), s.currency, s.menu_items, s.tables, s.staff, s.customers, s.last_used_on ?? ''])
    downloadText(`\uFEFF${[head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n')}`, `usage-last-${days}-days.csv`)
  }

  return (
    <>
      <h1 className="text-2xl font-bold">Usage</h1>
      <div role="group" aria-label="Period" className="mt-3 flex gap-2 sm:max-w-md">
        {[7, 30, 90].map((n) => <Button key={n} className="flex-1" variant={days === n ? 'primary' : 'secondary'} aria-pressed={days === n} onClick={() => setDays(n)}>{n} days</Button>)}
      </div>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {!usage && !error && <p role="status" className="mt-4 text-muted">Loading…</p>}

      {usage && (
        <>
          <div className="mt-4 grid grid-cols-3 gap-3">
            <Stat label="QR orders" value={usage.qr_orders} />
            <Stat label="Bills made" value={usage.bills} />
            <Stat label="Restaurants using it" value={`${usage.restaurants_used} of ${usage.restaurants.length}`} />
          </div>
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <Columns title="QR orders per day" points={points(usage.days, 'qr_orders')} />
            <Columns title="Bills per day" points={points(usage.days, 'bills')} />
          </div>

          <Card className="mt-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold">By restaurant</h2>
              <div role="group" aria-label="Compare by" className="flex gap-2">
                {metrics.map(([id, label]) => <Button key={id} variant={metric === id ? 'primary' : 'secondary'} aria-pressed={metric === id} onClick={() => setMetric(id)}>{label}</Button>)}
              </div>
            </div>
            {usage.restaurants.length === 0 ? <p className="mt-3 text-sm text-muted">No restaurants yet.</p> : (
              <div className="mt-3">
                <p className="mb-1 text-xs text-muted">{name} in the last {days} days. Tap a restaurant for details.</p>
                <Ranked rows={[...usage.restaurants].sort((a, b) => b[metric] - a[metric]).map((s) => ({
                  id: s.id, label: s.state === 'active' ? s.name : `${s.name} (${s.state})`, value: s[metric], text: String(s[metric]), onClick: () => setOpenId(s.id),
                }))} />
              </div>
            )}
          </Card>
          {usage.restaurants.length > 0 && <Button variant="secondary" className="mt-3 w-full sm:w-auto" onClick={() => download(usage)}><Download className="size-4" /> Download for Excel (CSV)</Button>}
        </>
      )}

      {open && (
        <Sheet title={open.name} onClose={() => setOpenId(null)}>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
            <Badge tone={open.state === 'active' ? 'green' : 'neutral'}>{open.state[0].toUpperCase() + open.state.slice(1)}</Badge>
            {lastUsed(open)} · last {days} days below
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Stat label="QR orders" value={open.qr_orders} />
            <Stat label="Bills" value={open.bills} />
          </div>
          <div className="mt-2"><Stat label="Billed amount" value={formatMoney(open.sales, open.currency)} hint="All bills made, paid or not" /></div>
          <div className="mt-2 space-y-2">
            <Columns title="QR orders per day" points={points(open.days, 'qr_orders')} />
            <Columns title="Bills per day" points={points(open.days, 'bills')} />
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 text-sm">
            {([['Menu items', open.menu_items], ['Tables', open.tables], ['Staff logins', open.staff], ['Customers', open.customers]] as const).map(([label, value]) => (
              <div key={label} className="flex justify-between border-b border-line py-2"><dt className="text-muted">{label}</dt><dd className="font-semibold">{value}</dd></div>
            ))}
          </dl>
        </Sheet>
      )}
    </>
  )
}
