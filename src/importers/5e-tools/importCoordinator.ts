import { collectImportPaths, isJson, readImportFile, type ParsedImportFile, type VaultAdapter } from './fileHandler'
import { importFeats } from './importers/featImporter'
import { importSpells } from './importers/spellImporter'
import { importMonsters } from './importers/monsterImporter'
import { collectItemEntries, importItems } from './importers/itemImporter'
import { importBackgrounds } from './importers/backgroundImporter'
import { importSpecies } from './importers/speciesImporter'
import { importClasses } from './importers/classImporter'
import type { ImportCounts, WritableVault } from './importers/entityImporter'
import { DEFAULT_NOTE_FOLDERS, type NoteFoldersSettings } from '../../platform'
import type { FiveEToolsCategory, FiveEToolsRecord } from './types'

export interface ImportProgress {
  file: string
  current: number
  total: number
}

/**
 * What one import did. `records` counts what the JSON files held, `imported`
 * the notes written, and `skipped` the records that wrote nothing: SRD 5.2.1
 * records (the plugin bundles those) and names whose note already exists.
 */
export interface ImportReport {
  files: number
  records: number
  imported: number
  skipped: number
}

type CategoryImporter = (
  vault: WritableVault,
  source: string | Record<string, unknown> | FiveEToolsRecord[],
  folders: NoteFoldersSettings,
  onRecord?: (done: number, total: number) => void,
) => Promise<ImportCounts>

const CATEGORY_IMPORTERS: Record<FiveEToolsCategory, CategoryImporter> = {
  feats: importFeats,
  spells: importSpells,
  bestiary: importMonsters,
  items: importItems,
  backgrounds: importBackgrounds,
  species: importSpecies,
  classes: importClasses,
}

export class FiveEToolsImportCoordinator {
  constructor(
    private readonly adapter: VaultAdapter,
    private readonly notify: (message: string) => void = () => {},
    private readonly folders: () => NoteFoldersSettings = () => DEFAULT_NOTE_FOLDERS,
  ) {}

  async import(path: string, category?: FiveEToolsCategory, onProgress?: (progress: ImportProgress) => void): Promise<ImportReport> {
    try {
      const paths = await collectImportPaths(this.adapter, path)
      const isSingleFile = paths.length === 1 && isJson(paths[0]) && isJson(path)
      let files = 0
      let records = 0
      let imported = 0
      let skipped = 0

      const parsedFiles: ParsedImportFile[] = []
      const sharedItemEntries = new Map<string, unknown[]>()

      for (const filePath of paths) {
        const parsed = await readImportFile(this.adapter, filePath, isSingleFile ? category : undefined)
        if (!parsed) {
          if (isSingleFile) throw new Error(`Could not detect a 5etools category for: ${filePath}`)
          continue
        }
        parsedFiles.push(parsed)
        if (parsed.category === 'items') {
          for (const [key, value] of collectItemEntries(parsed.data)) {
            sharedItemEntries.set(key, value)
          }
        }
      }

      if (parsedFiles.length === 0) {
        throw new Error('The folder contains no recognized 5etools JSON files.')
      }

      for (const parsed of parsedFiles) {
        files += 1
        records += parsed.records.length

        if (isWritableVault(this.adapter)) {
          const fileName = parsed.path.split('/').pop() ?? parsed.path
          onProgress?.({ file: fileName, current: 0, total: parsed.records.length })
          const onRecord = (fileDone: number, fileTotal: number) => {
            onProgress?.({ file: fileName, current: fileDone, total: fileTotal })
          }
          if (parsed.category === 'items') {
            const counts = await importItems(this.adapter, parsed.data, this.folders(), onRecord, sharedItemEntries)
            imported += counts.imported
            skipped += counts.skipped
          } else {
            const importer = CATEGORY_IMPORTERS[parsed.category]
            if (importer) {
              const counts = await importer(this.adapter, parsed.data, this.folders(), onRecord)
              imported += counts.imported
              skipped += counts.skipped
            }
          }
        }
      }

      const report: ImportReport = { files, records, imported, skipped }
      this.notify(describeImport(report))
      return report
    } catch (cause) {
      const error = cause instanceof Error ? cause.message : String(cause)
      this.notify(`import failed: ${error}`)
      throw cause
    }
  }
}

/**
 * The Notice an import ends with: the notes written and the records skipped,
 * not the records read, so a second run over the same folder says it wrote
 * nothing.
 *
 * @param report The finished import.
 * @returns One line for a Notice.
 */
export function describeImport(report: ImportReport): string {
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
  const skipped = report.skipped
    ? `, ${plural(report.skipped, 'record', 'records')} skipped (in SRD 5.2.1, or a note of that name already exists)`
    : ''
  return `5etools import: ${plural(report.imported, 'note', 'notes')} written${skipped}, from ${plural(report.files, 'JSON file', 'JSON files')}.`
}

/**
 * Checks whether an adapter supports note creation in the vault.
 *
 * @param adapter Candidate vault adapter.
 * @returns True when the adapter is a writable vault.
 */
export function isWritableVault(adapter: VaultAdapter): adapter is WritableVault {
  return 'create' in adapter && typeof adapter.create === 'function' && 'list' in adapter && typeof adapter.list === 'function'
}
