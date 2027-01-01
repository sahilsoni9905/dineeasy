import { Bell, CircleHelp, Headset, LayoutGrid, Star, TicketPercent, TrendingUp, Wallet, Store, UserCog, UsersRound, UtensilsCrossed } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Announcements } from '../components/Announcements'
import { ChatThread } from '../components/ChatThread'
import { FeedbackList } from '../components/FeedbackList'
import { PlanWarning } from '../components/PlanWarning'
import { MenuPhotos } from '../components/MenuPhotos'
import { TableSetup } from '../components/TableSetup'
import { TableSheet } from '../components/TableSheet'
import { Shell } from '../components/Shell'
import { Button } from '../components/ui'
import { api } from '../lib/api'
import { useUnread } from '../lib/chat'
import { useAuth } from '../lib/auth'
import { subscribe } from '../lib/live'
import { summary, useBoard, type BoardState } from '../lib/orders'
import BillsSection from './BillsSection'
import CouponsSection from './CouponsSection'
import CustomersSection from './CustomersSection'
import HelpSection from './HelpSection'
import MenuSection from './MenuSection'
import ProfileSection from './ProfileSection'
import ReportsSection from './ReportsSection'
import SalarySection from './SalarySection'
import StaffSection from './StaffSection'
import TablesBoard from './TablesBoard'

const nav = [
  { id: 'tables', label: 'Tables', icon: LayoutGrid, permission: 'view_orders' },
  { id: 'menu', label: 'Menu', icon: UtensilsCrossed, permission: 'edit_menu' },
  { id: 'staff', label: 'Staff', icon: UserCog, permission: null }, // owner only
  { id: 'customers', label: 'Customers', icon: UsersRound, permission: 'view_customers' },
  { id: 'coupons', label: 'Coupons', icon: TicketPercent, permission: null }, // owner only
  { id: 'salary', label: 'Salary', icon: Wallet, permission: 'view_salary' },
  { id: 'reports', label: 'Reports', icon: TrendingUp, permission: 'view_reports' },
  { id: 'feedback', label: 'Feedback', icon: Star, permission: 'view_feedback' },
  { id: 'support', label: 'Support', icon: Headset, permission: null }, // owner only
  { id: 'help', label: 'Help', icon: CircleHelp, permission: null, everyone: true },
  { id: 'profile', label: 'Profile', icon: Store, permission: null }, // owner only
]

export default function Panel() {
  const { user, reload } = useAuth()
  const can = (permission: string) => user?.role === 'owner' || !!user?.permissions.includes(permission)
  // The owner sees every section; staff only the ones they were given.
  const allowed = nav.filter((n) => user?.role === 'owner' || n.everyone || (n.permission && user?.permissions.includes(n.permission)))
  const [chosen, setSection] = useState('tables')
  const section = allowed.some((n) => n.id === chosen) ? chosen : allowed[0]?.id
  const name = user?.restaurant_name ?? 'Your restaurant'

  // Orders are watched from every section, so an alert is never missed.
  const board = useBoard(can('view_orders'))
  const [openId, setOpenId] = useState<string | null>(null)
  const open = board.board?.tables.find((t) => t.id === openId)
  const fresh = board.board?.tables.filter((t) => t.order?.unseen) ?? []

  const unread = useUnread(user?.role === 'owner')
  // Reload the menu when Super Admin has typed it in.
  const [menuVersion, setMenuVersion] = useState(0)
  useEffect(() => subscribe((message) => message === 'menu' && setMenuVersion((v) => v + 1)), [])
  const items = allowed.map((n) => (n.id === 'support' ? { ...n, badge: unread.count } : n))

  // Opening a table marks its new order as seen.
  const unseenId = open?.order?.unseen ? open.order.id : null
  useEffect(() => {
    if (unseenId) api(`/orders/${unseenId}/seen`, 'POST').then(board.load).catch(() => {})
  }, [unseenId, board.load])

  // The browser tab shows there is something waiting.
  useEffect(() => {
    document.title = fresh.length ? `(${fresh.length}) New order` : unread.count ? `(${unread.count}) New message` : name
  }, [fresh.length, unread.count, name])

  return (
    <Shell title={name} subtitle="Restaurant panel" nav={items} active={section ?? ''} onSelect={setSection}>
      {fresh.map((t) => (
        <button key={t.id} type="button" onClick={() => setOpenId(t.id)} className="mb-4 flex w-full items-center gap-3 rounded-2xl bg-ink p-4 text-left text-white">
          <Bell className="size-5 shrink-0 text-amber-300" />
          <span className="min-w-0 flex-1"><b>New order from table {t.label}</b><span className="block truncate text-sm text-white/80">{summary(t.order!.lines)}</span></span>
        </button>
      ))}

      {user?.role === 'owner' && <PlanWarning onContact={() => setSection('support')} />}
      <Announcements busy={!!open} />

      {!section && <p className="text-muted">You do not have access to any section yet. Ask the owner.</p>}
      {section === 'tables' && <TablesSection board={board} name={name} can={can} onOpen={setOpenId} />}
      {section === 'menu' && (
        <>
          <MenuPhotos />
          <MenuSection key={menuVersion} />
        </>
      )}
      {section === 'help' && <HelpSection />}
      {section === 'staff' && <StaffSection restaurantName={name} />}
      {section === 'reports' && <ReportsSection />}
      {section === 'salary' && <SalarySection restaurantName={name} />}
      {section === 'customers' && <CustomersSection restaurantName={name} isOwner={user?.role === 'owner'} />}
      {section === 'coupons' && <CouponsSection restaurantName={name} />}
      {section === 'feedback' && (
        <div className="max-w-3xl">
          <h1 className="text-2xl font-bold">Feedback</h1>
          <FeedbackList path="/feedback" />
        </div>
      )}
      {section === 'support' && (
        <div className="max-w-3xl">
          <h1 className="mb-3 text-2xl font-bold">Support</h1>
          <ChatThread base="/chat" fromAdmin={false} title="Support chat" />
        </div>
      )}
      {section === 'profile' && <ProfileSection onSaved={reload} />}

      {/* Without billing rights there is nothing to do on a free table. */}
      {open && (open.order || can('make_bills')) && <TableSheet key={open.id} table={open} board={board} can={can} onClose={() => setOpenId(null)} />}
    </Shell>
  )
}

function TablesSection({ board, name, can, onOpen }: { board: BoardState; name: string; can: (p: string) => boolean; onOpen: (id: string) => void }) {
  const [view, setView] = useState('orders')
  const views = [
    ['orders', 'Orders', true],
    ['bills', 'Bills', can('make_bills')],
    ['setup', 'Tables and QR', can('manage_tables')],
  ] as const
  const shown = views.filter((v) => v[2])
  return (
    <>
      {shown.length > 1 && (
        <div role="group" aria-label="Tables view" className="mb-4 flex gap-2 sm:max-w-md">
          {shown.map(([id, label]) => (
            <Button key={id} variant={view === id ? 'primary' : 'secondary'} aria-pressed={view === id} className="flex-1" onClick={() => setView(id)}>{label}</Button>
          ))}
        </div>
      )}
      {view === 'orders' && <TablesBoard board={board} showMoney={can('make_bills')} onOpen={onOpen} />}
      {view === 'bills' && <BillsSection />}
      {view === 'setup' && <TableSetup restaurantName={name} />}
    </>
  )
}
