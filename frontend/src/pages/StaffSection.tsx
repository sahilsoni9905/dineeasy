import { KeyRound, Pause, Play, Plus, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { CredentialsSheet, type Issued } from '../components/CredentialsSheet'
import { Badge, Button, Card, Sheet, fieldClass } from '../components/ui'
import type { Credentials } from '../lib/admin'
import { api } from '../lib/api'
import { jobs, permissionList, toggle, type Staff } from '../lib/staff'

export default function StaffSection({ restaurantName }: { restaurantName: string }) {
  const [people, setPeople] = useState<Staff[]>()
  const [error, setError] = useState('')
  const [adding, setAdding] = useState(false)
  const [managing, setManaging] = useState<Staff | null>(null)
  const [issued, setIssued] = useState<Issued | null>(null)

  const load = useCallback(async () => {
    try {
      setPeople(await api<Staff[]>('/staff'))
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const issue = (login: Credentials) => setIssued({ name: restaurantName, phone: null, login })

  return (
    <div className="max-w-3xl">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Staff</h1>
        <Button onClick={() => setAdding(true)}><Plus className="size-4" /> Add staff</Button>
      </div>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error} <button type="button" className="min-h-10 font-semibold underline" onClick={load}>Try again</button></p>}
      {!people && !error && <p role="status" className="mt-4 text-muted">Loading…</p>}
      {people?.length === 0 && <p className="mt-4 text-muted">No staff yet. Each person gets their own username and password.</p>}

      <div className="mt-4 space-y-3">
        {people?.map((p) => (
          <Card key={p.id} className="p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-bold break-words">{p.name || p.username}</p>
                <p className="text-sm text-muted">{[p.job, p.username].filter(Boolean).join(' · ')}</p>
              </div>
              <Badge tone={p.is_active ? 'green' : 'neutral'}>{p.is_active ? 'Active' : 'Blocked'}</Badge>
            </div>
            <ul className="mt-2 flex flex-wrap gap-1">
              {permissionList.filter(([id]) => p.permissions.includes(id)).map(([id, label]) => <li key={id}><Badge tone="brand">{label}</Badge></li>)}
              {p.permissions.length === 0 && <li className="text-sm text-muted">No access</li>}
            </ul>
            <Button variant="secondary" className="mt-3 w-full sm:w-auto" onClick={() => setManaging(p)} aria-label={`Manage ${p.name || p.username}`}>Manage</Button>
          </Card>
        ))}
      </div>

      {adding && (
        <Sheet title="Add staff" onClose={() => setAdding(false)} persistent>
          <StaffForm
            submitLabel="Create login"
            onSubmit={async (values) => {
              const made = await api<Credentials>('/staff', 'POST', values)
              setAdding(false)
              issue(made)
              await load()
            }}
          />
        </Sheet>
      )}
      {managing && (
        <ManageStaff key={managing.id} person={managing} onClose={() => setManaging(null)} onChanged={load}
          onIssued={(login) => { setManaging(null); issue(login) }} />
      )}
      {issued && <CredentialsSheet issued={issued} onClose={() => setIssued(null)} />}
    </div>
  )
}

type Values = { name: string; job: string; username?: string; permissions: string[] }

function StaffForm({ person, submitLabel, onSubmit }: { person?: Staff; submitLabel: string; onSubmit: (values: Values) => Promise<void> }) {
  const [name, setName] = useState(person?.name ?? '')
  const [job, setJob] = useState(person ? person.job : 'Waiter')
  const [username, setUsername] = useState('')
  const [permissions, setPermissions] = useState(person?.permissions ?? jobs.Waiter)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await onSubmit({ name, job, permissions, ...(person ? {} : { username }) })
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  const label = 'block text-sm font-semibold'
  return (
    <form onSubmit={submit} className="space-y-3">
      <label className={label}>Name<input required minLength={2} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={fieldClass} /></label>
      <label className={label}>Job
        <select value={job} onChange={(e) => { setJob(e.target.value); if (jobs[e.target.value]) setPermissions(jobs[e.target.value]) }} className={fieldClass}>
          {[...new Set(['Waiter', 'Chef', 'Cashier', 'Manager', 'Other', job])].filter(Boolean).map((j) => <option key={j}>{j}</option>)}
        </select>
      </label>
      {!person && (
        <label className={label}>Username (optional)
          <input value={username} onChange={(e) => setUsername(e.target.value)} pattern="[A-Za-z0-9._\-]{3,30}" placeholder="Made from the name if empty" autoCapitalize="none" className={fieldClass} />
        </label>
      )}
      <fieldset className="min-w-0">
        <legend className="text-sm font-semibold">Can do</legend>
        {permissionList.map(([id, text, hint]) => (
          <label key={id} className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" checked={permissions.includes(id)} onChange={() => setPermissions(toggle(permissions, id))} className="size-5 shrink-0 accent-brand-700" />
            <span>{text}{hint && <span className="block text-xs text-muted">{hint}</span>}</span>
          </label>
        ))}
      </fieldset>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <Button type="submit" className="w-full" disabled={busy}>{busy ? 'Saving…' : submitLabel}</Button>
    </form>
  )
}

function ManageStaff({ person, onClose, onChanged, onIssued }: {
  person: Staff
  onClose: () => void
  onChanged: () => Promise<void>
  onIssued: (login: Credentials) => void
}) {
  const [confirming, setConfirming] = useState<'reset' | 'delete' | null>(null)
  const [error, setError] = useState('')
  const url = `/staff/${person.id}`

  async function run(action: () => Promise<void>) {
    setError('')
    try {
      await action()
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const finish = async () => {
    await onChanged()
    onClose()
  }

  return (
    <Sheet title={person.name || person.username} onClose={onClose}>
      <p className="text-sm text-muted">Username <b className="text-ink">{person.username}</b> · {person.signed_in_once ? 'has set a password' : 'has not signed in yet'}</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button variant="secondary" className="px-2 whitespace-nowrap" onClick={() => setConfirming('reset')}><KeyRound className="size-4" /> New password</Button>
        <Button variant="secondary" onClick={() => run(async () => { await api(url, 'PATCH', { is_active: !person.is_active }); await finish() })}>
          {person.is_active ? <><Pause className="size-4" /> Block</> : <><Play className="size-4" /> Unblock</>}
        </Button>
      </div>
      {confirming === 'reset' && (
        <div className="mt-3 rounded-xl bg-brand-50 p-3 text-sm">
          <p>The old password stops working and they are signed out.</p>
          <Button className="mt-2 w-full" onClick={() => run(async () => { const login = await api<Credentials>(`${url}/reset-password`, 'POST'); await onChanged(); onIssued(login) })}>Create new password</Button>
        </div>
      )}
      <div className="mt-4 border-t border-line pt-4">
        <StaffForm person={person} submitLabel="Save changes" onSubmit={async (values) => { await api(url, 'PATCH', values); await finish() }} />
      </div>
      <div className="mt-4 border-t border-line pt-3">
        {confirming !== 'delete'
          ? <Button variant="ghost" className="w-full text-red-700" onClick={() => setConfirming('delete')}><Trash2 className="size-4" /> Remove from staff</Button>
          : (
            <div className="rounded-xl bg-red-50 p-3 text-sm text-red-900">
              <p>Delete this login for good? To stop access for a while, use Block.</p>
              <Button className="mt-2 w-full bg-red-700 hover:bg-red-800" onClick={() => run(async () => { await api(url, 'DELETE'); await finish() })}>Delete login</Button>
            </div>
          )}
      </div>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    </Sheet>
  )
}
