import { MessageCircle } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Badge, Button, Card, fieldClass } from '../components/ui'
import { whatsappLink } from '../lib/admin'
import { api } from '../lib/api'
import { couponText, day, type Coupon, type CouponList } from '../lib/coupons'
import { formatMoney, fromMinor, toMinor } from '../lib/money'

const views = [['active', 'Active'], ['used', 'Used'], ['expired', 'Expired']] as const

/** The owner's coupon switch, rules and list. */
export default function CouponsSection({ restaurantName }: { restaurantName: string }) {
  const [data, setData] = useState<CouponList>()
  const [error, setError] = useState('')
  const [view, setView] = useState<Coupon['status']>('active')

  const load = useCallback(async () => {
    try {
      setData(await api<CouponList>('/coupons'))
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const shown = data?.coupons.filter((c) => c.status === view) ?? []

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-bold">Coupons</h1>
      <p className="mt-1 text-muted">Give customers a reason to come back: a coupon goes with their bill on WhatsApp.</p>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error} <button type="button" className="min-h-10 font-semibold underline" onClick={load}>Try again</button></p>}
      {!data && !error && <p role="status" className="mt-4 text-muted">Loading…</p>}

      {data && (
        <>
          <Rules data={data} restaurantName={restaurantName} onSaved={load} />

          <h2 className="mt-8 text-lg font-bold">Your coupons</h2>
          <div role="group" aria-label="Coupon view" className="mt-2 grid grid-cols-3 gap-2">
            {views.map(([id, label]) => (
              <Button key={id} variant={view === id ? 'primary' : 'secondary'} aria-pressed={view === id} onClick={() => setView(id)}>
                {label} ({data.coupons.filter((c) => c.status === id).length})
              </Button>
            ))}
          </div>
          {shown.length === 0 && <p className="mt-4 text-muted">No {view} coupons.</p>}
          <ul className="mt-3 space-y-3">
            {shown.map((c) => (
              <li key={c.code}>
                <Card className="flex items-center gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-bold">
                      <span className="rounded-lg border border-dashed border-brand-500 px-2 font-mono tracking-wider">{c.code}</span>
                      {formatMoney(c.amount, data.currency)} off
                      <Badge tone={c.status === 'active' ? 'green' : c.status === 'used' ? 'brand' : 'neutral'}>{c.status === 'used' ? `Used on bill #${c.used_bill}` : c.status === 'active' ? 'Active' : 'Expired'}</Badge>
                    </p>
                    <p className="text-sm break-words text-muted">{c.phone ?? 'Number deleted'} · from bill #{c.earned_bill}</p>
                    <p className="text-sm text-muted">{c.used_on ? `Used on ${day(c.used_on)}` : `Valid till ${day(c.expires_on)}`}</p>
                  </div>
                  {c.status === 'active' && c.phone && (
                    <a href={whatsappLink(c.phone, `A reminder from ${restaurantName}!\n${couponText(c, data.currency)}`)} target="_blank" rel="noreferrer"
                      aria-label={`Send coupon ${c.code} on WhatsApp`} className="grid size-12 shrink-0 place-items-center rounded-full bg-emerald-700 text-white hover:bg-emerald-800">
                      <MessageCircle className="size-6" />
                    </a>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

function Rules({ data, restaurantName, onSaved }: { data: CouponList; restaurantName: string; onSaved: () => Promise<void> }) {
  const { settings, currency } = data
  const text = (value: number) => (value ? fromMinor(value, currency) : '')
  const [enabled, setEnabled] = useState(settings.enabled)
  const [earn, setEarn] = useState(text(settings.earn_min))
  const [amount, setAmount] = useState(text(settings.amount))
  const [useMin, setUseMin] = useState(text(settings.use_min))
  const [message, setMessage] = useState('')
  const [failed, setFailed] = useState('')

  const values = { earn_min: toMinor(earn, currency), amount: toMinor(amount, currency), use_min: toMinor(useMin, currency) }
  const complete = values.earn_min > 0 && values.amount > 0
  const money = (value: number) => formatMoney(value, currency)
  const validTill = new Date(Date.now() + data.valid_days * 86400000).toLocaleDateString('en-CA')

  async function save(on: boolean) {
    setMessage('')
    setFailed('')
    setEnabled(on) // move the switch at once, and put it back if saving fails
    try {
      await api('/coupons/settings', 'PUT', { enabled: on, ...values })
      setMessage(on ? 'Saved. Coupons are on.' : 'Saved. Coupons are off.')
      await onSaved()
    } catch (e) {
      setEnabled(enabled)
      setFailed((e as Error).message)
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    save(enabled)
  }

  const label = 'block text-sm font-semibold'
  const box = (name: string, value: string, set: (v: string) => void, placeholder = '') => (
    <label className={label}>{name} ({currency})
      <input type="number" inputMode="decimal" min={0} step="any" value={value} placeholder={placeholder} onChange={(e) => { set(e.target.value); setMessage('') }} className={fieldClass} />
    </label>
  )

  return (
    <Card className="mt-4 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <b className="block text-lg">Coupons are {enabled ? 'ON' : 'OFF'}</b>
          <span className="text-sm text-muted">{enabled ? 'Bills that qualify get a coupon.' : complete ? 'Tap the switch to start giving coupons.' : 'Fill in the two amounts below, then turn on.'}</span>
        </div>
        <button type="button" role="switch" aria-checked={enabled} aria-label="Give coupons" disabled={!enabled && !complete} onClick={() => save(!enabled)}
          className={`flex h-9 w-16 shrink-0 items-center rounded-full p-1 transition-colors disabled:opacity-40 ${enabled ? 'justify-end bg-emerald-700' : 'justify-start bg-stone-300'}`}>
          <span className="size-7 rounded-full bg-white shadow" />
        </button>
      </div>
      <form onSubmit={submit} className="mt-3 space-y-3 border-t border-line pt-3">
        {box('Give a coupon when the bill is at least', earn, setEarn, 'e.g. 500')}
        {box('Coupon value (amount off next visit)', amount, setAmount, 'e.g. 100')}
        {box('Minimum bill to use it, optional', useMin, setUseMin, 'No minimum')}
        <p className="text-sm text-muted">Each coupon works once, for {data.valid_days} days.</p>
        {complete && (
          <div className="rounded-xl bg-emerald-50 p-3 text-sm">
            <p className="font-semibold">A bill of {money(values.earn_min)} or more will carry this in its WhatsApp message:</p>
            <p className="mt-2 whitespace-pre-wrap">{couponText({ code: 'AB7K2M', amount: values.amount, use_min: values.use_min, expires_on: validTill }, currency)}</p>
            <p className="mt-2 text-xs text-muted">From {restaurantName}</p>
          </div>
        )}
        {failed && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{failed}</p>}
        {message && <p role="status" className="text-sm font-semibold text-emerald-800">{message}</p>}
        <Button type="submit" className="w-full">Save</Button>
      </form>
    </Card>
  )
}
