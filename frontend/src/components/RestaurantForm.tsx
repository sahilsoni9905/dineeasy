import { useState, type FormEvent } from 'react'
import { choices, countries, type Shop } from '../lib/admin'
import { Button, fieldClass } from './ui'

export type FormValues = {
  name: string
  owner_name: string
  username?: string
  phone: string | null
  country: string
  currency: string
  timezone: string
  plan_expires_on: string | null
}

/** Used both to add a restaurant and to edit one. */
export function RestaurantForm({ shop, submitLabel, onSubmit }: {
  shop?: Shop
  submitLabel: string
  onSubmit: (values: FormValues) => Promise<void>
}) {
  const [values, setValues] = useState<FormValues>({
    name: shop?.name ?? '',
    owner_name: shop?.owner_name ?? '',
    username: shop ? undefined : '',
    phone: shop?.phone ?? '',
    country: shop?.country ?? 'IN',
    currency: shop?.currency ?? 'INR',
    timezone: shop?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    plan_expires_on: shop?.plan_expires_on ?? '',
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (key: keyof FormValues) => (e: { target: { value: string } }) => setValues((v) => ({ ...v, [key]: e.target.value }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      // Empty boxes mean "not set".
      await onSubmit({ ...values, phone: values.phone?.replace(/[\s-]/g, '') || null, plan_expires_on: values.plan_expires_on || null })
    } catch (err) {
      setError((err as Error).message)
    }
    setBusy(false)
  }

  const label = 'block text-sm font-semibold'
  return (
    <form onSubmit={submit} className="space-y-3">
      <label className={label}>Restaurant name<input required minLength={2} maxLength={80} value={values.name} onChange={set('name')} className={fieldClass} /></label>
      <label className={label}>Owner's name (optional)<input maxLength={80} value={values.owner_name} onChange={set('owner_name')} className={fieldClass} /></label>
      <label className={label}>Restaurant phone / WhatsApp (optional)
        <input type="tel" value={values.phone ?? ''} onChange={set('phone')} placeholder="+919876543210" pattern="\+[1-9][0-9 \-]{6,18}" title="Start with + and the country code" className={fieldClass} />
      </label>
      {!shop && (
        <label className={label}>Username (optional)
          <input value={values.username} onChange={set('username')} pattern="[A-Za-z0-9._\-]{3,30}" placeholder="Made from the name if empty" autoCapitalize="none" className={fieldClass} />
        </label>
      )}
      <label className={label}>Country
        <select value={values.country} onChange={set('country')} className={fieldClass}>
          {countries().map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className={label}>Currency
          <select value={values.currency} onChange={set('currency')} className={fieldClass}>
            {choices('currency', values.currency).map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className={`${label} min-w-0`}>Time zone
          <select value={values.timezone} onChange={set('timezone')} className={fieldClass}>
            {choices('timeZone', values.timezone).map((z) => <option key={z}>{z}</option>)}
          </select>
        </label>
      </div>
      <label className={label}>Plan ends on (empty means no end)<input type="date" value={values.plan_expires_on ?? ''} onChange={set('plan_expires_on')} className={fieldClass} /></label>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <Button type="submit" className="w-full" disabled={busy}>{busy ? 'Saving…' : submitLabel}</Button>
    </form>
  )
}
