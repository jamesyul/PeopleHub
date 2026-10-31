/** Process payloads are free-form JSON (the API serializes C# records, so keys may be PascalCase). */
export type Payload = Record<string, unknown>

export function asPayload(value: unknown): Payload {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Payload) : {}
}

/** Case-insensitive key lookup: pick(p, 'positionId') finds PositionId too. */
export function pick(p: Payload, key: string): unknown {
  const wanted = key.toLowerCase()
  for (const [k, v] of Object.entries(p)) if (k.toLowerCase() === wanted) return v
  return undefined
}

export const pickString = (p: Payload, key: string): string | null => {
  const v = pick(p, key)
  return typeof v === 'string' && v !== '' ? v : null
}

export const pickNumber = (p: Payload, key: string): number | null => {
  const v = pick(p, key)
  return typeof v === 'number' ? v : null
}
