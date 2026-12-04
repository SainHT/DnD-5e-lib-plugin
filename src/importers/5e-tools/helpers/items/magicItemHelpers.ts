/**
 * Pure parsing and normalization helpers for 5etools magic-item records.
 *
 * This module deliberately has no Obsidian or vault dependencies.  It owns
 * inline-tag cleanup, structured attunement parsing, spell/charge extraction,
 * table normalization, and stable export metadata.
 */
import { firstNumber, itemExportHash, itemSlug, itemSource, itemTypeCode, itemWeight, stringValue } from '../itemHelpers'
import { preprocessTags } from '../mapperHelpers'

/** A single 5etools table row normalized for Markdown rendering. */
export interface MagicItemTableRow {
  /** Ordered Markdown cell values. */
  cells: string[]
}

/** A normalized 5etools table. */
export interface MagicItemTable {
  /** Readable table headers. */
  headers: string[]
  /** Ordered table rows. */
  rows: MagicItemTableRow[]
}

/** A spell attached to a magic item and its charge cost. */
export interface MagicItemSpellCharge {
  /** Spell name. */
  name: string
  /** Charge cost, when specified. */
  chargeCost: string
}

/** Normalized values consumed by the magic-item Markdown builder. */
export interface MagicItemMarkdownData {
  /** Canonical item name. */
  name: string
  /** Canonical source label. */
  source: string
  /** Human-readable item category. */
  itemType: string
  /** Rarity, including `varies` for item groups. */
  rarity: string
  /** Whether the item requires attunement. */
  requiresAttunement: boolean
  /** Human-readable attunement restriction. */
  attunementRestriction: string
  /** Whether the item is marked cursed. */
  cursed: boolean
  /** Whether the item is wondrous. */
  wondrous: boolean
  /** Whether the item is a staff. */
  staff: boolean
  /** Whether the item is sentient. */
  sentient: boolean
  /** Weight in pounds. */
  weight: number | null
  /** Short description used in frontmatter. */
  summary: string
  /** Total charges. */
  charges: number | null
  /** Recharge interval, such as `dawn`. */
  recharge: string
  /** Recharge expression, such as `2d8 + 4`. */
  rechargeAmount: string
  /** AC bonus. */
  bonusAc: number | null
  /** Weapon attack/damage bonus. */
  bonusWeapon: string
  /** Saving throw bonus. */
  bonusSavingThrow: number | null
  /** Spell attack bonus. */
  bonusSpellAttack: number | null
  /** Main normalized description, including named sections and tables. */
  description: string
  /** Spells grouped by charge cost. */
  spellCharges: MagicItemSpellCharge[]
  /** Formatted spell-cast strings for frontmatter `casts`. */
  casts: string[]
  /** Structured effects for the `vault-magic-item` fence. */
  effects: Record<string, unknown>[]
  /** Additional 5etools tables found in entries. */
  tables: MagicItemTable[]
  /** Variant items declared by an item group. */
  variants: string[]
}

/**
 * Resolves the display source for a magic-item record.
 *
 * @param record Raw 5etools magic-item record.
 * @returns The record's 5etools source code, such as `XPHB`, or `unknown`.
 */
export function sourceForMagicItem(record: Record<string, unknown>): string {
  return itemSource(record)
}

/**
 * Returns the canonical magic-item rarity.
 *
 * @param record Raw 5etools magic-item record.
 * @returns Lowercase rarity or `unknown`.
 */
export function magicItemRarity(record: Record<string, unknown>): string {
  return stringValue(record.rarity)?.toLowerCase() ?? 'unknown'
}

const TYPE_CODE_TO_NAME: Readonly<Record<string, string>> = {
  M: 'Melee Weapon',
  R: 'Ranged Weapon',
  A: 'Ammunition',
  AF: 'Ammunition',
  AMMO: 'Ammunition',
  LA: 'Light Armor',
  MA: 'Medium Armor',
  HA: 'Heavy Armor',
  S: 'Shield',
  SH: 'Shield',
  P: 'Potion',
  POT: 'Potion',
  POTION: 'Potion',
  RG: 'Ring',
  RING: 'Ring',
  RD: 'Rod',
  ROD: 'Rod',
  SC: 'Scroll',
  SCROLL: 'Scroll',
  WD: 'Wand',
  WAND: 'Wand',
  ST: 'Staff',
  STAFF: 'Staff',
  SCF: 'Spellcasting Focus',
  INS: 'Instrument',
}

