export type Role = 'super_admin' | 'owner' | 'staff'

export type User = {
  id: string
  username: string
  name: string
  role: Role
  permissions: string[]
  must_change_password: boolean
  restaurant_name?: string | null
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

// Kept in memory only, so other scripts cannot read it from storage.
let accessToken: string | null = null
export const setAccessToken = (token: string | null) => {
  accessToken = token
}

export const getAccessToken = () => accessToken

async function send(path: string, method: string, body?: unknown, extra?: Record<string, string>): Promise<Response> {
  const headers: Record<string, string> = { ...extra }
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`
  // Photos are sent as FormData; the browser sets its own content type for those.
  const isForm = body instanceof FormData
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json'
  try {
    return await fetch(`/api${path}`, { method, headers, body: body === undefined ? undefined : isForm ? body : JSON.stringify(body) })
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check your connection.')
  }
}

/** Get a new access token using the sign-in cookie. */
export async function refresh(): Promise<User | null> {
  const response = await send('/auth/refresh', 'POST')
  if (!response.ok) return null
  const data = await response.json()
  setAccessToken(data.access_token)
  return data.user
}

export async function api<T>(path: string, method = 'GET', body?: unknown, extra?: Record<string, string>): Promise<T> {
  let response = await send(path, method, body, extra)
  // The access token lasts 15 minutes; renew it once and try again.
  if (response.status === 401 && path !== '/auth/login' && (await refresh())) {
    response = await send(path, method, body, extra)
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    const message = typeof data?.detail === 'string' ? data.detail : 'Something went wrong. Please check what you typed.'
    throw new ApiError(response.status, message)
  }
  return response.status === 204 ? (undefined as T) : response.json()
}
