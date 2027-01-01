/**
 * The bill as a PDF, made in the browser. It is drawn on a canvas first, so every currency
 * sign and script (₹, हिन्दी, العربية) comes out as on screen, with no font files to ship.
 */
import { day } from './coupons'
import { formatMoney } from './money'
import type { PublicBill } from './orders'

const WIDTH = 640
const PAD = 32
const FONT = "'Plus Jakarta Sans Variable', system-ui, sans-serif"
/** 80 mm in PDF points, the width of a receipt roll. */
const PAGE_POINTS = 226.77

/** A PDF with one page that shows one JPEG. */
export function jpegPdf(jpeg: Uint8Array, width: number, height: number): Uint8Array<ArrayBuffer> {
  const pageHeight = ((PAGE_POINTS * height) / width).toFixed(2)
  const content = `q ${PAGE_POINTS} 0 0 ${pageHeight} 0 0 cm /Im0 Do Q`
  const encoder = new TextEncoder()
  const parts: Uint8Array[] = []
  const offsets: number[] = []
  let length = 0
  const push = (part: string | Uint8Array) => {
    const bytes = typeof part === 'string' ? encoder.encode(part) : part
    parts.push(bytes)
    length += bytes.length
  }
  const object = (...body: (string | Uint8Array)[]) => {
    offsets.push(length)
    push(`${offsets.length} 0 obj\n`)
    body.forEach(push)
    push('\nendobj\n')
  }

  push('%PDF-1.4\n')
  object('<< /Type /Catalog /Pages 2 0 R >>')
  object('<< /Type /Pages /Kids [3 0 R] /Count 1 >>')
  object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_POINTS} ${pageHeight}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`)
  object(
    `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
    jpeg,
    '\nendstream',
  )
  object(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`)

  const table = length
  push(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`)
  offsets.forEach((o) => push(`${String(o).padStart(10, '0')} 00000 n \n`))
  push(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`)

  const file = new Uint8Array(length)
  let at = 0
  for (const part of parts) {
    file.set(part, at)
    at += part.length
  }
  return file
}

export type Row = { left?: string; right?: string; center?: string; size?: number; bold?: boolean; rule?: boolean }

function rows(bill: PublicBill): Row[] {
  const money = (value: number) => formatMoney(value, bill.currency)
  return [
    { center: bill.restaurant_name, size: 34, bold: true },
    { center: bill.address },
    { center: bill.phone ?? '' },
    { rule: true },
    { left: `Bill #${bill.number}`, right: `Table ${bill.table_label}`, bold: true },
    { left: new Date(bill.created_at).toLocaleString() },
    { rule: true },
    ...bill.lines.map((l) => ({
      left: `${l.quantity} × ${l.name}${l.options.length ? ` (${l.options.join(', ')})` : ''}`,
      right: money(l.unit_price * l.quantity),
    })),
    { rule: true },
    { left: 'Subtotal', right: money(bill.subtotal) },
    ...(bill.discount ? [{ left: `Discount (${bill.discount_percent}%)`, right: `−${money(bill.discount)}` }] : []),
    ...(bill.coupon_off ? [{ left: `Coupon ${bill.coupon_code}`, right: `−${money(bill.coupon_off)}` }] : []),
    ...bill.charges.map((c) => ({ left: `${c.name || 'Charge'} (${c.percent}%)`, right: money(c.amount) })),
    { left: 'Total', right: money(bill.total), size: 30, bold: true },
    { rule: true },
    { center: bill.void ? 'CANCELLED' : bill.paid ? 'Paid' : '', bold: true },
    { center: 'Thank you. Please visit again.' },
    ...(bill.new_coupon && !bill.void
      ? [
          { rule: true },
          { center: `Coupon ${bill.new_coupon.code}`, size: 28, bold: true },
          { center: `${money(bill.new_coupon.amount)} off your next visit` },
          ...(bill.new_coupon.use_min ? [{ center: `On a bill of ${money(bill.new_coupon.use_min)} or more` }] : []),
          { center: `Valid till ${day(bill.new_coupon.expires_on)}` },
        ]
      : []),
  ]
}

function wrap(context: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines = ['']
  for (const word of text.split(' ')) {
    const joined = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word
    if (context.measureText(joined).width <= width || !lines[lines.length - 1]) lines[lines.length - 1] = joined
    else lines.push(word)
  }
  return lines
}

/** Draws the rows and returns the height used. With no paint it only measures. */
function draw(context: CanvasRenderingContext2D, list: Row[], paint: boolean): number {
  let y = PAD
  for (const row of list) {
    if (row.rule) {
      if (paint) context.fillRect(PAD, y + 8, WIDTH - PAD * 2, 1)
      y += 24
      continue
    }
    const size = row.size ?? 22
    context.font = `${row.bold ? 700 : 400} ${size}px ${FONT}`
    context.textBaseline = 'top'
    const rightWidth = row.right ? context.measureText(row.right).width + 24 : 0
    const text = row.center ?? row.left ?? ''
    if (!text && !row.right) continue
    wrap(context, text, WIDTH - PAD * 2 - rightWidth).forEach((line, i) => {
      if (paint) {
        context.textAlign = row.center !== undefined ? 'center' : 'left'
        context.fillText(line, row.center !== undefined ? WIDTH / 2 : PAD, y)
        if (i === 0 && row.right) {
          context.textAlign = 'right'
          context.fillText(row.right, WIDTH - PAD, y)
        }
      }
      y += Math.round(size * 1.5)
    })
  }
  return y + PAD
}

export const billPdf = (bill: PublicBill) => receiptPdf(rows(bill))

/** Any receipt-shaped page, such as a bill or a payslip. */
export async function receiptPdf(list: Row[]): Promise<Blob> {
  await document.fonts?.ready
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser cannot make the PDF. Use Print instead.')
  canvas.width = WIDTH
  canvas.height = draw(context, list, false)
  context.fillStyle = 'white'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = 'black'
  draw(context, list, true)
  const data = atob(canvas.toDataURL('image/jpeg', 0.92).split(',')[1])
  const jpeg = Uint8Array.from(data, (c) => c.charCodeAt(0))
  return new Blob([jpegPdf(jpeg, canvas.width, canvas.height)], { type: 'application/pdf' })
}

export const downloadBill = async (bill: PublicBill) => downloadPdf(await billPdf(bill), `bill-${bill.number}.pdf`)

export function downloadPdf(pdf: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(pdf)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}