const ARMOR_NAMES = new Set([
  'padded armor', 'leather armor', 'studded leather armor', 'hide armor',
  'chain shirt', 'scale mail', 'breastplate', 'half plate armor',
  'ring mail', 'chain mail', 'splint armor', 'plate armor',
])

/**
 * Determines the human-readable category for a magic item.
 *
 * Wondrous items are a subset of magic items (`wondrous === true`), not the
 * default category for all magic items.
 *
 * @param record Raw 5etools magic-item record.
 * @returns Item category such as `Wondrous Item`, `Staff`, `Weapon`, `Armor`, or `Magic Item`.
 */
export function magicItemTypeName(record: Record<string, unknown>): string {
  if (magicItemRarity(record) === 'varies' && (Array.isArray(record.items) || record.itemType === 'Item Group')) {
    return 'Item Group'
  }
  if (record.staff === true) return 'Staff'
  if (record.wondrous === true) return 'Wondrous Item'
  const code = itemTypeCode(record.type)
  if (code && TYPE_CODE_TO_NAME[code]) return TYPE_CODE_TO_NAME[code]
  if (record.armor === true) return 'Armor'
  if (record.weapon === true || record.weaponCategory === 'simple' || record.weaponCategory === 'martial') return 'Weapon'
  if (record.type === 'Item Group') return 'Item Group'
  if (code === 'GV' || Array.isArray(record.requires)) {
    return magicVariantTypeName(record)
  }
  return 'Magic Item'
}

function magicVariantTypeName(record: Record<string, unknown>): string {
  if (record.ammo === true) return 'Ammunition'
  const reqs = Array.isArray(record.requires)
    ? record.requires.filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
    : []
  for (const req of reqs) {
    const reqCode = itemTypeCode(req.type)
    if (reqCode === 'A' || reqCode === 'AF' || req.arrow === true || req.bolt === true) return 'Ammunition'
    if (reqCode === 'S') return 'Shield'
    if (req.armor === true || reqCode === 'LA' || reqCode === 'MA' || reqCode === 'HA') return 'Armor'
    if (req.weapon === true || req.sword === true || req.axe === true || req.bow === true
      || req.crossbow === true || req.polearm === true || req.spear === true
      || typeof req.dmgType === 'string' || typeof req.weaponCategory === 'string'
      || reqCode === 'M' || reqCode === 'R') {
      return 'Weapon'
    }
    if (reqCode === 'SCF') return 'Spellcasting Focus'
    if (typeof req.name === 'string') {
      return ARMOR_NAMES.has(req.name.trim().toLowerCase()) ? 'Armor' : 'Weapon'
    }
  }
  return 'Generic Variant'
}

/**
 * Reads the attunement value and whether it requires attunement.
 *
 * @param record Raw 5etools magic-item record.
 * @returns An object containing the boolean and readable restriction.
 */
export function magicItemAttunement(record: Record<string, unknown>): { requiresAttunement: boolean; restriction: string } {
  if (record.reqAttune === true) {
    return { requiresAttunement: true, restriction: magicItemAttunementTags(record) }
  }
  if (typeof record.reqAttune === 'string') {
    const restriction = cleanInlineTags(record.reqAttune)
      .trim()
    return { requiresAttunement: true, restriction }
  }
  const tags = magicItemAttunementTags(record)
  return { requiresAttunement: tags.length > 0, restriction: tags }
}

/**
 * Formats attunement restriction tags and optional prose.
 *
 * @param record Raw 5etools magic-item record.
 * @param prose Optional reqAttune prose.
 * @returns A human-readable attunement restriction.
 */
export function magicItemAttunementTags(record: Record<string, unknown>, prose = ''): string {
  const restrictions: string[] = []
  if (prose) restrictions.push(prose)
  if (Array.isArray(record.reqAttuneTags)) {
    for (const tag of record.reqAttuneTags) {
      if (!tag || typeof tag !== 'object') continue
      const object = tag as Record<string, unknown>
      for (const key of ['class', 'subclass', 'background', 'race', 'subrace', 'creature']) {
        const value = stringValue(object[key])
        if (value) restrictions.push(key === 'class' ? value : `${titleCase(key)}: ${value}`)
      }
    }
  }
  return [...new Set(restrictions)].join(', ')
}

