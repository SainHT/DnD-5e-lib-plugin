import type { NoteFoldersSettings } from '../../../platform'
import { mapSpecies } from '../mappers/speciesMapper'
import { fiveEToolsFolderFor } from '../index'
import type { FiveEToolsRecord, MappedNote } from '../types'
import { EntityImporter, type ImportCounts, type WritableVault } from './entityImporter'

export type SpeciesVault = WritableVault

export type SpeciesImportReport = ImportCounts

/**
 * Imports current species (races) from one 5e-tools JSON file.
 */
export class SpeciesImporter extends EntityImporter {
  protected readonly recordKeys = ['race']
  protected readonly entityName = 'species'

  protected map(record: FiveEToolsRecord): Promise<MappedNote> {
    return mapSpecies(record)
  }

  protected folderFor(): string {
    return fiveEToolsFolderFor('species', this.folders)
  }
}

/**
 * Imports current species from one 5e-tools JSON file.
 *
 * @param vault   Writable vault adapter.
 * @param source  Vault path to a race JSON file, parsed container, or record array.
 * @param folders Configured rules-folder settings.
 * @param onRecord Optional per-record progress callback.
 * @returns Import counts.
 */
export async function importSpecies(
  vault: SpeciesVault,
  source: string | Record<string, unknown> | FiveEToolsRecord[],
  folders: NoteFoldersSettings,
  onRecord?: (done: number, total: number) => void,
): Promise<SpeciesImportReport> {
  return new SpeciesImporter(vault, folders).import(source, onRecord)
}
