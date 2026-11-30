/**
 * Pure parsing and normalization helpers for 5e-tools race/species records.
 *
 * No helper in this module performs I/O. The returned structures are consumed
 * by the Markdown builder and are intentionally straightforward to test.
 */
import {
  replaceFiveEToolsLinks,
  slug,
  stringValue,
  titleCase,
} from './mapperHelpers'

export { slug, titleCase }

/** A single species trait rendered for the vault-species fence. */
export interface SpeciesTrait {
  key: string
  name: string
  text: string
  level?: number
}

/** All normalized data needed to build a species Markdown note. */
export interface SpeciesMarkdownData {
  name: string
  source: string
  size: string
  speed: string
  creatureType: string | null
  darkvision: number | null
  traits: SpeciesTrait[]
}

const SIZE_LABELS: Readonly<Record<string, string>> = {
  T: 'Tiny',
  S: 'Small',
  M: 'Medium',
  L: 'Large',
  H: 'Huge',
  G: 'Gargantuan',
}

/**
 * Converts an array of 5e-tools size codes to a human-readable size string.
 *
 * @param codes Array of size-code strings (e.g. `['M']`, `['S', 'M']`).
 * @returns A label like `"Medium"` or `"Small or Medium"`.
 */
export function sizeLabel(codes: string[]): string {
  const labels = codes
    .map(c => SIZE_LABELS[c.toUpperCase()] ?? titleCase(c))
    .filter(Boolean)
  if (labels.length === 0) return 'Medium'
  if (labels.length === 1) return labels[0]
  return labels.slice(0, -1).join(', ') + ' or ' + labels[labels.length - 1]
}

/**
 * Converts an array of 5e-tools size codes to vault tag strings.
 *
 * @param codes Array of size-code strings.
 * @returns Tags like `['size/medium']`, one per unique size code.
 */
export function sizeTags(codes: string[]): string[] {
  return codes
    .map(c => SIZE_LABELS[c.toUpperCase()])
    .filter(Boolean)
    .map(label => `size/${label.toLowerCase()}`)
}

/**
 * Converts a 5e-tools `speed` field to a human-readable string.
 *
 * @param speed Raw 5e-tools `speed` field.
 * @returns Human-readable speed string.
 */
export function speedLabel(speed: unknown): string {
  if (typeof speed === 'number') return `${speed} ft.`
  if (!speed || typeof speed !== 'object' || Array.isArray(speed)) return '30 ft.'

  const s = speed as Record<string, unknown>
  const walk = typeof s.walk === 'number' ? s.walk : 30
  const parts: string[] = [`${walk} ft.`]

  const addSpeed = (key: string, value: unknown) => {
    if (typeof value === 'number' && value > 0) {
      parts.push(`${titleCase(key)} ${value} ft.`)
    } else if (value === true) {
      parts.push(`${titleCase(key)} ${walk} ft.`)
    }
  }

  for (const key of ['fly', 'swim', 'climb', 'burrow']) {
    if (key in s) addSpeed(key, s[key])
  }

  return parts.join(', ')
}

/**
 * Extracts the first creature type from the `creatureTypes` array.
 *
 * @param value Raw 5e-tools `creatureTypes` field.
 * @returns First creature type string, or null when absent.
 */
export function creatureTypeFromRecord(value: unknown): string | null {
  if (!Array.isArray(value) || value.length === 0) return null
  const first = value[0]
  return typeof first === 'string' && first.trim() ? first.trim().toLowerCase() : null
}

/**
 * Extracts the darkvision range from a species record.
 *
 * @param value Raw 5e-tools `darkvision` field.
 * @returns Number (feet) or null when absent.
 */
export function darkvisionFromRecord(value: unknown): number | null {
  return typeof value === 'number' && value > 0 ? value : null
}

/**
 * Generates the flat tags used to classify a species note.
 *
 * @param sizeCodes  5e-tools size codes from the record.
 * @param source     Canonical source code (e.g. `'SRD 5.2.1'`, `'XPHB'`).
 * @returns Ordered tags beginning with `species`.
 */
export function speciesTags(sizeCodes: string[], source: string): string[] {
  return ['species', ...sizeTags(sizeCodes), ...(source.toLowerCase().startsWith('srd') ? ['srd-5-2-1'] : [])]
}

/**
 * Converts all supported 5e-tools inline tags to readable Markdown text.
 *
 * @param value    Raw 5e-tools prose.
 * @param inTable  When true, pipe characters inside wiki links are escaped
 *                 as `\|` to prevent breaking Markdown table syntax.
 * @returns Markdown-safe human-readable prose.
 */
