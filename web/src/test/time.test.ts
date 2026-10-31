import { beforeAll, describe, expect, it } from 'vitest'
import i18n from '@/lib/i18n'
import {
  addDays,
  elapsedSeconds,
  formatClock,
  formatMinutes,
  fromZonedInput,
  mondayOf,
  monthRange,
  safeZone,
  sourceForWidth,
  toZonedInput,
  weekDays,
} from '@/lib/time'

beforeAll(async () => {
  await i18n.changeLanguage('en')
})

describe('minutes and clock formatting (h:mm)', () => {
  it('formats minutes as h:mm with a padded minute part', () => {
    expect(formatMinutes(0)).toBe('0:00')
    expect(formatMinutes(5)).toBe('0:05')
    expect(formatMinutes(125)).toBe('2:05')
    expect(formatMinutes(2400)).toBe('40:00') // no thousands separator, hours keep growing
    expect(formatMinutes(-30)).toBe('0:00')
    expect(formatMinutes(59.6)).toBe('1:00')
  })

  it('formats the live timer as h:mm:ss', () => {
    expect(formatClock(0)).toBe('0:00:00')
    expect(formatClock(3725)).toBe('1:02:05')
    expect(formatClock(-4)).toBe('0:00:00')
  })

  it('uses the active locale digits (Spanish keeps the same shape)', async () => {
    await i18n.changeLanguage('es')
    expect(formatMinutes(125)).toBe('2:05')
    await i18n.changeLanguage('en')
  })
})

describe('elapsed timer from server time', () => {
  const start = '2026-10-31T08:00:00Z'
  const serverNow = '2026-10-31T10:00:00Z'

  it('is server now minus start at the moment of the fetch', () => {
    expect(elapsedSeconds(start, serverNow, 1_000_000, 1_000_000)).toBe(7200)
  })

  it('keeps counting with the local clock after the fetch', () => {
    expect(elapsedSeconds(start, serverNow, 1_000_000, 1_000_000 + 65_000)).toBe(7265)
  })

  it('ignores a device clock set far from the server (only the delta since the fetch counts)', () => {
    const wrongDeviceClock = Date.UTC(2031, 0, 1)
    expect(elapsedSeconds(start, serverNow, wrongDeviceClock, wrongDeviceClock + 10_000)).toBe(7210)
  })

  it('never goes negative', () => {
    expect(elapsedSeconds(serverNow, start, 5, 3)).toBe(0)
  })
})

describe('source by viewport', () => {
  it('sends Mobile below 640 px and Web from 640 px', () => {
    expect(sourceForWidth(390)).toBe('Mobile')
    expect(sourceForWidth(639)).toBe('Mobile')
    expect(sourceForWidth(640)).toBe('Web')
    expect(sourceForWidth(1280)).toBe('Web')
  })
})

describe('date helpers (no time zone drift)', () => {
  it('finds the Monday of a week and the 7 days', () => {
    expect(mondayOf('2026-10-31')).toBe('2026-10-26') // Saturday
    expect(mondayOf('2026-10-26')).toBe('2026-10-26')
    expect(mondayOf('2026-11-01')).toBe('2026-10-26') // Sunday belongs to the week before
    expect(weekDays('2026-10-26')).toHaveLength(7)
    expect(weekDays('2026-10-26')[6]).toBe('2026-11-01')
  })

  it('adds days across month, year and DST changes', () => {
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30') // EU DST starts 29 March
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('gives the first and last day of a month', () => {
    expect(monthRange(2026, 2)).toEqual({ from: '2026-02-01', to: '2026-02-28' })
    expect(monthRange(2026, 12)).toEqual({ from: '2026-12-01', to: '2026-12-31' })
  })
})

describe('time zone conversions', () => {
  it('shows a UTC instant in the work zone, summer and winter', () => {
    expect(toZonedInput('2026-07-01T08:00:00Z', 'Europe/Madrid')).toBe('2026-07-01T10:00')
    expect(toZonedInput('2026-12-01T08:00:00Z', 'Europe/Madrid')).toBe('2026-12-01T09:00')
  })

  it('turns wall-clock input back into UTC, summer and winter', () => {
    expect(fromZonedInput('2026-07-01T10:00', 'Europe/Madrid')).toBe('2026-07-01T08:00:00.000Z')
    expect(fromZonedInput('2026-12-01T09:00', 'Europe/Madrid')).toBe('2026-12-01T08:00:00.000Z')
  })

  it('round-trips and handles the work date near midnight', () => {
    const iso = '2026-10-30T22:30:00.000Z'
    expect(fromZonedInput(toZonedInput(iso, 'Europe/Madrid'), 'Europe/Madrid')).toBe(iso)
  })

  it('falls back to the browser zone when the name is unknown', () => {
    expect(safeZone('Mars/Olympus')).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone)
    expect(safeZone('Europe/Madrid')).toBe('Europe/Madrid')
  })
})
