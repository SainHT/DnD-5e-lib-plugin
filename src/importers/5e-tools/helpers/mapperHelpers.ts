/**
 * Central mapper helpers and normalization utilities shared across all 5etools entity mappers.
 */
import { bodyHash } from '../../../compendium'

/** Canonical ability names mapped from standard 3-letter abbreviations. */
export const ABILITY_NAMES: Readonly<Record<string, string>> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
}

/**
 * Computes a deterministic SHA-256 export hash for generated content.
 *
 * @param body Note body to hash.
 * @returns SHA-256 fingerprint prefixed with `sha256-`.
 */
export function exportHash(body: string): Promise<string> {
  return bodyHash(body)
}

/**
 * Normalizes a 5etools `casterProgression` string to the value expected by the rules library.
 * - Full casters (`"full"`) map to `"1"`.
 * - `"artificer"` maps to `"1/2-2024"` on every class except the Artificer itself.
 * - `"1/2"` maps to `"1/2-2024"` when the class's Spellcasting arrives at level 1, and `"1/2"` otherwise.
 */
export function normalizeCasterProgression(
  progression: unknown,
  className?: string,
  spellcastingLevel?: number | null,
): unknown {
  if (progression === 'full') return '1'
  if (progression === 'artificer') {
    return className?.trim().toLowerCase() === 'artificer' ? 'artificer' : '1/2-2024'
  }
  if (progression === '1/2' && spellcastingLevel === 1) {
    return '1/2-2024'
  }
  return progression
}

export function normalizeVaultSkillName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, '_')
}

export function isUnknownArray(value: unknown): value is unknown[] {
  return Array.isArray(value)
}

export function normalizeVaultSkillList(value: unknown): unknown {
  return isUnknownArray(value)
    ? value.map(skill => (typeof skill === 'string' ? normalizeVaultSkillName(skill) : skill))
    : value
}

/**
 * Resolves the canonical source label for a 5etools record.
 *
 * @param record Raw 5etools record.
 * @returns Trimmed source or `'unknown'`.
 */
export function sourceForRecord(record: Record<string, unknown>): string {
  return stringValue(record.source) ?? 'unknown'
}

/**
 * Returns a trimmed string value, or null if empty or non-string.
 *
 * @param value Candidate unknown value.
 * @returns Trimmed non-empty string or null.
 */
export function stringValue(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

/**
 * Reads the first non-empty string among candidate values.
 *
 * @param candidates Candidate unknown values.
 * @returns First trimmed string, or null.
 */
export function firstString(...candidates: unknown[]): string | null {
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim()
  }
  return null
}

/**
 * Reads the first finite number among candidate values (including numeric strings).
 *
 * @param candidates Candidate unknown values.
 * @returns First finite number, or null.
 */
export function firstNumber(...candidates: unknown[]): number | null {
  for (const candidate of candidates) {
    if (typeof candidate === 'number' && Number.isFinite(candidate)) return candidate
    if (typeof candidate === 'string' && candidate.trim()) {
      const parsed = Number(candidate.trim())
      if (Number.isFinite(parsed)) return parsed
    }
  }
  return null
}

/**
 * Converts a label into a clean lowercase slug.
 * Removes apostrophes and replaces non-alphanumeric characters with the chosen delimiter.
 *
 * @param value Display text.
 * @param delimiter Delimiter character (default `-`).
 * @returns Clean slug string.
 */
export function slug(value: string, delimiter: '-' | '_' = '-'): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, delimiter)
    .replace(new RegExp(`^\\${delimiter}+|\\${delimiter}+$`, 'g'), '')
}

/**
 * Formats a title-cased string while preserving hyphen and slash separation.
 *
 * @param value Raw string.
 * @returns Title-cased text.
 */
export function titleCase(value: string): string {
  return value
    .split(/\s+/)
    .map(word => word ? `${word.charAt(0).toUpperCase()}${word.slice(1).toLowerCase()}` : '')
    .join(' ')
}

