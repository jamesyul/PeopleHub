import '@testing-library/jest-dom/vitest'

// jsdom has no matchMedia (used by the theme provider)
if (!window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia
}
