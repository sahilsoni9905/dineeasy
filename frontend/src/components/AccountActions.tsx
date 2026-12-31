import { KeyRound, LogOut } from 'lucide-react'
import { Link } from 'react-router'
import { useAuth } from '../lib/auth'

export function AccountActions() {
  const { user, logout } = useAuth()
  if (!user) return null
  const style = 'grid size-11 place-items-center rounded-xl text-muted hover:bg-black/5'
  return (
    <div className="flex items-center gap-1">
      <span className="mr-auto min-w-0 truncate text-sm font-semibold">{user.name || user.username}</span>
      <Link to="/change-password" aria-label="Change password" title="Change password" className={style}><KeyRound className="size-5" /></Link>
      <button type="button" onClick={() => logout()} aria-label="Sign out" title="Sign out" className={style}><LogOut className="size-5" /></button>
    </div>
  )
}