/**
 * Reads numeric magic-item weight.
 *
 * @param record Raw 5etools magic-item record.
 * @returns Weight in pounds or `null`.
 */
export function magicItemWeight(record: Record<string, unknown>): number | null {
  return itemWeight(record)
}

/**
 * Reads numeric charge and bonus fields.
 *
 * @param record Raw 5etools magic-item record.
 * @returns An object of normalized numeric or string bonus values.
 */
export function magicItemMetrics(record: Record<string, unknown>): {
  charges: number | null
  recharge: string
  rechargeAmount: string
  bonusAc: number | null
  bonusWeapon: string
  bonusSavingThrow: number | null
  bonusSpellAttack: number | null
} {
  const rechargeAmount = typeof record.rechargeAmount === 'string'
    ? cleanInlineTags(record.rechargeAmount)
    : ''
  return {
    charges: firstNumber(record.charges),
    recharge: stringValue(record.recharge)?.toLowerCase() ?? '',
    rechargeAmount,
    bonusAc: signedNumber(record.bonusAc),
    bonusWeapon: stringValue(record.bonusWeapon) ?? '',
    bonusSavingThrow: signedNumber(record.bonusSavingThrow),
    bonusSpellAttack: signedNumber(record.bonusSpellAttack),
  }
}

/**
 * Formats a short frontmatter summary from a summary field or first entry.
 *
 * @param record Raw 5etools magic-item record.
 * @returns A cleaned single-sentence summary or empty text.
 */
export function magicItemSummary(record: Record<string, unknown>): string {
  if (typeof record.summary === 'string') return cleanInlineTags(record.summary, record).trim()
  if (typeof record.entries === 'undefined') return ''
  const first = firstEntryText(record.entries)
  return cleanInlineTags(first, record).replace(/\s+/g, ' ').trim()
}

/**
 * Finds the first readable text in nested entries.
 *
 * @param value Raw entry collection.
 * @returns First readable text or an empty string.
 */
export function firstEntryText(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) {
    for (const entry of value) {
      const text = firstEntryText(entry)
      if (text) return text
    }
  }
  if (!value || typeof value !== 'object') return ''
  const entry = value as Record<string, unknown>
  if (typeof entry.entry === 'string') return entry.entry
  if (typeof entry.entries !== 'undefined') return firstEntryText(entry.entries)
  return ''
}

/**
 * Removes 5etools inline tags and converts common tags to readable text.
 *
 * @param value Raw 5etools text.
 * @param record Optional record for interpolating `{=...}` variant template placeholders.
 * @returns Clean Markdown/plain text.
 */
export function cleanInlineTags(value: string, record?: Record<string, unknown>): string {
  const expanded = expandVariantPlaceholders(value, record)
  return preprocessTags(expanded, { links: false, normalizeWhitespace: 'collapse' })
}

function expandVariantPlaceholders(value: string, record?: Record<string, unknown>): string {
  return value
    .replace(/\{#itemEntry\s+([^}|]+)(?:\|[^}]*)?\}/g, (_match, name: string) => {
      if (name.trim().toLowerCase().startsWith('armor of resistance')) {
        return 'You have resistance to the specified damage type while wearing this armor.'
      }
      return name.trim()
    })
    .replace(/\{=([a-zA-Z0-9_/]+)\}/g, (_match, key: string) => {
      if (record && typeof record[key] === 'string') return record[key] as string
      if (key === 'dmgType') return 'damage'
      if (key === 'baseName/a') return 'a'
      if (key === 'baseName/at') return 'A'
      if (key === 'baseName/l') return 'weapon'
      return ''
    })
}

/**
 * Converts a 5etools entry tree into readable Markdown.
 *
 * @param entries Raw 5etools `entries` value.
 * @param record Optional record for variant placeholder interpolation.
 * @returns Markdown description.
 */
export function magicItemEntriesMarkdown(entries: unknown, record?: Record<string, unknown>): string {
  return renderEntryValue(entries, 0, record).trim()
}

/**
 * Renders unknown entry values recursively.
 *
 * @param value Entry collection or object.
 * @param depth Current named-heading depth.
 * @returns Rendered Markdown.
 */
