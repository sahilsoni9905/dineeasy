/** Small charts: one series each, one colour, values readable by tap, hover, keys or table. */
import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Card } from './ui'

export type Point = { label: string; value: number }

/** Columns over time or hours. */
export function Columns({ title, points, format = String, note }: {
  title: string
  points: Point[]
  format?: (value: number) => string
  note?: string
}) {
  const [at, setAt] = useState<number | null>(null)
  const [table, setTable] = useState(false)
  const max = Math.max(0, ...points.map((p) => p.value))
  const best = points.reduce((top, p, i) => (p.value > points[top].value ? i : top), 0)
  const shown = at ?? (max > 0 ? best : null)

  function pointer(e: PointerEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    setAt(Math.min(points.length - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * points.length))))
  }
  function keys(e: KeyboardEvent) {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    e.preventDefault()
    setAt((now) => Math.min(points.length - 1, Math.max(0, (now ?? best) + step)))
  }
  const middle = Math.floor((points.length - 1) / 2)

  return (
    <Card className="min-w-0 p-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-bold">{title}</h3>
        <button type="button" aria-pressed={table} onClick={() => setTable(!table)} className="-mt-2 min-h-10 shrink-0 text-sm font-semibold text-brand-700 underline">
          {table ? 'Show chart' : 'Show table'}
        </button>
      </div>
      {max === 0 ? <p className="mt-3 text-sm text-muted">Nothing in this period.</p> : table ? (
        <div className="mt-2 max-h-64 overflow-y-auto">
          <table className="w-full text-sm tabular-nums">
            <caption className="sr-only">{title}</caption>
            <tbody>{points.map((p) => (
              <tr key={p.label} className="border-b border-line"><th scope="row" className="py-1 text-left font-normal">{p.label}</th><td className="py-1 text-right">{format(p.value)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      ) : (
        <>
          <p className="text-sm tabular-nums" aria-live="polite">
            {shown !== null && <><b>{format(points[shown].value)}</b> <span className="text-muted">· {points[shown].label}{at === null && ' (highest)'}</span></>}
          </p>
          <div role="img" tabIndex={0} aria-label={`${title}. Highest ${format(max)}, ${points[best].label}. Use arrow keys to read each value.`}
            onPointerMove={pointer} onPointerDown={pointer} onPointerLeave={() => setAt(null)} onKeyDown={keys}
            className="mt-2 flex h-36 touch-pan-y items-end border-b border-stone-300" style={{ gap: points.length > 45 ? 1 : 2 }}>
            {points.map((p, i) => (
              <div key={p.label} className="flex h-full min-w-0 flex-1 items-end justify-center">
                <div className={`w-full max-w-6 rounded-t ${shown === i ? 'bg-brand-800' : 'bg-brand-600'}`} style={{ height: p.value ? `max(2px, ${(p.value / max) * 100}%)` : 0 }} />
              </div>
            ))}
          </div>
          <div className="mt-1 flex justify-between text-xs text-muted">
            <span>{points[0].label}</span>{points.length > 4 && <span>{points[middle].label}</span>}<span>{points[points.length - 1].label}</span>
          </div>
        </>
      )}
      {note && <p className="mt-2 text-xs text-muted">{note}</p>}
    </Card>
  )
}

/** Ranked horizontal bars, each with its value written out. */
export function Ranked({ rows }: { rows: { id: string; label: string; value: number; text: string; onClick?: () => void }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <ul className="space-y-1">
      {rows.map((r) => {
        const body = (
          <>
            <span className="flex justify-between gap-3 text-sm">
              <span className="min-w-0 truncate">{r.label}</span>
              <span className="shrink-0 font-semibold tabular-nums">{r.text}</span>
            </span>
            <span aria-hidden className="mt-1 block h-2.5"><span className="block h-full rounded-r bg-brand-600" style={{ width: r.value ? `max(2px, ${(r.value / max) * 100}%)` : 0 }} /></span>
          </>
        )
        return (
          <li key={r.id}>
            {r.onClick
              ? <button type="button" onClick={r.onClick} className="block w-full rounded-lg py-1.5 text-left hover:bg-black/5">{body}</button>
              : <div className="py-1.5">{body}</div>}
          </li>
        )
      })}
    </ul>
  )
}

export function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <Card className="min-w-0 p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-2xl font-bold break-words">{value}</p>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </Card>
  )
}
