import { useCallback, useEffect, useRef, useState } from 'react'
import { alertNewOrder } from './alerts'
import { api } from './api'
import { keepFresh } from './live'

export type Message = { id: string; from_admin: boolean; text: string; image_url: string | null; seen: boolean; created_at: string }
export type Thread = { messages: Message[]; more: boolean }
export type Conversation = { id: string; name: string; state: string; last_text: string; last_at: string | null; unread: number }

export const emojis = '😀 😄 😂 😊 😍 😎 🤔 😅 😢 😭 😡 😮 🙏 👍 👎 👌 👏 🙌 💪 🤝 ❤️ 🔥 ⭐ 🎉 ✅ ❌ ❓ ❗ ⏰ 📞 📷 🧾 💰 🖨️ 📱 💻 🍽️ 🍕 ☕ 🥤'.split(' ')

/** Ids grow with time, so this keeps messages in order without repeats. */
export function merge(current: Message[], incoming: Message[]): Message[] {
  const byId = new Map(current.map((m) => [m.id, m]))
  incoming.forEach((m) => byId.set(m.id, m))
  return [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : 1))
}

/** Sound and notification when the unread number goes up. */
function useAnnounce(count: number | undefined, text: string) {
  const before = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (count === undefined) return
    if (before.current !== undefined && count > before.current) alertNewOrder(text)
    before.current = count
  }, [count, text])
}

/** The owner's count of replies not yet read. */
export function useUnread(enabled: boolean) {
  const [count, setCount] = useState<number>()
  const load = useCallback(() => {
    api<{ count: number }>('/chat/unread').then((r) => setCount(r.count)).catch(() => {})
  }, [])
  useEffect(() => {
    if (enabled) return keepFresh('chat', load)
  }, [enabled, load])
  useAnnounce(count, 'New message from support')
  return { count: count ?? 0 }
}

/** Super Admin's list of chats. */
export function useConversations() {
  const [list, setList] = useState<Conversation[]>()
  const [error, setError] = useState('')
  const load = useCallback(() => {
    api<Conversation[]>('/admin/chats')
      .then((r) => {
        setList(r)
        setError('')
      })
      .catch((e: Error) => setError(e.message))
  }, [])
  useEffect(() => keepFresh('chat', load), [load])
  const unread = list?.reduce((sum, c) => sum + c.unread, 0)
  useAnnounce(unread, 'New message from a restaurant')
  return { list, error, unread: unread ?? 0 }
}

export type Conversations = ReturnType<typeof useConversations>
