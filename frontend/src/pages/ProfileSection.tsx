import { ImagePlus, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { Button, Card, fieldClass } from '../components/ui'
import { choices, countries } from '../lib/admin'
import { api } from '../lib/api'
import { days, fullWeek, type Profile } from '../lib/profile'

/** The owner's restaurant details, photos, timings and open/closed switch. */
export default function ProfileSection({ onSaved }: { onSaved: () => void }) {
  const [profile, setProfile] = useState<Profile>()
  const [error, setError] = useState('')

  const load = useCallback(() => {
    api<Profile>('/restaurant')
      .then((p) => { setProfile(p); setError('') })
      .catch((e: Error) => setError(e.message))
  }, [])
  useEffect(load, [load])

  if (!profile)
    return error
      ? <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-800">{error} <button type="button" className="min-h-10 font-semibold underline" onClick={load}>Try again</button></p>
      : <p role="status" className="text-muted">Loading…</p>

  const apply = (next: Profile) => {
    setProfile(next)
    onSaved()
  }

  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold">Restaurant profile</h1>
      <OpenSwitch profile={profile} onChange={apply} />
      <Photos profile={profile} onChange={apply} />
      <Details profile={profile} onChange={apply} />
    </div>
  )
}

type Part = { profile: Profile; onChange: (p: Profile) => void }
const errorClass = 'rounded-xl bg-red-50 p-3 text-sm text-red-800'

