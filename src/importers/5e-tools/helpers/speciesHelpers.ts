/**
 * Pure parsing and normalization helpers for 5e-tools race/species records.
 *
 * No helper in this module performs I/O. The returned structures are consumed
 * by the Markdown builder and are intentionally straightforward to test.
 */
import {
  preprocessTags,
  renderEntry,
  isUnknownArray,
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

/** Spellcasting ability metadata for a species that grants spells. */
export interface SpeciesSpellcastingData {
  trait: string
  ability: string | { choose: string[] }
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
  speciesSpellcasting?: SpeciesSpellcastingData | null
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
  if (!isUnknownArray(value) || value.length === 0) return null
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
  return preprocessTags(value, { titleCaseTags: true, inTable })
}

/**
 * Renders a 5e-tools entry tree for a species into plain Markdown prose.
 *
 * @param entry   A single entry value (string, list, table, entries, etc.)
 * @param depth   Heading depth for `entries` sections (default 3).
 * @returns Plain Markdown string.
 */
export function renderSpeciesEntry(entry: unknown, depth = 3): string {
  return renderEntry(entry, depth, { titleCaseTags: true })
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

const SPELL_TAG_PATTERN = /\{@spell\s+[^}]+\}/i

function containsSpellTag(value: unknown): boolean {
  if (typeof value === 'string') return SPELL_TAG_PATTERN.test(value)
  if (Array.isArray(value)) return value.some(containsSpellTag)
  if (value && typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).some(containsSpellTag)
  }
  return false
}

function findSpellTraitName(entries: unknown): string | null {
  if (!Array.isArray(entries)) return null
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue
    const e = entry as Record<string, unknown>
    const name = stringValue(e.name)
    if (name && containsSpellTag(e.entries ?? e.entry ?? e)) {
      return preprocessSpeciesTags(name)
    }
  }
  return null
}

/**
 * Extracts `speciesSpellcasting` metadata when spells appear in the species text
 * or `additionalSpells` field.
 *
 * @param record Raw 5e-tools race record.
 * @param traits Parsed species traits.
 * @returns `speciesSpellcasting` block or null when the species grants no spells.
 */
export function speciesSpellcastingFromRecord(
  record: Record<string, unknown>,
  traits: SpeciesTrait[],
): SpeciesSpellcastingData | null {
  const hasSpellInText = containsSpellTag(record.entries)
  const additionalSpells = Array.isArray(record.additionalSpells) ? record.additionalSpells : []
  if (!hasSpellInText && additionalSpells.length === 0) return null

  const trait =
    findSpellTraitName(record.entries) ??
    traits.find(t => /\[\[spells\//i.test(t.text))?.name ??
    stringValue(record.name) ??
    'Species'

  let ability: string | { choose: string[] } = { choose: ['int', 'wis', 'cha'] }
  for (const block of additionalSpells) {
    if (!block || typeof block !== 'object') continue
    const rawAbility = (block as Record<string, unknown>).ability
    if (typeof rawAbility === 'string' && rawAbility.trim()) {
      ability = rawAbility.trim().toLowerCase()
      break
    }
    if (rawAbility && typeof rawAbility === 'object') {
      const choose = (rawAbility as Record<string, unknown>).choose
      if (Array.isArray(choose)) {
        const options = choose.filter((opt): opt is string => typeof opt === 'string' && opt.trim() !== '')
        if (options.length > 0) {
          ability = { choose: options.map(opt => opt.trim().toLowerCase()) }
          break
        }
      }
    }
  }

  return { trait, ability }
}
