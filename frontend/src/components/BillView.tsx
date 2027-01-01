import { Download, MessageCircle, Printer } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { whatsappLink } from '../lib/admin'
import { downloadBill } from '../lib/billPdf'
import { couponText, day } from '../lib/coupons'
import { formatMoney } from '../lib/money'
import { billLink, type Bill, type PublicBill } from '../lib/orders'
import { onlyWorksHere } from '../lib/qr'
import { Button } from './ui'

/** The bill as it is shown, printed and sent. */
export function BillView({ bill }: { bill: PublicBill }) {
  const money = (value: number) => formatMoney(value, bill.currency)
  const row = 'flex justify-between gap-3'
  return (
    <article aria-label={`Bill ${bill.number}`} className="tabular-nums">
      <header className="text-center">
        {bill.logo_url && <img src={bill.logo_url} alt="" className="mx-auto mb-2 size-16 rounded-xl object-cover" />}
        <p className="font-display text-xl font-semibold break-words">{bill.restaurant_name}</p>
        {bill.address && <p className="text-sm break-words">{bill.address}</p>}
        {bill.phone && <p className="text-sm">{bill.phone}</p>}
      </header>
      <div className="mt-3 border-y border-dashed border-stone-400 py-2 text-sm">
        <p className={`${row} font-bold`}><span>Bill #{bill.number}</span><span>Table {bill.table_label}</span></p>
        <p>{new Date(bill.created_at).toLocaleString()}</p>
      </div>
      <ul className="border-b border-dashed border-stone-400 py-2 text-sm">
        {bill.lines.map((l) => (
          <li key={l.id} className={`${row} py-0.5`}>
            <span className="min-w-0 break-words">{l.quantity} × {l.name}{l.options.length > 0 && ` (${l.options.join(', ')})`}</span>
            <span className="shrink-0">{money(l.unit_price * l.quantity)}</span>
          </li>
        ))}
      </ul>
      <dl className="space-y-0.5 py-2 text-sm">
        <div className={row}><dt>Subtotal</dt><dd>{money(bill.subtotal)}</dd></div>
        {bill.discount > 0 && <div className={row}><dt>Discount ({bill.discount_percent}%)</dt><dd>−{money(bill.discount)}</dd></div>}
        {!!bill.coupon_off && <div className={row}><dt>Coupon {bill.coupon_code}</dt><dd>−{money(bill.coupon_off)}</dd></div>}
        {bill.charges.map((c, i) => (
          <div key={i} className={row}><dt>{c.name || 'Charge'} ({c.percent}%)</dt><dd>{money(c.amount)}</dd></div>
        ))}
        <div className={`${row} text-lg font-bold`}><dt>Total</dt><dd>{money(bill.total)}</dd></div>
      </dl>
      <p className="border-t border-dashed border-stone-400 pt-2 text-center text-sm">
        {bill.void ? <b>CANCELLED</b> : bill.paid && <b>Paid · </b>} Thank you. Please visit again.
      </p>
      {bill.new_coupon && !bill.void && (
        <div className="mt-3 rounded-xl border-2 border-dashed border-stone-400 p-3 text-center text-sm">
          <p className="font-bold">Coupon <span className="font-mono text-lg tracking-wider">{bill.new_coupon.code}</span></p>
          <p>{money(bill.new_coupon.amount)} off your next visit{bill.new_coupon.use_min > 0 && ` on a bill of ${money(bill.new_coupon.use_min)} or more`}</p>
          <p>Valid till {day(bill.new_coupon.expires_on)}</p>
        </div>
      )}
    </article>
  )
}

export const PrintBill = ({ bill }: { bill: PublicBill }) => <PrintReceipt><BillView bill={bill} /></PrintReceipt>

/** Print a bill or payslip on its own, without the rest of the page. */
export function PrintReceipt({ children }: { children: ReactNode }) {
  const [printing, setPrinting] = useState(false)
  useEffect(() => {
    if (!printing) return
    const done = () => setPrinting(false)
    window.addEventListener('afterprint', done)
    const timer = setTimeout(() => window.print(), 150) // let the logo appear first
    return () => {
      clearTimeout(timer)
      window.removeEventListener('afterprint', done)
    }
  }, [printing])
  return (
    <>
      <Button variant="secondary" onClick={() => setPrinting(true)}><Printer className="size-4" /> Print</Button>
      {printing && createPortal(<div className="print-receipt">{children}</div>, document.body)}
    </>
  )
}

export function PdfButton({ bill }: { bill: PublicBill }) {
  const [error, setError] = useState('')
  return (
    <>
      <Button variant="secondary" onClick={() => downloadBill(bill).catch((e: Error) => setError(e.message))}>
        <Download className="size-4" /> PDF
      </Button>
      {error && <p role="alert" className="col-span-full text-sm text-red-700">{error}</p>}
    </>
  )
}

/** Print, save or send a bill. */
export function BillActions({ bill }: { bill: Bill }) {
  const message = `Thank you for visiting ${bill.restaurant_name}! Your bill #${bill.number} is ${formatMoney(bill.total, bill.currency)}: ${billLink(bill.public_token)}${bill.new_coupon ? `\n\n${couponText(bill.new_coupon, bill.currency)}` : ''}`
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        <PrintBill bill={bill} />
        <PdfButton bill={bill} />
        <a href={whatsappLink(bill.customer_phone, message)} target="_blank" rel="noreferrer"
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-2 text-sm font-semibold text-white hover:bg-emerald-800">
          <MessageCircle className="size-4 shrink-0" /> WhatsApp
        </a>
      </div>
      {onlyWorksHere() && <p className="mt-2 text-xs text-muted">The link in the WhatsApp message opens on this computer only until the site is online.</p>}
    </>
  )
}
