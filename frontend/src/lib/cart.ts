export type Line = { id: string; name: string; price: number; qty: number }

/** Add `delta` of an item; lines that reach zero are removed. */
export function changeQty<T extends Line>(lines: T[], item: Omit<T, 'qty'>, delta: number): T[] {
  const found = lines.find((l) => l.id === item.id)
  if (!found) return delta > 0 ? [...lines, { ...item, qty: delta } as T] : lines
  return lines
    .map((l) => (l.id === item.id ? { ...l, qty: l.qty + delta } : l))
    .filter((l) => l.qty > 0)
}

export const subtotal = (lines: Line[]) => lines.reduce((sum, l) => sum + l.price * l.qty, 0)

export const discountAmount = (amount: number, percent: number) =>
  Math.round((amount * Math.min(Math.max(percent, 0), 100)) / 100)

/** An extra percentage on the bill, such as GST or a service charge. */
export type Charge = { id: string; name: string; percent: number }

export const clampPercent = (value: number) => Math.min(Math.max(value || 0, 0), 100)

/** Discount comes off first; each charge is then worked out on the discounted amount. */
export function billTotals(lines: Line[], discountPercent: number, charges: Charge[], coupon = 0) {
  const sub = subtotal(lines)
  const discount = discountAmount(sub, discountPercent)
  const couponOff = Math.min(coupon, sub - discount)
  const rest = sub - discount - couponOff
  const applied = charges.map((c) => ({ ...c, amount: Math.round((rest * clampPercent(c.percent)) / 100) }))
  const total = rest + applied.reduce((sum, c) => sum + c.amount, 0)
  return { subtotal: sub, discount, couponOff, charges: applied, total }
}

/** A line in the diner's cart. The same dish with another size or extra is a separate line. */
export type CartLine = Line & { itemId: string; size: string | null; addons: string[]; note: string }

export function cartLine(item: { id: string; name: string; price: number; sizes: { name: string; price: number }[]; addons: { name: string; price: number }[] }, size: string | null = null, addons: string[] = []): Omit<CartLine, 'qty'> {
  const base = item.sizes.find((s) => s.name === size)?.price ?? item.price
  const extras = item.addons.filter((a) => addons.includes(a.name))
  return {
    id: [item.id, size ?? '', ...extras.map((a) => a.name)].join('|'),
    itemId: item.id,
    name: item.name,
    price: base + extras.reduce((sum, a) => sum + a.price, 0),
    size,
    addons: extras.map((a) => a.name),
    note: '',
  }
}

/** The server accepts at most 20 of one line. */
export const MAX_QTY = 20
