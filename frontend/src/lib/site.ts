export type SiteDay = { day: string; visitors: number; views: number; whatsapp: number; email: number }
export type Traffic = Omit<SiteDay, 'day'> & { today: SiteDay; days: SiteDay[] }

/** Tell the server about a home page visit or a contact tap. Failing is fine. */
export function track(kind: 'view' | 'whatsapp' | 'email') {
  // keepalive lets it finish even as WhatsApp or the mail app takes over.
  fetch('/api/site/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind }), keepalive: true })?.catch(() => {})
}
