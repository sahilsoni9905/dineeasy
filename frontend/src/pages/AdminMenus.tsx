import { ArrowLeft } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Badge, Button, Card, fieldClass } from '../components/ui'
import type { Shop } from '../lib/admin'
import { api } from '../lib/api'
import type { AdminMenuRequest } from '../lib/help'
import { keepFresh } from '../lib/live'
import MenuSection from './MenuSection'

export function useMenuRequests() {
  const [list, setList] = useState<AdminMenuRequest[]>()
  const [error, setError] = useState('')
  const load = useCallback(() => {
    api<AdminMenuRequest[]>('/admin/menu-requests')
      .then((r) => {
        setList(r)
        setError('')
      })
      .catch((e: Error) => setError(e.message))
  }, [])
  useEffect(() => keepFresh('menu', load), [load])
  const done = async (id: string) => setList(await api<AdminMenuRequest[]>(`/admin/menu-requests/${id}/done`, 'POST'))
  return { list, error, done, waiting: list?.filter((r) => r.status === 'sent').length ?? 0 }
}

type Open = { restaurantId: string; name: string; requestId?: string }

export default function AdminMenus({ requests, shops }: { requests: ReturnType<typeof useMenuRequests>; shops: Shop[] }) {
  const [open, setOpen] = useState<Open | null>(null)
  const [error, setError] = useState('')
  const request = requests.list?.find((r) => r.id === open?.requestId)

  if (open)
    return (
      <div>
        <Button variant="ghost" onClick={() => setOpen(null)}><ArrowLeft className="size-4" /> All menu requests</Button>
        <h1 className="mt-1 text-2xl font-bold break-words">{open.name}</h1>
        <div className={request ? 'mt-3 grid items-start gap-4 xl:grid-cols-2' : 'mt-3'}>
          {request && (
            <section aria-label="Menu photos" className="space-y-3 xl:sticky xl:top-4 xl:max-h-[calc(100dvh-2rem)] xl:overflow-y-auto">
              {request.note && <p className="rounded-xl bg-brand-50 p-3 text-sm break-words whitespace-pre-wrap"><b>Their note:</b> {request.note}</p>}
              {/* On a phone the photos are a strip to swipe, so the menu stays close below. */}
              <div className="flex gap-2 overflow-x-auto xl:block xl:space-y-3">
                {request.photos.map((url, i) => (
                  <a key={url} href={url} target="_blank" rel="noreferrer" className="block w-3/4 shrink-0 sm:w-80 xl:w-full">
                    <img src={url} alt={`Menu page ${i + 1}`} className="w-full rounded-xl border border-line" />
                  </a>
                ))}
              </div>
              {request.status === 'sent' && (
                <Button variant="success" className="w-full" onClick={() => requests.done(request.id).then(() => setOpen(null)).catch((e: Error) => setError(e.message))}>
                  Menu added, tell the restaurant
                </Button>
              )}
              {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
            </section>
          )}
          <MenuSection key={open.restaurantId} restaurantId={open.restaurantId} />
        </div>
      </div>
    )

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-bold">Menus</h1>
      <p className="mt-1 text-sm text-muted">Menu photos sent by restaurants. Open one to type in the dishes.</p>
      {requests.error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-red-800">{requests.error}</p>}
      <label className="mt-4 block text-sm font-semibold">Edit any restaurant’s menu
        <select value="" onChange={(e) => { const shop = shops.find((s) => s.id === e.target.value); if (shop) setOpen({ restaurantId: shop.id, name: shop.name }) }} className={`${fieldClass} min-h-11`}>
          <option value="">Choose a restaurant</option>
          {shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      {requests.list?.length === 0 && <p className="mt-4 text-muted">No photos have been sent yet.</p>}
      <div className="mt-4 space-y-3">
        {requests.list?.map((r) => (
          <Card key={r.id} className="p-4">
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 font-bold break-words">{r.restaurant_name}</p>
              <Badge tone={r.status === 'sent' ? 'brand' : 'green'}>{r.status === 'sent' ? 'Waiting' : 'Done'}</Badge>
            </div>
            <p className="text-sm text-muted">
              {r.photos.length} {r.photos.length === 1 ? 'photo' : 'photos'}
              {r.sent_at && ` · ${new Date(r.sent_at).toLocaleDateString(undefined, { dateStyle: 'medium' })}`}
            </p>
            <Button variant="secondary" className="mt-3 w-full" aria-label={`Open menu request from ${r.restaurant_name}`} onClick={() => setOpen({ restaurantId: r.restaurant_id, name: r.restaurant_name, requestId: r.id })}>
              Open
            </Button>
          </Card>
        ))}
      </div>
    </div>
  )
}
