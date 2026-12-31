import { Star } from 'lucide-react'
import { useRef, useState, type Dispatch, type FormEvent, type SetStateAction } from 'react'
import { api } from '../lib/api'
import { cartLine, MAX_QTY, subtotal, type CartLine } from '../lib/cart'
import type { Item } from '../lib/menu'
import { formatMoney } from '../lib/money'
import { Button, Sheet, Stepper, fieldClass } from './ui'

const errorClass = 'rounded-xl bg-red-50 p-3 text-sm text-red-800'
const choiceClass = 'flex min-h-11 items-center gap-3'

/** Pick a size and extras. */
export function OptionsSheet({ item, currency, onAdd, onClose }: {
  item: Item
  currency: string
  onAdd: (line: Omit<CartLine, 'qty'>, quantity: number) => void
  onClose: () => void
}) {
  const [size, setSize] = useState(item.sizes[0]?.name ?? null)
  const [addons, setAddons] = useState<string[]>([])
  const [quantity, setQuantity] = useState(1)
  const line = cartLine(item, size, addons)
  return (
    <Sheet title={item.name} onClose={onClose}>
      {item.sizes.length > 0 && (
        <fieldset className="mb-3 min-w-0">
          <legend className="font-semibold">Size</legend>
          {item.sizes.map((s) => (
            <label key={s.name} className={choiceClass}>
              <input type="radio" name="size" checked={size === s.name} onChange={() => setSize(s.name)} className="size-5 accent-brand-700" />
              <span className="min-w-0 flex-1">{s.name}</span><span className="tabular-nums">{formatMoney(s.price, currency)}</span>
            </label>
          ))}
        </fieldset>
      )}
      {item.addons.length > 0 && (
        <fieldset className="mb-3 min-w-0">
          <legend className="font-semibold">Extras</legend>
          {item.addons.map((a) => (
            <label key={a.name} className={choiceClass}>
              <input type="checkbox" checked={addons.includes(a.name)} className="size-5 accent-brand-700"
                onChange={(e) => setAddons(e.target.checked ? [...addons, a.name] : addons.filter((x) => x !== a.name))} />
              <span className="min-w-0 flex-1">{a.name}</span><span className="tabular-nums">+{formatMoney(a.price, currency)}</span>
            </label>
          ))}
        </fieldset>
      )}
      <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
        <Stepper name={item.name} qty={quantity} onChange={(d) => setQuantity(Math.min(MAX_QTY, Math.max(1, quantity + d)))} />
        <Button className="flex-1" onClick={() => onAdd(line, quantity)}>Add · {formatMoney(line.price * quantity, currency)}</Button>
      </div>
    </Sheet>
  )
}

// randomUUID is missing on plain http addresses, such as a phone on the local network.
const newRequestId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`

export function CartSheet({ token, table, currency, cart, setCart, onChange, onSent, onStale, onClose }: {
  token: string
  table: string
  currency: string
  cart: CartLine[]
  setCart: Dispatch<SetStateAction<CartLine[]>>
  onChange: (line: CartLine, delta: number) => void
  onSent: () => void
  /** The server says the menu has changed. */
  onStale: () => void
  onClose: () => void
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // Sending the same cart again reuses the id, so a shaky network cannot order twice.
  const sent = useRef({ cart: '', id: '' })

  async function confirm() {
    const items = cart.map((l) => ({ item_id: l.itemId, quantity: l.qty, size: l.size, addons: l.addons, note: l.note }))
    const key = JSON.stringify(items)
    if (sent.current.cart !== key) sent.current = { cart: key, id: newRequestId() }
    setBusy(true)
    setError('')
    try {
      await api(`/public/tables/${encodeURIComponent(token)}/orders`, 'POST', { request_id: sent.current.id, items })
      onSent()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
      onStale()
    }
  }

  return (
    <Sheet title={`Your order · Table ${table}`} onClose={onClose}>
      {cart.length === 0 && <p className="text-muted">Your order is empty.</p>}
      <ul className="divide-y divide-line">
        {cart.map((l) => (
          <li key={l.id} className="py-3 first:pt-0">
            <div className="flex items-start justify-between gap-3">
              <span className="min-w-0 font-semibold break-words">
                {l.name}
                {(l.size || l.addons.length > 0) && <span className="block text-sm font-normal text-muted">{[l.size, ...l.addons].filter(Boolean).join(', ')}</span>}
              </span>
              <span className="font-semibold tabular-nums">{formatMoney(l.price * l.qty, currency)}</span>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <input aria-label={`Note for ${l.name}`} placeholder="Note, e.g. less spicy" maxLength={140} value={l.note}
                onChange={(e) => setCart((lines) => lines.map((x) => (x.id === l.id ? { ...x, note: e.target.value } : x)))}
                className="min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-white px-3" />
              <Stepper name={l.name} qty={l.qty} onChange={(delta) => onChange(l, delta)} />
            </div>
          </li>
        ))}
      </ul>
      <div className="border-t border-line pt-4">
        <p className="mb-3 flex justify-between text-lg font-bold"><span>Total</span><span className="tabular-nums">{formatMoney(subtotal(cart), currency)}</span></p>
        {error && <p role="alert" className={`mb-3 ${errorClass}`}>{error}</p>}
        <Button className="w-full" disabled={busy || cart.length === 0} onClick={confirm}>{busy ? 'Sending…' : 'Confirm order'}</Button>
      </div>
    </Sheet>
  )
}

export function FeedbackSheet({ token, onClose, onSent }: { token: string; onClose: () => void; onSent: () => void }) {
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api(`/public/tables/${encodeURIComponent(token)}/feedback`, 'POST', { rating, comment, name })
      onSent()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <Sheet title="How was it?" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div role="group" aria-label="Rating" className="flex justify-center gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" aria-label={`${n} star${n > 1 ? 's' : ''}`} aria-pressed={rating === n} onClick={() => setRating(n)} className="grid size-12 place-items-center">
              <Star className={`size-9 ${n <= rating ? 'fill-amber-400 text-amber-500' : 'text-stone-300'}`} />
            </button>
          ))}
        </div>
        <label className="block text-sm font-semibold">Comment (optional)<textarea rows={3} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} className={fieldClass} /></label>
        <label className="block text-sm font-semibold">Name (optional)<input maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className={fieldClass} /></label>
        {error && <p role="alert" className={errorClass}>{error}</p>}
        <Button type="submit" className="w-full" disabled={busy || rating === 0}>Send feedback</Button>
      </form>
    </Sheet>
  )
}
