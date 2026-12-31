import { ImagePlus, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Category, Item, Option } from '../lib/menu'
import { fromMinor, toMinor } from '../lib/money'
import { Button, fieldClass } from './ui'

export type ItemValues = Omit<Item, 'id' | 'photo_url' | 'sold_out'>
export type PhotoChange = File | 'remove' | null

type Row = { key: number; name: string; price: string }

/** Used to add a dish and to edit one. */
export function ItemForm({ item, categories, categoryId, currency, onSubmit }: {
  item?: Item
  categories: Category[]
  categoryId: string
  currency: string
  onSubmit: (values: ItemValues, photo: PhotoChange) => Promise<void>
}) {
  const nextKey = useRef(0)
  const toRows = (options: Option[] = []): Row[] => options.map((o) => ({ key: nextKey.current++, name: o.name, price: fromMinor(o.price, currency) }))

  const [name, setName] = useState(item?.name ?? '')
  const [category, setCategory] = useState(item?.category_id ?? categoryId)
  const [description, setDescription] = useState(item?.description ?? '')
  const [isVeg, setIsVeg] = useState(item?.is_veg ?? true)
  const [price, setPrice] = useState(item && !item.sizes.length ? fromMinor(item.price, currency) : '')
  const [sizes, setSizes] = useState(() => toRows(item?.sizes))
  const [addons, setAddons] = useState(() => toRows(item?.addons))
  const [photo, setPhoto] = useState<PhotoChange>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!(photo instanceof File)) return setPreview(null)
    const url = URL.createObjectURL(photo)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [photo])
  const shown = preview ?? (photo === 'remove' ? null : item?.photo_url)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const options = (rows: Row[]) => rows.map((r) => ({ name: r.name.trim(), price: toMinor(r.price, currency) }))
    try {
      await onSubmit(
        { name, category_id: category, description, is_veg: isVeg, price: toMinor(price, currency), sizes: options(sizes), addons: options(addons) },
        photo,
      )
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  const label = 'block text-sm font-semibold'
  return (
    <form onSubmit={submit} className="space-y-3">
      <label className={label}>Dish name<input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className={fieldClass} /></label>
      <label className={label}>Category
        <select value={category} onChange={(e) => setCategory(e.target.value)} className={fieldClass}>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>

      <div role="group" aria-label="Food type" className="grid grid-cols-2 gap-2">
        <Button variant={isVeg ? 'success' : 'secondary'} aria-pressed={isVeg} onClick={() => setIsVeg(true)}>Veg</Button>
        <Button variant={isVeg ? 'secondary' : 'primary'} aria-pressed={!isVeg} onClick={() => setIsVeg(false)}>Non-veg</Button>
      </div>

      {sizes.length === 0 && (
        <label className={label}>Price ({currency})
          <input required type="number" inputMode="decimal" min={0} step="any" value={price} onChange={(e) => setPrice(e.target.value)} className={fieldClass} />
        </label>
      )}
      <Options title="Sizes" hint="Such as Half and Full, each with its own price" add="Add size" word="Size" rows={sizes} setRows={setSizes} newKey={() => nextKey.current++} max={6} />
      <Options title="Add-ons" hint="Extras the diner can add, such as cheese" add="Add add-on" word="Add-on" rows={addons} setRows={setAddons} newKey={() => nextKey.current++} max={12} />

      <label className={label}>Description (optional)<textarea rows={2} maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} className={fieldClass} /></label>

      <div>
        <p className="text-sm font-semibold">Photo (optional)</p>
        <div className="mt-1 flex items-center gap-3">
          {shown && <img src={shown} alt="Dish" className="size-20 rounded-xl object-cover" />}
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-line bg-white px-4 text-sm font-semibold focus-within:outline-2 focus-within:outline-brand-600">
            <ImagePlus className="size-4" /> {shown ? 'Change' : 'Add photo'}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { setPhoto(e.target.files?.[0] ?? null); e.target.value = '' }} />
          </label>
          {shown && (
            <button type="button" aria-label="Remove photo" onClick={() => setPhoto(item?.photo_url ? 'remove' : null)} className="grid size-11 place-items-center rounded-xl border border-line text-muted">
              <Trash2 className="size-4" />
            </button>
          )}
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <Button type="submit" className="w-full" disabled={busy}>{busy ? 'Saving…' : item ? 'Save dish' : 'Add dish'}</Button>
    </form>
  )
}

function Options({ title, hint, add, word, rows, setRows, newKey, max }: {
  title: string
  hint: string
  add: string
  word: string
  rows: Row[]
  setRows: (rows: Row[]) => void
  newKey: () => number
  max: number
}) {
  const change = (key: number, next: Partial<Row>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...next } : r)))
  const box = 'min-h-11 min-w-0 rounded-lg border border-line bg-white px-2'
  return (
    <fieldset className="min-w-0">
      <legend className="text-sm font-semibold">{title}</legend>
      <p className="text-xs text-muted">{hint}</p>
      {rows.map((r, i) => (
        <div key={r.key} className="mt-2 flex gap-2">
          <input required maxLength={40} aria-label={`${word} ${i + 1} name`} placeholder="Name" value={r.name} onChange={(e) => change(r.key, { name: e.target.value })} className={`${box} flex-1`} />
          <input required type="number" inputMode="decimal" min={0} step="any" aria-label={`${word} ${i + 1} price`} placeholder="Price" value={r.price} onChange={(e) => change(r.key, { price: e.target.value })} className={`${box} w-24`} />
          <button type="button" aria-label={`Remove ${word.toLowerCase()} ${i + 1}`} onClick={() => setRows(rows.filter((x) => x.key !== r.key))} className="grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-black/5">
            <Trash2 className="size-4" />
          </button>
        </div>
      ))}
      {rows.length < max && (
        <Button variant="secondary" className="mt-2" onClick={() => setRows([...rows, { key: newKey(), name: '', price: '' }])}><Plus className="size-4" /> {add}</Button>
      )}
    </fieldset>
  )
}
