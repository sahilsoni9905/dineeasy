import { useEffect, useState } from 'react'
import { BillActions, BillView } from '../components/BillView'
import { Badge, Card, Sheet } from '../components/ui'
import { api } from '../lib/api'
import { formatMoney } from '../lib/money'
import type { Bill } from '../lib/orders'

/** The last 100 bills, to print or send again. */
export default function BillsSection() {
  const [bills, setBills] = useState<Bill[]>()
  const [error, setError] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const open = bills?.find((b) => b.id === openId)

  useEffect(() => {
    api<Bill[]>('/bills').then(setBills).catch((e: Error) => setError(e.message))
  }, [])

  async function setPaid(bill: Bill, paid: boolean) {
    setError('')
    try {
      const next = await api<Bill>(`/bills/${bill.id}`, 'PATCH', { paid })
      setBills((all) => all?.map((b) => (b.id === next.id ? next : b)))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-bold">Bills</h1>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {!bills && !error && <p role="status" className="mt-4 text-muted">Loading…</p>}
      {bills?.length === 0 && <p className="mt-4 text-muted">No bills yet.</p>}
      <div className="mt-4 space-y-2">
        {bills?.map((b) => (
          <button key={b.id} type="button" onClick={() => setOpenId(b.id)} className="block w-full text-left">
            <Card className="flex items-center justify-between gap-3 p-4 hover:border-brand-500">
              <span className="min-w-0">
                <span className="block font-bold">#{b.number} · Table {b.table_label}</span>
                <span className="block truncate text-sm text-muted">{new Date(b.created_at).toLocaleString()}</span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <span className="font-bold tabular-nums">{formatMoney(b.total, b.currency)}</span>
                <Badge tone={b.void ? 'neutral' : b.paid ? 'green' : 'brand'}>{b.void ? 'Cancelled' : b.paid ? 'Paid' : 'Not paid'}</Badge>
              </span>
            </Card>
          </button>
        ))}
      </div>

      {open && (
        <Sheet title={`Bill #${open.number}`} onClose={() => setOpenId(null)}>
          <BillView bill={open} />
          {!open.void && (
            <div className="mt-4">
              <label className="mb-3 flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" checked={open.paid} onChange={(e) => setPaid(open, e.target.checked)} className="size-5" />
                Payment received
              </label>
              <BillActions bill={open} />
            </div>
          )}
        </Sheet>
      )}
    </div>
  )
}
