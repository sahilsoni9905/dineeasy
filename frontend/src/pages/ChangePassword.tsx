import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { PasswordField } from '../components/PasswordField'
import { Button, Card } from '../components/ui'
import { homeFor, useAuth } from '../lib/auth'

export default function ChangePassword() {
  const { user, changePassword, logout } = useAuth()
  const navigate = useNavigate()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (user === undefined) return <p role="status" className="p-8 text-center text-muted">Loading…</p>
  if (user === null) return <Navigate to="/login" replace />
  const forced = user.must_change_password

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (next !== repeat) return setError('The two new passwords do not match')
    setBusy(true)
    setError('')
    try {
      navigate(homeFor(await changePassword(current, next)), { replace: true })
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <Card className="w-full max-w-sm p-6">
        <h1 className="font-display text-3xl font-semibold">{forced ? 'Set your password' : 'Change password'}</h1>
        <p className="mt-1 text-sm text-muted">{forced ? 'Replace the temporary password before you continue.' : 'Other devices will be signed out.'}</p>
        <form className="mt-6 space-y-4" onSubmit={submit}>
          <PasswordField label="Current password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
          <PasswordField label="New password" minLength={8} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
          <PasswordField label="Repeat new password" minLength={8} value={repeat} onChange={(e) => setRepeat(e.target.value)} autoComplete="new-password" />
          {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
          <Button type="submit" className="w-full" disabled={busy}>Save password</Button>
        </form>
        <Button variant="ghost" className="mt-2 w-full" onClick={() => (forced ? logout() : navigate(homeFor(user)))}>
          {forced ? 'Sign out' : 'Cancel'}
        </Button>
      </Card>
    </main>
  )
}
