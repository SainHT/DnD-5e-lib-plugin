import type { NoteFoldersSettings } from '../../../platform'
import { fiveEToolsFolderFor } from '../index'
import { mapSubclass, type SubclassMapContext } from '../mappers/subclassMapper'
import type { FiveEToolsRecord, MappedNote } from '../types'
import { EntityImporter, type ImportCounts, type WritableVault } from './entityImporter'

export type ClassVault = WritableVault

export type ClassImportReport = ImportCounts

/**
 * Imports subclasses (and, in the future, base classes) from a 5etools `class-*.json` file.
 *
 * Base `class` records are currently skipped over while `subclass` records are
 * mapped via `mapSubclass` and written to `<homebrew>/5etools/subclasses`.
 */
export class ClassImporter extends EntityImporter {
  protected readonly recordKeys = ['subclass']
  protected readonly entityName = 'subclass'
  private context: SubclassMapContext = {}

  override async import(
    source: string | Record<string, unknown> | FiveEToolsRecord[],
    onRecord?: (done: number, total: number) => void,
  ): Promise<ImportCounts> {
    if (Array.isArray(source)) {
      this.context = {}
      return super.import(source, onRecord)
    }

    const container = typeof source === 'string' ? await this.readContainer(source) : source
    this.context = {
      classes: asRecordArray(container.class),
      subclassFeatures: asRecordArray(container.subclassFeature),
    }

    // Base `class` records are skipped for now; if a file has `class` but no `subclass` array, return 0/0.
    if (!Array.isArray(container.subclass) && Array.isArray(container.class)) {
      return { imported: 0, skipped: 0 }
    }

    return super.import(container, onRecord)
  }

  protected map(record: FiveEToolsRecord): Promise<MappedNote> {
    return mapSubclass(record, this.context)
  }

  protected folderFor(note: MappedNote): string {
    return fiveEToolsFolderFor(note.kind === 'class' ? 'class' : 'subclass', this.folders)
  }

  /**
   * Skips synthetic `_copy` subclass duplicates used in 5etools for 2024 compatibility.
   */
  protected override shouldSkip(record: FiveEToolsRecord): boolean {
    return Boolean(record._copy)
  }

  private async readContainer(source: string): Promise<Record<string, unknown>> {
    let parsed: unknown
    try {
      parsed = JSON.parse(await this.vault.read(source)) as unknown
    } catch {
      throw new Error(`Could not parse JSON: ${source}`)
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(`The JSON file has no ${this.entityName} records: ${source}`)
    }
    return parsed as Record<string, unknown>
  }
}

function asRecordArray(value: unknown): FiveEToolsRecord[] {
  if (!Array.isArray(value)) return []
  return value.filter(
    (item): item is FiveEToolsRecord =>
      Boolean(item) && typeof item === 'object' && typeof (item as Record<string, unknown>).name === 'string',
  )
}

/**
 * Imports subclasses from one 5etools `class-*.json` file.
 *
 * @param vault Writable vault adapter.
 * @param source Vault path to a class JSON file, parsed container, or subclass record array.
 * @param folders Configured rules-folder settings.
 * @param onRecord Optional per-record progress callback.
 * @returns Import counts.
 */
export async function importClasses(
  vault: ClassVault,
  source: string | Record<string, unknown> | FiveEToolsRecord[],
  folders: NoteFoldersSettings,
  onRecord?: (done: number, total: number) => void,
): Promise<ClassImportReport> {
  return new ClassImporter(vault, folders).import(source, onRecord)
}
