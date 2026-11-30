/**
 * Pure parsing and normalization helpers for 5e-tools background records.
 *
 * No helper in this module performs I/O. The returned structures are consumed
 * by the Markdown builder and are intentionally straightforward to test.
 */
import {
  ABILITY_NAMES,
  replaceFiveEToolsLinks,
  slug,
  stringValue,
  titleCase,
} from './mapperHelpers'

export { slug, titleCase }


/** A background trait (overview summary + optional named sections). */
export interface BackgroundTrait {
  key: string
  name?: string
  text: string
}

export interface BackgroundMarkdownData {
  name: string
  source: string
  abilities: string[]
  originFeat: string | null
  skillProficiencies: string[]
  rawAbility: unknown
  rawSkillProficiencies: unknown
  rawToolProficiencies: unknown
  rawStartingEquipment: unknown
  traits: BackgroundTrait[]
}

/**
 * Generates the flat tags used to classify a background note.
 *
 * @param abilities  Lowercase ability abbreviations offered by this background.
 * @param originFeat Display name of the origin feat, or null.
 * @param source     Canonical source code (e.g. `'SRD 5.2.1'`, `'XPHB'`).
 * @returns Ordered tags beginning with `background`.
 */
export function backgroundTags(abilities: string[], originFeat: string | null, source: string): string[] {
  const tags: string[] = ['background']
  for (const ability of abilities) {
    tags.push(`ability/${ability}`)
  }
  if (originFeat) {
    tags.push(`feat/${slug(originFeat)}`)
  }
  if (source.toLowerCase().startsWith('srd')) {
    tags.push('srd-5-2-1')
  }
  return tags
}

/**
 * Extracts the sorted, deduplicated lowercase ability abbreviations from a
 * 5e-tools `ability` array (choose.weighted.from entries).
 *
 * @param value Raw 5e-tools `ability` field.
 * @returns Sorted unique ability keys, or empty array when absent.
 */
export function abilitiesFromRecord(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue
    const e = entry as Record<string, unknown>
    if (e.choose && typeof e.choose === 'object') {
      const choose = e.choose as Record<string, unknown>
      if (choose.weighted && typeof choose.weighted === 'object') {
        const weighted = choose.weighted as Record<string, unknown>
        const from = Array.isArray(weighted.from) ? weighted.from : []
        for (const ab of from) {
          if (typeof ab === 'string' && ABILITY_NAMES[ab.toLowerCase()]) {
            seen.add(ab.toLowerCase())
          }
        }
      }
      if (Array.isArray(choose.from)) {
        for (const ab of choose.from) {
          if (typeof ab === 'string' && ABILITY_NAMES[ab.toLowerCase()]) {
            seen.add(ab.toLowerCase())
          }
        }
      }
    }
    // Direct ability-key entries (older format): { cha: 1 }
    for (const [key, val] of Object.entries(e)) {
      if (key !== 'choose' && typeof val === 'number' && ABILITY_NAMES[key.toLowerCase()]) {
        seen.add(key.toLowerCase())
      }
    }
  }
  // Sort canonically to match the template order: int < wis < cha etc.
  return Array.from(seen).sort()
}

/**
 * Parses the display name of the origin feat from the 5e-tools `feats` field.
 *
 * The field is a list of objects like `{ "magic initiate; cleric|xphb": true }`
 * or category entries like `{ "anyFromCategory": true }`.
 *
 * @param value Raw 5e-tools `feats` field.
 * @returns Display name string, or null when absent or category-only.
 */
export function originFeatFromRecord(value: unknown): string | null {
  if (!Array.isArray(value)) return null
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue
    for (const [key, val] of Object.entries(entry as Record<string, unknown>)) {
      // Skip category-choice entries
      if (key.toLowerCase().startsWith('any') || val !== true) continue
      return parseFeatDisplayName(key)
    }
  }
  return null
}

/**
 * Converts a 5e-tools feat key such as `"magic initiate; cleric|xphb"` into a
 * display name `"Magic Initiate (Cleric)"`.
 *
 * Format: `<name>[; <sub>][|<source>]`
 */
