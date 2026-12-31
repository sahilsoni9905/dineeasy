import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api'
import { Card } from './ui'

type Entry = { id: string; rating: number; comment: string; name: string; table_label: string; created_at: string }

/** Latest feedback. Used by the restaurant panel and by Super Admin. */
export function FeedbackList({ path }: { path: string }) {
  const [entries, setEntries] = useState<Entry[]>()
  const [error, setError] = useState('')

  const load = useCallback(() => {
    setError('')
    api<Entry[]>(path).then(setEntries).catch((e: Error) => setError(e.message))
  }, [path])
  useEffect(load, [load])

  if (error) return <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error} <button type="button" className="min-h-10 font-semibold underline" onClick={load}>Try again</button></p>
  if (!entries) return <p role="status" className="mt-3 text-muted">Loading…</p>
  if (!entries.length) return <p className="mt-3 text-muted">No feedback yet. Diners can leave it after scanning a table QR.</p>

  const average = entries.reduce((n, f) => n + f.rating, 0) / entries.length
  return (
    <>
      <p className="mt-2 text-sm text-muted">Average {average.toFixed(1)} out of 5 from the latest {entries.length}</p>
      <div className="mt-3 space-y-3">
        {entries.map((f) => (
          <Card key={f.id} className="p-4">
            <div className="flex items-center justify-between gap-3">
              <p className="min-w-0 font-bold break-words">{f.name || 'Guest'}</p>
              <p className="shrink-0 text-sm text-muted">Table {f.table_label}</p>
            </div>
            <p role="img" aria-label={`${f.rating} out of 5 stars`} className="text-amber-500">{'★'.repeat(f.rating)}<span className="text-stone-300">{'★'.repeat(5 - f.rating)}</span></p>
            {f.comment && <p className="mt-1 break-words">{f.comment}</p>}
            <p className="mt-1 text-xs text-muted">{new Date(f.created_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</p>
          </Card>
        ))}
      </div>
    </>
  )
}
