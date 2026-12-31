import { ImagePlus, Send } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { NoticeBody } from '../components/Announcements'
import { Badge, Button, Card, Sheet, fieldClass } from '../components/ui'
import type { Shop } from '../lib/admin'
import type { AdminNotice } from '../lib/announcements'
import { api } from '../lib/api'

const URL_PATH = '/admin/announcements'
const empty = { title: '', body: '', style: 'popup', link_url: '', link_label: '', ends_on: '' }

export default function AdminNotices({ shops }: { shops: Shop[] }) {
  const [list, setList] = useState<AdminNotice[]>()
  const [form, setForm] = useState(empty)
  const [everyone, setEveryone] = useState(true)
  const [chosen, setChosen] = useState<string[]>([])
  const [staff, setStaff] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const [sending, setSending] = useState(false)
  const [deleting, setDeleting] = useState<AdminNotice | null>(null)

  const run = useCallback(async (request: Promise<AdminNotice[]>) => {
    try {
      setList(await request)
      setError('')
      return true
    } catch (err) {
      setError((err as Error).message)
      return false
    }
  }, [])
  useEffect(() => {
    run(api<AdminNotice[]>(URL_PATH))
  }, [run])

  useEffect(() => {
    if (!file || !URL.createObjectURL) return setPreview(null)
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  const set = (key: keyof typeof empty) => (e: { target: { value: string } }) => {
    setForm((current) => ({ ...current, [key]: e.target.value }))
    setDone('')
  }

  const publish = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const element = event.currentTarget
    if (!everyone && chosen.length === 0) return setError('Choose at least one restaurant')
    const data = new FormData()
    Object.entries(form).forEach(([key, value]) => value && data.set(key, value))
    data.set('everyone', String(everyone))
    data.set('include_staff', String(staff))
    if (!everyone) data.set('restaurant_ids', chosen.join(','))
    if (file) data.set('file', file)
    setSending(true)
    if (await run(api<AdminNotice[]>(URL_PATH, 'POST', data))) {
      setForm(empty)
      setFile(null)
      setChosen([])
      setEveryone(true)
      setStaff(false)
      element.reset()
      setDone('Published')
    }
    setSending(false)
  }

  return (
    <div>
      <h1 className="text-2xl font-bold">Notices</h1>
      <p className="mt-1 text-sm text-muted">Show a popup or banner in restaurant panels.</p>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-red-800">{error}</p>}

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <form onSubmit={publish} className="space-y-3">
            <label className="block text-sm font-semibold">Title
              <input required maxLength={80} value={form.title} onChange={set('title')} className={fieldClass} />
            </label>
            <label className="block text-sm font-semibold">Message
              <textarea rows={3} maxLength={1000} value={form.body} onChange={set('body')} className={fieldClass} />
            </label>
            <label className="block text-sm font-semibold">Show as
              <select value={form.style} onChange={set('style')} className={`${fieldClass} min-h-11`}>
                <option value="popup">Popup when the panel opens</option>
                <option value="banner">Banner at the top</option>
              </select>
            </label>

            <fieldset>
              <legend className="text-sm font-semibold">Who sees it</legend>
              <div className="mt-1 flex flex-wrap gap-x-5">
                <Check type="radio" label="All restaurants" checked={everyone} onChange={() => setEveryone(true)} />
                <Check type="radio" label="Chosen restaurants" checked={!everyone} onChange={() => setEveryone(false)} />
              </div>
              {!everyone && (
                <div className="max-h-44 overflow-y-auto rounded-xl border border-line px-3">
                  {shops.length === 0 && <p className="py-3 text-sm text-muted">No restaurants yet.</p>}
                  {shops.map((s) => (
                    <Check key={s.id} label={s.name} checked={chosen.includes(s.id)} onChange={(on) => setChosen((current) => (on ? [...current, s.id] : current.filter((id) => id !== s.id)))} />
                  ))}
                </div>
              )}
              <Check label="Show to their staff too" checked={staff} onChange={setStaff} />
            </fieldset>

            <label className="block text-sm font-semibold">Last day (optional)
              <input type="date" value={form.ends_on} onChange={set('ends_on')} className={`${fieldClass} min-h-11`} />
            </label>
            <label className="block text-sm font-semibold">Link (optional)
              <input type="url" placeholder="https://" maxLength={500} value={form.link_url} onChange={set('link_url')} className={fieldClass} />
            </label>
            {form.link_url && (
              <label className="block text-sm font-semibold">Link text
                <input placeholder="Open link" maxLength={30} value={form.link_label} onChange={set('link_label')} className={fieldClass} />
              </label>
            )}
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-brand-800">
              <ImagePlus className="size-5 shrink-0" />
              <span className="min-w-0 truncate">{file ? file.name : 'Add a photo (optional)'}</span>
              <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>

            {form.title && (
              <div aria-label="Preview" role="group" className="rounded-2xl border border-dashed border-line p-3">
                <p className="mb-2 text-xs font-semibold text-muted">Preview</p>
                <NoticeBody notice={{ ...form, image_url: preview, link_url: form.link_url || null }} />
              </div>
            )}
            <Button type="submit" className="w-full" disabled={sending}><Send className="size-4" /> {sending ? 'Publishing…' : 'Publish'}</Button>
            {done && <p role="status" className="text-center text-sm font-semibold text-emerald-800">{done}</p>}
          </form>
        </Card>

        <section aria-label="Published notices" className="space-y-3">
          {!list && !error && <p role="status" className="text-muted">Loading…</p>}
          {list?.length === 0 && <p className="text-muted">Nothing published yet.</p>}
          {list?.map((n) => (
            <Card key={n.id} className="p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 font-bold break-words">{n.title}</p>
                <Badge tone={live(n) ? 'green' : 'neutral'}>{!n.active ? 'Stopped' : live(n) ? 'Showing' : 'Ended'}</Badge>
              </div>
              <p className="mt-1 text-sm break-words text-muted">
                {n.style === 'popup' ? 'Popup' : 'Banner'} · {n.everyone ? 'All restaurants' : n.restaurants.join(', ') || 'No restaurant left'}
                {n.include_staff && ' · staff too'}
                {n.ends_on && ` · until ${n.ends_on}`}
              </p>
              <p className="text-sm text-muted">Closed by {n.closed} {n.closed === 1 ? 'person' : 'people'}</p>
              <div className="mt-3 flex gap-2 border-t border-line pt-3">
                <Button variant="secondary" className="flex-1" onClick={() => run(api<AdminNotice[]>(`${URL_PATH}/${n.id}`, 'PATCH', { active: !n.active }))}>
                  {n.active ? 'Stop showing' : 'Show again'}
                </Button>
                <Button variant="ghost" aria-label={`Delete ${n.title}`} onClick={() => setDeleting(n)}>Delete</Button>
              </div>
            </Card>
          ))}
        </section>
      </div>

      {deleting && (
        <Sheet title="Delete notice" onClose={() => setDeleting(null)}>
          <p>Delete <b>{deleting.title}</b>? It disappears from every panel.</p>
          <Button className="mt-4 w-full" onClick={() => { run(api<AdminNotice[]>(`${URL_PATH}/${deleting.id}`, 'DELETE')); setDeleting(null) }}>Delete</Button>
        </Sheet>
      )}
    </div>
  )
}

/** Still being shown: switched on and not past its last day. */
function live(n: AdminNotice) {
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  return n.active && (!n.ends_on || n.ends_on >= today)
}

function Check({ label, checked, onChange, type = 'checkbox' }: { label: string; checked: boolean; onChange: (on: boolean) => void; type?: 'checkbox' | 'radio' }) {
  return (
    <label className="flex min-h-11 items-center gap-2 text-sm">
      <input type={type} checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-5 shrink-0 accent-brand-700" />
      <span className="min-w-0 break-words">{label}</span>
    </label>
  )
}
