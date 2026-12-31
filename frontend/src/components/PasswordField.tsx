import { Eye, EyeOff } from 'lucide-react'
import { useState, type InputHTMLAttributes } from 'react'
import { fieldClass } from './ui'

export function PasswordField({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <label className="block text-sm font-semibold">
        {label}
        <input {...props} required type={show ? 'text' : 'password'} autoCapitalize="none" className={`${fieldClass} pr-12`} />
      </label>
      <button type="button" onClick={() => setShow(!show)} aria-label={`${show ? 'Hide' : 'Show'} ${label.toLowerCase()}`} className="absolute right-0 bottom-0 grid size-11 place-items-center text-muted">
        {show ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
      </button>
    </div>
  )
}
