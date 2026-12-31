import { ExternalLink, Megaphone, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { Notice } from '../lib/announcements'
import { api } from '../lib/api'
import { keepFresh } from '../lib/live'
import { Button, Sheet } from './ui'

/** Messages from Super Admin: banners sit on top of the panel, popups come one at a time. */
export function Announcements({ busy }: { busy: boolean }) {
  const [list, setList] = useState<Notice[]>([])
  const load = useCallback(() => {
    api<Notice[]>('/announcements').then(setList).catch(() => {})
  }, [])
  useEffect(() => keepFresh('announce', load), [load])

  const close = (id: string) => {
    setList((current) => current.filter((n) => n.id !== id))
    api(`/announcements/${id}/close`, 'POST').catch(() => {}) // if it fails, it simply shows again
  }
  const popup = busy ? undefined : list.find((n) => n.style === 'popup')

  return (
    <>
      {list.filter((n) => n.style === 'banner').map((n) => (
        <section key={n.id} aria-label={n.title} className="mb-4 flex items-start gap-3 rounded-2xl border border-brand-100 bg-brand-50 p-3 sm:p-4">
          <Megaphone className="mt-1 size-5 shrink-0 text-brand-700" />
          <div className="min-w-0 flex-1">
            <NoticeBody notice={n} />
          </div>
          <button type="button" aria-label={`Close ${n.title}`} onClick={() => close(n.id)} className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-black/5">
            <X className="size-5" />
          </button>
        </section>
      ))}
      {popup && (
        <Sheet key={popup.id} title="Announcement" onClose={() => close(popup.id)} persistent>
          <NoticeBody notice={popup} large />
          <Button className="mt-4 w-full" onClick={() => close(popup.id)}>Got it</Button>
        </Sheet>
      )}
    </>
  )
}

/** Also used for the preview in Super Admin. */
export function NoticeBody({ notice, large }: { notice: Omit<Notice, 'id' | 'style'>; large?: boolean }) {
  return (
    <>
      {notice.image_url && <img src={notice.image_url} alt="" className="mb-3 max-h-72 w-full rounded-xl object-contain" />}
      <h3 className={`font-bold break-words ${large ? 'text-xl' : ''}`}>{notice.title}</h3>
      {notice.body && <p className="mt-1 text-sm break-words whitespace-pre-wrap">{notice.body}</p>}
      {notice.link_url && (
        <a href={notice.link_url} target="_blank" rel="noreferrer" className="mt-1 inline-flex min-h-11 items-center gap-1.5 font-semibold text-brand-800 underline">
          {notice.link_label || 'Open link'} <ExternalLink className="size-4" />
        </a>
      )}
    </>
  )
}
