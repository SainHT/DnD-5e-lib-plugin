import type { NoteFoldersSettings } from '../../../platform'
import { mapBackground } from '../mappers/backgroundMapper'
import { fiveEToolsFolderFor } from '../index'
import type { FiveEToolsRecord, MappedNote } from '../types'
import { EntityImporter, type ImportCounts, type WritableVault } from './entityImporter'

export type BackgroundVault = WritableVault

export type BackgroundImportReport = ImportCounts

/**
 * Imports current backgrounds from one 5e-tools JSON file.
 */
export class BackgroundImporter extends EntityImporter {
  protected readonly recordKeys = ['background']
  protected readonly entityName = 'background'

  protected map(record: FiveEToolsRecord): Promise<MappedNote> {
    return mapBackground(record)
  }

  protected folderFor(): string {
    return fiveEToolsFolderFor('background', this.folders)
  }
}

/**
 * Imports current backgrounds from one 5e-tools JSON file.
 *
 * @param vault   Writable vault adapter.
 * @param source  Vault path to a background JSON file, parsed container, or record array.
 * @param folders Configured rules-folder settings.
 * @param onRecord Optional per-record progress callback.
 * @returns Import counts.
 */
export async function importBackgrounds(
  vault: BackgroundVault,
  source: string | Record<string, unknown> | FiveEToolsRecord[],
  folders: NoteFoldersSettings,
  onRecord?: (done: number, total: number) => void,
): Promise<BackgroundImportReport> {
  return new BackgroundImporter(vault, folders).import(source, onRecord)
}