const LINK_TAG_FOLDERS: Readonly<Record<string, string>> = {
  spell: 'spells',
  condition: 'conditions',
  creature: 'bestiary',
  feat: 'feats',
  variantrule: 'variant-rules',
}

/**
 * Generates a URL and filename safe slug for a note.
 *
 * @param name Note title or record name.
 * @returns Sluggified string safe for vault note filenames.
 */
export function slugForNote(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/['’]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'unnamed'
  )
}

/**
 * Formats a 5etools reference tag body (`<name>[|<source>[|<display>]]`)
 * as an Obsidian wiki link or plain text for unsupported tags.
 *
 * @param tag Tag name without the `@` prefix (e.g. `spell`, `condition`, `item`).
 * @param content Raw tag body after the tag name.
 * @returns Formatted wiki link or plain-text label.
 */
export function fiveEToolsTagLink(tag: string, content: string): string {
  const segments = content.split('|')
  const baseName = segments[0]?.trim() ?? ''
  if (!baseName) return ''
  const label = segments[2]?.trim() || baseName
  const key = tag.trim().toLowerCase()
  const fileSlug = slugForNote(baseName)
  if (key === 'item') return `[[${fileSlug}|${label}]]`
  const folder = LINK_TAG_FOLDERS[key]
  return folder ? `[[${folder}/${fileSlug}|${label}]]` : label
}

/**
 * Replaces 5etools reference tags (`{@spell ...}`, `{@condition ...}`, etc.)
 * with Obsidian wiki links, keeping the original or display text as the label.
 *
 * @param value Raw 5etools prose.
 * @returns Text with supported reference tags converted to wiki links.
 */
export function replaceFiveEToolsLinks(value: string): string {
  return value.replace(
    /\{@(spell|condition|creature|feat|variantrule|item)\s+([^}]+)\}/gi,
    (_match, tag: string, content: string) => fiveEToolsTagLink(tag, content),
  )
}

export interface PreprocessTagsOptions {
  /** Convert supported reference tags (`@spell`, `@condition`, etc.) into Obsidian wikilinks. Default `true`. */
  links?: boolean
  /** When `links` is `false`, still convert `@condition` tags into `[[Condition]]` wikilinks. */
  linkConditions?: boolean
  /** Escape `|` inside `[[target|label]]` wikilinks for Markdown table cells. */
  inTable?: boolean
  /** Prefix `@dc` tags with `DC `. Default `true`. */
  dcPrefix?: boolean
  /** Title-case non-linked `@skill`, `@action`, `@sense`, `@class`, `@race`, `@background` tags. */
  titleCaseTags?: boolean
  /** Enable monster-specific tags (`@atk`, `@atkr`, `@recharge`, `@hit`, `@h`, `@actSave*`). */
  monster?: boolean
  /** Whitespace normalization mode (`'collapse'` collapses all whitespace; `'spaces'` collapses horizontal spaces). */
  normalizeWhitespace?: 'collapse' | 'spaces' | false
}

/**
 * Converts 5etools inline tags into readable Markdown or plain text.
 *
 * @param value Raw 5etools prose.
 * @param options Formatting options for links, tables, monster tags, and whitespace.
 * @returns Cleaned Markdown prose.
 */
