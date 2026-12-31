import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, refresh, setAccessToken, type User } from './api'

type Auth = {
  /** undefined while we are still checking the sign-in cookie */
  user: User | null | undefined
  login: (username: string, password: string) => Promise<User>
  logout: () => Promise<void>
  /** Fetch the user again, for example after the restaurant is renamed. */
  reload: () => Promise<void>
  changePassword: (current: string, next: string) => Promise<User>
}

const AuthContext = createContext<Auth | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>()

  useEffect(() => {
    refresh()
      .then(setUser)
      .catch(() => setUser(null))
  }, [])

  const value: Auth = {
    user,
    async reload() {
      setUser(await refresh())
    },
    async login(username, password) {
      const data = await api<{ access_token: string; user: User }>('/auth/login', 'POST', { username, password })
      setAccessToken(data.access_token)
      setUser(data.user)
      return data.user
    },
    async logout() {
      await api('/auth/logout', 'POST')
      setAccessToken(null)
      setUser(null)
    },
    async changePassword(current, next) {
      const updated = await api<User>('/auth/change-password', 'POST', { current_password: current, new_password: next })
      setUser(updated)
      return updated
    },
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuth needs AuthProvider')
  return auth
}

export const homeFor = (user: User) =>
  user.must_change_password ? '/change-password' : user.role === 'super_admin' ? '/admin' : '/panel'
