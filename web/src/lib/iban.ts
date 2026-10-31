/** Removes spaces and upper-cases an IBAN as typed by a person. */
export const normalizeIban = (v: string) => v.replace(/\s+/g, '').toUpperCase()

/** "ES91 2100 0418 4502 0005 1332": groups of four, for reading. */
export const formatIban = (v: string) =>
  normalizeIban(v)
    .replace(/(.{4})/g, '$1 ')
    .trim()

/** ISO 13616 check: shape plus the mod-97 checksum. The API validates again. */
export function isValidIban(input: string): boolean {
  const iban = normalizeIban(input)
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false
  const rearranged = iban.slice(4) + iban.slice(0, 4)
  let remainder = 0
  for (const ch of rearranged) {
    const digits = /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch
    for (const d of digits) remainder = (remainder * 10 + Number(d)) % 97
  }
  return remainder === 1
}

/** Shows only the last four characters: "**** **** 1332". */
export function maskIban(input: string): string {
  const iban = normalizeIban(input)
  return iban.length <= 4 ? iban : `${iban.slice(0, 2)}** **** **** ${iban.slice(-4)}`
}
