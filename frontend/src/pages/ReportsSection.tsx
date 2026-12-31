import { Download } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Columns, Ranked, Stat } from '../components/charts'
import { Button, Card, fieldClass } from '../components/ui'
import { api } from '../lib/api'
import { formatMoney } from '../lib/money'
import { billsCsv, downloadText, grouped, hourLabel, periods, range, type BillRow, type Period, type Report } from '../lib/reports'

const localToday = () => {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

export default function ReportsSection() {
  const [period, setPeriod] = useState<Period>('30')
  const [report, setReport] = useState<Report>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  // The restaurant may be on another date from this device; use its date once known.
  const [today, setToday] = useState(localToday)
  const { start, end } = range(period, today)
  const query = `start=${start}&end=${end}`

  useEffect(() => {
    let current = true
    setLoading(true)
    api<Report>(`/reports?${query}`)
      .then((r) => {
        if (!current) return
        setReport(r)
        setToday(r.today)
        setError('')
      })
      .catch((e: Error) => current && setError(e.message))
      .finally(() => current && setLoading(false))
    return () => {
      current = false
    }
  }, [query])

  async function download() {
    try {
      downloadText(billsCsv(await api<BillRow[]>(`/reports/bills?${query}`)), `sales-${start}-to-${end}.csv`)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div className="max-w-4xl">
      <h1 className="text-2xl font-bold">Reports</h1>
      <label className="mt-3 block max-w-xs text-sm font-semibold">Period
        <select value={period} onChange={(e) => setPeriod(e.target.value as Period)} className={fieldClass}>
          {periods.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {!report && !error && <p role="status" className="mt-4 text-muted">Loading…</p>}
      {report && <div className={loading ? 'opacity-50' : ''}><ReportBody report={report} onDownload={download} /></div>}
    </div>
  )
}

function ReportBody({ report: r, onDownload }: { report: Report; onDownload: () => void }) {
  const money = (value: number) => formatMoney(value, r.currency)
  const series = grouped(r.days)
  const t = r.totals
  // Show the hours from the first busy one to the last.
  const busy = r.hours.flatMap((n, hour) => (n ? [hour] : []))
  const hours = busy.length ? r.hours.slice(busy[0], busy[busy.length - 1] + 1).map((value, i) => ({ label: hourLabel(busy[0] + i), value })) : [{ label: '', value: 0 }]

  return (
    <>
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Sales" value={money(t.sales)} hint={t.unpaid_bills ? `${money(t.unpaid)} not paid yet` : undefined} />
        <Stat label="Bills" value={t.bills} />
        <Stat label="Average bill" value={money(t.average)} />
        <Stat label="Discount given" value={money(t.discount)} />
        <Stat label="QR orders" value={t.qr_orders} hint="Sent by diners" />
        <Stat label="Cancelled orders" value={t.cancelled} />
        <Stat label="Customers with a number" value={r.customers.known} />
        <Stat label="Came back" value={r.customers.returning} hint="Visited more than once" />
      </div>
      {t.other_currency_bills > 0 && <p className="mt-2 text-sm text-muted">{t.other_currency_bills} bills in another currency are not in these totals.</p>}

      <div className="mt-3 space-y-3">
        <Columns title={`Sales by ${series.by}`} format={money} points={series.rows.map((d) => ({ label: d.label, value: d.sales }))} />
        <Card className="p-4">
          <h3 className="mb-2 font-bold">Best-selling items</h3>
          {r.items.length === 0 ? <p className="text-sm text-muted">Nothing sold in this period.</p> : (
            <Ranked rows={r.items.map((i) => ({ id: i.name, label: i.name, value: i.quantity, text: `${i.quantity} sold · ${money(i.amount)}` }))} />
          )}
        </Card>
        <Columns title="Busy hours" points={hours} format={(n) => `${n} ${n === 1 ? 'order' : 'orders'}`} note="By the time each table’s order started." />
      </div>
      <Button variant="secondary" className="mt-3 w-full sm:w-auto" disabled={t.bills === 0} onClick={onDownload}>
        <Download className="size-4" /> Download for Excel (CSV)
      </Button>
    </>
  )
}
