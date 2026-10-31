// Generates src/api/schema.d.ts from openapi.json.
// The API exports int32 query/path parameters as ["integer","string"]; we narrow them (and decimal numbers) to integer/number
// so the TypeScript types say `number` (what the UI really sends).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const doc = JSON.parse(readFileSync(path.join(root, 'openapi.json'), 'utf8'))

const fix = (node) => {
  if (Array.isArray(node)) return node.forEach(fix)
  if (node && typeof node === 'object') {
    if (Array.isArray(node.type) && (node.type.includes('integer') || node.type.includes('number')) && node.type.includes('string')) {
      const base = node.type.includes('integer') ? 'integer' : 'number'
      const nullable = node.type.includes('null')
      node.type = nullable ? [base, 'null'] : base
      delete node.pattern
    }
    Object.values(node).forEach(fix)
  }
}
fix(doc)

const tmpDir = path.join(root, 'node_modules', '.tmp')
mkdirSync(tmpDir, { recursive: true })
const tmp = path.join(tmpDir, 'openapi.normalized.json')
writeFileSync(tmp, JSON.stringify(doc))
const bin = path.join(root, 'node_modules', 'openapi-typescript', 'bin', 'cli.js')
execFileSync(process.execPath, [bin, tmp, '-o', path.join(root, 'src', 'api', 'schema.d.ts')], { stdio: 'inherit' })
