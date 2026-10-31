#!/usr/bin/env node
// Compares the en and es translation files of the web app and fails on:
//  - a namespace file that exists in one language only
//  - a key that exists in one language only (plural suffixes are normalized: es needs _many, en does not)
//  - an empty value
//  - {{placeholders}} that differ between languages
//  - a literal t("key") / t("ns:key") in web/src that does not exist in en (template-string keys are only counted)
// Usage: node tools/check-i18n.mjs [localesDir]   (default: web/src/locales next to this script's repo root)
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(process.argv[2] ?? path.join(here, '..', 'web', 'src', 'locales'))
const LANGS = ['en', 'es']
const PLURAL = /_(zero|one|two|few|many|other)$/

/** Flatten nested JSON to { 'a.b.c': 'text' }, with plural suffixes removed from the key. */
function flatten(obj, prefix = '', out = new Map()) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix + k.replace(PLURAL, '')
    if (v !== null && typeof v === 'object') flatten(v, key + '.', out)
    else out.set(key, [...(out.get(key) ?? []), String(v)])
  }
  return out
}

const placeholders = (texts) =>
  [...new Set(texts.flatMap((t) => [...t.matchAll(/\{\{\s*([\w.]+)[\s,}]/g)].map((m) => m[1])))].sort().join(',')

const errors = []
const files = Object.fromEntries(
  LANGS.map((l) => [l, existsSync(path.join(root, l)) ? readdirSync(path.join(root, l)).filter((f) => f.endsWith('.json')) : []]),
)
const all = new Set(LANGS.flatMap((l) => files[l]))

for (const file of [...all].sort()) {
  const maps = {}
  for (const lang of LANGS) {
    if (!files[lang].includes(file)) {
      errors.push(`${lang}/${file}: file missing`)
      continue
    }
    maps[lang] = flatten(JSON.parse(readFileSync(path.join(root, lang, file), 'utf8')))
    for (const [key, texts] of maps[lang]) {
      if (texts.some((t) => t.trim() === '')) errors.push(`${lang}/${file}: empty value for "${key}"`)
    }
  }
  if (!maps.en || !maps.es) continue
  for (const key of maps.en.keys()) if (!maps.es.has(key)) errors.push(`es/${file}: missing key "${key}"`)
  for (const key of maps.es.keys()) if (!maps.en.has(key)) errors.push(`en/${file}: missing key "${key}"`)
  for (const [key, enTexts] of maps.en) {
    const esTexts = maps.es.get(key)
    if (esTexts && placeholders(enTexts) !== placeholders(esTexts)) {
      errors.push(`${file}: placeholders differ for "${key}" (en: ${placeholders(enTexts)} / es: ${placeholders(esTexts)})`)
    }
  }
}

// ---- keys used in code must exist in en (PLAN 8.1) ---------------------------------------------
// Literal t('key'), t('ns:key') and t('key', { ns: 'x' }) are checked; the default namespace is the
// first argument of the file's useTranslation(...). Template-string keys are dynamic: only counted.
const srcDir = path.resolve(root, '..')
const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name)
    if (d.isDirectory()) return d.name === 'test' || d.name === 'locales' ? [] : walk(p)
    return /\.tsx?$/.test(d.name) && !/\.d\.ts$|\.test\./.test(d.name) ? [p] : []
  })
const enCache = new Map()
const enKeys = (ns) => {
  if (!enCache.has(ns)) {
    const f = path.join(root, 'en', `${ns}.json`)
    enCache.set(ns, existsSync(f) ? flatten(JSON.parse(readFileSync(f, 'utf8'))) : null)
  }
  return enCache.get(ns)
}
// flatten() strips plural suffixes, so a plural key matches by its base name
let dynamic = 0
let checked = 0
if (existsSync(srcDir) && path.basename(root) === 'locales') {
  for (const file of walk(srcDir)) {
    const src = readFileSync(file, 'utf8')
    // default namespace = first argument of the nearest preceding useTranslation(...) in the file
    const hooks = [...src.matchAll(/useTranslation\(\s*(\[[^\]]*\]|'[^']*')/g)].map((h) => ({
      at: h.index,
      ns: [...h[1].matchAll(/'([^']+)'/g)][0]?.[1] ?? 'common',
    }))
    const nsAt = (i) => hooks.filter((h) => h.at < i).at(-1)?.ns ?? 'common'
    const rel = path.relative(srcDir, file).replaceAll('\\', '/')
    dynamic += [...src.matchAll(/\bt\(\s*`[^`]*\$\{/g)].length
    for (const m of src.matchAll(/\bt\(\s*(['"])([^'"\n]+)\1([^)]{0,200})/g)) {
      let [, , key, rest] = m
      let ns = /\bns:\s*'([^']+)'/.exec(rest)?.[1] ?? nsAt(m.index)
      if (key.includes(':')) [ns, key] = key.split(':')
      checked++
      const keys = enKeys(ns)
      if (!keys) errors.push(`${rel}: t('${key}') uses unknown namespace "${ns}"`)
      else if (!keys.has(key) && ![...keys.keys()].some((k) => k.startsWith(key + '.')))
        errors.push(`${rel}: t('${key}') not found in en/${ns}.json`)
    }
    // menu config labels live in the shell namespace
    for (const m of src.matchAll(/labelKey:\s*'([^']+)'/g)) {
      checked++
      if (!enKeys('shell')?.has(m[1])) errors.push(`${rel}: labelKey '${m[1]}' not found in en/shell.json`)
    }
  }
}

if (errors.length > 0) {
  console.error(`i18n check FAILED (${errors.length} problem${errors.length === 1 ? '' : 's'}):`)
  for (const e of errors) console.error(`  - ${e}`)
  process.exit(1)
}
console.log(
  `i18n check passed: ${all.size} namespaces, en/es keys match; ${checked} literal keys used in code exist; ${dynamic} dynamic (template) keys not checked.`,
)
