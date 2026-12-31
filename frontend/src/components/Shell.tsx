import { Ellipsis, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { AccountActions } from './AccountActions'
import { Sheet } from './ui'

/** `badge` is a count of things waiting, such as unread messages. */
export type NavItem = { id: string; label: string; icon: LucideIcon; badge?: number }

function Count({ n, className = '' }: { n?: number; className?: string }) {
  if (!n) return null
  return <span className={`grid h-5 min-w-5 place-items-center rounded-full bg-red-700 px-1 text-[11px] font-bold text-white ${className}`}>{n > 99 ? '99+' : n}<span className="sr-only"> unread</span></span>
}

/** Panel layout: sidebar on desktop, bottom tabs on phones. */
export function Shell({ title, subtitle, nav, active, onSelect, children }: {
  title: string
  subtitle: string
  nav: NavItem[]
  active: string
  onSelect: (id: string) => void
  children: ReactNode
}) {
  const [more, setMore] = useState(false)
  const tabs = nav.length > 5 ? nav.slice(0, 4) : nav
  const rest = nav.slice(tabs.length)
  const tabClass = (on: boolean) => `relative flex min-h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold ${on ? 'text-brand-700' : 'text-muted'}`
  return (
    <div className="min-h-dvh md:flex">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col overflow-y-auto border-r border-line bg-white p-4 md:flex">
        <p className="px-3 font-display text-xl font-semibold">{title}</p>
        <p className="px-3 text-xs text-muted">{subtitle}</p>
        <nav aria-label="Sections" className="mt-6 space-y-1">
          {nav.map(({ id, label, icon: Icon, badge }) => (
            <button key={id} type="button" onClick={() => onSelect(id)} aria-current={active === id ? 'page' : undefined}
              className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold ${active === id ? 'bg-brand-100 text-brand-800' : 'text-muted hover:bg-black/5'}`}>
              <Icon className="size-5" />{label}<Count n={badge} className="ml-auto" />
            </button>
          ))}
        </nav>
        <div className="mt-auto border-t border-line pt-3 pl-3"><AccountActions /></div>
      </aside>

      <div className="min-w-0 flex-1 pb-24 md:pb-8">
        <header className="border-b border-line bg-white px-4 py-3 md:hidden">
          <p className="font-display text-lg font-semibold">{title}</p>
          <p className="text-xs text-muted">{subtitle}</p>
          <AccountActions />
        </header>
        <main className="mx-auto max-w-6xl p-4 md:p-8">{children}</main>
      </div>

      <nav aria-label="Sections" className="fixed inset-x-0 bottom-0 z-10 flex border-t border-line bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        {tabs.map(({ id, label, icon: Icon, badge }) => (
          <button key={id} type="button" onClick={() => onSelect(id)} aria-current={active === id ? 'page' : undefined} className={tabClass(active === id)}>
            <Icon className="size-5" />{label}<Count n={badge} className="absolute top-1 left-1/2 ml-1" />
          </button>
        ))}
        {rest.length > 0 && (
          <button type="button" onClick={() => setMore(true)} className={tabClass(rest.some((n) => n.id === active))}>
            <Ellipsis className="size-5" />More<Count n={rest.reduce((sum, n) => sum + (n.badge ?? 0), 0)} className="absolute top-1 left-1/2 ml-1" />
          </button>
        )}
      </nav>
      {more && (
        <Sheet title="More" onClose={() => setMore(false)}>
          {rest.map(({ id, label, icon: Icon, badge }) => (
            <button key={id} type="button" onClick={() => { onSelect(id); setMore(false) }} className="flex min-h-14 w-full items-center gap-3 rounded-xl px-3 font-semibold hover:bg-black/5">
              <Icon className="size-5" />{label}<Count n={badge} className="ml-auto" />
            </button>
          ))}
        </Sheet>
      )}
    </div>
  )
}
