import { Ticket, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { day, type Coupon } from '../lib/coupons'
import { formatMoney } from '../lib/money'
import { Button, fieldClass } from './ui'

/**
 * On the bill: shows the coupons this number has, and takes a code typed by hand.
 */
export function CouponPicker({ phone, subtotal, currency, applied, onApply }: {
  phone: string // '' until a full number is typed
  subtotal: number
  currency: string
  applied: Coupon | null
  onApply: (coupon: Coupon | null) => void
}) {
  const [mine, setMine] = useState<{ phone: string; list: Coupon[] }>()
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const money = (value: number) => formatMoney(value, currency)

  useEffect(() => {
    if (!phone) return
    let current = true
    const timer = setTimeout(() => {
      api<Coupon[]>('/coupons/check', 'POST', { phone })
        .then((list) => current && setMine({ phone, list }))
        .catch(() => {}) // a code can still be typed
    }, 500)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [phone])

  async function useCode() {
    if (!code.trim()) return
    setError('')
    try {
      const [found] = await api<Coupon[]>('/coupons/check', 'POST', { code })
      if (!found) return setError('There is no coupon with this code.')
      if (found.status === 'used') return setError(`This coupon was already used on bill #${found.used_bill}.`)
      if (found.status === 'expired') return setError(`This coupon expired on ${day(found.expires_on)}.`)
      onApply(found)
      setCode('')
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const short = (c: Coupon) => subtotal < c.use_min

  if (applied) {
    return (
      <div role="status" className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
        <span>
          <b>Coupon {applied.code}: {money(applied.amount)} off</b>
          {short(applied) && <span className="block font-semibold text-red-700">Needs a bill of {money(applied.use_min)} or more.</span>}
        </span>
        <Button variant="secondary" aria-label="Remove coupon" onClick={() => onApply(null)}><X className="size-4" /></Button>
      </div>
    )
  }

  const list = phone && mine?.phone === phone ? mine.list : []
  return (
    <div className="mt-4">
      {list.map((c) => (
        <div key={c.code} className="mb-2 flex items-center justify-between gap-3 rounded-xl border-2 border-dashed border-emerald-600 bg-emerald-50 p-3 text-sm text-emerald-900">
          <span className="flex min-w-0 items-center gap-2">
            <Ticket className="size-5 shrink-0" />
            <span>
              <b>Has a {money(c.amount)} coupon</b>
              <span className="block">{short(c) ? `Needs a bill of ${money(c.use_min)} or more` : `Valid till ${day(c.expires_on)}`}</span>
            </span>
          </span>
          <Button variant="success" disabled={short(c)} onClick={() => onApply(c)}>Apply</Button>
        </div>
      ))}
      <div className="flex items-end gap-2">
        <label className="min-w-0 flex-1 text-sm font-semibold">Coupon code
          <input value={code} maxLength={20} autoCapitalize="characters" onChange={(e) => setCode(e.target.value.toUpperCase())}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), useCode())} className={fieldClass} />
        </label>
        <Button variant="secondary" disabled={!code.trim()} onClick={useCode}>Use code</Button>
      </div>
      {error && <p role="alert" className="mt-1 text-sm text-red-700">{error}</p>}
    </div>
  )
}
