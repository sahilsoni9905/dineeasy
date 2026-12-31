import { ChevronLeft, ChevronRight, Download, MessageCircle, Plus, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { PrintReceipt } from '../components/BillView'
import { Badge, Button, Card, Sheet, fieldClass } from '../components/ui'
import { whatsappLink } from '../lib/admin'
import { api } from '../lib/api'
import { downloadPdf, receiptPdf } from '../lib/billPdf'
import { formatMoney, fromMinor, toMinor } from '../lib/money'
import {
  addMonths, attendanceLine, kinds, monthName, paidLine, payslipLines, payslipRows, statuses,
  type Kind, type Month, type Person, type Status,
} from '../lib/payroll'

/** Runs a change, then reloads the month. Returns false if it failed. */
type Run = (request: () => Promise<unknown>) => Promise<boolean>

const thisMonth = () => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

export default function SalarySection({ restaurantName }: { restaurantName: string }) {
  const [month, setMonth] = useState(thisMonth)
  const [data, setData] = useState<Month>()
  const [error, setError] = useState('')
  const [view, setView] = useState<'attendance' | 'salary'>('attendance')
  const [editing, setEditing] = useState<Person | 'new' | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setData(await api<Month>(`/payroll?month=${month}`))
    } catch (e) {
      setError((e as Error).message)
    }
  }, [month])
  useEffect(() => {
    setError('')
    load()
  }, [load])

  const run: Run = async (request) => {
    setError('')
    try {
      await request()
      await load()
      return true
    } catch (e) {
      await load()
      setError((e as Error).message)
      return false
    }
  }

  // While another month loads, don't show the old one under its name.
  const shown = data?.month === month ? data : undefined
  const open = shown?.people.find((p) => p.id === openId)

  return (
    <div className="max-w-3xl">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Salary</h1>
        <Button onClick={() => setEditing('new')} disabled={!shown}><Plus className="size-4" /> Add person</Button>
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-line bg-white p-1">
        <Button variant="ghost" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft className="size-5" /></Button>
        <p className="font-bold">{monthName(month)}</p>
        <Button variant="ghost" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight className="size-5" /></Button>
      </div>
      <div role="group" aria-label="Salary view" className="mt-3 grid grid-cols-2 gap-2">
        <Button variant={view === 'attendance' ? 'primary' : 'secondary'} aria-pressed={view === 'attendance'} onClick={() => setView('attendance')}>Attendance</Button>
        <Button variant={view === 'salary' ? 'primary' : 'secondary'} aria-pressed={view === 'salary'} onClick={() => setView('salary')}>Pay</Button>
      </div>

      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {!shown && !error && <p role="status" className="mt-4 text-muted">Loading…</p>}
      {shown?.people.length === 0 && <p className="mt-4 text-muted">Nobody on the list for this month. Add the people you pay.</p>}

      {shown && shown.people.length > 0 && (view === 'attendance'
        ? <AttendanceView key={month} data={shown} run={run} />
        : <PayView data={shown} onOpen={setOpenId} />)}

      {editing && shown && <PersonForm person={editing === 'new' ? null : editing} data={shown} run={run} onClose={() => setEditing(null)} />}
      {open && shown && (
        <PaySheet key={open.id} person={open} data={shown} restaurantName={restaurantName} run={run} error={error}
          onClose={() => setOpenId(null)} onEdit={() => { setOpenId(null); setEditing(open) }} />
      )}
    </div>
  )
}

