import { Camera, CircleCheck, Images, X } from 'lucide-react'
import { useCallback, useEffect, useState, type ChangeEvent } from 'react'
import { api } from '../lib/api'
import type { MenuRequest } from '../lib/help'
import { keepFresh } from '../lib/live'
import { Button, Card, Sheet, fieldClass } from './ui'

/** "Send us photos of your menu and we will add it for you." */
export function MenuPhotos() {
  const [request, setRequest] = useState<MenuRequest | null>(null)
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(() => {
    api<MenuRequest | null>('/menu-request').then(setRequest).catch(() => {})
  }, [])
  useEffect(() => keepFresh('menu', load), [load])

  // A finished request is history: the next photos start a new one.
  const current = request?.status === 'done' ? null : request
  const photos = current?.photos ?? []
  const sent = current?.status === 'sent'

  const add = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])]
    e.target.value = ''
    setError('')
    for (const [i, file] of files.entries()) {
      setBusy(`Uploading photo ${i + 1} of ${files.length}…`)
      const body = new FormData()
      body.append('file', file)
      try {
        setRequest(await api<MenuRequest>('/menu-request/photos', 'POST', body))
      } catch (err) {
        setError((err as Error).message)
        break
      }
    }
    setBusy('')
  }

  const change = async (path: string, body: unknown, after?: () => void) => {
    setError('')
    try {
      setRequest(await api<MenuRequest>(path, 'POST', body))
      after?.()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <>
      <Card className="mb-4 flex max-w-3xl flex-wrap items-center gap-3 p-4">
        {request?.status === 'done' ? <CircleCheck className="size-8 shrink-0 text-emerald-700" /> : <Camera className="size-8 shrink-0 text-brand-700" />}
        <div className="min-w-0 flex-1">
          <p className="font-bold">{sent ? 'We are adding your menu' : request?.status === 'done' ? 'Your menu has been added' : 'Don’t want to type your menu?'}</p>
          <p className="text-sm text-muted">
            {sent ? `${photos.length} ${photos.length === 1 ? 'photo' : 'photos'} sent. It will appear here when ready.`
              : request?.status === 'done' ? 'Check the dishes and prices below.'
              : 'Take clear photos of it and we will add it for you.'}
          </p>
        </div>
        <Button variant={current ? 'secondary' : 'primary'} className="w-full sm:w-auto" onClick={() => setOpen(true)}>
          {sent ? 'View or add photos' : photos.length ? 'Finish sending' : 'Send menu photos'}
        </Button>
      </Card>

      {open && (
        <Sheet title="Send your menu" onClose={() => setOpen(false)} persistent>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>Take one photo of each page, straight from above.</li>
            <li>Use good light, with no shadow or glare.</li>
            <li>Check that every name and price can be read.</li>
          </ul>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Pick icon={<Camera className="size-5" />} label="Take photo" camera onChange={add} disabled={!!busy} />
            <Pick icon={<Images className="size-5" />} label="From gallery" onChange={add} disabled={!!busy} />
          </div>
          {busy && <p role="status" className="mt-2 text-sm font-semibold">{busy}</p>}
          {error && <p role="alert" className="mt-2 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}

          {photos.length > 0 && (
            <div className="mt-3 grid grid-cols-3 gap-2">
              {photos.map((url, i) => (
                <div key={url} className="relative">
                  <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={`Menu page ${i + 1}`} className="aspect-square w-full rounded-xl border border-line object-cover" /></a>
                  <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => change('/menu-request/photos/remove', { url })} className="absolute top-1 right-1 grid size-9 place-items-center rounded-full bg-black/70 text-white"><X className="size-4" /></button>
                </div>
              ))}
            </div>
          )}

          {!sent ? (
            <>
              <label className="mt-3 block text-sm font-semibold">Anything we should know? (optional)
                <textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className={fieldClass} />
              </label>
              <Button className="mt-3 w-full" disabled={!photos.length || !!busy} onClick={() => change('/menu-request/send', { note }, () => { setOpen(false); setNote('') })}>
                Send to us
              </Button>
            </>
          ) : (
            <Button className="mt-4 w-full" onClick={() => setOpen(false)}>Done</Button>
          )}
        </Sheet>
      )}
    </>
  )
}

function Pick({ icon, label, camera, onChange, disabled }: { icon: React.ReactNode; label: string; camera?: boolean; disabled: boolean; onChange: (e: ChangeEvent<HTMLInputElement>) => void }) {
  return (
    <label className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-line text-sm font-semibold text-brand-800 ${disabled ? 'opacity-50' : ''}`}>
      {icon}{label}
      <input type="file" accept="image/jpeg,image/png,image/webp" capture={camera ? 'environment' : undefined} multiple={!camera} disabled={disabled} onChange={onChange} className="sr-only" />
    </label>
  )
}
