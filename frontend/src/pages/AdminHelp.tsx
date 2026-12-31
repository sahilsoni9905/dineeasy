import { Pencil, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Button, Card, Sheet, fieldClass } from '../components/ui'
import { api } from '../lib/api'
import { topics, type Video } from '../lib/help'

const empty = { title: '', description: '', url: '' }

export default function AdminHelp() {
  const [videos, setVideos] = useState<Video[]>()
  const [form, setForm] = useState(empty)
  const [editing, setEditing] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<Video | null>(null)
  const [error, setError] = useState('')

  const run = useCallback(async (request: Promise<Video[]>) => {
    try {
      setVideos(await request)
      setError('')
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    }
  }, [])
  useEffect(() => {
    run(api<Video[]>('/admin/help'))
  }, [run])

  const set = (key: keyof typeof empty) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }))
  const stop = () => {
    setForm(empty)
    setEditing(null)
  }
  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (await run(api<Video[]>(editing ? `/admin/help/${editing}` : '/admin/help', editing ? 'PUT' : 'POST', form))) stop()
  }

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-bold">Help videos</h1>
      <p className="mt-1 text-sm text-muted">Restaurants see these under Help, and anyone can watch them on the home page.</p>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-red-800">{error}</p>}

      <Card className="mt-4 p-4">
        <form onSubmit={save} className="space-y-3">
          <label className="block text-sm font-semibold">Title
            <input required minLength={2} maxLength={100} value={form.title} onChange={set('title')} placeholder="Type your own title, any language" className={fieldClass} />
          </label>
          <label className="block text-sm text-muted">Or start from a ready title
            {/* Stays on "Choose": it only fills the title box, which can then be changed. */}
            <select value="" onChange={set('title')} className={fieldClass}>
              <option value="">Choose…</option>
              {topics.map((t) => <option key={t}>{t}</option>)}
            </select>
          </label>
          <label className="block text-sm font-semibold">Video link
            <input required type="url" maxLength={500} value={form.url} onChange={set('url')} placeholder="https://youtu.be/…" className={fieldClass} />
          </label>
          <label className="block text-sm font-semibold">Short description (optional)
            <input maxLength={300} value={form.description} onChange={set('description')} className={fieldClass} />
          </label>
          <div className="flex gap-2">
            <Button type="submit" className="flex-1">{editing ? 'Save changes' : 'Add video'}</Button>
            {editing && <Button variant="secondary" onClick={stop}>Cancel</Button>}
          </div>
        </form>
      </Card>

      {videos?.length === 0 && <p className="mt-4 text-muted">No videos yet.</p>}
      <div className="mt-4 space-y-3">
        {videos?.map((v) => (
          <Card key={v.id} className="flex items-center gap-1 p-3">
            <div className="min-w-0 flex-1">
              <p className="font-bold break-words">{v.title}</p>
              <a href={v.url} target="_blank" rel="noreferrer" className="block truncate text-sm text-brand-800 underline">{v.url}</a>
            </div>
            <button type="button" aria-label={`Edit ${v.title}`} onClick={() => { setEditing(v.id); setForm(v); window.scrollTo?.(0, 0) }} className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-black/5"><Pencil className="size-4" /></button>
            <button type="button" aria-label={`Delete ${v.title}`} onClick={() => setDeleting(v)} className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-black/5"><Trash2 className="size-4" /></button>
          </Card>
        ))}
      </div>

      {deleting && (
        <Sheet title="Delete video" onClose={() => setDeleting(null)}>
          <p>Remove <b>{deleting.title}</b> from Help?</p>
          <Button className="mt-4 w-full" onClick={() => { run(api<Video[]>(`/admin/help/${deleting.id}`, 'DELETE')); if (editing === deleting.id) stop(); setDeleting(null) }}>Delete</Button>
        </Sheet>
      )}
    </div>
  )
}