function renderEntryValue(value: unknown, depth: number, record?: Record<string, unknown>): string {
  if (typeof value === 'string') return cleanInlineTags(value, record)
  if (Array.isArray(value)) {
    return value.map(entry => renderEntryValue(entry, depth, record)).filter(Boolean).join('\n\n')
  }
  if (!value || typeof value !== 'object') return ''
  const entry = value as Record<string, unknown>
  const entryType = typeof entry.type === 'string' ? entry.type.trim().toLowerCase() : ''
  if (entryType === 'list' && Array.isArray(entry.items)) {
    return renderListItems(entry.items, depth, record)
  }
  if (Array.isArray(entry.rows) && Array.isArray(entry.colLabels)) {
    return magicItemTableMarkdown(normalizeMagicItemTable(entry, record))
  }
  const name = stringValue(entry.name)
  if (name) {
    const nested = typeof entry.entries !== 'undefined'
      ? renderEntryValue(entry.entries, depth + 1, record)
      : typeof entry.entry === 'string'
        ? cleanInlineTags(entry.entry, record)
        : ''
    const cleanName = cleanInlineTags(name, record).replace(/[.:]$/, '').trim()
    if (!nested) return `**${cleanName}.**`
    if (nested.startsWith('- ') || nested.startsWith('| ') || nested.startsWith('**')) {
      return `**${cleanName}.**\n\n${nested}`
    }
    return `**${cleanName}.** ${nested}`
  }
  if (typeof entry.entry === 'string') return cleanInlineTags(entry.entry, record)
  if (typeof entry.entries !== 'undefined') return renderEntryValue(entry.entries, depth, record)
  return ''
}

/**
 * Renders all items in a 5etools list object at arbitrary nesting depth.
 *
 * @param items Raw list-item collection.
 * @param depth Current recursive entry depth.
 * @returns Markdown bullet list text.
 */
function renderListItems(items: unknown[], depth: number, record?: Record<string, unknown>): string {
  return items.flatMap(item => {
    if (typeof item === 'string') {
      const text = cleanInlineTags(item, record).trim()
      return text ? [`- ${text}`] : []
    }
    if (!item || typeof item !== 'object') return []
    const object = item as Record<string, unknown>
    if (typeof object.entry === 'string') {
      const text = cleanInlineTags(object.entry, record).trim()
      if (!text) return []
      const nested = Array.isArray(object.entries)
        ? renderEntryValue(object.entries, depth + 1, record)
        : ''
      return [`- ${text}${nested ? `\n\n${nested}` : ''}`]
    }
    const rendered = renderEntryValue(object, depth + 1, record).trim()
    return rendered ? [`- ${rendered}`] : []
  }).join('\n')
}

/**
 * Extracts tables from entry objects.
 *
 * @param entries Raw 5etools entries.
 * @returns Ordered normalized tables.
 */
export function magicItemTables(entries: unknown): MagicItemTable[] {
  const tables: MagicItemTable[] = []
  visitTableEntries(entries, tables)
  return tables
}

/**
 * Visits entries recursively and collects table objects.
 *
 * @param value Raw entry value.
 * @param tables Destination table collection.
 * @returns No return value.
 */
function visitTableEntries(value: unknown, tables: MagicItemTable[]): void {
  if (Array.isArray(value)) {
    for (const entry of value) visitTableEntries(entry, tables)
    return
  }
  if (!value || typeof value !== 'object') return
  const entry = value as Record<string, unknown>
  if (Array.isArray(entry.rows) && Array.isArray(entry.colLabels)) tables.push(normalizeMagicItemTable(entry))
  if (Array.isArray(entry.entries)) visitTableEntries(entry.entries, tables)
}

/**
 * Converts a raw 5etools table object into normalized headers and rows.
 *
 * @param table Raw 5etools table object.
 * @returns Normalized table.
 */
export function normalizeMagicItemTable(table: Record<string, unknown>, record?: Record<string, unknown>): MagicItemTable {
  const headers = Array.isArray(table.colLabels)
    ? table.colLabels.flatMap(label => typeof label === 'string' ? [cleanInlineTags(label, record)] : [])
    : []
  const rows = Array.isArray(table.rows)
    ? table.rows.flatMap(row => {
      if (!Array.isArray(row)) return []
      return [{
        cells: row.map(cell => typeof cell === 'string'
          ? cleanInlineTags(cell, record)
          : typeof cell === 'number' ? String(cell) : ''),
      }]
    })
    : []
  return { headers, rows }
}

