import type { NoteFoldersSettings } from '../../../platform'
import { mapItem, shouldExcludeItem, isTreasureItem } from '../mappers/itemMapper'
import { fiveEToolsFolderFor } from '../index'
import type { FiveEToolsRecord, MappedNote } from '../types'
import { EntityImporter, type ImportCounts, type WritableVault } from './entityImporter'

export type ItemVault = WritableVault

export type ItemImportReport = ImportCounts

/**
 * Imports mundane and magic item records from one 5etools JSON file.
 *
 * Mundane records are routed to the configured items folder and magic records
 * are routed to the configured magic-items folder.
 */
export class ItemImporter extends EntityImporter {
  protected readonly recordKeys = ['item', 'items', 'baseitem', 'magicvariant']
  protected readonly entityName = 'item'

  constructor(
    vault: WritableVault,
    folders: NoteFoldersSettings,
    private readonly sharedItemEntries?: ReadonlyMap<string, unknown[]>,
  ) {
    super(vault, folders)
  }

  protected preprocessRecords(records: FiveEToolsRecord[], container?: Record<string, unknown>): FiveEToolsRecord[] {
    const entryMap = collectItemEntries(container, this.sharedItemEntries)
    const hasVariants = records.some(record => isMagicVariantRecord(record))

    let normalized = records
    if (hasVariants) {
      const byKey = new Map<string, FiveEToolsRecord>()
      for (const record of records) {
        const source = variantSource(record)
        if (source) byKey.set(`${record.name.toLowerCase()}|${source.toLowerCase()}`, record)
      }
      normalized = records.map(record => {
        if (!isMagicVariantRecord(record)) return record
        const resolved = resolveVariantCopy(record, byKey, new Set())
        return flattenMagicVariant(resolved)
      })
    }

    if (entryMap.size === 0) return normalized
    return normalized.map(record => expandRecordItemEntries(record, entryMap))
  }

  protected map(record: FiveEToolsRecord): Promise<MappedNote> {
    return mapItem(record)
  }

  protected folderFor(note: MappedNote): string {
    return fiveEToolsFolderFor(note.kind === 'magicItem' ? 'magicItem' : 'item', this.folders)
  }

  /**
   * Skips excluded eras and treasure records.
   *
   * @param record Current item record.
   * @returns True when the record should not become a note.
   */
  protected shouldSkip(record: FiveEToolsRecord): boolean {
    return shouldExcludeItem(record) || isTreasureItem(record)
  }
}

/**
 * Imports records from one 5etools item JSON file.
 *
 * Mundane records are routed to the configured items folder and magic records
 * are routed to the configured magic-items folder.
 *
 * @param vault Writable vault adapter.
 * @param jsonPath Vault path to an item JSON file.
 * @param folders Configured rules-folder settings.
 * @returns Import counts.
 */
export async function importItems(
  vault: ItemVault,
  source: string | Record<string, unknown> | FiveEToolsRecord[],
  folders: NoteFoldersSettings,
  onRecord?: (done: number, total: number) => void,
  sharedItemEntries?: ReadonlyMap<string, unknown[]>,
): Promise<ItemImportReport> {
  return new ItemImporter(vault, folders, sharedItemEntries).import(source, onRecord)
}

const ITEM_ENTRY_TAG_RE = /^\{#itemEntry\s+([^}|]+?)(?:\|([^}]*))?\}$/

/**
 * Indexes `itemGroup` and `itemEntry` records from a 5etools JSON container
 * by `name|source` and fallback `name`.
 */
export function collectItemEntries(
  container?: Record<string, unknown>,
  base?: ReadonlyMap<string, unknown[]>,
): Map<string, unknown[]> {
  const map = new Map<string, unknown[]>(base)
  if (!container) return map

  for (const key of ['itemGroup', 'itemEntry'] as const) {
    const list = container[key]
    if (!Array.isArray(list)) continue
    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue
      const rec = raw as Record<string, unknown>
      const name = typeof rec.name === 'string' ? rec.name.trim() : ''
      if (!name) continue
      const entries = Array.isArray(rec.entries)
        ? rec.entries
        : Array.isArray(rec.entriesTemplate)
          ? rec.entriesTemplate
          : null
      if (!entries || entries.length === 0) continue

      const lowerName = name.toLowerCase()
      const source = typeof rec.source === 'string' ? rec.source.trim().toLowerCase() : ''
      if (source) map.set(`${lowerName}|${source}`, entries)
      if (!map.has(lowerName) || source === 'dmg' || source === 'xdmg') {
        map.set(lowerName, entries)
      }
    }
  }
  return map
}

function expandRecordItemEntries(record: FiveEToolsRecord, entryMap: ReadonlyMap<string, unknown[]>): FiveEToolsRecord {
  if (!Array.isArray(record.entries)) return record
  const expanded = expandEntriesArray(record.entries, entryMap, new Set())
  if (expanded === record.entries) return record
  return { ...record, entries: expanded }
}

