export type Notice = {
  id: string
  title: string
  body: string
  image_url: string | null
  link_url: string | null
  link_label: string
  style: 'popup' | 'banner'
}

export type AdminNotice = Notice & {
  everyone: boolean
  restaurants: string[]
  include_staff: boolean
  ends_on: string | null
  active: boolean
  closed: number
  created_at: string
}