export function preprocessSpeciesTags(value: string, inTable = false): string {
  const linked = replaceFiveEToolsLinks(value)
  const processed = linked
    .replace(/\{@feat\s+([^|}]+)(?:\|[^|}]*)?(?:\s+\(([^)]+)\))?\}/gi, (_m: string, name: string, sub?: string) =>
      sub ? `${titleCase(name.trim())} (${sub.trim()})` : titleCase(name.trim()),
    )
    .replace(/\{@skill\s+([^|}]+)(?:\|[^}]*)?\}/gi, (_m: string, name: string) => titleCase(name.trim()))
    .replace(/\{@item\s+([^|}]+)(?:\|[^|}]*)?(?:\|([^}]+))?\}/gi, (_m: string, name: string, display?: string) =>
      display ? display.trim() : titleCase(name.trim()),
    )
    .replace(/\{@dice\s+([^}]+)\}/gi, (_m: string, dice: string) => dice.trim())
    .replace(/\{@damage\s+([^}]+)\}/gi, '$1')
    .replace(/\{@dc\s+([^}]+)\}/gi, 'DC $1')
    .replace(/\{@(?:b|bold)\s+([^}]+)\}/gi, '**$1**')
    .replace(/\{@(?:i|italic)\s+([^}]+)\}/gi, '*$1*')
    .replace(/\{@filter\s+([^|}]+)(?:\|[^}]*)?\}/gi, (_m: string, text: string) => text.trim())
    .replace(/\{@spell\s+([^|}]+)(?:\|[^|}]*)?(?:\|([^}]+))?\}/gi, (_m: string, name: string, display?: string) =>
      display ? display.trim() : titleCase(name.trim()),
    )
    .replace(/\{@condition\s+([^|}]+)(?:\|[^}]*)?\}/gi, (_m: string, name: string) => titleCase(name.trim()))
    .replace(/\{@action\s+([^|}]+)(?:\|[^}]*)?\}/gi, (_m: string, name: string) => titleCase(name.trim()))
    .replace(/\{@sense\s+([^|}]+)(?:\|[^}]*)?\}/gi, (_m: string, name: string) => titleCase(name.trim()))
    .replace(/\{@creature\s+([^|}]+)(?:\|[^}]*)?\}/gi, (_m: string, name: string) => titleCase(name.trim()))
    .replace(/\{@variantrule\s+([^|}]+)(?:\|[^|}]*)?(?:\|([^}]+))?\}/gi, (_m: string, name: string, display?: string) =>
      display ? display.trim() : titleCase(name.trim()),
    )
    .replace(/\{@class\s+([^|}]+)(?:\|[^}]*)?\}/gi, (_m: string, name: string) => titleCase(name.trim()))
    .replace(/\{@race\s+([^|}]+)(?:\|[^}]*)?\}/gi, (_m: string, name: string) => titleCase(name.trim()))
    .replace(/\{@background\s+([^|}]+)(?:\|[^}]*)?\}/gi, (_m: string, name: string) => titleCase(name.trim()))
    .replace(/\{@\w+\s+([^|}]+)(?:\|[^}]*)?\}/gi, (_m: string, text: string) => text.trim())

  if (inTable) {
    return processed.replace(/\[\[([^\]|]+)\|([^\]]*)\]\]/g, '[[$1\\|$2]]')
  }
  return processed
}

/**
 * Renders a 5e-tools entry tree for a species into plain Markdown prose.
 *
 * @param entry   A single entry value (string, list, table, entries, etc.)
 * @param depth   Heading depth for `entries` sections (default 3).
 * @returns Plain Markdown string.
 */
