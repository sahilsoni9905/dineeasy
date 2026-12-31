import { Download, Pencil, Plus, Printer, RefreshCw, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../lib/api'
import { onlyWorksHere, qrImage, qrPng, tableLink, type TableInfo } from '../lib/qr'
import { Button, Card, Sheet, fieldClass } from './ui'

type Open = { kind: 'rename' | 'new-qr' | 'delete'; table: TableInfo }
type Code = TableInfo & { image: string }

/** Add tables and print their QR codes. */
export function TableSetup({ restaurantName }: { restaurantName: string }) {
  const [codes, setCodes] = useState<Code[]>()
  const [error, setError] = useState('')
  const [open, setOpen] = useState<Open | null>(null)
  const [printing, setPrinting] = useState<Code[] | null>(null)
  const [count, setCount] = useState('5')
  const [name, setName] = useState('')

  const show = useCallback(async (tables: TableInfo[]) => {
    setCodes(await Promise.all(tables.map(async (t) => ({ ...t, image: await qrImage(tableLink(t.qr_token)) }))))
  }, [])

  /** Every change returns the new list of tables. */
  const run = useCallback(async (request: () => Promise<TableInfo[]>) => {
    setError('')
    try {
      await show(await request())
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    }
  }, [show])

  useEffect(() => {
    run(() => api<TableInfo[]>('/tables'))
  }, [run])

  // The sheet is on the page only while printing.
  useEffect(() => {
    if (!printing) return
    const done = () => setPrinting(null)
    window.addEventListener('afterprint', done)
    const timer = setTimeout(() => window.print(), 100) // let the images appear first
    return () => {
      clearTimeout(timer)
      window.removeEventListener('afterprint', done)
    }
  }, [printing])

  async function download(table: TableInfo) {
    const link = document.createElement('a')
    link.href = await qrPng(tableLink(table.qr_token))
    link.download = `table-${table.label}-qr.png`
    link.click()
  }

  async function addMany(e: FormEvent) {
    e.preventDefault()
    await run(() => api<TableInfo[]>('/tables/many', 'POST', { count: Number(count) }))
  }
  async function addOne(e: FormEvent) {
    e.preventDefault()
    if (await run(() => api<TableInfo[]>('/tables', 'POST', { label: name }))) setName('')
  }

  const box = 'min-h-11 min-w-0 rounded-xl border border-line bg-white px-3'
  return (
    <>
      {onlyWorksHere() && (
        <p className="mb-4 rounded-xl bg-amber-100 p-3 text-sm text-amber-900">
          These codes point to this computer only, so phones cannot open them. Open the panel using your network address, then print.
        </p>
      )}
      <Card className="space-y-3 p-4">
        <form onSubmit={addMany} className="flex items-end gap-2">
          <label className="min-w-0 flex-1 text-sm font-semibold">Add numbered tables
            <input type="number" inputMode="numeric" required min={1} max={50} value={count} onChange={(e) => setCount(e.target.value)} className={`${box} mt-1 w-full`} />
          </label>
          <Button type="submit"><Plus className="size-4" /> Add</Button>
        </form>
        <form onSubmit={addOne} className="flex items-end gap-2">
          <label className="min-w-0 flex-1 text-sm font-semibold">Or one with a name
            <input required maxLength={20} placeholder="Terrace 1" value={name} onChange={(e) => setName(e.target.value)} className={`${box} mt-1 w-full`} />
          </label>
          <Button type="submit" variant="secondary">Add table</Button>
        </form>
      </Card>

      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {!codes && !error && <p role="status" className="mt-4 text-muted">Loading…</p>}
      {codes?.length === 0 && <p className="mt-4 text-muted">No tables yet.</p>}
      {codes && codes.length > 0 && (
        <Button className="mt-4 w-full sm:w-auto" onClick={() => setPrinting(codes)}><Printer className="size-4" /> Print all {codes.length} codes</Button>
      )}

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {codes?.map((t) => (
          <Card key={t.id} className="p-4">
            <p className="font-bold break-words">Table {t.label}</p>
            <a href={tableLink(t.qr_token)} target="_blank" rel="noreferrer" aria-label={`Open the page for table ${t.label}`}>
              <img src={t.image} alt={`QR code for table ${t.label}`} className="mx-auto my-2 size-40" />
            </a>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" aria-label={`Print table ${t.label}`} onClick={() => setPrinting([t])}><Printer className="size-4" /> Print</Button>
              <Button variant="secondary" aria-label={`Download table ${t.label}`} onClick={() => download(t)}><Download className="size-4" /> Save</Button>
              <Button variant="ghost" aria-label={`Rename table ${t.label}`} onClick={() => setOpen({ kind: 'rename', table: t })}><Pencil className="size-4" /> Rename</Button>
              <Button variant="ghost" aria-label={`New code for table ${t.label}`} onClick={() => setOpen({ kind: 'new-qr', table: t })}><RefreshCw className="size-4" /> New code</Button>
            </div>
            <Button variant="ghost" className="mt-1 w-full text-red-700" aria-label={`Delete table ${t.label}`} onClick={() => setOpen({ kind: 'delete', table: t })}>
              <Trash2 className="size-4" /> Delete
            </Button>
          </Card>
        ))}
      </div>

      {open && <TableAction key={`${open.kind}-${open.table.id}`} open={open} onClose={() => setOpen(null)} run={run} />}

      {printing && createPortal(
        <div className="print-sheet">
          {printing.map((t) => (
            <div key={t.id} className="print-card">
              <p className="font-display text-2xl font-semibold">{restaurantName}</p>
              <img src={t.image} alt="" />
              <p className="text-xl font-bold">Table {t.label}</p>
              <p>Scan to see our menu</p>
            </div>
          ))}
        </div>,
        document.body,
      )}
    </>
  )
}

function TableAction({ open: { kind, table }, onClose, run }: {
  open: Open
  onClose: () => void
  run: (request: () => Promise<TableInfo[]>) => Promise<boolean>
}) {
  const [label, setLabel] = useState(table.label)
  const url = `/tables/${table.id}`
  const submit = (e: FormEvent) => {
    e.preventDefault()
    onClose()
    run(() =>
      kind === 'rename' ? api(url, 'PATCH', { label }) : kind === 'new-qr' ? api(`${url}/new-qr`, 'POST') : api(url, 'DELETE'),
    )
  }
  const text = {
    rename: { title: 'Rename table', button: 'Save', note: 'The printed code keeps working.' },
    'new-qr': { title: 'New QR code', button: 'Create new code', note: `The printed code for table ${table.label} stops working at once. You will need to print the new one.` },
    delete: { title: 'Delete table', button: 'Delete', note: `Delete table ${table.label}? Its printed code stops working.` },
  }[kind]
  return (
    <Sheet title={text.title} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p>{text.note}</p>
        {kind === 'rename' && <label className="block text-sm font-semibold">Table name<input required maxLength={20} value={label} onChange={(e) => setLabel(e.target.value)} className={fieldClass} /></label>}
        <Button type="submit" className={`w-full ${kind === 'delete' ? 'bg-red-700 hover:bg-red-800' : ''}`}>{text.button}</Button>
      </form>
    </Sheet>
  )
}
