/** Absence type colour tokens from the API, mapped to design-token classes (never literal colours). */
export interface TokenStyle {
  /** solid swatch / calendar bar */
  bar: string
  /** soft chip background + text */
  chip: string
}

const MUTED: TokenStyle = {
  bar: 'bg-line-strong',
  chip: 'bg-sunken text-muted ring-1 ring-line ring-inset',
}

const STYLES: Record<string, TokenStyle> = {
  brand: { bar: 'bg-brand', chip: 'bg-brand-soft text-brand-soft-fg' },
  accent: { bar: 'bg-accent', chip: 'bg-accent-soft text-accent-soft-fg' },
  danger: { bar: 'bg-danger', chip: 'bg-danger-soft text-danger-soft-fg' },
  info: { bar: 'bg-info', chip: 'bg-info-soft text-info-soft-fg' },
  success: { bar: 'bg-success', chip: 'bg-success-soft text-success-soft-fg' },
  warning: { bar: 'bg-warning', chip: 'bg-warning-soft text-warning-soft-fg' },
  muted: MUTED,
}

export const tokenStyle = (token: string): TokenStyle => STYLES[token] ?? MUTED
