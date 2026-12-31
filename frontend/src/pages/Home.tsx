import { ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Badge, Card } from '../components/ui'

const screens = [
  ['/panel', 'Restaurant panel', 'Sign in as owner or staff'],
  ['/admin', 'Super Admin', 'Sign in as admin'],
  ['/login', 'Sign in', 'No sign up, by design'],
]

export default function Home() {
  const [server, setServer] = useState<'checking' | 'connected' | 'not connected'>('checking')
  useEffect(() => {
    fetch('/api/health')
      .then((r) => setServer(r.ok ? 'connected' : 'not connected'))
      .catch(() => setServer('not connected'))
  }, [])

  return (
    <main className="mx-auto max-w-xl p-4 py-10">
      <h1 className="font-display text-4xl font-semibold">Screen previews</h1>
      <p className="mt-2 text-muted">To see a diner's page, sign in as the owner and open Tables, then Tables and QR.</p>
      <p className="mt-3"><Badge tone={server === 'connected' ? 'green' : 'neutral'}>Server and database: {server}</Badge></p>
      <ul className="mt-6 space-y-3">
        {screens.map(([to, title, about]) => (
          <li key={to}>
            <Link to={to}>
              <Card className="flex items-center justify-between gap-3 p-4 hover:border-brand-500">
                <span><b className="block">{title}</b><span className="text-sm text-muted">{about}</span></span>
                <ChevronRight className="size-5 text-muted" />
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
