import { MessageCircle, Pencil, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Badge, Button, Card, Sheet, fieldClass } from '../components/ui'
import { whatsappLink } from '../lib/admin'
import { api } from '../lib/api'
import { fillMessage, type Customer, type CustomerList, type FollowUp } from '../lib/customers'

const PAGE = 100

/** Who has not visited for a while, with a ready WhatsApp message. */
export default function CustomersSection({ restaurantName, isOwner }: { restaurantName: string; isOwner: boolean }) {
  const [data, setData] = useState<CustomerList>()
  const [error, setError] = useState('')
  const [view, setView] = useState<'away' | 'all'>('away')
  const [search, setSearch] = useState('')
  const [shownCount, setShownCount] = useState(PAGE)
  const [editing, setEditing] = useState<Customer | null>(null)
  const [settingUp, setSettingUp] = useState(false)

  const load = useCallback(async () => {
    try {
      setData(await api<CustomerList>('/customers'))
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  async function messaged(c: Customer) {
    try {
      await api(`/customers/${c.id}/messaged`, 'POST')
      await load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const settings = data?.settings
  const away = data?.customers.filter((c) => c.days_since !== null && c.days_since >= settings!.days) ?? []
  const wanted = search.trim().toLowerCase()
  const matching = (view === 'away' ? away : data?.customers ?? []).filter(
    (c) => !wanted || c.name.toLowerCase().includes(wanted) || c.phone.includes(wanted.replace(/\s/g, '')),
  )

  return (
    <div className="max-w-3xl">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Customers</h1>
        {isOwner && <Button variant="secondary" disabled={!data} onClick={() => setSettingUp(true)}><Pencil className="size-4" /> Offer message</Button>}
      </div>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error} <button type="button" className="min-h-10 font-semibold underline" onClick={load}>Try again</button></p>}
      {!data && !error && <p role="status" className="mt-4 text-muted">Loading…</p>}

      {data && (
        <>
          <div role="group" aria-label="Customer view" className="mt-4 grid grid-cols-2 gap-2">
            <Button variant={view === 'away' ? 'primary' : 'secondary'} aria-pressed={view === 'away'} onClick={() => { setView('away'); setShownCount(PAGE) }}>Away {settings!.days}+ days ({away.length})</Button>
            <Button variant={view === 'all' ? 'primary' : 'secondary'} aria-pressed={view === 'all'} onClick={() => { setView('all'); setShownCount(PAGE) }}>Everyone ({data.customers.length})</Button>
          </div>
          {data.customers.length > 0 && (
            <input type="search" aria-label="Search by name or number" placeholder="Search by name or number" value={search} onChange={(e) => { setSearch(e.target.value); setShownCount(PAGE) }} className={`${fieldClass} mt-3`} />
          )}
          {data.customers.length === 0 && <p className="mt-4 text-muted">No customers yet. Enter their WhatsApp number on the bill and they appear here.</p>}
          {data.customers.length > 0 && matching.length === 0 && <p className="mt-4 text-muted">{wanted ? 'Nobody matches.' : `Nobody has been away for ${settings!.days} days or more.`}</p>}

          <ul className="mt-3 space-y-3">
            {matching.slice(0, shownCount).map((c) => (
              <li key={c.id}>
                <CustomerCard customer={c} message={fillMessage(settings!, c.name, restaurantName)} onEdit={() => setEditing(c)} onSent={() => messaged(c)} />
              </li>
            ))}
          </ul>
          {matching.length > shownCount && <Button variant="secondary" className="mt-3 w-full" onClick={() => setShownCount(shownCount + PAGE)}>Show more</Button>}
        </>
      )}

      {editing && <EditCustomer customer={editing} onClose={() => setEditing(null)} onSaved={load} />}
      {settingUp && settings && <OfferForm settings={settings} restaurantName={restaurantName} onClose={() => setSettingUp(false)} onSaved={load} />}
    </div>
  )
}

function CustomerCard({ customer: c, message, onEdit, onSent }: { customer: Customer; message: string; onEdit: () => void; onSent: () => void }) {
  const [again, setAgain] = useState(false)
  const who = c.name || c.phone
  const seen = c.days_since === null ? 'no visit yet' : c.days_since === 0 ? 'visited today' : `${c.days_since} ${c.days_since === 1 ? 'day' : 'days'} ago`
  // A second message to someone who has not come back needs a second tap.
  const hold = c.messaged_since_visit && !again
  const round = 'grid size-12 shrink-0 place-items-center rounded-full'
  return (
    <Card className="flex items-center gap-3 p-4">
      <button type="button" onClick={onEdit} aria-label={`Edit ${who}`} className="min-w-0 flex-1 text-left">
        <span className="block font-bold break-words">{who}</span>
        <span className="block text-sm text-muted">{[c.name && c.phone, `${c.visits} ${c.visits === 1 ? 'visit' : 'visits'}`, seen].filter(Boolean).join(' · ')}</span>
        <span className="mt-1 flex flex-wrap gap-1">
          {!c.marketing_consent && <Badge>Not agreed to offers</Badge>}
          {c.messaged_since_visit && <Badge tone="brand">Messaged {c.messaged_on}</Badge>}
        </span>
      </button>
      {!c.marketing_consent ? null : hold ? (
        <Button variant="secondary" className="shrink-0" onClick={() => setAgain(true)} aria-label={`Message ${who} again`}>Again?</Button>
      ) : (
        <a href={whatsappLink(c.phone, message)} target="_blank" rel="noreferrer" aria-label={`Message ${who} on WhatsApp`}
          onClick={() => { setAgain(false); onSent() }} className={`${round} bg-emerald-700 text-white hover:bg-emerald-800`}>
          <MessageCircle className="size-6" />
        </a>
      )}
    </Card>
  )
}

function EditCustomer({ customer, onClose, onSaved }: { customer: Customer; onClose: () => void; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(customer.name)
  const [consent, setConsent] = useState(customer.marketing_consent)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')

  async function run(request: () => Promise<unknown>) {
    setError('')
    try {
      await request()
      await onSaved()
      onClose()
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    run(() => api(`/customers/${customer.id}`, 'PATCH', { name, marketing_consent: consent }))
  }

  return (
    <Sheet title={customer.phone} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <label className="block text-sm font-semibold">Name<input maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className={fieldClass} /></label>
        <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="size-5" />
          Agreed to receive offers
        </label>
        <p className="text-sm text-muted">Tick only if the customer said yes. Untick if they ask you to stop.</p>
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <Button type="submit" className="w-full">Save</Button>
      </form>
      {confirming ? (
        <Button className="mt-3 w-full bg-red-700 hover:bg-red-800" onClick={() => run(() => api(`/customers/${customer.id}`, 'DELETE'))}>Yes, delete this number</Button>
      ) : (
        <Button variant="ghost" className="mt-3 w-full text-red-700" onClick={() => setConfirming(true)}><Trash2 className="size-4" /> Delete customer</Button>
      )}
    </Sheet>
  )
}

function OfferForm({ settings, restaurantName, onClose, onSaved }: { settings: FollowUp; restaurantName: string; onClose: () => void; onSaved: () => Promise<void> }) {
  const [days, setDays] = useState(String(settings.days))
  const [percent, setPercent] = useState(String(settings.percent))
  const [message, setMessage] = useState(settings.message)
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    try {
      await api('/customers/settings', 'PUT', { days: Number(days), percent: Number(percent), message })
      await onSaved()
      onClose()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const label = 'block text-sm font-semibold'
  return (
    <Sheet title="Offer message" onClose={onClose} persistent>
      <form onSubmit={submit} className="space-y-3">
        <label className={label}>Days away before a customer is listed
          <input type="number" inputMode="numeric" required min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} className={fieldClass} />
        </label>
        <label className={label}>Discount %
          <input type="number" inputMode="numeric" required min={0} max={100} step={1} value={percent} onChange={(e) => setPercent(e.target.value)} className={fieldClass} />
        </label>
        <div className="flex gap-2">
          {[10, 15, 20].map((n) => <Button key={n} variant={percent === String(n) ? 'primary' : 'secondary'} aria-pressed={percent === String(n)} onClick={() => setPercent(String(n))}>{n}%</Button>)}
        </div>
        <label className={label}>Message
          <textarea required maxLength={500} rows={4} value={message} onChange={(e) => setMessage(e.target.value)} className={fieldClass} />
        </label>
        <p className="text-xs text-muted">{'{name}, {restaurant} and {discount} are filled in for you.'}</p>
        <div>
          <p className="text-sm font-semibold">Preview</p>
          <p className="mt-1 rounded-xl bg-emerald-50 p-3 text-sm whitespace-pre-wrap break-words">{fillMessage({ percent: Number(percent) || 0, message }, 'Priya', restaurantName)}</p>
        </div>
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <Button type="submit" className="w-full">Save</Button>
      </form>
    </Sheet>
  )
}
