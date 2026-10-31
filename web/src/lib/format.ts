import i18n from './i18n'

/** Intl helpers bound to the active UI locale (es: dd/MM/yyyy, comma decimal). */
const loc = () => i18n.language || 'en'

export function formatDate(
  value: Date | string | number,
  opts: Intl.DateTimeFormatOptions = { dateStyle: 'medium' },
) {
  return new Intl.DateTimeFormat(loc(), opts).format(new Date(value))
}

export function formatNumber(value: number, opts?: Intl.NumberFormatOptions) {
  return new Intl.NumberFormat(loc(), opts).format(value)
}

export function formatCurrency(value: number, currency = 'EUR') {
  return new Intl.NumberFormat(loc(), { style: 'currency', currency }).format(value)
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31536000],
  ['month', 2592000],
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
]

export function formatRelative(value: Date | string | number, now: Date = new Date()) {
  const seconds = Math.round((new Date(value).getTime() - now.getTime()) / 1000)
  const rtf = new Intl.RelativeTimeFormat(loc(), { numeric: 'auto' })
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit)
  }
  return rtf.format(seconds, 'second')
}
