// Draws the PeopleHub hub mark (same geometry as public/favicon.svg and BrandMark) into PNG icons for the
// web manifest. No dependencies: tiny rasteriser (4x4 supersampling) + PNG writer on node:zlib.
// Usage: node scripts/gen-icons.mjs   (writes public/icons/*.png)
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { deflateSync } from 'node:zlib'

const out = path.resolve(import.meta.dirname, '../public/icons')
mkdirSync(out, { recursive: true })

const BRAND = [0x0f, 0x76, 0x6e]
const WHITE = [0xff, 0xff, 0xff]
const AMBER = [0xf5, 0x9e, 0x0b]

const centre = [16, 16]
const nodes = [
  [8.5, 10.5],
  [23.5, 10.5],
  [16, 25],
]

function distToSegment(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax
  const dy = by - ay
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

/** Colour of the mark at a point of the 32x32 design grid, or null outside the tile. */
function colourAt(x, y, { rounded }) {
  if (rounded) {
    // rounded square, radius 8
    const cx = Math.min(Math.max(x, 8), 24)
    const cy = Math.min(Math.max(y, 8), 24)
    if (x < 0 || y < 0 || x > 32 || y > 32 || Math.hypot(x - cx, y - cy) > 8) return null
  }
  if (Math.hypot(x - centre[0], y - centre[1]) <= 3.4) return AMBER
  if (nodes.some(([nx, ny]) => Math.hypot(x - nx, y - ny) <= 2.6)) return WHITE
  if (nodes.some((n) => distToSegment(x, y, centre, n) <= 1)) return WHITE
  return BRAND
}

function render(size, { rounded, scale }) {
  const SS = 4
  const px = Buffer.alloc(size * size * 4)
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let sj = 0; sj < SS; sj++) {
        for (let si = 0; si < SS; si++) {
          // map the pixel sample into the 32-unit design grid, shrunk around the centre by `scale`
          const u = ((i + (si + 0.5) / SS) / size) * 32
          const v = ((j + (sj + 0.5) / SS) / size) * 32
          const x = (u - 16) / scale + 16
          const y = (v - 16) / scale + 16
          const c = colourAt(x, y, { rounded })
          if (c === null) {
            if (!rounded) {
              // maskable: the whole canvas is brand colour behind the shrunk mark
              r += BRAND[0]
              g += BRAND[1]
              b += BRAND[2]
              a += 255
            }
            continue
          }
          r += c[0]
          g += c[1]
          b += c[2]
          a += 255
        }
      }
      const n = SS * SS
      const o = (j * size + i) * 4
      const alpha = a / n
      px[o] = alpha ? Math.round(r / (a / 255)) : 0
      px[o + 1] = alpha ? Math.round(g / (a / 255)) : 0
      px[o + 2] = alpha ? Math.round(b / (a / 255)) : 0
      px[o + 3] = Math.round(alpha)
    }
  }
  return px
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = (buf) => {
  let c = 0xffffffff
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}
function png(size, pixels) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  const rows = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) {
    rows[y * (size * 4 + 1)] = 0 // filter: none
    pixels.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const files = [
  ['icon-192.png', 192, { rounded: true, scale: 1 }],
  ['icon-512.png', 512, { rounded: true, scale: 1 }],
  // maskable: full-bleed square, mark inside the central 80 % safe zone
  ['icon-maskable-512.png', 512, { rounded: false, scale: 0.78 }],
  ['apple-touch-icon.png', 180, { rounded: false, scale: 0.86 }],
]
for (const [name, size, opts] of files) {
  writeFileSync(path.join(out, name), png(size, render(size, opts)))
  console.log('wrote', name)
}
