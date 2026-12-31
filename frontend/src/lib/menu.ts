export type Option = { name: string; price: number }

export type Item = {
  id: string
  category_id: string
  name: string
  description: string
  price: number
  photo_url: string | null
  is_veg: boolean
  sizes: Option[]
  addons: Option[]
  sold_out: boolean
}

export type Category = { id: string; name: string; items: Item[] }
export type Menu = { currency: string; categories: Category[] }

/** The ids with the one at `index` moved one place up (-1) or down (+1). */
export function moved(list: { id: string }[], index: number, step: -1 | 1): string[] {
  const ids = list.map((x) => x.id)
  const to = index + step
  if (to < 0 || to >= ids.length) return ids
  ;[ids[index], ids[to]] = [ids[to], ids[index]]
  return ids
}
