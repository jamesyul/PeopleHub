import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { formatCurrency, formatNumber } from '@/lib/format'
import i18n from '@/lib/i18n'

describe('i18n key parity', () => {
  it('en and es have the same keys (tools/check-i18n.mjs)', () => {
    const script = path.resolve(import.meta.dirname, '../../../tools/check-i18n.mjs')
    const out = execFileSync(process.execPath, [script], { encoding: 'utf8' })
    expect(out).toMatch(/passed/)
  })
})

describe('Intl helpers', () => {
  it('follow the active locale and keep html lang in sync', async () => {
    await i18n.changeLanguage('es')
    expect(formatNumber(1234.5)).toBe(new Intl.NumberFormat('es').format(1234.5))
    expect(formatCurrency(10, 'EUR')).toContain('10,00')
    expect(document.documentElement.lang).toBe('es')
    await i18n.changeLanguage('en')
    expect(formatCurrency(10, 'EUR')).toContain('10.00')
    expect(document.documentElement.lang).toBe('en')
  })
})
