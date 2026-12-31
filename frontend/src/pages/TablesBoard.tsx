import { Volume2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Badge, Button } from '../components/ui'
import { soundReady, soundWanted, turnSoundOn } from '../lib/alerts'
import { formatMoney } from '../lib/money'
import { itemCount, type BoardState } from '../lib/orders'

const since = (iso: string) => {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000))
  return minutes < 1 ? 'just now' : minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

/** Every table at a glance. */
export default function TablesBoard({ board: { board, error, live }, showMoney, onOpen }: {
  board: BoardState
  showMoney: boolean
  onOpen: (tableId: string) => void
}) {
  const [sound, setSound] = useState(() => soundWanted() && soundReady())

  // After a reload the sound comes back with the first tap anywhere.
  useEffect(() => {
    if (sound || !soundWanted()) return
    const unlock = () => turnSoundOn().then(setSound)
    document.addEventListener('pointerdown', unlock, { once: true })
    return () => document.removeEventListener('pointerdown', unlock)
  }, [sound])

  const busy = board?.tables.filter((t) => t.order).length ?? 0
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Tables</h1>
        <div className="flex items-center gap-2">
          <Badge tone={live ? 'green' : 'neutral'}>{live ? 'Live' : 'Connecting…'}</Badge>
          <Badge tone="brand">{busy} busy</Badge>
        </div>
      </div>
      {!sound && (
        <Button variant="secondary" className="mb-4 w-full sm:w-auto" onClick={() => turnSoundOn().then(setSound)}>
          <Volume2 className="size-4" /> Turn on order sound
        </Button>
      )}
      {error && <p role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {!board && !error && <p role="status" className="text-muted">Loading…</p>}
      {board?.tables.length === 0 && <p className="text-muted">No tables yet. Add them under Tables and QR.</p>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {board?.tables.map(({ id, label, order }) => (
          // A free table opens only for people who can add items to it.
          <button key={id} type="button" disabled={!order && !showMoney} onClick={() => onOpen(id)}
            className={`min-h-32 rounded-2xl border p-4 text-left ${order ? 'border-brand-200 bg-brand-50 shadow-card' : 'border-dashed border-stone-300 bg-white'} ${order?.unseen ? 'ring-2 ring-brand-600' : ''}`}>
            <span className="block font-bold break-words">Table {label}</span>
            {order ? (
              <>
                <span className="mt-2 block text-xl font-bold tabular-nums">{showMoney ? formatMoney(order.total, board.currency) : `${itemCount(order.lines)} items`}</span>
                <span className="block truncate text-sm text-muted">{order.unseen ? <b className="text-brand-800">New order</b> : since(order.opened_at)}</span>
              </>
            ) : <span className="mt-2 block text-sm text-muted">Free</span>}
          </button>
        ))}
      </div>
    </>
  )
}
