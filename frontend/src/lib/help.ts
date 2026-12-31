export type Video = { id: string; title: string; description: string; url: string }

export type MenuRequest = { id: string; status: 'draft' | 'sent' | 'done'; photos: string[]; note: string; sent_at: string | null }

export type AdminMenuRequest = MenuRequest & { restaurant_id: string; restaurant_name: string }

/** Suggested titles, so the common questions are covered. */
export const topics = [
  'How to add tables and print QR codes',
  'How to add your menu',
  'How to take an order and make a bill',
  'How to send a bill on WhatsApp',
  'How to add staff and choose what they can do',
  'How to mark attendance and pay salary',
  'How to send offers to old customers',
  'How to add your logo, photos and timings',
]

/** The video's id when the link is a YouTube one, in any of its usual shapes. */
export const youtubeId = (url: string) =>
  url.match(/^https?:\/\/(?:(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})(?![\w-])/)?.[1]