function expandEntriesArray(
  entries: unknown[],
  entryMap: ReadonlyMap<string, unknown[]>,
  seen: Set<string>,
): unknown[] {
  let changed = false
  const out: unknown[] = []

  for (const item of entries) {
    if (typeof item === 'string') {
      const match = ITEM_ENTRY_TAG_RE.exec(item.trim())
      if (match) {
        const name = match[1].trim().toLowerCase()
        const source = match[2]?.trim().toLowerCase() ?? ''
        const lookupKey = source ? `${name}|${source}` : name
        const resolved = !seen.has(lookupKey) ? (entryMap.get(lookupKey) ?? entryMap.get(name)) : undefined
        if (resolved) {
          changed = true
          const nextSeen = new Set(seen)
          nextSeen.add(lookupKey)
          out.push(...expandEntriesArray(resolved, entryMap, nextSeen))
          continue
        }
      }
      out.push(item)
      continue
    }

    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const obj = item as Record<string, unknown>
      if (Array.isArray(obj.entries)) {
        const nested = expandEntriesArray(obj.entries, entryMap, seen)
        if (nested !== obj.entries) {
          changed = true
          out.push({ ...obj, entries: nested })
          continue
        }
      }
    }

    out.push(item)
  }

  return changed ? out : entries
}

function isMagicVariantRecord(record: Record<string, unknown>): boolean {
  const type = typeof record.type === 'string' ? record.type.split('|', 1)[0]?.trim().toUpperCase() : ''
  return type === 'GV' || Boolean(record.inherits && typeof record.inherits === 'object') || Boolean(record._copy && typeof record._copy === 'object')
}

function variantSource(record: Record<string, unknown>): string | null {
  if (typeof record.source === 'string' && record.source.trim()) return record.source.trim()
  const inherits = record.inherits
  if (inherits && typeof inherits === 'object' && !Array.isArray(inherits)) {
    const inheritedSource = (inherits as Record<string, unknown>).source
    if (typeof inheritedSource === 'string' && inheritedSource.trim()) return inheritedSource.trim()
  }
  return null
}

function resolveVariantCopy(
  record: FiveEToolsRecord,
  byKey: ReadonlyMap<string, FiveEToolsRecord>,
  seen: Set<string>,
): FiveEToolsRecord {
  const copySpec = record._copy
  if (!copySpec || typeof copySpec !== 'object' || Array.isArray(copySpec)) return record
  const spec = copySpec as Record<string, unknown>
  const targetName = typeof spec.name === 'string' ? spec.name.trim() : ''
  const targetSource = typeof spec.source === 'string' ? spec.source.trim() : ''
  const lookupKey = `${targetName.toLowerCase()}|${targetSource.toLowerCase()}`
  if (!targetName || seen.has(lookupKey)) return record

  const base = byKey.get(lookupKey)
  if (!base) return record

  const nextSeen = new Set(seen)
  nextSeen.add(lookupKey)
  const resolvedBase = structuredClone(resolveVariantCopy(base, byKey, nextSeen))

  const mod = spec._mod
  if (mod && typeof mod === 'object' && !Array.isArray(mod)) {
    for (const [path, op] of Object.entries(mod as Record<string, unknown>)) {
      applyVariantMod(resolvedBase as Record<string, unknown>, path.split('.'), op)
    }
  }

  const merged: Record<string, unknown> = { ...resolvedBase }
  for (const [key, value] of Object.entries(record)) {
    if (key === '_copy') continue
    merged[key] = value
  }
  return merged as FiveEToolsRecord
}

function applyVariantMod(target: Record<string, unknown>, path: string[], op: unknown): void {
  if (path.length === 0) return
  if (path.length > 1) {
    const [head, ...rest] = path
    const next = target[head]
    if (!next || typeof next !== 'object' || Array.isArray(next)) return
    applyVariantMod(next as Record<string, unknown>, rest, op)
    return
  }

  const key = path[0]
  if (op === 'remove') {
    delete target[key]
    return
  }
  if (!op || typeof op !== 'object' || Array.isArray(op)) return
  const modOp = op as Record<string, unknown>
  if (modOp.mode === 'setProp') {
    target[key] = structuredClone(modOp.value)
    return
  }
  if (modOp.mode === 'appendArr' || modOp.mode === 'appendIfNotExistsArr') {
    const current = Array.isArray(target[key]) ? [...(target[key] as unknown[])] : []
    const additions = Array.isArray(modOp.items) ? modOp.items : [modOp.items]
    for (const item of additions) {
      if (modOp.mode === 'appendIfNotExistsArr' && current.includes(item)) continue
      current.push(structuredClone(item))
    }
    target[key] = current
  }
}

function flattenMagicVariant(record: FiveEToolsRecord): FiveEToolsRecord {
  const inherits = record.inherits
  if (!inherits || typeof inherits !== 'object' || Array.isArray(inherits)) return record
  const inherited = inherits as Record<string, unknown>
  const outerEntries = Array.isArray(record.entries) && record.entries.length > 0 ? record.entries : undefined
  const inheritedEntries = Array.isArray(inherited.entries) && inherited.entries.length > 0 ? inherited.entries : undefined

  const flattened: Record<string, unknown> = {
    ...record,
    ...inherited,
    name: record.name,
    entries: outerEntries ?? inheritedEntries,
  }
  delete flattened.inherits
  if (!inherited.type && record.type) flattened.type = record.type
  if (record.type) flattened.variantType = record.type
  return flattened as FiveEToolsRecord
}
