import { MessageSquare, Search } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { CartSheet, FeedbackSheet, OptionsSheet } from '../components/DinerSheets'
import { Button, Card, Sheet, Stepper, VegMark } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { cartLine, changeQty, MAX_QTY, subtotal, type CartLine } from '../lib/cart'
import type { Category, Item } from '../lib/menu'
import { formatMoney } from '../lib/money'

type TablePage = {
  restaurant_name: string
  logo_url: string | null
  cover_url: string | null
  is_open: boolean
  table_label: string
  currency: string
  categories: Category[]
}

/** What a diner sees after scanning the QR on their table. */
export default function Menu() {
  const { token } = useParams()
  const [page, setPage] = useState<TablePage>()
  const [problem, setProblem] = useState<{ text: string; retry: boolean }>()
  const [query, setQuery] = useState('')
  const [vegOnly, setVegOnly] = useState(false)
  const [chosen, setCategory] = useState('all')
  const [cart, setCart] = useState<CartLine[]>([])
  const [options, setOptions] = useState<Item | null>(null)
  const [sheet, setSheet] = useState<'cart' | 'sent' | 'feedback' | 'thanks' | null>(null)

  const load = useCallback(() => {
    setProblem(undefined)
    api<TablePage>(`/public/tables/${encodeURIComponent(token ?? '')}`)
      .then(setPage)
      .catch((e: ApiError) => setProblem({ text: e.message, retry: e.status !== 404 }))
  }, [token])
  useEffect(load, [load])

  if (problem)
    return (
      <main className="grid min-h-dvh place-items-center p-6 text-center">
        <div role="alert">
          <p className="text-4xl" aria-hidden>🍽️</p>
          <p className="mt-3 font-semibold">{problem.text}</p>
          {problem.retry && <Button className="mt-4" onClick={load}>Try again</Button>}
        </div>
      </main>
    )
  if (!page) return <p role="status" className="p-8 text-center text-muted">Loading the menu…</p>

  const category = page.categories.some((c) => c.id === chosen) ? chosen : 'all'
  const text = query.trim().toLowerCase()
  const shown = page.categories
    .filter((c) => category === 'all' || c.id === category)
    .map((c) => ({ ...c, items: c.items.filter((d) => (!vegOnly || d.is_veg) && d.name.toLowerCase().includes(text)) }))
    .filter((c) => c.items.length)
  const count = cart.reduce((n, l) => n + l.qty, 0)

  const change = (line: Omit<CartLine, 'qty'>, delta: number) =>
    setCart((lines) => changeQty(lines, line, delta).map((l) => ({ ...l, qty: Math.min(l.qty, MAX_QTY) })))

  return (
    <div className="mx-auto max-w-5xl pb-32">
      <header className="relative overflow-hidden bg-gradient-to-br from-brand-800 via-brand-700 to-brand-600 px-5 py-8 text-white sm:m-4 sm:rounded-3xl sm:px-10 sm:py-12">
        {page.cover_url && (
          <>
            <img src={page.cover_url} alt="" className="absolute inset-0 size-full object-cover" />
            <div className="absolute inset-0 bg-black/55" />
          </>
        )}
        <div className="relative">
          <p className="mb-3 flex flex-wrap gap-2 text-sm font-semibold">
            <span className="rounded-full bg-white/20 px-3 py-1">Table {page.table_label}</span>
            <span className={`rounded-full px-3 py-1 ${page.is_open ? 'bg-emerald-700' : 'bg-black/60'}`}>{page.is_open ? 'Open' : 'Closed now'}</span>
          </p>
          <div className="flex items-center gap-3">
            {page.logo_url && <img src={page.logo_url} alt="" className="size-14 shrink-0 rounded-2xl bg-white object-cover" />}
            <h1 className="min-w-0 font-display text-3xl font-semibold break-words sm:text-5xl">{page.restaurant_name}</h1>
          </div>
          <p className="mt-3 text-white/90">{page.is_open ? 'Add dishes, then confirm your order.' : 'We are not taking orders right now.'}</p>
        </div>
      </header>

      <div className="sticky top-0 z-10 space-y-3 bg-canvas/95 px-4 py-3 backdrop-blur">
        <div className="flex gap-2">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search dishes</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search dishes" className="min-h-11 w-full rounded-xl border border-line bg-white pr-3 pl-9" />
          </label>
          <Button variant={vegOnly ? 'success' : 'secondary'} aria-pressed={vegOnly} onClick={() => setVegOnly(!vegOnly)}>Veg only</Button>
        </div>
        <nav aria-label="Categories" className="flex gap-2 overflow-x-auto pb-1">
          {[{ id: 'all', name: 'All' }, ...page.categories].map((c) => (
            <button key={c.id} type="button" onClick={() => setCategory(c.id)} aria-pressed={category === c.id}
              className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold ${category === c.id ? 'bg-ink text-white' : 'border border-line bg-white'}`}>
              {c.name}
            </button>
          ))}
        </nav>
      </div>

      <main className="px-4">
        {shown.map((c) => (
          <section key={c.id} className="mt-3">
            <h2 className="mb-2 text-lg font-bold">{c.name}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {c.items.map((d) => (
                <Card key={d.id} className={`flex gap-3 p-3 ${d.sold_out ? 'opacity-60' : ''}`}>
                  {d.photo_url
                    ? <img src={d.photo_url} alt="" loading="lazy" className="size-24 shrink-0 rounded-xl object-cover" />
                    : <div aria-hidden className="grid size-24 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand-100 to-brand-200 text-4xl">🍽️</div>}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-2"><span className="mt-1"><VegMark veg={d.is_veg} /></span><h3 className="font-bold break-words">{d.name}</h3></div>
                    {d.description && <p className="text-sm break-words text-muted">{d.description}</p>}
                    {d.sizes.length > 0
                      ? <p className="mt-1 text-sm font-bold tabular-nums">{d.sizes.map((s) => `${s.name} ${formatMoney(s.price, page.currency)}`).join(' · ')}</p>
                      : <p className="mt-1 font-bold tabular-nums">{formatMoney(d.price, page.currency)}</p>}
                    {d.addons.length > 0 && <p className="text-xs text-muted">Extras: {d.addons.map((a) => `${a.name} +${formatMoney(a.price, page.currency)}`).join(', ')}</p>}
                    {d.sold_out && <p className="text-sm font-semibold text-red-700">Sold out</p>}
                    {!d.sold_out && page.is_open && (
                      <div className="mt-2 flex justify-end">
                        {d.sizes.length || d.addons.length ? (
                          <Button variant="secondary" className="min-w-24 text-brand-700" onClick={() => setOptions(d)} aria-label={`Choose ${d.name}`}>
                            Add{cart.some((l) => l.itemId === d.id) && ` · ${cart.filter((l) => l.itemId === d.id).reduce((n, l) => n + l.qty, 0)}`}
                          </Button>
                        ) : (
                          <Stepper name={d.name} qty={cart.find((l) => l.itemId === d.id)?.qty ?? 0} onChange={(delta) => change(cartLine(d), delta)} />
                        )}
                      </div>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          </section>
        ))}
        {shown.length === 0 && <p className="py-12 text-center text-muted">{page.categories.length ? 'No dishes match your search.' : 'The menu is not ready yet.'}</p>}
      </main>

      <div className="px-4 pt-8 text-center">
        <Button variant="secondary" onClick={() => setSheet('feedback')}><MessageSquare className="size-4" /> Give feedback</Button>
      </div>

      {count > 0 && page.is_open && (
        <div className="fixed inset-x-0 bottom-0 z-20 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button className="mx-auto flex w-full max-w-md justify-between py-3 shadow-lg" onClick={() => setSheet('cart')}>
            <span>{count} {count === 1 ? 'item' : 'items'} · {formatMoney(subtotal(cart), page.currency)}</span>
            <span>View order →</span>
          </Button>
        </div>
      )}

      {options && (
        <OptionsSheet item={options} currency={page.currency} onClose={() => setOptions(null)}
          onAdd={(line, quantity) => { change(line, quantity); setOptions(null) }} />
      )}
      {sheet === 'cart' && (
        <CartSheet token={token!} table={page.table_label} currency={page.currency} cart={cart} setCart={setCart} onChange={change}
          onClose={() => setSheet(null)}
          onSent={() => { setCart([]); setSheet('sent') }}
          onStale={load} />
      )}
      {sheet === 'sent' && (
        <Sheet title="Order sent" onClose={() => setSheet(null)}>
          <p className="py-4 text-center text-5xl" aria-hidden>✅</p>
          <p className="text-center">Our team has your order for table {page.table_label}.</p>
          <Button className="mt-5 w-full" onClick={() => setSheet(null)}>Order more</Button>
        </Sheet>
      )}
      {sheet === 'feedback' && <FeedbackSheet token={token!} onClose={() => setSheet(null)} onSent={() => setSheet('thanks')} />}
      {sheet === 'thanks' && (
        <Sheet title="Thank you" onClose={() => setSheet(null)}>
          <p className="text-center">Your feedback helps us do better.</p>
          <Button className="mt-5 w-full" onClick={() => setSheet(null)}>Close</Button>
        </Sheet>
      )}
    </div>
  )
}