function AttendanceView({ data, run }: { data: Month; run: Run }) {
  const first = `${data.month}-01`
  const last = `${data.month}-${String(data.days).padStart(2, '0')}`
  const [day, setDay] = useState(() => (data.today >= first && data.today <= last ? data.today : data.today > last ? last : first))
  const future = day > data.today
  const working = data.people.filter((p) => !p.joined_on || p.joined_on <= day)
  const unmarked = working.filter((p) => !p.attendance[day] && !p.salary.paid_at && p.is_active)

  const mark = (people: Person[], status: Status | null) =>
    run(() => api('/payroll/attendance', 'PUT', { day, marks: people.map((p) => ({ employee_id: p.id, status })) }))

  return (
    <>
      <label className="mt-4 block text-sm font-semibold">Day
        <input type="date" value={day} min={first} max={last < data.today ? last : data.today} onChange={(e) => e.target.value && setDay(e.target.value)} className={fieldClass} />
      </label>
      {future && <p className="mt-3 text-muted">This day has not come yet.</p>}
      {!future && unmarked.length > 0 && (
        <Button variant="secondary" className="mt-3 w-full sm:w-auto" onClick={() => mark(unmarked, 'present')}>Mark the rest present ({unmarked.length})</Button>
      )}
      {!future && (
        <div className="mt-3 space-y-3">
          {working.map((p) => (
            <Card key={p.id} className="p-3">
              <p className="font-bold break-words">{p.name} <span className="text-sm font-normal text-muted">{p.job_title}</span></p>
              <div role="group" aria-label={`Attendance of ${p.name}`} className="mt-2 grid grid-cols-4 gap-1">
                {statuses.map(([status, label, colour]) => {
                  const on = p.attendance[day] === status
                  return (
                    <button key={status} type="button" aria-pressed={on} disabled={!!p.salary.paid_at}
                      // Tapping the chosen one again clears it.
                      onClick={() => mark([p], on ? null : status)}
                      className={`min-h-11 rounded-lg text-sm font-semibold disabled:opacity-60 ${on ? colour : 'border border-line bg-white text-muted'}`}>
                      {label}
                    </button>
                  )
                })}
              </div>
              {p.salary.paid_at && <p className="mt-2 text-xs text-muted">Salary paid, so this month is locked.</p>}
            </Card>
          ))}
        </div>
      )}
      <p className="mt-3 text-sm text-muted">Leave means paid leave; for an unpaid day choose Absent. Monthly wage: unmarked days are paid. Daily wage: only marked days are paid.</p>
    </>
  )
}

function PayView({ data, onOpen }: { data: Month; onOpen: (id: string) => void }) {
  const sum = (paid: boolean) => data.people.filter((p) => !!p.salary.paid_at === paid).reduce((n, p) => n + Math.max(p.salary.net, 0), 0)
  // A paid month keeps its own currency; the totals use the current one.
  const money = (value: number) => formatMoney(value, data.currency)
  return (
    <>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Card className="p-4"><p className="text-sm text-muted">To pay</p><p className="text-xl font-bold tabular-nums">{money(sum(false))}</p></Card>
        <Card className="p-4"><p className="text-sm text-muted">Paid</p><p className="text-xl font-bold tabular-nums text-emerald-800">{money(sum(true))}</p></Card>
      </div>
      {data.month >= data.today.slice(0, 7) && <p className="mt-3 text-sm text-muted">The month is not over, so amounts can still change.</p>}
      <div className="mt-3 space-y-2">
        {data.people.map((p) => (
          <button key={p.id} type="button" onClick={() => onOpen(p.id)} className="block w-full text-left">
            <Card className="flex items-center justify-between gap-3 p-4 hover:border-brand-500">
              <span className="min-w-0">
                <span className="block font-bold break-words">{p.name}</span>
                <span className="block text-sm text-muted">{attendanceLine(p.salary)}</span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <span className="font-bold tabular-nums">{formatMoney(p.salary.net, p.salary.currency)}</span>
                <Badge tone={p.salary.paid_at ? 'green' : 'brand'}>{p.salary.paid_at ? 'Paid' : 'Pending'}</Badge>
              </span>
            </Card>
          </button>
        ))}
      </div>
    </>
  )
}

