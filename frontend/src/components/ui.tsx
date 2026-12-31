import { Minus, Plus, X } from 'lucide-react'
import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'

type Variant = 'primary' | 'secondary' | 'ghost' | 'success'

const variants: Record<Variant, string> = {
  primary: 'bg-brand-700 text-white hover:bg-brand-800',
  secondary: 'bg-white text-ink border border-line hover:bg-brand-50',
  ghost: 'text-muted hover:bg-black/5',
  success: 'bg-emerald-700 text-white hover:bg-emerald-800',
}

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors disabled:opacity-50 ${variants[variant]} ${className}`}
      {...props}
    />
  )
}

export function Card({ className = '', children }: { className?: string; children: ReactNode }) {
  return <div className={`rounded-2xl border border-line bg-white shadow-card ${className}`}>{children}</div>
}

export function Badge({ tone = 'neutral', children }: { tone?: 'neutral' | 'brand' | 'green'; children: ReactNode }) {
  const tones = {
    neutral: 'bg-stone-100 text-stone-700',
    brand: 'bg-brand-100 text-brand-800',
    green: 'bg-emerald-100 text-emerald-800',
  }
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${tones[tone]}`}>
      {children}
    </span>
  )
}

export function VegMark({ veg }: { veg: boolean }) {
  const color = veg ? 'border-emerald-700' : 'border-red-700'
  return (
    <span role="img" aria-label={veg ? 'Vegetarian' : 'Non-vegetarian'} className={`inline-grid size-4 shrink-0 place-items-center rounded-sm border-2 ${color}`}>
      <span className={`size-1.5 ${veg ? 'rounded-full bg-emerald-700' : 'bg-red-700'}`} />
    </span>
  )
}

export function Stepper({ name, qty, onChange }: { name: string; qty: number; onChange: (delta: number) => void }) {
  if (qty === 0)
    return (
      <Button variant="secondary" className="min-w-24 text-brand-700" onClick={() => onChange(1)} aria-label={`Add ${name}`}>
        <Plus className="size-4" /> Add
      </Button>
    )
  return (
    <div className="inline-flex items-center rounded-xl bg-brand-700 text-white">
      <button type="button" className="grid size-11 place-items-center" onClick={() => onChange(-1)} aria-label={`Remove one ${name}`}>
        <Minus className="size-4" />
      </button>
      <span className="min-w-6 text-center text-sm font-bold tabular-nums">{qty}</span>
      <button type="button" className="grid size-11 place-items-center" onClick={() => onChange(1)} aria-label={`Add one ${name}`}>
        <Plus className="size-4" />
      </button>
    </div>
  )
}

/** Bottom sheet on phones, centered dialog on larger screens. */
export function Sheet({ title, onClose, persistent, children }: {
  title: string
  onClose: () => void
  /** Don't close on an outside tap, so typed or one-time information isn't lost by accident. */
  persistent?: boolean
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    // jsdom has no showModal, so fall back to the open attribute in tests.
    if (dialog?.showModal) dialog.showModal()
    else dialog?.setAttribute('open', '')
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
    }
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => !persistent && e.target === e.currentTarget && onClose()}
      aria-label={title}
      className="m-0 mt-auto max-h-[90dvh] w-full max-w-none overflow-y-auto rounded-t-3xl bg-white p-0 text-ink backdrop:bg-black/50 sm:m-auto sm:max-w-md sm:rounded-3xl"
    >
      <div className="sticky top-0 flex items-center justify-between border-b border-line bg-white px-5 py-3">
        <h2 className="text-lg font-bold">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="grid size-11 place-items-center rounded-full hover:bg-black/5">
          <X className="size-5" />
        </button>
      </div>
      <div className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">{children}</div>
    </dialog>
  )
}

export const fieldClass = 'mt-1 w-full rounded-xl border border-line bg-white px-3 py-2.5'
