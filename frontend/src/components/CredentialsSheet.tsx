import { Copy, MessageCircle } from 'lucide-react'
import { useState } from 'react'
import { loginMessage, whatsappLink, type Credentials } from '../lib/admin'
import { Button, Sheet } from './ui'

export type Issued = { name: string; phone: string | null; login: Credentials }

/** Shown once, right after creating or resetting. */
export function CredentialsSheet({ issued, onClose }: { issued: Issued; onClose: () => void }) {
  const [copied, setCopied] = useState('')
  const message = loginMessage(issued.name, issued.login, `${window.location.origin}/login`)

  async function copy() {
    try {
      await navigator.clipboard.writeText(message)
      setCopied('Copied')
    } catch {
      // Browsers only allow copying on https or localhost.
      setCopied('Press and hold the text above to copy it')
    }
  }

  return (
    <Sheet title="Login details" onClose={onClose} persistent>
      <p className="text-sm text-muted">Send these to them now. The password cannot be shown again.</p>
      <pre className="mt-3 rounded-xl bg-canvas p-3 font-sans text-sm break-words whitespace-pre-wrap select-all">{message}</pre>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={copy}><Copy className="size-4" /> Copy</Button>
        <a href={whatsappLink(issued.phone, message)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white">
          <MessageCircle className="size-4" /> WhatsApp
        </a>
      </div>
      {copied && <p role="status" className="mt-2 text-center text-sm text-muted">{copied}</p>}
      <Button className="mt-3 w-full" onClick={onClose}>Done</Button>
    </Sheet>
  )
}
