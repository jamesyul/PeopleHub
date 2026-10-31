import { readFileSync } from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { brand } from './src/config/brand.ts'

/** Backend (ASP.NET Core) HTTPS port: the only place it is defined. */
const API_TARGET = 'https://localhost:7180'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      // MSW worker is served only by the dev server; it is not in public/, so it never reaches dist/
      name: 'msw-worker-dev',
      apply: 'serve',
      configureServer(server) {
        server.middlewares.use('/mockServiceWorker.js', (_req, res) => {
          res.setHeader('Content-Type', 'text/javascript')
          res.end(
            readFileSync(path.resolve(import.meta.dirname, 'dev-assets/mockServiceWorker.js')),
          )
        })
      },
    },
    {
      // index.html static text takes the app name from src/config/brand.ts
      name: 'brand-html',
      transformIndexHtml: (html) => html.replaceAll('%APP_NAME%', brand.name),
    },
  ],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  server: {
    proxy: { '/api': { target: API_TARGET, secure: false, changeOrigin: true } },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
})