function PaySheet({ person, data, restaurantName, run, error, onClose, onEdit }: {
  person: Person
  data: Month
  restaurantName: string
  run: Run
  error: string
  onClose: () => void
  onEdit: () => void
}) {
  const s = person.salary
  const url = `/payroll/${person.id}/${data.month}`
  const money = (value: number) => formatMoney(value, s.currency)
  const [confirming, setConfirming] = useState(false)
  const [pdfError, setPdfError] = useState('')
  const message = [
    `${restaurantName}: payslip for ${monthName(data.month)}`,
    person.name,
    attendanceLine(s),
    ...payslipLines(s).map(([a, b]) => `${a}: ${b}`),
    `Total: ${money(s.net)}`,
    paidLine(s),
  ].join('\n')

  const slip = (
    <div className="tabular-nums">
      <p className="text-center font-display text-xl font-semibold">{restaurantName}</p>
      <p className="text-center text-sm">Payslip · {monthName(data.month)}</p>
      <p className="mt-2 flex justify-between gap-3 font-bold"><span>{person.name}</span><span>{person.job_title}</span></p>
      <p className="text-sm">{attendanceLine(s)}</p>
      <dl className="mt-2 border-t border-dashed border-stone-400 pt-2 text-sm">
        {payslipLines(s).map(([label, value], i) => <div key={i} className="flex justify-between gap-3"><dt className="min-w-0 break-words">{label}</dt><dd className="shrink-0">{value}</dd></div>)}
        <div className="flex justify-between gap-3 text-lg font-bold"><dt>To pay</dt><dd>{money(s.net)}</dd></div>
      </dl>
      <p className="mt-2 text-center text-sm font-bold">{paidLine(s)}</p>
    </div>
  )

  return (
    <Sheet title={person.name} onClose={onClose}>
      <p className="text-sm text-muted">{attendanceLine(s)}</p>
      <dl className="mt-3 space-y-1 tabular-nums">
        <div className="flex justify-between text-muted"><dt>{s.wage_type === 'daily' ? 'Daily' : 'Monthly'} wage</dt><dd>{money(s.wage)}</dd></div>
        <div className="flex justify-between"><dt>Earned</dt><dd>{money(s.base)}</dd></div>
      </dl>
      <ul className="mt-1 divide-y divide-line">
        {s.entries.map((e) => (
          <li key={e.id} className="flex items-center justify-between gap-2 py-1">
            <span className="min-w-0 break-words">{kinds[e.kind]}<span className="block text-xs text-muted">{[e.day, e.note].filter(Boolean).join(' · ')}</span></span>
            <span className="flex shrink-0 items-center tabular-nums">
              {e.kind === 'bonus' ? '+' : '−'}{money(e.amount)}
              {!s.paid_at && (
                <button type="button" aria-label={`Remove ${kinds[e.kind].toLowerCase()} of ${money(e.amount)}`} onClick={() => run(() => api(`${url}/entries/${e.id}`, 'DELETE'))} className="grid size-11 place-items-center rounded-lg text-muted hover:bg-black/5">
                  <Trash2 className="size-4" />
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 flex justify-between border-t border-line pt-3 text-xl font-bold tabular-nums"><span>{s.net < 0 ? 'Owes you' : 'To pay'}</span><span>{money(Math.abs(s.net))}</span></p>

      {!s.paid_at && <EntryForm currency={s.currency} add={(body) => run(() => api(`${url}/entries`, 'POST', body))} />}
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      {s.paid_at ? (
        <>
          <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-center font-semibold text-emerald-900">{paidLine(s)}</p>
          {confirming
            ? <Button variant="secondary" className="mt-2 w-full" onClick={() => { setConfirming(false); run(() => api(`${url}/pay`, 'DELETE')) }}>Yes, mark as not paid</Button>
            : <Button variant="ghost" className="mt-2 w-full" onClick={() => setConfirming(true)}>Undo payment</Button>}
        </>
      ) : (
        <Button variant="success" className="mt-4 w-full" disabled={s.net < 0 || data.month > data.today.slice(0, 7)} onClick={() => run(() => api(`${url}/pay?net=${s.net}`, 'POST'))}>
          Mark {money(Math.max(s.net, 0))} as paid
        </Button>
      )}

      <p className="mt-4 text-sm font-semibold">Payslip</p>
      <div className="mt-1 grid grid-cols-3 gap-2">
        <PrintReceipt>{slip}</PrintReceipt>
        <Button variant="secondary" onClick={() => receiptPdf(payslipRows(restaurantName, data.month, person))
          .then((pdf) => downloadPdf(pdf, `payslip-${data.month}-${person.name}.pdf`))
          .catch((e: Error) => setPdfError(e.message))}>
          <Download className="size-4" /> PDF
        </Button>
        <a href={whatsappLink(person.phone, message)} target="_blank" rel="noreferrer"
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-2 text-sm font-semibold text-white hover:bg-emerald-800">
          <MessageCircle className="size-4 shrink-0" /> WhatsApp
        </a>
      </div>
      {pdfError && <p role="alert" className="mt-2 text-sm text-red-700">{pdfError}</p>}
      <Button variant="ghost" className="mt-3 w-full" onClick={onEdit}>Edit details and wage</Button>
    </Sheet>
  )
}

function EntryForm({ currency, add }: { currency: string; add: (body: { kind: Kind; amount: number; note: string }) => Promise<boolean> }) {
  const [kind, setKind] = useState<Kind>('advance')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  async function submit(e: FormEvent) {
    e.preventDefault()
    const value = toMinor(amount, currency)
    if (value > 0 && (await add({ kind, amount: value, note }))) {
      setAmount('')
      setNote('')
    }
  }
  const box = 'min-h-11 min-w-0 rounded-lg border border-line bg-white px-2'
  return (
    <form onSubmit={submit} className="mt-3 space-y-2 rounded-xl bg-canvas p-3">
      <div className="flex gap-2">
        <select aria-label="Type" value={kind} onChange={(e) => setKind(e.target.value as Kind)} className={`${box} flex-1`}>
          {Object.entries(kinds).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        <input required type="number" inputMode="decimal" min={0} step="any" aria-label="Amount" placeholder="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${box} w-28`} />
      </div>
      <div className="flex gap-2">
        <input aria-label="Note" maxLength={100} placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} className={`${box} flex-1`} />
        <Button variant="secondary" type="submit">Add</Button>
      </div>
    </form>
  )
}

function PersonForm({ person, data, run, onClose }: { person: Person | null; data: Month; run: Run; onClose: () => void }) {
  const [name, setName] = useState(person?.name ?? '')
  const [job, setJob] = useState(person?.job_title ?? '')
  const [phone, setPhone] = useState(person?.phone ?? '')
  const [wageType, setWageType] = useState(person?.wage_type ?? 'monthly')
  const [wage, setWage] = useState(person ? fromMinor(person.wage, data.currency) : '')
  const [joined, setJoined] = useState(person?.joined_on ?? data.today)
  const [active, setActive] = useState(person?.is_active ?? true)
  const [userId, setUserId] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')

  // Errors show inside the form, where the person is looking.
  async function send(request: () => Promise<unknown>) {
    setError('')
    let failed = ''
    await run(() => request().catch((e: Error) => { failed = e.message }))
    if (failed) setError(failed)
    else onClose()
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const body = {
      name, job_title: job, phone: phone.replace(/[\s\-()]/g, '') || null,
      wage_type: wageType, wage: toMinor(wage, data.currency), joined_on: joined,
    }
    send(() => (person
      ? api(`/payroll/employees/${person.id}`, 'PATCH', { ...body, is_active: active })
      : api('/payroll/employees', 'POST', { ...body, user_id: userId || null })))
  }

  function choose(id: string) {
    setUserId(id)
    const login = data.logins.find((l) => l.id === id)
    if (login) {
      setName(login.name)
      setJob(login.job)
    }
  }

  const label = 'block text-sm font-semibold'
  return (
    <Sheet title={person ? 'Edit person' : 'Add person'} onClose={onClose} persistent>
      <form onSubmit={submit} className="space-y-3">
        {!person && data.logins.length > 0 && (
          <label className={label}>From a staff login (optional)
            <select value={userId} onChange={(e) => choose(e.target.value)} className={fieldClass}>
              <option value="">Someone without a login</option>
              {data.logins.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </label>
        )}
        <label className={label}>Name<input required minLength={2} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={fieldClass} /></label>
        <label className={label}>Job<input maxLength={30} placeholder="Waiter, Cook, Cleaner" value={job} onChange={(e) => setJob(e.target.value)} className={fieldClass} /></label>
        <label className={label}>WhatsApp number (optional)<input type="tel" inputMode="tel" placeholder="+919876543210" value={phone} onChange={(e) => setPhone(e.target.value)} className={fieldClass} /></label>
        <div className="grid grid-cols-2 gap-2">
          <label className={label}>Paid
            <select value={wageType} onChange={(e) => setWageType(e.target.value as 'monthly' | 'daily')} className={fieldClass}>
              <option value="monthly">Monthly</option>
              <option value="daily">Daily</option>
            </select>
          </label>
          <label className={label}>Wage ({data.currency})<input required type="number" inputMode="decimal" min={0} step="any" value={wage} onChange={(e) => setWage(e.target.value)} className={fieldClass} /></label>
        </div>
        <label className={label}>Joined on<input required type="date" value={joined} onChange={(e) => setJoined(e.target.value)} className={fieldClass} /></label>
        {person && (
          <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
            <input type="checkbox" checked={!active} onChange={(e) => setActive(!e.target.checked)} className="size-5" />
            Has left (hide from new months)
          </label>
        )}
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <Button type="submit" className="w-full">{person ? 'Save' : 'Add to list'}</Button>
      </form>
      {person && (confirming
        ? <Button className="mt-3 w-full bg-red-700 hover:bg-red-800" onClick={() => send(() => api(`/payroll/employees/${person.id}`, 'DELETE'))}>Yes, delete with their attendance</Button>
        : <Button variant="ghost" className="mt-3 w-full text-red-700" onClick={() => setConfirming(true)}><Trash2 className="size-4" /> Added by mistake? Delete</Button>)}
    </Sheet>
  )
}
