import { ImagePlus, SendHorizontal, Smile, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { api } from '../lib/api'
import { emojis, merge, type Message, type Thread } from '../lib/chat'
import { keepFresh } from '../lib/live'
import { Button, Sheet } from './ui'

const MAX_PHOTO = 10 * 1024 * 1024

const dayOf = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

/** One conversation. `base` is where it lives; `fromAdmin` says which side is mine. */
export function ChatThread({ base, fromAdmin, title }: { base: string; fromAdmin: boolean; title: string }) {
  const [messages, setMessages] = useState<Message[]>()
  const [more, setMore] = useState(false)
  const [error, setError] = useState('')
  const [zoom, setZoom] = useState<string | null>(null)
  const list = useRef<HTMLDivElement>(null)
  const atBottom = useRef(true)
  const keep = useRef<number | null>(null) // distance from the bottom while older messages load
  const loaded = useRef(false)

  const load = useCallback(async () => {
    try {
      const thread = await api<Thread>(base)
      setMessages((now) => merge(now ?? [], thread.messages))
      if (!loaded.current) setMore(thread.more)
      loaded.current = true
      setError('')
      const newest = thread.messages[thread.messages.length - 1]
      // Seen only if the page is really being looked at.
      if (newest && !document.hidden && thread.messages.some((m) => m.from_admin !== fromAdmin && !m.seen)) {
        await api(`${base}/seen?upto=${newest.id}`, 'POST')
      }
    } catch (e) {
      setError((e as Error).message)
    }
  }, [base, fromAdmin])
  useEffect(() => keepFresh('chat', load), [load])

  const toBottom = () => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }
  useLayoutEffect(() => {
    const box = list.current
    if (!box) return
    if (keep.current !== null) {
      box.scrollTop = box.scrollHeight - keep.current
      keep.current = null
    } else if (atBottom.current) toBottom()
  }, [messages])

  async function earlier() {
    if (!messages?.length) return
    try {
      const thread = await api<Thread>(`${base}?before=${messages[0].id}`)
      keep.current = list.current ? list.current.scrollHeight - list.current.scrollTop : null
      setMessages((now) => merge(now ?? [], thread.messages))
      setMore(thread.more)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const lastMine = messages?.filter((m) => m.from_admin === fromAdmin).at(-1)

  return (
    <section aria-label={title} className="flex h-[calc(100dvh-18rem)] min-h-80 flex-col overflow-hidden rounded-2xl border border-line bg-white md:h-[calc(100dvh-11rem)]">
      <div ref={list} role="log" aria-live="polite" className="relative min-h-0 flex-1 overflow-y-auto p-3"
        onScroll={(e) => {
          const box = e.currentTarget
          atBottom.current = box.scrollHeight - box.scrollTop - box.clientHeight < 80
        }}>
        {more && <Button variant="ghost" className="w-full" onClick={earlier}>Load earlier messages</Button>}
        {!messages && !error && <p role="status" className="text-center text-muted">Loading…</p>}
        {messages?.length === 0 && <p className="mt-6 text-center text-sm text-muted">No messages yet. Say hello 👋</p>}
        {messages?.map((m, i) => {
          const mine = m.from_admin === fromAdmin
          const day = dayOf(m.created_at)
          return (
            <div key={m.id}>
              {(i === 0 || dayOf(messages[i - 1].created_at) !== day) && <p className="my-3 text-center text-xs text-muted">{day}</p>}
              <div className={`mb-2 flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[80%] rounded-2xl px-3 py-2 ${mine ? 'rounded-br-md bg-brand-700 text-white' : 'rounded-bl-md bg-stone-100'}`}>
                  <span className="sr-only">{mine ? 'You' : fromAdmin ? 'Restaurant' : 'Support'}: </span>
                  {m.image_url && (
                    <button type="button" onClick={() => setZoom(m.image_url)} className="mb-1 block">
                      <img src={m.image_url} alt="Shared photo, tap to enlarge" onLoad={() => atBottom.current && toBottom()} className="max-h-60 min-h-24 w-auto max-w-full rounded-xl" />
                    </button>
                  )}
                  {m.text && <p className="text-[15px] break-words whitespace-pre-wrap [overflow-wrap:anywhere]">{m.text}</p>}
                  <p className={`text-right text-[11px] ${mine ? 'text-white/75' : 'text-muted'}`}>{timeOf(m.created_at)}{m === lastMine && m.seen && ' · Seen'}</p>
                </div>
              </div>
            </div>
          )
        })}
      </div>
      {error && <p role="alert" className="bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      <Composer base={base} onSent={(m) => { atBottom.current = true; setMessages((now) => merge(now ?? [], [m])) }} />
      {zoom && (
        <Sheet title="Photo" onClose={() => setZoom(null)}>
          <img src={zoom} alt="Shared photo" className="w-full rounded-xl" />
          <a href={zoom} target="_blank" rel="noreferrer" className="mt-3 block min-h-10 text-center font-semibold text-brand-700 underline">Open full size</a>
        </Sheet>
      )}
    </section>
  )
}

function Composer({ base, onSent }: { base: string; onSent: (m: Message) => void }) {
  const [text, setText] = useState('')
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null)
  const [picking, setPicking] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const box = useRef<HTMLTextAreaElement>(null)
  const files = useRef<HTMLInputElement>(null)

  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url) }, [photo])

  function choose(file: File | undefined) {
    if (files.current) files.current.value = '' // so the same photo can be chosen again
    if (!file) return
    if (!file.type.startsWith('image/')) return setError('Only photos can be sent.')
    if (file.size > MAX_PHOTO) return setError('The photo is too large. The limit is 10 MB.')
    setError('')
    setPhoto({ file, url: URL.createObjectURL(file) })
  }

  function insert(emoji: string) {
    const at = box.current?.selectionStart ?? text.length
    setText(text.slice(0, at) + emoji + text.slice(box.current?.selectionEnd ?? at))
    requestAnimationFrame(() => box.current?.setSelectionRange(at + emoji.length, at + emoji.length))
  }

  async function send(e?: FormEvent) {
    e?.preventDefault()
    if (sending || (!text.trim() && !photo)) return
    setSending(true)
    setError('')
    const form = new FormData()
    form.append('text', text)
    if (photo) form.append('file', photo.file)
    try {
      onSent(await api<Message>(base, 'POST', form))
      setText('')
      setPhoto(null)
      setPicking(false)
    } catch (err) {
      setError((err as Error).message) // what was typed stays, to try again
    }
    setSending(false)
  }

  function keys(e: KeyboardEvent) {
    // Enter sends with a real keyboard; on phones it makes a new line.
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia?.('(pointer: fine)').matches) send(e)
  }

  const icon = 'grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-black/5'
  return (
    <form onSubmit={send} className="border-t border-line p-2">
      {error && <p role="alert" className="mb-2 text-sm text-red-700">{error}</p>}
      {photo && (
        <div className="relative mb-2 inline-block">
          <img src={photo.url} alt="Photo to send" className="h-24 rounded-xl" />
          <button type="button" aria-label="Remove photo" onClick={() => setPhoto(null)} className="absolute -top-2 -right-2 grid size-8 place-items-center rounded-full bg-ink text-white"><X className="size-4" /></button>
        </div>
      )}
      {picking && (
        <div role="group" aria-label="Emoji" className="mb-2 grid max-h-40 grid-cols-8 overflow-y-auto rounded-xl bg-canvas p-1 sm:grid-cols-10">
          {emojis.map((emoji) => <button key={emoji} type="button" onClick={() => insert(emoji)} className="min-h-10 rounded-lg text-xl hover:bg-black/5">{emoji}</button>)}
        </div>
      )}
      <div className="flex items-end gap-1">
        <button type="button" aria-label="Emoji" aria-expanded={picking} onClick={() => setPicking(!picking)} className={icon}><Smile className="size-6" /></button>
        <button type="button" aria-label="Add photo" onClick={() => files.current?.click()} className={icon}><ImagePlus className="size-6" /></button>
        <input ref={files} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Photo file" className="hidden" onChange={(e) => choose(e.target.files?.[0])} />
        <textarea ref={box} aria-label="Message" rows={1} maxLength={2000} placeholder="Message" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={keys}
          className="max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-2xl border border-line px-3 py-2.5 [field-sizing:content]" />
        <button type="submit" aria-label="Send" disabled={sending || (!text.trim() && !photo)} className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-700 text-white disabled:opacity-40">
          <SendHorizontal className="size-5" />
        </button>
      </div>
    </form>
  )
}
