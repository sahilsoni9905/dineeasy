import { CirclePlay, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Card } from '../components/ui'
import { api } from '../lib/api'
import type { Video } from '../lib/help'

export default function HelpSection() {
  const [videos, setVideos] = useState<Video[]>()
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  useEffect(() => {
    api<Video[]>('/help').then(setVideos).catch((e: Error) => setError(e.message))
  }, [])

  const text = query.trim().toLowerCase()
  const shown = videos?.filter((v) => `${v.title} ${v.description}`.toLowerCase().includes(text))

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-bold">Help</h1>
      <p className="mt-1 text-sm text-muted">Short videos showing how to do things.</p>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-red-800">{error}</p>}
      {!videos && !error && <p role="status" className="mt-4 text-muted">Loading…</p>}

      {!!videos?.length && (
        <label className="relative mt-4 block">
          <span className="sr-only">Search help</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search, for example QR" className="min-h-11 w-full rounded-xl border border-line bg-white pr-3 pl-9" />
        </label>
      )}
      {videos?.length === 0 && <p className="mt-6 text-muted">Videos are coming soon. Until then, ask us under Support.</p>}
      {!!videos?.length && shown?.length === 0 && <p className="mt-6 text-muted">Nothing matches your search. Ask us under Support.</p>}

      <div className="mt-3 space-y-3">
        {shown?.map((v) => (
          <Card key={v.id}>
            <a href={v.url} target="_blank" rel="noreferrer" className="flex items-center gap-3 p-4">
              <CirclePlay className="size-10 shrink-0 text-brand-700" />
              <span className="min-w-0">
                <span className="block font-bold break-words">{v.title}</span>
                {v.description && <span className="block text-sm break-words text-muted">{v.description}</span>}
              </span>
            </a>
          </Card>
        ))}
      </div>
    </div>
  )
}
