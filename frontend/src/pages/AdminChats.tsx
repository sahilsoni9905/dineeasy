import { ArrowLeft, Search } from 'lucide-react'
import { useState } from 'react'
import { ChatThread } from '../components/ChatThread'
import { Badge } from '../components/ui'
import type { Conversations } from '../lib/chat'

const when = (iso: string) => {
  const date = new Date(iso)
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

/** One chat per restaurant: list on the left, conversation on the right; one at a time on phones. */
export default function AdminChats({ chats: { list, error } }: { chats: Conversations }) {
  const [openId, setOpenId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const open = list?.find((c) => c.id === openId)
  const shown = list?.filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase()))

  return (
    <>
      <h1 className={`mb-3 text-2xl font-bold ${open ? 'hidden lg:block' : ''}`}>Chats</h1>
      {error && <p role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {!list && !error && <p role="status" className="text-muted">Loading…</p>}
      {list?.length === 0 && <p className="text-muted">No restaurants yet.</p>}
      {list && list.length > 0 && (
        <div className="lg:grid lg:grid-cols-[18rem_1fr] lg:gap-3">
          <div className={open ? 'hidden lg:block' : ''}>
            <label className="relative block">
              <span className="sr-only">Search chats</span>
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search restaurant" className="min-h-11 w-full rounded-xl border border-line bg-white pr-3 pl-9" />
            </label>
            <ul className="mt-2 space-y-2 lg:max-h-[calc(100dvh-13rem)] lg:overflow-y-auto">
              {shown?.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => setOpenId(c.id)} aria-current={openId === c.id || undefined}
                    className={`block w-full rounded-2xl border p-3 text-left ${openId === c.id ? 'border-brand-500 bg-brand-50' : 'border-line bg-white'}`}>
                    <span className="flex justify-between gap-2">
                      <span className="min-w-0 truncate font-bold">{c.name}</span>
                      {c.last_at && <span className="shrink-0 text-xs text-muted">{when(c.last_at)}</span>}
                    </span>
                    <span className="flex items-center justify-between gap-2">
                      <span className={`min-w-0 truncate text-sm ${c.unread ? 'font-semibold' : 'text-muted'}`}>{c.last_text || 'No messages yet'}</span>
                      {c.unread > 0 && <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-red-700 px-1 text-[11px] font-bold text-white">{c.unread}<span className="sr-only"> unread</span></span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className={open ? '' : 'hidden lg:block'}>
            {open ? (
              <>
                <div className="mb-2 flex items-center gap-2">
                  <button type="button" aria-label="Back to all chats" onClick={() => setOpenId(null)} className="grid size-11 place-items-center rounded-full hover:bg-black/5 lg:hidden"><ArrowLeft className="size-5" /></button>
                  <h2 className="min-w-0 truncate font-bold">{open.name}</h2>
                  {open.state !== 'active' && <Badge>{open.state}</Badge>}
                </div>
                <ChatThread key={open.id} base={`/admin/chats/${open.id}`} fromAdmin title={`Chat with ${open.name}`} />
              </>
            ) : <p className="rounded-2xl border border-dashed border-stone-300 p-10 text-center text-muted">Choose a restaurant to see its chat.</p>}
          </div>
        </div>
      )}
    </>
  )
}
