import { KeyRound, Pause, Play, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { Credentials, Shop } from '../lib/admin'
import { api } from '../lib/api'
import type { Issued } from './CredentialsSheet'
import { FeedbackList } from './FeedbackList'
import { RestaurantForm } from './RestaurantForm'
import { Button, Sheet, fieldClass } from './ui'

export function ManageSheet({ shop, onClose, onChanged, onIssued }: {
  shop: Shop
  onClose: () => void
  onChanged: () => Promise<void>
  onIssued: (issued: Issued) => void
}) {
  const [confirming, setConfirming] = useState<'reset' | 'delete' | null>(null)
  const [typed, setTyped] = useState('')
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState(false)
  const url = `/admin/restaurants/${shop.id}`

  async function run(action: () => Promise<void>) {
    setError('')
    try {
      await action()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const finish = async () => {
    await onChanged()
    onClose()
  }

  return (
    <Sheet title={shop.name} onClose={onClose}>
      <p className="text-sm text-muted">Username <b className="text-ink">{shop.owner_username}</b> · {shop.owner_signed_in_once ? 'has set a password' : 'has not signed in yet'}</p>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button variant="secondary" className="px-2 whitespace-nowrap" onClick={() => setConfirming('reset')}><KeyRound className="size-4" /> New password</Button>
        <Button variant="secondary" onClick={() => run(async () => { await api(url, 'PATCH', { status: shop.status === 'active' ? 'suspended' : 'active' }); await finish() })}>
          {shop.status === 'active' ? <><Pause className="size-4" /> Suspend</> : <><Play className="size-4" /> Activate</>}
        </Button>
      </div>

      {confirming === 'reset' && (
        <div className="mt-3 rounded-xl bg-brand-50 p-3 text-sm">
          <p>The old password stops working and the owner is signed out.</p>
          <Button className="mt-2 w-full" onClick={() => run(async () => { const login = await api<Credentials>(`${url}/reset-password`, 'POST'); await onChanged(); onIssued({ name: shop.name, phone: shop.phone, login }) })}>
            Create new password
          </Button>
        </div>
      )}

      <Button variant="secondary" className="mt-2 w-full" aria-expanded={feedback} onClick={() => setFeedback(!feedback)}>{feedback ? 'Hide feedback' : 'View feedback'}</Button>
      {feedback && <FeedbackList path={`${url}/feedback`} />}

      <h3 className="mt-5 mb-2 border-t border-line pt-4 font-bold">Details</h3>
      <RestaurantForm shop={shop} submitLabel="Save changes" onSubmit={async (values) => { await api(url, 'PATCH', values); await finish() }} />

      <div className="mt-5 border-t border-line pt-4">
        {confirming !== 'delete' ? (
          <Button variant="ghost" className="w-full text-red-700" onClick={() => setConfirming('delete')}><Trash2 className="size-4" /> Delete restaurant</Button>
        ) : (
          <div className="rounded-xl bg-red-50 p-3 text-sm text-red-900">
            <p>This removes the menu, tables, orders, bills, staff and customers. <b>It cannot be undone.</b> To only block access, use Suspend.</p>
            <label className="mt-2 block font-semibold">Type "{shop.name}" to confirm
              <input value={typed} onChange={(e) => setTyped(e.target.value)} className={`${fieldClass} text-ink`} />
            </label>
            <Button className="mt-2 w-full bg-red-700 hover:bg-red-800" disabled={typed.trim() !== shop.name}
              onClick={() => run(async () => { await api(`${url}?confirm=${encodeURIComponent(typed)}`, 'DELETE'); await finish() })}>
              Delete forever
            </Button>
          </div>
        )}
      </div>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    </Sheet>
  )
}
