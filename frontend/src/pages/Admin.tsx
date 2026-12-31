import { Activity, BarChart3, Globe, Camera, CircleHelp, Megaphone, MessagesSquare, Plus, Search, Store } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { RestaurantForm } from '../components/RestaurantForm'
import { Shell } from '../components/Shell'
import { CredentialsSheet, type Issued } from '../components/CredentialsSheet'
import { ManageSheet } from '../components/ShopSheets'
import { Badge, Button, Card, Sheet } from '../components/ui'
import { daysLeft, endingSoon, type Credentials, type Shop } from '../lib/admin'
import { api } from '../lib/api'
import { useConversations } from '../lib/chat'
import AdminChats from './AdminChats'
import AdminHelp from './AdminHelp'
import AdminMenus, { useMenuRequests } from './AdminMenus'
import AdminNotices from './AdminNotices'
import UsageSection from './UsageSection'
import WebsiteSection from './WebsiteSection'

const nav = [
  { id: 'overview', label: 'Overview', icon: BarChart3 },
  { id: 'usage', label: 'Usage', icon: Activity },
  { id: 'website', label: 'Website', icon: Globe },
  { id: 'shops', label: 'Restaurants', icon: Store },
  { id: 'menus', label: 'Menus', icon: Camera },
  { id: 'chats', label: 'Chats', icon: MessagesSquare },
  { id: 'notices', label: 'Notices', icon: Megaphone },
  { id: 'help', label: 'Help videos', icon: CircleHelp },
]

export default function Admin() {
  const [section, setSection] = useState('overview')
  const [shops, setShops] = useState<Shop[]>()
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [managing, setManaging] = useState<Shop | null>(null)
  const [issued, setIssued] = useState<Issued | null>(null)

  const chats = useConversations()
  const menus = useMenuRequests()

  useEffect(() => {
    document.title = chats.unread ? `(${chats.unread}) New message` : 'Super Admin'
  }, [chats.unread])

  const load = useCallback(async () => {
    try {
      setShops(await api<Shop[]>('/admin/restaurants'))
      setError('')
    } catch (err) {
      setError((err as Error).message)
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const ownPage = section === 'usage' || section === 'chats' || section === 'notices' || section === 'menus' || section === 'help' || section === 'website' // these draw their own page
  const all = shops ?? []
  const attention = all.filter((s) => s.state !== 'active' || endingSoon(s))
  const text = query.trim().toLowerCase()
  const shown = section === 'overview' ? attention : all.filter((s) => `${s.name} ${s.owner_username} ${s.owner_name}`.toLowerCase().includes(text))
  const stats = [
    ['Restaurants', all.length],
    ['Active', all.filter((s) => s.state === 'active').length],
    ['Paused', all.filter((s) => s.state !== 'active').length],
    ['Ending in 7 days', all.filter(endingSoon).length],
  ]

  return (
    <Shell title="Super Admin" subtitle="All restaurants" nav={nav.map((n) => (n.id === 'chats' ? { ...n, badge: chats.unread } : n.id === 'menus' ? { ...n, badge: menus.waiting } : n))} active={section} onSelect={setSection}>
      {section === 'usage' && <UsageSection />}
      {section === 'website' && <WebsiteSection />}
      {section === 'chats' && <AdminChats chats={chats} />}
      {section === 'notices' && <AdminNotices shops={all} />}
      {section === 'menus' && <AdminMenus requests={menus} shops={all} />}
      {section === 'help' && <AdminHelp />}
      <div className={ownPage ? 'hidden' : 'flex items-center justify-between gap-3'}>
        <h1 className="text-2xl font-bold">{section === 'overview' ? 'Overview' : 'Restaurants'}</h1>
        <Button onClick={() => setAdding(true)}><Plus className="size-4" /> Add restaurant</Button>
      </div>
      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-800">{error} <button type="button" className="min-h-10 font-semibold underline" onClick={load}>Try again</button></p>}
      {!shops && !error && !ownPage && <p role="status" className="mt-6 text-muted">Loading…</p>}

      {shops && section === 'overview' && (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {stats.map(([label, value]) => (
              <Card key={label} className="p-4"><p className="text-sm text-muted">{label}</p><p className="mt-1 text-3xl font-bold tabular-nums">{value}</p></Card>
            ))}
          </div>
          <h2 className="mt-6 font-bold">Needs attention</h2>
          {attention.length === 0 && <p className="mt-2 text-muted">{all.length ? 'Everything is running.' : 'No restaurants yet. Add your first one.'}</p>}
        </>
      )}

      {shops && section === 'shops' && (
        <label className="relative mt-4 block">
          <span className="sr-only">Search restaurants</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name or username" className="min-h-11 w-full rounded-xl border border-line bg-white pr-3 pl-9" />
        </label>
      )}
      {shops && section === 'shops' && shown.length === 0 && <p className="mt-6 text-muted">{text ? 'Nothing matches your search.' : 'No restaurants yet. Add your first one.'}</p>}

      <div className={ownPage ? 'hidden' : 'mt-3 grid gap-3 lg:grid-cols-2'}>
        {shown.map((s) => (
          <Card key={s.id} className="p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-bold break-words">{s.name}</p>
                <p className="text-sm text-muted">{s.owner_username} · {s.currency}</p>
              </div>
              <Badge tone={s.state === 'active' ? 'green' : 'neutral'}>{s.state[0].toUpperCase() + s.state.slice(1)}</Badge>
            </div>
            <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
              <p className={`text-sm ${endingSoon(s) ? 'font-semibold text-brand-800' : 'text-muted'}`}>{planText(s)}</p>
              <Button variant="secondary" onClick={() => setManaging(s)} aria-label={`Manage ${s.name}`}>Manage</Button>
            </div>
          </Card>
        ))}
      </div>

      {adding && (
        <Sheet title="Add restaurant" onClose={() => setAdding(false)} persistent>
          <RestaurantForm
            submitLabel="Create restaurant"
            onSubmit={async (values) => {
              const made = await api<Credentials & { restaurant: Shop }>('/admin/restaurants', 'POST', values)
              setAdding(false)
              setIssued({ name: made.restaurant.name, phone: made.restaurant.phone, login: made })
              await load()
            }}
          />
        </Sheet>
      )}
      {managing && <ManageSheet key={managing.id} shop={managing} onClose={() => setManaging(null)} onChanged={load} onIssued={(i) => { setManaging(null); setIssued(i) }} />}
      {issued && <CredentialsSheet issued={issued} onClose={() => setIssued(null)} />}
    </Shell>
  )
}

function planText(shop: Shop) {
  if (!shop.plan_expires_on) return 'No plan end date'
  const days = daysLeft(shop.plan_expires_on)
  const date = new Date(`${shop.plan_expires_on}T00:00`).toLocaleDateString(undefined, { dateStyle: 'medium' })
  if (days < 0) return `Plan ended ${date}`
  return days <= 7 ? `Plan ends ${days === 0 ? 'today' : `in ${days} day${days > 1 ? 's' : ''}`}` : `Plan until ${date}`
}