export function renderSpeciesEntry(entry: unknown, depth = 3): string {
  if (typeof entry === 'string') {
    return preprocessSpeciesTags(entry)
  }
  if (!entry || typeof entry !== 'object') return ''
  const e = entry as Record<string, unknown>

  if (e.type === 'list') {
    const items = Array.isArray(e.items) ? e.items : []
    if (e.style === 'list-hang-notitle') {
      return items
        .map(item => {
          if (!item || typeof item !== 'object') return renderSpeciesEntry(item, depth)
          const it = item as Record<string, unknown>
          if (it.type === 'item' && it.name) {
            const nameStr = preprocessSpeciesTags(String(it.name))
            const entryStr = preprocessSpeciesTags(stringValue(it.entry ?? it.entries) ?? '')
            return `- **${nameStr}** ${entryStr}`
          }
          return renderSpeciesEntry(item, depth)
        })
        .filter(Boolean)
        .join('\n')
    }
    return items
      .map(item => `- ${renderSpeciesEntry(item, depth)}`)
      .filter(s => s.trim() !== '-')
      .join('\n')
  }

  if (e.type === 'entries' || e.type === 'section') {
    const name = stringValue(e.name)
    const entries = Array.isArray(e.entries) ? e.entries : []
    const prefix = name ? `${'#'.repeat(depth)} ${preprocessSpeciesTags(name)}\n\n` : ''
    return prefix + entries.map((child: unknown) => renderSpeciesEntry(child, depth + 1)).filter(Boolean).join('\n\n')
  }

  if (e.type === 'table') {
    return renderSpeciesTable(e)
  }

  if (e.type === 'item') {
    const name = stringValue(e.name)
    const entryText = stringValue(e.entry)
    if (name && entryText) return `- **${preprocessSpeciesTags(name)}** ${preprocessSpeciesTags(entryText)}`
    if (entryText) return preprocessSpeciesTags(entryText)
    if (name) return preprocessSpeciesTags(name)
    return ''
  }

  if (typeof e.entry === 'string') return preprocessSpeciesTags(e.entry)
  if (Array.isArray(e.entries)) {
    return e.entries.map((child: unknown) => renderSpeciesEntry(child, depth)).filter(Boolean).join('\n\n')
  }

  return ''
}

/**
 * Renders a 5e-tools table as a Markdown table.
 */
function renderSpeciesTable(e: Record<string, unknown>): string {
  const caption = stringValue(e.caption)
  const colLabels = Array.isArray(e.colLabels) ? e.colLabels.map(String) : []
  const rows = Array.isArray(e.rows) ? e.rows : []

  const lines: string[] = []
  if (caption) lines.push(`**${preprocessSpeciesTags(caption)}**\n`)
  if (colLabels.length) {
    lines.push(`| ${colLabels.join(' | ')} |`)
    lines.push(`| ${colLabels.map(() => '---').join(' | ')} |`)
  }
  for (const row of rows) {
    const cells = Array.isArray(row)
      ? row.map(cell => {
          if (typeof cell === 'string') return preprocessSpeciesTags(cell, true)
          if (typeof cell === 'number') return String(cell)
          if (cell && typeof cell === 'object') {
            const c = cell as Record<string, unknown>
            if (typeof c.roll === 'object' && c.roll) {
              const r = c.roll as Record<string, unknown>
              return r.min !== undefined && r.max !== undefined ? `${r.min}-${r.max}` : String(c.roll)
            }
            return String(cell)
          }
          return ''
        })
      : []
    if (cells.length) lines.push(`| ${cells.join(' | ')} |`)
  }
  return lines.join('\n')
}

/** Regex patterns that signal a minimum character level in a trait name or text. */
const LEVEL_PATTERN = /\bcharacter level (\d+)\b/i

/**
 * Detects the minimum character level requirement from trait text, if present.
 *
 * @param text Rendered trait prose.
 * @returns Level number or undefined when not found.
 */
export function detectTraitLevel(text: string): number | undefined {
  const match = LEVEL_PATTERN.exec(text)
  if (!match) return undefined
  const level = parseInt(match[1], 10)
  return Number.isFinite(level) ? level : undefined
}

/**
 * Extracts named traits from a 5e-tools `entries` array.
 *
 * Each named `entries` block becomes one `SpeciesTrait`.
 * Top-level string entries or unnamed blocks are skipped.
 *
 * @param entries Raw 5e-tools `entries` array from a race record.
 * @returns Array of species traits.
 */
export function traitsFromEntries(entries: unknown): SpeciesTrait[] {
  if (!Array.isArray(entries)) return []

  const traits: SpeciesTrait[] = []

  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue
    const e = entry as Record<string, unknown>
    if ((e.type === 'entries' || e.type === 'section') && stringValue(e.name)) {
      const name = preprocessSpeciesTags(stringValue(e.name) ?? '')
      const key = slug(name, '_')
      const childEntries = Array.isArray(e.entries) ? e.entries : []
      const text = childEntries
        .map((child: unknown) => renderSpeciesEntry(child, 4))
        .filter(Boolean)
        .join('\n\n')
      if (!text) continue
      const level = detectTraitLevel(text)
      const trait: SpeciesTrait = { key, name, text }
      if (level !== undefined) trait.level = level
      traits.push(trait)
    }
  }

  return traits
}