/**
 * Builds Markdown for a normalized 5etools table.
 *
 * @param table Normalized table.
 * @returns Markdown table with separator row.
 */
export function magicItemTableMarkdown(table: MagicItemTable): string {
  if (!table.headers.length) return ''
  const separator = table.headers.map(() => '---')
  const lines = [
    `| ${table.headers.join(' | ')} |`,
    `| ${separator.join(' | ')} |`,
    ...table.rows.map(row => `| ${row.cells.join(' | ')} |`),
  ]
  return lines.join('\n')
}

/**
 * Extracts attached spells and their charge costs.
 *
 * @param record Raw 5etools magic-item record.
 * @returns Ordered spell-charge entries.
 */
export function magicItemSpellCharges(record: Record<string, unknown>): MagicItemSpellCharge[] {
  const attached = record.attachedSpells
  const casts = record.casts
  const chargesObject = attached && typeof attached === 'object'
    ? (attached as Record<string, unknown>).charges
    : undefined
  const source = chargesObject && typeof chargesObject === 'object'
    ? chargesObject
    : casts && typeof casts === 'object' && !Array.isArray(casts)
      ? casts
      : null
  if (!source) return []
  const spells: MagicItemSpellCharge[] = []
  for (const [cost, value] of Object.entries(source as Record<string, unknown>).sort((a, b) => {
    const first = Number(a[0])
    const second = Number(b[0])
    return Number.isFinite(first) && Number.isFinite(second) ? first - second : a[0].localeCompare(b[0])
  })) {
    if (!Array.isArray(value)) continue
    for (const spell of value) {
      if (typeof spell !== 'string') continue
      spells.push({ name: cleanSpellName(spell), chargeCost: cost })
    }
  }
  return spells
}

/**
 * Formats attached spells into frontmatter `casts` strings compatible with `parseCast`.
 */
export function magicItemCasts(record: Record<string, unknown>): string[] {
  const out: string[] = []
  if (Array.isArray(record.casts)) {
    for (const entry of record.casts) {
      if (typeof entry === 'string' && entry.trim()) out.push(entry.trim())
    }
  }
  const attached = record.attachedSpells
  if (!attached || typeof attached !== 'object' || Array.isArray(attached)) return [...new Set(out)]
  const map = attached as Record<string, unknown>

  if (map.charges && typeof map.charges === 'object') {
    for (const [cost, list] of Object.entries(map.charges as Record<string, unknown>)) {
      if (!Array.isArray(list)) continue
      const suffix = cost === '1' ? '1 charge' : `${cost} charges`
      for (const spell of list) {
        if (typeof spell === 'string') out.push(`${cleanSpellName(spell)} (${suffix})`)
      }
    }
  }
  if (map.daily && typeof map.daily === 'object') {
    for (const [freq, list] of Object.entries(map.daily as Record<string, unknown>)) {
      if (!Array.isArray(list)) continue
      const count = freq.replace(/e$/i, '')
      for (const spell of list) {
        if (typeof spell === 'string') out.push(`${cleanSpellName(spell)} (${count}/day)`)
      }
    }
  }
  if (Array.isArray(map.will)) {
    for (const spell of map.will) {
      if (typeof spell === 'string') out.push(`${cleanSpellName(spell)} (at will)`)
    }
  }
  return [...new Set(out)]
}

/**
 * Builds structured `vault-magic-item` effects from 5etools item fields.
 */
