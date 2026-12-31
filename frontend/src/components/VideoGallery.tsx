import { ExternalLink, Play } from 'lucide-react'
import { useState, type MouseEvent } from 'react'
import { youtubeId, type Video } from '../lib/help'
import { Sheet } from './ui'

/** Videos as picture cards with the question in full. YouTube ones play here. */
export default function VideoGallery({ videos, dark, className = '' }: { videos: Video[]; dark?: boolean; className?: string }) {
  const [playing, setPlaying] = useState<Video | null>(null)
  const id = playing && youtubeId(playing.url)

  const play = (video: Video) => (e: MouseEvent) => {
    // Other links, and "open in a new tab" clicks, behave like any link.
    if (!youtubeId(video.url) || e.ctrlKey || e.metaKey || e.shiftKey) return
    e.preventDefault()
    setPlaying(video)
  }

  return (
    <>
      <ul className={`grid gap-4 sm:grid-cols-2 ${className}`}>
        {videos.map((v) => {
          const picture = youtubeId(v.url)
          return (
            <li key={v.id}>
              <a href={v.url} target="_blank" rel="noreferrer" onClick={play(v)}
                className={`group flex h-full flex-col overflow-hidden transition hover:-translate-y-1 ${dark ? 'glass rounded-3xl hover:border-orange-400/70' : 'rounded-2xl border border-line bg-white shadow-card hover:border-brand-700'}`}>
                <span className="relative block aspect-video overflow-hidden bg-linear-to-br from-orange-500 to-red-800">
                  {picture && <img src={`https://i.ytimg.com/vi/${picture}/hqdefault.jpg`} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-105" />}
                  <span className="absolute inset-0 grid place-items-center bg-black/15">
                    <span className="grid size-14 place-items-center rounded-full bg-white text-brand-800 shadow-xl transition-transform group-hover:scale-110"><Play className="ml-1 size-6 fill-current" /></span>
                  </span>
                </span>
                <span className="block p-4">
                  <span className="block text-base leading-snug font-bold break-words">{v.title}</span>
                  {v.description && <span className={`mt-1 block text-sm break-words ${dark ? 'text-orange-100/75' : 'text-muted'}`}>{v.description}</span>}
                </span>
              </a>
            </li>
          )
        })}
      </ul>

      {playing && id && (
        <Sheet title={playing.title} onClose={() => setPlaying(null)}>
          {/* Tall, so upright phone videos fill it; wide ones sit in the middle. */}
          <iframe title={playing.title} src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1`}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"
            className="mx-auto block aspect-[9/16] w-[min(100%,calc(65dvh*9/16))] rounded-xl bg-black" />
          <a href={playing.url} target="_blank" rel="noreferrer" className="mt-3 flex min-h-11 items-center justify-center gap-2 text-sm font-semibold text-brand-800 underline">
            <ExternalLink className="size-4" /> Open on YouTube
          </a>
        </Sheet>
      )}
    </>
  )
}
