import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { BillView, PdfButton, PrintBill } from '../components/BillView'
import { Card } from '../components/ui'
import { api } from '../lib/api'
import type { PublicBill as Bill } from '../lib/orders'

/** What a customer sees from the link sent on WhatsApp. No sign in. */
export default function PublicBill() {
  const { token } = useParams()
  const [bill, setBill] = useState<Bill>()
  const [error, setError] = useState('')

  useEffect(() => {
    api<Bill>(`/public/bills/${encodeURIComponent(token!)}`).then(setBill).catch((e: Error) => setError(e.message))
  }, [token])

  return (
    <main className="mx-auto max-w-sm p-4 py-8">
      {error && <p role="alert" className="text-center">{error}</p>}
      {!bill && !error && <p role="status" className="text-center text-muted">Loading…</p>}
      {bill && (
        <>
          <Card className="p-5"><BillView bill={bill} /></Card>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <PrintBill bill={bill} />
            <PdfButton bill={bill} />
          </div>
        </>
      )}
    </main>
  )
}
