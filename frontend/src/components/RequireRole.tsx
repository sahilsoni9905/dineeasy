import type { ReactNode } from 'react'
import { Navigate } from 'react-router'
import type { Role } from '../lib/api'
import { homeFor, useAuth } from '../lib/auth'

/** Screen guard. The server enforces the same rules; this only avoids showing the wrong page. */
export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user } = useAuth()
  if (user === undefined) return <p role="status" className="p-8 text-center text-muted">Loading…</p>
  if (user === null) return <Navigate to="/login" replace />
  if (user.must_change_password || !roles.includes(user.role)) return <Navigate to={homeFor(user)} replace />
  return children
}