export function magicItemEffects(record: Record<string, unknown>, itemType: string): Record<string, unknown>[] {
  const effects: Record<string, unknown>[] = []
  const acBonus = signedNumber(record.bonusAc)
  if (acBonus !== null && acBonus !== 0) {
    effects.push({ type: 'ac_bonus', amount: acBonus })
  }

  const isWeaponLike = /weapon|ammunition|staff/i.test(itemType)
    || record.weapon === true
    || record.ammo === true
    || record.weaponCategory === 'simple'
    || record.weaponCategory === 'martial'
  const weaponBonus = signedNumber(record.bonusWeapon)
  if (weaponBonus !== null && weaponBonus !== 0 && isWeaponLike) {
    effects.push({ type: 'weapon_attack_bonus', amount: weaponBonus })
    effects.push({ type: 'weapon_damage_bonus', amount: weaponBonus })
  } else {
    const atkBonus = signedNumber(record.bonusWeaponAttack)
    if (atkBonus !== null && atkBonus !== 0) effects.push({ type: 'weapon_attack_bonus', amount: atkBonus })
    const dmgBonus = signedNumber(record.bonusWeaponDamage)
    if (dmgBonus !== null && dmgBonus !== 0) effects.push({ type: 'weapon_damage_bonus', amount: dmgBonus })
  }

  const spellAtk = signedNumber(record.bonusSpellAttack)
  if (spellAtk !== null && spellAtk !== 0) {
    effects.push({ type: 'spell_attack_bonus', amount: spellAtk })
  }
  const spellDc = signedNumber(record.bonusSpellSaveDc)
  if (spellDc !== null && spellDc !== 0) {
    effects.push({ type: 'spell_save_dc_bonus', amount: spellDc })
  }

  if (record.ability && typeof record.ability === 'object' && !Array.isArray(record.ability)) {
    const abilityObj = record.ability as Record<string, unknown>
    const staticObj = abilityObj.static && typeof abilityObj.static === 'object'
      ? (abilityObj.static as Record<string, unknown>)
      : abilityObj
    for (const ab of ['str', 'dex', 'con', 'int', 'wis', 'cha']) {
      const score = staticObj[ab]
      if (typeof score === 'number' && Number.isInteger(score) && score >= 10) {
        effects.push({ type: 'ability_score_set', ability: ab, score })
      }
    }
  }
  return effects
}

function cleanSpellName(spell: string): string {
  const name = spell.split('|', 1)[0]?.replace(/^[^|]*?\./, '').trim() ?? ''
  return name ? titleCase(name) : spell
}

/**
 * Builds a Markdown spell-charge table.
 *
 * @param spells Ordered attached spell entries.
 * @returns Markdown table or empty string.
 */
export function magicItemSpellTable(spells: MagicItemSpellCharge[]): string {
  if (!spells.length) return ''
  return magicItemTableMarkdown({
    headers: ['Spell', 'Charge Cost'],
    rows: spells.map(spell => ({ cells: [spell.name, spell.chargeCost] })),
  })
}

/**
 * Reads variant item names from an item-group record.
 *
 * @param record Raw 5etools magic-item record.
 * @returns Ordered unique variant names.
 */
export function magicItemVariants(record: Record<string, unknown>): string[] {
  if (!Array.isArray(record.items)) return []
  return [...new Set(record.items.flatMap(item => {
    if (typeof item !== 'string') return []
    const name = item.split('|', 1)[0]?.trim()
    return name ? [name] : []
  }))]
}

/**
 * Builds stable frontmatter tags for a magic item.
 *
 * @param data Normalized magic-item data.
 * @returns Ordered tag list.
 */
export function magicItemTags(data: MagicItemMarkdownData): string[] {
  const tags = ['magic-item', `item/${itemSlug(data.itemType)}`, `rarity/${itemSlug(data.rarity)}`]
  if (data.requiresAttunement) tags.push('attunement')
  if (data.cursed) tags.push('cursed')
  return tags
}

/**
 * Determines whether a record is marked as cursed.
 *
 * @param record Raw 5etools magic-item record.
 * @returns True for an explicit cursed flag.
 */
export function magicItemIsCursed(record: Record<string, unknown>): boolean {
  return record.curse === true || record.cursed === true
}

/**
 * Computes a stable export fingerprint for a magic-item body.
 *
 * @param body Complete Markdown body excluding frontmatter.
 * @returns SHA-256 fingerprint prefixed with `sha256-`.
 */
export function magicItemExportHash(body: string): Promise<string> {
  return itemExportHash(body)
}

/**
 * Reads a signed numeric field represented as a number or 5etools string.
 *
 * @param value Numeric or signed-string candidate.
 * @returns Parsed finite number or `null`.
 */
function signedNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && /^[+-]?\d+(?:\.\d+)?$/.test(value.trim())) {
    const parsed = Number(value.trim())
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

/**
 * Applies title case to a short identifier.
 *
 * @param value Raw identifier.
 * @returns Title-cased text.
 */
function titleCase(value: string): string {
  return value
    .toLowerCase()
    .replace(/(?:^|\s)[a-z]/g, letter => letter.toUpperCase())
}