function parseFeatDisplayName(key: string): string {
  // Strip source: everything after `|`
  const withoutSource = key.split('|')[0].trim()
  // Check for semicolon-separated subtype: `magic initiate; cleric`
  const semicolonIdx = withoutSource.indexOf(';')
  if (semicolonIdx !== -1) {
    const base = withoutSource.slice(0, semicolonIdx).trim()
    const sub = withoutSource.slice(semicolonIdx + 1).trim()
    return `${titleCase(base)} (${titleCase(sub)})`
  }
  return titleCase(withoutSource)
}

/**
 * Extracts fixed skill proficiency slugs from a 5e-tools `skillProficiencies` array.
 *
 * Only entries with `=== true` are returned; `choose` / `any` entries are ignored.????????
 *
 * @param value Raw 5e-tools `skillProficiencies` field.
 * @returns Sorted list of skill name slugs (e.g. `['insight', 'religion']`).
 */
export function fixedSkillsFromRecord(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const skills: string[] = []
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue
    for (const [key, val] of Object.entries(entry as Record<string, unknown>)) {
      if (key === 'choose' || key.toLowerCase().startsWith('any')) continue
      if (val === true) skills.push(key.toLowerCase())
    }
  }
  return skills.sort()
}

/**
 * Converts all supported 5e-tools inline tags to readable Markdown text.
 *
 * @param value Raw 5e-tools prose.
 * @returns Markdown-safe human-readable prose.
 */
export function preprocessBackgroundTags(value: string): string {
  // Apply shared link tags first (spell/condition/creature/feat/variantrule/item → wikilinks)
  const linked = replaceFiveEToolsLinks(value)
  return linked
    .replace(/\{@feat\s+([^|}]+)(?:\|[^|}]*)?(?:\s+\(([^)]+)\))?\}/gi, (_m: string, name: string, sub?: string) =>
      sub ? `${titleCase(name.trim())} (${sub.trim()})` : titleCase(name.trim()),
    )
    .replace(/\{@skill\s+([^|}]+)(?:\|[^}]*)?\}/gi, (_m: string, name: string) => titleCase(name.trim()))
    .replace(/\{@item\s+([^|}]+)(?:\|[^|}]*)?(?:\|([^}]+))?\}/gi, (_m: string, name: string, display?: string) =>
      display ? display.trim() : titleCase(name.trim()),
    )
    .replace(/\{@dice\s+([^}]+)\}/gi, (_m: string, dice: string) => dice.trim())
    .replace(/\{@damage\s+([^}]+)\}/gi, '$1')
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
}

function preprocessBackgroundTableCell(value: string): string {
  return preprocessBackgroundTags(value).replace(/\[\[([^\]|]+)\|([^\]]*)\]\]/g, '[[$1\\|$2]]')
}

/**
 * Renders a 5e-tools entry tree for a background into plain Markdown prose.
 *
 * @param entry A single entry value (string, list, table, entries, etc.)
 * @param depth Heading depth for `entries` sections (default 3).
 * @returns Plain Markdown string.
 */
