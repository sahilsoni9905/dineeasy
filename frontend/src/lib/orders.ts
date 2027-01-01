import { useCallback, useEffect, useRef, useState } from 'react'
import { alertNewOrder } from './alerts'
import { api } from './api'
import type { NewCoupon } from './coupons'
import { keepFresh } from './live'

export type OrderLine = {
  id: string
  menu_item_id: string | null
  name: string
  unit_price: number
  quantity: number
  options: string[]
  note: string
}

export type PublicBill = {
  number: number
  table_label: string
  lines: OrderLine[]
  subtotal: number
  discount: number
  discount_percent: number
  coupon_code?: string | null
  coupon_off?: number
  new_coupon?: NewCoupon | null
  charges: { name: string; percent: number; amount: number }[]
  total: number
  paid: boolean
  void: boolean
  currency: string
  restaurant_name: string
  logo_url: string | null
  address: string
  phone: string | null
  created_at: string
}

export type Bill = PublicBill & {
  id: string
  public_token: string
  revision: number
  customer_phone: string | null
  marketing_consent: boolean
}

export type Order = {
  id: string
  revision: number
  lines: OrderLine[]
  total: number
  unseen: boolean
  sends: number
  opened_at: string
  bill: Bill | null
}

export type TableOrder = { id: string; label: string; order: Order | null }
export type Board = { currency: string; tables: TableOrder[]; dishes: { name: string; price: number }[] }

export const itemCount = (lines: { quantity: number }[]) => lines.reduce((n, l) => n + l.quantity, 0)
export const summary = (lines: OrderLine[]) => lines.map((l) => `${l.quantity} × ${l.name}`).join(', ')

export const billLink = (token: string, site = window.location.origin) => `${site}/b/${token}`

/** Tables where a diner has ordered more since the last look at the board. */
export function newlyOrdered(before: Board, after: Board): TableOrder[] {
  const sends = new Map(before.tables.flatMap((t) => (t.order ? [[t.order.id, t.order.sends] as const] : [])))
  return after.tables.filter((t) => t.order && t.order.sends > (sends.get(t.order.id) ?? 0))
}

/**
 * The tables and their open orders, kept up to date while the panel is open.
 */
export function useBoard(enabled: boolean) {
  const [board, setBoard] = useState<Board>()
  const [error, setError] = useState('')
  const [live, setLive] = useState(false)
  const latest = useRef<Board | undefined>(undefined)
  const sequence = useRef(0)

  const show = useCallback((next: Board) => {
    latest.current = next
    setBoard(next)
  }, [])

  const load = useCallback(async () => {
    const mine = ++sequence.current
    try {
      const next = await api<Board>('/orders/board')
      if (mine !== sequence.current) return // a newer answer is on the way
      const fresh = latest.current ? newlyOrdered(latest.current, next) : []
      show(next)
      setError('')
      if (fresh.length) alertNewOrder(`New order from table ${fresh.map((t) => t.label).join(', ')}`)
    } catch (e) {
      if (mine === sequence.current) setError((e as Error).message)
    }
  }, [show])

  /** Show the result of our own change at once, then check with the server. */
  const apply = useCallback(
    (tableId: string, order: Order | null) => {
      sequence.current++
      if (latest.current) show({ ...latest.current, tables: latest.current.tables.map((t) => (t.id === tableId ? { ...t, order } : t)) })
      load()
    },
    [load, show],
  )

  useEffect(() => {
    if (enabled) return keepFresh('changed', load, setLive)
  }, [enabled, load])

  return { board, latest, error, live, load, apply }
}

export type BoardState = ReturnType<typeof useBoard>
