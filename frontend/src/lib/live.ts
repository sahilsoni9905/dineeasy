/** One WebSocket per browser tab, shared by everything that wants live updates. */
import { getAccessToken, refresh } from './api'

/** "ready" once connected, "closed" when it drops, otherwise what changed. */
export type LiveMessage = 'ready' | 'closed' | 'changed' | 'chat' | 'announce' | 'menu'
type Listener = (message: LiveMessage) => void

const listeners = new Set<Listener>()
let socket: WebSocket | null = null
let ready = false
let retry: ReturnType<typeof setTimeout> | undefined
let wait = 1000

const tell = (message: LiveMessage) => listeners.forEach((listener) => listener(message))

function connect() {
  const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws'
  const mine = new WebSocket(`${protocol}://${window.location.host}/api/live`)
  socket = mine
  mine.onopen = () => mine.send(getAccessToken() ?? '')
  mine.onmessage = (event) => {
    wait = 1000
    if (event.data === 'ready') ready = true
    tell(event.data as LiveMessage)
  }
  mine.onclose = async (event) => {
    if (socket !== mine) return // closed by us
    ready = false
    tell('closed')
    if (event?.code === 4401) await refresh().catch(() => null) // the access token ran out
    if (socket !== mine) return
    retry = setTimeout(connect, wait)
    wait = Math.min(wait * 2, 30_000)
  }
}

/** Returns a function that stops listening. */
export function subscribe(listener: Listener): () => void {
  listeners.add(listener)
  if (!socket) connect()
  else if (ready) listener('ready')
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return
    clearTimeout(retry)
    const old = socket
    socket = null
    ready = false
    wait = 1000
    old?.close()
  }
}

const POLL_MS = 20_000

/**
 * Run `load` now, whenever the server reports `kind`, when the page comes back into view,
 * and every so often in case the connection dropped.
 */
export function keepFresh(kind: LiveMessage, load: () => void, onStatus?: (connected: boolean) => void) {
  load()
  const stop = subscribe((message) => {
    if (message === 'ready') onStatus?.(true)
    if (message === 'closed') onStatus?.(false)
    if (message === 'ready' || message === kind) load()
  })
  const poll = setInterval(load, POLL_MS)
  // Phones pause timers in the background, so catch up on return.
  const back = () => !document.hidden && load()
  document.addEventListener('visibilitychange', back)
  return () => {
    stop()
    clearInterval(poll)
    document.removeEventListener('visibilitychange', back)
  }
}
