// WCAG contrast of the design-token pairs in styles/tokens.css, light and dark (PLAN 8.3).
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(path.resolve(import.meta.dirname, '../styles/tokens.css'), 'utf8')

function block(selector: string): Record<string, string> {
  const start = css.indexOf(selector)
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('\n}', start))
  return Object.fromEntries(
    [...body.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)].map((m) => [m[1]!, m[2]!]),
  )
}
const themes = {
  light: block(':root {'),
  dark: { ...block(':root {'), ...block("[data-theme='dark'] {") },
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function ratio(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

// [foreground, background, minimum ratio]: 4.5 text, 3 for UI component boundaries / focus ring
const PAIRS: [string, string, number][] = [
  ['text', 'bg', 4.5],
  ['text', 'surface', 4.5],
  ['text', 'surface-raised', 4.5],
  ['text-muted', 'bg', 4.5],
  ['text-muted', 'surface', 4.5],
  ['text-muted', 'surface-sunken', 4.5],
  ['brand-fg', 'brand', 4.5],
  ['brand-fg', 'brand-hover', 4.5],
  ['brand', 'surface', 4.5],
  ['brand-soft-fg', 'brand-soft', 4.5],
  ['accent-fg', 'accent', 4.5],
  ['accent-soft-fg', 'accent-soft', 4.5],
  ['success-soft-fg', 'success-soft', 4.5],
  ['warning-soft-fg', 'warning-soft', 4.5],
  ['danger-soft-fg', 'danger-soft', 4.5],
  ['info-soft-fg', 'info-soft', 4.5],
  ['danger', 'surface', 4.5],
  ['border-strong', 'surface', 3],
  ['ring', 'surface', 3],
  ['ring', 'bg', 3],
]

describe.each(Object.entries(themes))('token contrast (%s)', (_name, tokens) => {
  it.each(PAIRS)('%s on %s >= %s:1', (fg, bg, min) => {
    expect(tokens[fg], `missing token ${fg}`).toBeDefined()
    expect(tokens[bg], `missing token ${bg}`).toBeDefined()
    expect(ratio(tokens[fg]!, tokens[bg]!)).toBeGreaterThanOrEqual(min)
  })
})