export function preprocessTags(value: string, options: PreprocessTagsOptions = {}): string {
  const {
    links = true,
    linkConditions = false,
    inTable = false,
    dcPrefix = true,
    titleCaseTags = false,
    monster = false,
    normalizeWhitespace = false,
  } = options

  let result = links ? replaceFiveEToolsLinks(value) : value

  if (monster) {
    result = result
      .replace(/\{@atkr\s+(m,r|r,m)\}/gi, '*Melee Attack Roll or Ranged Attack Roll:*')
      .replace(/\{@atkr\s+m\}/gi, '*Melee Attack Roll:*')
      .replace(/\{@atkr\s+r\}/gi, '*Ranged Attack Roll:*')
      .replace(/\{@atk\s+(mw,rw|rw,mw|ms,rs|rs,ms)\}/gi, '*Melee Attack Roll or Ranged Attack Roll:*')
      .replace(/\{@atk\s+(mw|ms)\}/gi, '*Melee Attack Roll:*')
      .replace(/\{@atk\s+(rw|rs)\}/gi, '*Ranged Attack Roll:*')
      .replace(/\{@recharge(?:\s+([^}]+))?\}/gi, (_m, val?: string) => `(Recharge ${val?.trim() || '6'})`)
      .replace(/\{@hit\s+([+-]?\d+)\}/gi, (_m, num: string) => `${num.startsWith('+') || num.startsWith('-') ? '' : '+'}${num}`)
      .replace(/\{@h\}/gi, '*Hit:* ')
      .replace(/\{@actSave\s+([^}]+)\}/gi, (_m, ability: string) => `*${abilityName(ability)} Saving Throw:*`)
      .replace(/\{@actSaveFail\}/gi, '*Failure:*')
      .replace(/\{@actSaveSuccessOrFail\}/gi, '')
      .replace(/\{@actSaveSuccess\}/gi, '*Success:*')
  }

  if (!links && linkConditions) {
    result = result.replace(/\{@condition\s+([^}]+)\}/gi, (_m, body: string) => {
      const segments = body.split('|')
      const base = segments[0]?.trim() ?? ''
      const label = segments[2]?.trim() || base
      return label === base ? `[[${base}]]` : `[[${base}|${label}]]`
    })
  }

  result = result
    .replace(/\{@scaledamage\s+([^|}]+)\|[^|}]+\|([^}]+)\}/gi, '$2')
    .replace(/\{@damage\s+([^}]+)\}/gi, '$1')
    .replace(/\{@dice\s+([^}]+)\}/gi, (_m, dice: string) => dice.trim())
    .replace(/\{@chance\s+([^}]+)\}/gi, '$1%')
    .replace(/\{@dc\s+([^}]+)\}/gi, (_m, dc: string) => (dcPrefix ? `DC ${dc.trim()}` : dc.trim()))
    .replace(/\{@hit\s+([^}]+)\}/gi, '$1')
    .replace(/\{@(?:b|bold)\s+([^}]+)\}/gi, '**$1**')
    .replace(/\{@(?:i|italic)\s+([^}]+)\}/gi, '*$1*')
    .replace(/\{@itemProperty\s+([^|}]+)(?:\|[^|}]*)?(?:\|([^}]+))?\}/gi, (_m, code: string, display?: string) =>
      display?.trim() || code.trim(),
    )
    .replace(/\{@quickref\s+([^}]+)\}/gi, (_m, body: string) => {
      const segments = body.split('|')
      return segments[4]?.trim() || segments[0]?.trim() || ''
    })
    .replace(/\{@(?:filter|book|5etools|link)\s+([^|}]+)(?:\|[^}]*)?\}/gi, (_m, text: string) => text.trim())
    .replace(/\{@(?:skill|action|sense|class|race|background)\s+([^|}]+)(?:\|[^}]*)?\}/gi, (_m, name: string) =>
      titleCaseTags ? titleCase(name.trim()) : name.trim(),
    )
    .replace(/\{@([^|\s}]+)\s+([^}]+)\}/gi, (_m, _tag: string, body: string) => {
      const segments = body.split('|')
      const base = segments[0]?.trim() ?? ''
      const display = segments[2]?.trim()
      return display || base
    })

  if (inTable) {
    result = result.replace(/\[\[([^\]|]+)\|([^\]]*)\]\]/g, '[[$1\\|$2]]')
  }

  if (normalizeWhitespace === 'collapse') {
    result = result.replace(/\s+/g, ' ').trim()
  } else if (normalizeWhitespace === 'spaces') {
    result = result.replace(/[ \t]+/g, ' ').trim()
  }

  if (monster) {
    result = result.replace(/:\s+\./g, ':.')
  }

  return result
}

