import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'
import { brand } from '@/config/brand'

/**
 * Sets document.title and, after a client-side navigation, moves focus to the page h1
 * (plan 8.3). The first page load keeps natural focus so the skip link stays first in tab order.
 * React Router gives the initial entry the key 'default'.
 */
export function usePageTitle(title: string) {
  const ref = useRef<HTMLHeadingElement>(null)
  const { key } = useLocation()

  useEffect(() => {
    document.title = `${title} | ${brand.name}`
  }, [title])

  useEffect(() => {
    if (key !== 'default') ref.current?.focus({ preventScroll: false })
  }, [key])

  return ref
}
