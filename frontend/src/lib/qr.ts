import QRCode from 'qrcode'

export type TableInfo = { id: string; label: string; qr_token: string }

/** The address printed inside a QR. Set VITE_PUBLIC_URL if it differs from where the panel is opened. */
export const siteAddress = (): string => import.meta.env.VITE_PUBLIC_URL || window.location.origin
export const tableLink = (token: string, site = siteAddress()) => `${site.replace(/\/$/, '')}/t/${token}`

/** A code that only this computer can open is no use on a diner's phone. */
export const onlyWorksHere = (site = siteAddress()) => /\/\/(localhost|127\.)/.test(site)

export async function qrImage(link: string): Promise<string> {
  const svg = await QRCode.toString(link, { type: 'svg', margin: 1 })
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

export const qrPng = (link: string) => QRCode.toDataURL(link, { width: 1000, margin: 2 })