function OpenSwitch({ profile, onChange }: Part) {
  const [error, setError] = useState('')
  async function toggle() {
    setError('')
    try {
      onChange(await api<Profile>('/restaurant', 'PATCH', { is_open: !profile.is_open }))
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-bold">{profile.is_open ? 'We are open' : 'We are closed'}</p>
          <p className="text-sm text-muted">Shown to diners on your page.</p>
        </div>
        <button type="button" role="switch" aria-checked={profile.is_open} aria-label="Open for orders" onClick={toggle}
          className={`relative h-11 w-20 shrink-0 rounded-full transition-colors ${profile.is_open ? 'bg-emerald-700' : 'bg-stone-300'}`}>
          <span className={`absolute top-1 left-1 size-9 rounded-full bg-white shadow transition-transform ${profile.is_open ? 'translate-x-9' : ''}`} />
        </button>
      </div>
      {error && <p role="alert" className={`mt-3 ${errorClass}`}>{error}</p>}
    </Card>
  )
}

function Photos({ profile, onChange }: Part) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  async function run(what: string, action: () => Promise<Profile>) {
    setBusy(what)
    setError('')
    try {
      onChange(await action())
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy('')
  }

  const upload = (kind: 'logo' | 'cover' | 'gallery') => (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // so the same photo can be chosen again
    if (!file) return
    const body = new FormData()
    body.append('file', file)
    run(kind, () => api<Profile>(`/restaurant/images/${kind}`, 'POST', body))
  }
  const remove = (url: string) => run('remove', () => api<Profile>(`/restaurant/images?url=${encodeURIComponent(url)}`, 'DELETE'))

  const picker = (kind: 'logo' | 'cover' | 'gallery', text: string) => (
    <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-line bg-white px-4 text-sm font-semibold focus-within:outline-2 focus-within:outline-brand-600 hover:bg-brand-50">
      <ImagePlus className="size-4" /> {busy === kind ? 'Uploading…' : text}
      <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={upload(kind)} disabled={!!busy} />
    </label>
  )
  const trash = (url: string, name: string) => (
    <button type="button" aria-label={`Remove ${name}`} onClick={() => remove(url)} disabled={!!busy} className="grid size-11 place-items-center rounded-xl border border-line bg-white text-muted">
      <Trash2 className="size-4" />
    </button>
  )

  return (
    <Card className="space-y-5 p-4">
      <div>
        <h2 className="font-bold">Logo</h2>
        <div className="mt-2 flex items-center gap-3">
          {profile.logo_url ? <img src={profile.logo_url} alt="Logo" className="size-20 rounded-2xl border border-line object-cover" /> : <Empty className="size-20" />}
          {picker('logo', profile.logo_url ? 'Change logo' : 'Add logo')}
          {profile.logo_url && trash(profile.logo_url, 'logo')}
        </div>
      </div>
      <div>
        <h2 className="font-bold">Cover photo</h2>
        {profile.cover_url ? <img src={profile.cover_url} alt="Cover" className="mt-2 aspect-[2/1] w-full rounded-2xl object-cover" /> : <Empty className="mt-2 aspect-[3/1] w-full" />}
        <div className="mt-2 flex gap-2">
          {picker('cover', profile.cover_url ? 'Change cover' : 'Add cover')}
          {profile.cover_url && trash(profile.cover_url, 'cover photo')}
        </div>
      </div>
      <div>
        <h2 className="font-bold">Gallery <span className="text-sm font-normal text-muted">{profile.gallery_urls.length} of 12</span></h2>
        <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
          {profile.gallery_urls.map((url, i) => (
            <div key={url} className="relative">
              <img src={url} alt={`Gallery photo ${i + 1}`} className="aspect-square w-full rounded-xl object-cover" />
              <div className="absolute top-1 right-1">{trash(url, `gallery photo ${i + 1}`)}</div>
            </div>
          ))}
        </div>
        {profile.gallery_urls.length < 12 && <div className="mt-2">{picker('gallery', 'Add photo')}</div>}
      </div>
      {error && <p role="alert" className={errorClass}>{error}</p>}
    </Card>
  )
}

const Empty = ({ className }: { className: string }) => (
  <div aria-hidden className={`grid place-items-center rounded-2xl border border-dashed border-stone-300 text-stone-400 ${className}`}>
    <ImagePlus className="size-6" />
  </div>
)

function Details({ profile, onChange }: Part) {
  const [form, setForm] = useState({
    name: profile.name,
    description: profile.description,
    address: profile.address,
    map_url: profile.map_url ?? '',
    phone: profile.phone ?? '',
    country: profile.country,
    currency: profile.currency,
    timezone: profile.timezone,
    hours: fullWeek(profile.hours),
  })
  const [status, setStatus] = useState<{ ok: boolean; text: string }>()
  const [busy, setBusy] = useState(false)

  const change = (next: Partial<typeof form>) => {
    setForm((f) => ({ ...f, ...next }))
    setStatus(undefined)
  }
  const set = (key: 'name' | 'description' | 'address' | 'map_url' | 'phone' | 'country' | 'currency' | 'timezone') =>
    (e: { target: { value: string } }) => change({ [key]: e.target.value })
  const setDay = (day: number, next: Partial<Profile['hours'][number]>) =>
    change({ hours: form.hours.map((h) => (h.day === day ? { ...h, ...next } : h)) })

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      onChange(await api<Profile>('/restaurant', 'PATCH', { ...form, phone: form.phone.replace(/[\s-]/g, '') || null, map_url: form.map_url.trim() || null }))
      setStatus({ ok: true, text: 'Saved' })
    } catch (err) {
      setStatus({ ok: false, text: (err as Error).message })
    }
    setBusy(false)
  }

  const label = 'block text-sm font-semibold'
  const timeClass = 'min-h-11 w-full min-w-0 rounded-lg border border-line bg-white px-2 disabled:opacity-40'
  return (
    <form onSubmit={submit}>
      <Card className="space-y-3 p-4">
        <h2 className="font-bold">Details</h2>
        <label className={label}>Restaurant name<input required minLength={2} maxLength={80} value={form.name} onChange={set('name')} className={fieldClass} /></label>
        <label className={label}>Description<textarea rows={3} maxLength={1000} value={form.description} onChange={set('description')} placeholder="What makes your food special?" className={fieldClass} /></label>
        <label className={label}>Address<textarea rows={2} maxLength={300} value={form.address} onChange={set('address')} className={fieldClass} /></label>
        <label className={label}>Google Maps link<input type="url" maxLength={500} value={form.map_url} onChange={set('map_url')} placeholder="https://maps.google.com/…" className={fieldClass} /></label>
        <label className={label}>Phone / WhatsApp<input type="tel" value={form.phone} onChange={set('phone')} placeholder="+919876543210" pattern="\+[1-9][0-9 \-]{6,18}" title="Start with + and the country code" className={fieldClass} /></label>
        <label className={label}>Country
          <select value={form.country} onChange={set('country')} className={fieldClass}>
            {countries().map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className={`${label} min-w-0`}>Currency
            <select value={form.currency} onChange={set('currency')} className={fieldClass}>{choices('currency', form.currency).map((c) => <option key={c}>{c}</option>)}</select>
          </label>
          <label className={`${label} min-w-0`}>Time zone
            <select value={form.timezone} onChange={set('timezone')} className={fieldClass}>{choices('timeZone', form.timezone).map((z) => <option key={z}>{z}</option>)}</select>
          </label>
        </div>
      </Card>

      <Card className="mt-4 p-4">
        <h2 className="font-bold">Timings</h2>
        <ul className="divide-y divide-line">
          {form.hours.map((h) => (
            <li key={h.day} className="py-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">{days[h.day]}</span>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" checked={h.closed} onChange={(e) => setDay(h.day, { closed: e.target.checked })} className="size-5 accent-brand-700" /> Closed
                </label>
              </div>
              <div className="flex items-center gap-2">
                <input type="time" required aria-label={`${days[h.day]} opens`} value={h.opens} disabled={h.closed} onChange={(e) => setDay(h.day, { opens: e.target.value })} className={timeClass} />
                <span className="text-muted">to</span>
                <input type="time" required aria-label={`${days[h.day]} closes`} value={h.closes} disabled={h.closed} onChange={(e) => setDay(h.day, { closes: e.target.value })} className={timeClass} />
              </div>
            </li>
          ))}
        </ul>
        <Button variant="ghost" className="mt-1" onClick={() => change({ hours: form.hours.map((h) => ({ ...form.hours[0], day: h.day })) })}>Use Monday's timings for every day</Button>
      </Card>

      {status && <p role={status.ok ? 'status' : 'alert'} className={`mt-3 rounded-xl p-3 text-sm ${status.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800'}`}>{status.text}</p>}
      <Button type="submit" className="mt-3 w-full" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</Button>
    </form>
  )
}
