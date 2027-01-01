import { Plus, Trash2 } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { api } from '../lib/api'
import { billTotals, clampPercent } from '../lib/cart'
import type { Coupon } from '../lib/coupons'
import { formatMoney, fromMinor, toMinor } from '../lib/money'
import { itemCount, type Bill, type BoardState, type Order, type OrderLine, type TableOrder } from '../lib/orders'
import { BillActions } from './BillView'
import { CouponPicker } from './CouponPicker'
import { CustomerVisits } from './CustomerVisits'
import { Button, Sheet, Stepper, fieldClass } from './ui'

type Can = (permission: string) => boolean
const boxClass = 'rounded-lg border border-line bg-white px-2 py-2 tabular-nums'

/**
 * One table. Staff see what is on it; people with more permissions can change it,
 * make the bill and reset the table.
 */
export function TableSheet({ table, board, can, onClose }: { table: TableOrder; board: BoardState; can: Can; onClose: () => void }) {
  const [error, setError] = useState('')
  const queue = useRef(Promise.resolve())
  const order = table.order
  const bills = can('make_bills')
  const edits = bills || can('edit_orders')
  const currency = board.board!.currency

  /** The order as last known, including changes still on their way to the screen. */
  const current = () => board.latest.current?.tables.find((t) => t.id === table.id)?.order ?? null

  /**
   * Changes run one after another, so a bill is never made before a price has saved.
   * Buttons stay enabled meanwhile: disabling them would swallow a tap made straight after typing.
   */
  function run(action: () => Promise<void>) {
    queue.current = queue.current.then(async () => {
      setError('')
      try {
        await action()
      } catch (e) {
        setError((e as Error).message)
        await board.load()
      }
    })
  }

  const save = (request: Promise<Order | null>) => request.then((next) => board.apply(table.id, next))

  const changeQty = (line: OrderLine, delta: number) => run(async () => {
    const now = current()
    const found = now?.lines.find((l) => l.id === line.id)
    if (!now || !found) return
    const url = `/orders/${now.id}/lines/${line.id}`
    const quantity = Math.min(found.quantity + delta, 99)
    await save(quantity < 1 ? api(url, 'DELETE') : api(url, 'PATCH', { quantity }))
  })

  const setPrice = (line: OrderLine, unit_price: number) => run(async () => {
    const now = current()
    if (now) await save(api(`/orders/${now.id}/lines/${line.id}`, 'PATCH', { unit_price }))
  })

  const addItem = (name: string, unit_price: number) =>
    run(() => save(api(`/orders/tables/${table.id}/lines`, 'POST', { name, unit_price })))

  return (
    <Sheet title={`Table ${table.label}`} onClose={onClose} persistent={bills}>
      {!order && <p className="text-muted">This table is free.</p>}
      {order && (
        <ul className="divide-y divide-line">
          {order.lines.map((l) => (
            <li key={l.id} className="py-3 first:pt-0">
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0 break-words">
                  <span className="block font-semibold leading-snug">{l.name}</span>
                  {l.options.length > 0 && <span className="block text-sm text-muted">{l.options.join(', ')}</span>}
                  {l.note && <span className="mt-1 inline-block rounded-lg bg-amber-100 px-2 py-0.5 text-sm text-amber-900">Note: {l.note}</span>}
                </span>
                {bills && <span className="font-semibold tabular-nums">{formatMoney(l.unit_price * l.quantity, currency)}</span>}
                {!edits && <span className="shrink-0 whitespace-nowrap rounded-lg bg-brand-100 px-3 py-1 font-bold text-brand-800 tabular-nums">× {l.quantity}</span>}
              </div>
              {edits && (
                <div className="mt-2 flex items-center justify-between gap-3">
                  {bills ? (
                    <label className="flex items-center gap-2 text-sm text-muted">
                      Price
                      <input key={l.unit_price} type="number" inputMode="decimal" min={0} step="any" defaultValue={fromMinor(l.unit_price, currency)}
                        aria-label={`Price of ${l.name}`} className={`${boxClass} w-24 text-ink`}
                        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                        onBlur={(e) => {
                          const price = toMinor(e.target.value, currency)
                          if (e.target.value !== '' && price !== l.unit_price) setPrice(l, price)
                        }} />
                    </label>
                  ) : <span />}
                  <Stepper name={l.name} qty={l.quantity} onChange={(delta) => changeQty(l, delta)} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {order && !bills && <p className="border-t border-line pt-3 text-right font-bold">{itemCount(order.lines)} {itemCount(order.lines) === 1 ? 'item' : 'items'} in total</p>}

      {bills && <AddItem dishes={board.board!.dishes} currency={currency} onAdd={addItem} />}
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {bills && order && (
        <BillForm key={order.id} table={table} order={order} currency={currency} canDiscount={can('give_discounts')}
          board={board} current={current} run={run} onClose={onClose} />
      )}
    </Sheet>
  )
}

/** A dish from the menu, or anything else such as a water bottle. */
function AddItem({ dishes, currency, onAdd }: { dishes: { name: string; price: number }[]; currency: string; onAdd: (name: string, price: number) => void }) {
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  function choose(value: string) {
    setName(value)
    const dish = dishes.find((d) => d.name === value)
    if (dish) setPrice(fromMinor(dish.price, currency))
  }
  function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    onAdd(name.trim(), toMinor(price, currency))
    setName('')
    setPrice('')
  }
  return (
    <form onSubmit={submit} className="mt-1 flex gap-2 border-t border-line pt-3">
      <input required maxLength={80} list="menu-dishes" aria-label="Item to add" placeholder="Add an item" value={name} onChange={(e) => choose(e.target.value)} className={`${boxClass} min-w-0 flex-1`} />
      <datalist id="menu-dishes">{dishes.map((d, i) => <option key={i} value={d.name} />)}</datalist>
      <input required type="number" inputMode="decimal" min={0} step="any" aria-label="Item price" placeholder="Price" value={price} onChange={(e) => setPrice(e.target.value)} className={`${boxClass} w-24`} />
      <Button variant="secondary" type="submit">Add</Button>
    </form>
  )
}

type Charge = { id: string; name: string; percent: string }
const newId = () => Math.random().toString(36).slice(2)

function BillForm({ table, order, currency, canDiscount, board, current, run, onClose }: {
  table: TableOrder
  order: Order
  currency: string
  canDiscount: boolean
  board: BoardState
  current: () => Order | null
  run: (action: () => Promise<void>) => void
  onClose: () => void
}) {
  const saved = order.bill
  const [discount, setDiscount] = useState(saved?.discount_percent ? String(saved.discount_percent) : '')
  const [charges, setCharges] = useState<Charge[]>(() => saved?.charges.map((c) => ({ id: newId(), name: c.name, percent: String(c.percent) })) ?? [])
  const [phone, setPhone] = useState(saved?.customer_phone ?? '')
  const [consent, setConsent] = useState(saved?.marketing_consent ?? false)
  const [paid, setPaid] = useState(true)
  // A bill made earlier keeps its coupon; only the code and amount are needed here.
  const [coupon, setCoupon] = useState<Coupon | null>(() =>
    saved?.coupon_code ? ({ code: saved.coupon_code, amount: saved.coupon_off ?? 0, use_min: 0 } as Coupon) : null)
  const [seenSends, setSeenSends] = useState(order.sends)
  const [confirmCancel, setConfirmCancel] = useState(false)

  const percent = clampPercent(Number(discount))
  const applied = charges.map((c) => ({ id: c.id, name: c.name.trim(), percent: clampPercent(Number(c.percent)) })).filter((c) => c.percent > 0)
  const number = phone.replace(/[\s\-()]/g, '')
  const badPhone = number !== '' && !/^\+[1-9]\d{6,14}$/.test(number)
  const totals = billTotals(order.lines.map((l) => ({ id: l.id, name: l.name, price: l.unit_price, qty: l.quantity })), percent, applied, coupon?.amount)
  const couponShort = !!coupon && totals.subtotal < coupon.use_min

  const matches = (bill: Bill, revision: number) =>
    bill.revision === revision && bill.discount_percent === percent && (bill.customer_phone ?? '') === number &&
    bill.marketing_consent === (consent && number !== '') && (bill.coupon_code ?? '') === (coupon?.code ?? '') &&
    JSON.stringify(bill.charges.map((c) => [c.name, c.percent])) === JSON.stringify(applied.map((c) => [c.name, c.percent]))
  const ready = saved && matches(saved, order.revision) ? saved : null
  const newItems = order.sends > seenSends

  async function makeBill(): Promise<Bill> {
    const now = current()
    if (!now) throw new Error('This table has already been reset')
    if (badPhone) throw new Error('Start the WhatsApp number with + and the country code, or leave it empty.')
    if (now.bill && matches(now.bill, now.revision)) return now.bill
    const bill = await api<Bill>(`/orders/${now.id}/bill`, 'POST', {
      revision: now.revision,
      discount_percent: percent,
      charges: applied.map((c) => ({ name: c.name, percent: c.percent })),
      customer_phone: number || null,
      marketing_consent: consent && number !== '',
      ...(coupon && { coupon_code: coupon.code }),
    })
    board.apply(table.id, { ...now, bill })
    return bill
  }

  const complete = () => run(async () => {
    if (!current()) return // tapped twice
    const bill = await makeBill()
    await api(`/orders/${current()!.id}/complete`, 'POST', { revision: bill.revision, paid })
    board.apply(table.id, null)
    onClose()
  })

  const cancel = () => run(async () => {
    await api(`/orders/${order.id}/cancel`, 'POST')
    board.apply(table.id, null)
    onClose()
  })

  const setCharge = (id: string, change: Partial<Charge>) => setCharges((all) => all.map((c) => (c.id === id ? { ...c, ...change } : c)))
  const addCharge = (name: string) => setCharges((all) => [...all, { id: newId(), name, percent: '' }])
  const money = (value: number) => formatMoney(value, currency)

  return (
    <>
      {canDiscount && (
        <label className="mt-4 block text-sm font-semibold">Discount %
          <input type="number" inputMode="decimal" min={0} max={100} step="any" value={discount} onChange={(e) => setDiscount(e.target.value)} className={fieldClass} />
        </label>
      )}

      <fieldset className="mt-4 min-w-0">
        <legend className="text-sm font-semibold">Tax and other charges</legend>
        {charges.map((c) => (
          <div key={c.id} className="mt-2 flex items-center gap-2">
            <input aria-label="Charge name" value={c.name} maxLength={30} placeholder="Name" onChange={(e) => setCharge(c.id, { name: e.target.value })} className={`${boxClass} min-w-0 flex-1`} />
            <input type="number" inputMode="decimal" min={0} max={100} step="any" value={c.percent} aria-label={`${c.name || 'Charge'} percent`} onChange={(e) => setCharge(c.id, { percent: e.target.value })} className={`${boxClass} w-20`} />
            <span className="text-muted">%</span>
            <button type="button" aria-label={`Remove ${c.name || 'charge'}`} onClick={() => setCharges((all) => all.filter((x) => x.id !== c.id))} className="grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-black/5">
              <Trash2 className="size-4" />
            </button>
          </div>
        ))}
        <div className="mt-2 flex gap-2">
          <Button variant="secondary" onClick={() => addCharge('GST')}><Plus className="size-4" /> GST</Button>
          <Button variant="secondary" onClick={() => addCharge('')}><Plus className="size-4" /> Other charge</Button>
        </div>
      </fieldset>

      <label className="mt-4 block text-sm font-semibold">Customer WhatsApp number (optional)
        <input type="tel" inputMode="tel" placeholder="+919876543210" value={phone} onChange={(e) => setPhone(e.target.value)} className={fieldClass} />
      </label>
      {badPhone && <p className="mt-1 text-sm text-red-700">Start with + and the country code.</p>}
      {number !== '' && !badPhone && <CustomerVisits phone={number} discount={percent} onDiscount={canDiscount ? (n) => setDiscount(String(n)) : undefined} />}
      {number !== '' && !badPhone && (
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="size-5" />
          The customer agreed to receive offers
        </label>
      )}

      <CouponPicker phone={badPhone ? '' : number} subtotal={totals.subtotal} currency={currency} applied={coupon} onApply={setCoupon} />

      <dl className="mt-4 space-y-1 border-t border-line pt-3 tabular-nums">
        <div className="flex justify-between text-muted"><dt>Subtotal</dt><dd>{money(totals.subtotal)}</dd></div>
        {totals.discount > 0 && <div className="flex justify-between text-muted"><dt>Discount</dt><dd>−{money(totals.discount)}</dd></div>}
        {totals.couponOff > 0 && <div className="flex justify-between text-emerald-800"><dt>Coupon</dt><dd>−{money(totals.couponOff)}</dd></div>}
        {totals.charges.map((c) => (
          <div key={c.id} className="flex justify-between text-muted"><dt>{c.name || 'Charge'} ({c.percent}%)</dt><dd>{money(c.amount)}</dd></div>
        ))}
        <div className="flex justify-between text-xl font-bold"><dt>Total</dt><dd>{money(totals.total)}</dd></div>
      </dl>

      {newItems && (
        <div role="alert" className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-amber-100 p-3 text-sm text-amber-900">
          <b>The diner just added items. Please check the list.</b>
          <Button variant="secondary" onClick={() => setSeenSends(order.sends)}>OK</Button>
        </div>
      )}

      <div className="mt-4">
        {ready ? (
          <>
            <p className="mb-2 text-sm font-semibold text-emerald-800">Bill #{ready.number} is ready</p>
            {ready.new_coupon && <p className="mb-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">🎁 This customer gets a <b>{money(ready.new_coupon.amount)}</b> coupon. It goes in the WhatsApp message.</p>}
            <BillActions bill={ready} />
          </>
        ) : (
          <Button variant="secondary" className="w-full" disabled={badPhone || couponShort} onClick={() => run(async () => { await makeBill() })}>
            {saved ? 'Update bill' : 'Make bill'} to print or send
          </Button>
        )}
      </div>

      <label className="mt-4 flex items-center gap-2 text-sm font-semibold">
        <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} className="size-5" />
        Payment received
      </label>
      <Button variant="success" className="mt-2 w-full" disabled={badPhone || couponShort || newItems} onClick={complete}>Complete and reset</Button>

      {confirmCancel ? (
        <div className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">
          <p>Cancel this order? Nothing is billed and the table becomes free.</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setConfirmCancel(false)}>Keep it</Button>
            <Button className="bg-red-700 hover:bg-red-800" onClick={cancel}>Yes, cancel</Button>
          </div>
        </div>
      ) : (
        <Button variant="ghost" className="mt-2 w-full text-red-700" onClick={() => setConfirmCancel(true)}>Cancel order</Button>
      )}
    </>
  )
}