/**
 * Renders a 5etools entry tree (strings, lists, tables, sections) into Markdown prose.
 *
 * @param entry Raw 5etools entry node.
 * @param depth Heading depth for nested `entries`/`section` nodes.
 * @param options Tag preprocessing options.
 * @returns Rendered Markdown string.
 */
export function renderEntry(entry: unknown, depth = 3, options: PreprocessTagsOptions = {}): string {
  if (typeof entry === 'string') {
    return preprocessTags(entry, options)
  }
  if (!entry || typeof entry !== 'object') return ''
  const e = entry as Record<string, unknown>

  if (e.type === 'list') {
    const items = Array.isArray(e.items) ? e.items : []
    if (e.style === 'list-hang-notitle') {
      return items
        .map(item => {
          if (!item || typeof item !== 'object') return renderEntry(item, depth, options)
          const it = item as Record<string, unknown>
          if (it.type === 'item' && it.name) {
            const nameStr = preprocessTags(String(it.name), options)
            const entryStr = preprocessTags(stringValue(it.entry ?? it.entries) ?? '', options)
            return `- **${nameStr}** ${entryStr}`
          }
          return renderEntry(item, depth, options)
        })
        .filter(Boolean)
        .join('\n')
    }
    return items
      .map(item => `- ${renderEntry(item, depth, options)}`)
      .filter(s => s.trim() !== '-')
      .join('\n')
  }

  if (e.type === 'entries' || e.type === 'section') {
    const name = stringValue(e.name)
    const entries = Array.isArray(e.entries) ? e.entries : []
    const prefix = name ? `${'#'.repeat(depth)} ${preprocessTags(name, options)}\n\n` : ''
    return prefix + entries.map(child => renderEntry(child, depth + 1, options)).filter(Boolean).join('\n\n')
  }

  if (e.type === 'table') {
    return renderTable(e, options)
  }

  if (e.type === 'item') {
    const name = stringValue(e.name)
    const entryText = stringValue(e.entry)
    if (name && entryText) {
      return `- **${preprocessTags(name, options)}** ${preprocessTags(entryText, options)}`
    }
    if (entryText) return preprocessTags(entryText, options)
    if (name) return preprocessTags(name, options)
    return ''
  }

  if (typeof e.entry === 'string') return preprocessTags(e.entry, options)
  if (Array.isArray(e.entries)) {
    return e.entries.map((child: unknown) => renderEntry(child, depth, options)).filter(Boolean).join('\n\n')
  }

  return ''
}

/**
 * Renders a 5etools table entry as a Markdown table.
 *
 * @param e Raw 5etools table node.
 * @param options Tag preprocessing options.
 * @returns Rendered Markdown table.
 */
export function renderTable(e: Record<string, unknown>, options: PreprocessTagsOptions = {}): string {
  const caption = stringValue(e.caption)
  const colLabels = Array.isArray(e.colLabels) ? e.colLabels.map(String) : []
  const rows = Array.isArray(e.rows) ? e.rows : []

  const lines: string[] = []
  if (caption) lines.push(`**${preprocessTags(caption, options)}**\n`)
  if (colLabels.length) {
    lines.push(`| ${colLabels.join(' | ')} |`)
    lines.push(`| ${colLabels.map(() => '---').join(' | ')} |`)
  }
  for (const row of rows) {
    const cells = Array.isArray(row)
      ? row.map(cell => {
          if (typeof cell === 'string') return preprocessTags(cell, { ...options, inTable: true })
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

/**
 * Formats a full ability name from a 5etools abbreviation.
 *
 * @param value Raw abbreviation (e.g. 'str', 'dex').
 * @returns Full name ('Strength', 'Dexterity') or title-cased fallback.
 */
export function abilityName(value: unknown): string {
  const key = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return ABILITY_NAMES[key] ?? titleCase(key)
}