export function renderEntry(entry: unknown, depth = 3): string {
  if (typeof entry === 'string') {
    return preprocessBackgroundTags(entry)
  }
  if (!entry || typeof entry !== 'object') return ''
  const e = entry as Record<string, unknown>

  if (e.type === 'list') {
    const items = Array.isArray(e.items) ? e.items : []
    if (e.style === 'list-hang-notitle') {
      return items
        .map(item => {
          if (!item || typeof item !== 'object') return renderEntry(item, depth)
          const it = item as Record<string, unknown>
          if (it.type === 'item' && it.name) {
            const nameStr = preprocessBackgroundTags(String(it.name))
            const entryStr = preprocessBackgroundTags(stringValue(it.entry ?? it.entries) ?? '')
            return `- **${nameStr}** ${entryStr}`
          }
          return renderEntry(item, depth)
        })
        .filter(Boolean)
        .join('\n')
    }
    return items
      .map(item => `- ${renderEntry(item, depth)}`)
      .filter(s => s.trim() !== '-')
      .join('\n')
  }

  if (e.type === 'entries' || e.type === 'section') {
    const name = stringValue(e.name)
    const entries = Array.isArray(e.entries) ? e.entries : []
    const prefix = name ? `${'#'.repeat(depth)} ${preprocessBackgroundTags(name)}\n\n` : ''
    return prefix + entries.map(child => renderEntry(child, depth + 1)).filter(Boolean).join('\n\n')
  }

  if (e.type === 'table') {
    return renderTable(e)
  }

  if (e.type === 'item') {
    const name = stringValue(e.name)
    const entryText = stringValue(e.entry)
    if (name && entryText) return `- **${preprocessBackgroundTags(name)}** ${preprocessBackgroundTags(entryText)}`
    if (entryText) return preprocessBackgroundTags(entryText)
    if (name) return preprocessBackgroundTags(name)
    return ''
  }

  // Fallback: render `entry` or `entries` children
  if (typeof e.entry === 'string') return preprocessBackgroundTags(e.entry)
  if (Array.isArray(e.entries)) {
    return e.entries.map((child: unknown) => renderEntry(child, depth)).filter(Boolean).join('\n\n')
  }

  return ''
}

/**
 * Renders a 5e-tools table as a Markdown table.
 */
function renderTable(e: Record<string, unknown>): string {
  const caption = stringValue(e.caption)
  const colLabels = Array.isArray(e.colLabels) ? e.colLabels.map(String) : []
  const rows = Array.isArray(e.rows) ? e.rows : []

  const lines: string[] = []
  if (caption) lines.push(`**${preprocessBackgroundTags(caption)}**\n`)
  if (colLabels.length) {
    lines.push(`| ${colLabels.join(' | ')} |`)
    lines.push(`| ${colLabels.map(() => '---').join(' | ')} |`)
  }
  for (const row of rows) {
    const cells = Array.isArray(row)
      ? row.map(cell => {
          if (typeof cell === 'string') return preprocessBackgroundTableCell(cell)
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
 * Extracts the `list-hang-notitle` overview items and any additional named
 * sections from a background's `entries` array.
 *
 * Returns an array of `BackgroundTrait` objects: the first is always the
 * `overview` summary bullet list; subsequent entries correspond to named
 * feature/characteristic sections.
 *
 * @param entries Raw 5e-tools `entries` array.
 * @returns Non-empty array of traits starting with the overview.
 */
export function traitsFromEntries(entries: unknown): BackgroundTrait[] {
  if (!Array.isArray(entries)) return []

  const traits: BackgroundTrait[] = []
  const overviewLines: string[] = []

  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') {
      if (typeof entry === 'string') {
        overviewLines.push(preprocessBackgroundTags(entry))
      }
      continue
    }
    const e = entry as Record<string, unknown>

    // The overview summary list
    if (e.type === 'list' && e.style === 'list-hang-notitle') {
      const rendered = renderEntry(e)
      if (rendered) overviewLines.push(rendered)
      continue
    }

    // Named sections (Feature, Suggested Characteristics, etc.)
    if ((e.type === 'entries' || e.type === 'section') && stringValue(e.name)) {
      const sectionName = preprocessBackgroundTags(stringValue(e.name) ?? '')
      const sectionKey = slug(sectionName)
      const childEntries = Array.isArray(e.entries) ? e.entries : []
      const sectionLines = childEntries
        .map((child: unknown) => renderEntry(child, 4))
        .filter(Boolean)
        .join('\n\n')
      if (sectionLines) {
        traits.push({ key: sectionKey, name: sectionName, text: sectionLines })
      }
      continue
    }

    // Any other top-level table or prose
    const rendered = renderEntry(e)
    if (rendered) overviewLines.push(rendered)
  }

  const overviewText = overviewLines.join('\n')
  traits.unshift({ key: 'overview', text: overviewText })
  return traits
}
