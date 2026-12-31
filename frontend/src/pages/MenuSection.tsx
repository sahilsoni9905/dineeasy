import { ArrowDown, ArrowUp, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ItemForm, type ItemValues, type PhotoChange } from '../components/ItemForm'
import { Button, Card, Sheet, VegMark, fieldClass } from '../components/ui'
import { api } from '../lib/api'
import { moved, type Category, type Item, type Menu } from '../lib/menu'
import { formatMoney } from '../lib/money'

type Open =
  | { kind: 'item'; categoryId: string; item?: Item }
  | { kind: 'category'; category?: Category }
  | { kind: 'delete-item'; item: Item }
  | { kind: 'delete-category'; category: Category }

/** With `restaurantId`, Super Admin is editing that restaurant's menu. */
export default function MenuSection({ restaurantId }: { restaurantId?: string }) {
  const call = useCallback(
    <T,>(path: string, method?: string, body?: unknown) =>
      api<T>(path, method, body, restaurantId ? { 'X-Restaurant-Id': restaurantId } : undefined),
    [restaurantId],
  )
  const [menu, setMenu] = useState<Menu>()
  const [error, setError] = useState('')
  const [open, setOpen] = useState<Open | null>(null)
  const [query, setQuery] = useState('')

  const load = useCallback(async () => {
    try {
      setMenu(await call<Menu>('/menu'))
    } catch (e) {
      setError((e as Error).message)
    }
  }, [call])
  useEffect(() => {
    load()
  }, [load])

  /** Run a change, then show the menu as the server now has it. */
  async function run(action: () => Promise<unknown>) {
    setError('')
    try {
      await action()
    } catch (e) {
      setError((e as Error).message)
    }
    await load()
  }

  async function saveItem(values: ItemValues, photo: PhotoChange, existing?: Item) {
    const item = existing
      ? await call<Item>(`/menu/items/${existing.id}`, 'PATCH', values)
      : await call<Item>('/menu/items', 'POST', values)
    setOpen(null)
    setQuery('')
    // The dish is saved by now, so a photo problem is reported separately.
    await run(async () => {
      try {
        if (photo === 'remove') await call(`/menu/items/${item.id}/photo`, 'DELETE')
        else if (photo) {
          const body = new FormData()
          body.append('file', photo)
          await call(`/menu/items/${item.id}/photo`, 'POST', body)
        }
      } catch (e) {
        throw new Error(`The dish was saved, but not its photo. ${(e as Error).message}`)
      }
    })
  }

  if (!menu)
    return error
      ? <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-800">{error} <button type="button" className="min-h-10 font-semibold underline" onClick={load}>Try again</button></p>
      : <p role="status" className="text-muted">Loading…</p>

  const { categories, currency } = menu
  const text = query.trim().toLowerCase()
  const total = categories.reduce((n, c) => n + c.items.length, 0)
  const shown = text
    ? categories.map((c) => ({ ...c, items: c.items.filter((i) => i.name.toLowerCase().includes(text)) })).filter((c) => c.items.length)
    : categories

  return (
    <div className="max-w-3xl">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Menu</h1>
          <p className="text-sm text-muted">{total} {total === 1 ? 'dish' : 'dishes'}</p>
        </div>
        <Button onClick={() => setOpen({ kind: 'category' })}><Plus className="size-4" /> Category</Button>
      </div>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      {total > 0 && (
        <label className="relative mt-4 block">
          <span className="sr-only">Search dishes</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search dishes" className="min-h-11 w-full rounded-xl border border-line bg-white pr-3 pl-9" />
        </label>
      )}
      {categories.length === 0 && <p className="mt-6 text-muted">Start with a category, such as Starters or Drinks. Then add dishes to it.</p>}
      {text && shown.length === 0 && <p className="mt-6 text-muted">No dishes match your search.</p>}

      {shown.map((category) => {
        const index = categories.findIndex((c) => c.id === category.id)
        return (
          <Card key={category.id} className="mt-4">
            <div className="flex flex-wrap items-center gap-1 border-b border-line py-2 pr-2 pl-4">
              <h2 className="mr-auto min-w-0 text-lg font-bold break-words">{category.name}</h2>
              {!text && (
                <>
                  <Move name={category.name} index={index} count={categories.length} onMove={(step) => run(() => call('/menu/categories/order', 'PUT', { ids: moved(categories, index, step) }))} />
                  <IconButton label={`Rename ${category.name}`} onClick={() => setOpen({ kind: 'category', category })}><Pencil className="size-4" /></IconButton>
                  <IconButton label={`Delete ${category.name}`} onClick={() => setOpen({ kind: 'delete-category', category })}><Trash2 className="size-4" /></IconButton>
                </>
              )}
            </div>
            <ul className="divide-y divide-line">
              {category.items.map((item, i) => (
                <li key={item.id} className="p-3">
                  <div className="flex gap-3">
                    {item.photo_url
                      ? <img src={item.photo_url} alt="" className={`size-16 shrink-0 rounded-xl object-cover ${item.sold_out ? 'opacity-40' : ''}`} />
                      : <div aria-hidden className="grid size-16 shrink-0 place-items-center rounded-xl bg-brand-100 text-2xl">🍽️</div>}
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2"><VegMark veg={item.is_veg} /><span className="font-semibold break-words">{item.name}</span></p>
                      <p className="text-sm font-bold tabular-nums">{item.sizes.length ? 'From ' : ''}{formatMoney(item.price, currency)}</p>
                      {(item.sizes.length > 0 || item.addons.length > 0) && (
                        <p className="text-xs text-muted">
                          {[count(item.sizes.length, 'size'), count(item.addons.length, 'add-on')].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="mt-2 flex items-center gap-1">
                    <label className="mr-auto flex min-h-11 items-center gap-2 text-sm font-semibold">
                      <input type="checkbox" checked={item.sold_out} onChange={() => run(() => call(`/menu/items/${item.id}`, 'PATCH', { sold_out: !item.sold_out }))} className="size-5 accent-brand-700" />
                      Sold out
                    </label>
                    {!text && <Move name={item.name} index={i} count={category.items.length} onMove={(step) => run(() => call(`/menu/categories/${category.id}/order`, 'PUT', { ids: moved(category.items, i, step) }))} />}
                    <IconButton label={`Edit ${item.name}`} onClick={() => setOpen({ kind: 'item', categoryId: category.id, item })}><Pencil className="size-4" /></IconButton>
                    <IconButton label={`Delete ${item.name}`} onClick={() => setOpen({ kind: 'delete-item', item })}><Trash2 className="size-4" /></IconButton>
                  </div>
                </li>
              ))}
            </ul>
            {!text && (
              <div className="border-t border-line p-3">
                <Button variant="secondary" className="w-full" onClick={() => setOpen({ kind: 'item', categoryId: category.id })} aria-label={`Add dish to ${category.name}`}>
                  <Plus className="size-4" /> Add dish
                </Button>
              </div>
            )}
          </Card>
        )
      })}

      {open?.kind === 'item' && (
        <Sheet title={open.item ? 'Edit dish' : 'New dish'} onClose={() => setOpen(null)} persistent>
          <ItemForm item={open.item} categories={categories} categoryId={open.categoryId} currency={currency} onSubmit={(values, photo) => saveItem(values, photo, open.item)} />
        </Sheet>
      )}
      {open?.kind === 'category' && (
        <Sheet title={open.category ? 'Rename category' : 'New category'} onClose={() => setOpen(null)}>
          <CategoryForm
            name={open.category?.name ?? ''}
            onSave={(name) => {
              const category = open.category
              setOpen(null)
              run(() => call(category ? `/menu/categories/${category.id}` : '/menu/categories', category ? 'PATCH' : 'POST', { name }))
            }}
          />
        </Sheet>
      )}
      {open?.kind === 'delete-item' && (
        <Confirm title="Delete dish" message={`Delete "${open.item.name}"? To hide it for a while, mark it sold out instead.`} onClose={() => setOpen(null)}
          onConfirm={() => { const id = open.item.id; setOpen(null); run(() => call(`/menu/items/${id}`, 'DELETE')) }} />
      )}
      {open?.kind === 'delete-category' && (
        <Confirm title="Delete category"
          message={`Delete "${open.category.name}" and the ${open.category.items.length} ${open.category.items.length === 1 ? 'dish' : 'dishes'} in it? This cannot be undone.`}
          onClose={() => setOpen(null)}
          onConfirm={() => { const id = open.category.id; setOpen(null); run(() => call(`/menu/categories/${id}`, 'DELETE')) }} />
      )}
    </div>
  )
}

const count = (n: number, word: string) => (n ? `${n} ${word}${n > 1 ? 's' : ''}` : '')

function IconButton({ label, ...props }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return <button type="button" aria-label={label} title={label} {...props} className="grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-black/5 disabled:opacity-30" />
}

function Move({ name, index, count, onMove }: { name: string; index: number; count: number; onMove: (step: -1 | 1) => void }) {
  return (
    <>
      <IconButton label={`Move ${name} up`} disabled={index === 0} onClick={() => onMove(-1)}><ArrowUp className="size-4" /></IconButton>
      <IconButton label={`Move ${name} down`} disabled={index === count - 1} onClick={() => onMove(1)}><ArrowDown className="size-4" /></IconButton>
    </>
  )
}

function CategoryForm({ name, onSave }: { name: string; onSave: (name: string) => void }) {
  const [value, setValue] = useState(name)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (value.trim()) onSave(value.trim())
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block text-sm font-semibold">Category name<input required autoFocus maxLength={50} value={value} onChange={(e) => setValue(e.target.value)} className={fieldClass} /></label>
      <Button type="submit" className="w-full">Save</Button>
    </form>
  )
}

function Confirm({ title, message, onConfirm, onClose }: { title: string; message: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <Sheet title={title} onClose={onClose}>
      <p>{message}</p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={onClose}>Keep</Button>
        <Button className="bg-red-700 hover:bg-red-800" onClick={onConfirm}>Delete</Button>
      </div>
    </Sheet>
  )
}
