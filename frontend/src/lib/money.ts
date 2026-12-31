/** Money is stored as a whole number in the smallest unit (paise, cents, fils). */

// The server has the same two lists in app/services/money.py; keep them equal.
const NO_DECIMALS = 'BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX VND VUV XAF XOF XPF'.split(' ')
const THREE_DECIMALS = 'BHD IQD JOD KWD LYD OMR TND'.split(' ')

export const decimals = (currency: string) => (NO_DECIMALS.includes(currency) ? 0 : THREE_DECIMALS.includes(currency) ? 3 : 2)

/** What the person typed ("120.50") as a stored number (12050). */
export const toMinor = (text: string, currency: string) => Math.max(0, Math.round(Number(text) * 10 ** decimals(currency)) || 0)

/** A stored number as the text to put back into an input. */
export const fromMinor = (minor: number, currency: string) => String(minor / 10 ** decimals(currency))

export function formatMoney(minor: number, currency = 'INR', locale?: string): string {
  const digits = decimals(currency)
  const value = minor / 10 ** digits
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    // Show "₹120" instead of "₹120.00" when there is no fraction.
    minimumFractionDigits: Number.isInteger(value) ? 0 : digits,
    maximumFractionDigits: digits,
  }).format(value)
}
