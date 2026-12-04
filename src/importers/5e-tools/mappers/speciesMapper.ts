/**
 * Coordinates conversion of one raw 5e-tools race record into a mapped note.
 *
 * Key constraint: older-edition records include an `ability` field for
 * ability score bonuses. That field is intentionally **not read** here — the
 * 2024 rules moved ability scores to backgrounds.
 */
import type { FiveEToolsRecord, MappedNote } from '../types'
import { buildSpeciesMarkdown } from '../mdBuilders/speciesMarkdownBuilder'
import {
  creatureTypeFromRecord,
  darkvisionFromRecord,
  sizeLabel,
  speciesSpellcastingFromRecord,
  speedLabel,
  traitsFromEntries,
} from '../helpers/speciesHelpers'
import { sourceForRecord } from '../helpers/mapperHelpers'

/**
 * Maps a raw 5e-tools race record to the importer's standard mapped-note shape.
 *
 * @param record Raw named race data from a 5e-tools JSON file.
 * @returns The species name, entity kind, and fully rendered Markdown note.
 */
export async function mapSpecies(record: FiveEToolsRecord): Promise<MappedNote> {
  const source = sourceForRecord(record)
  const sizeCodes = Array.isArray(record.size)
    ? record.size.filter((s): s is string => typeof s === 'string')
    : ['M']

  // `ability` is not read, older-edition field is ignored.

  const traits = traitsFromEntries(record.entries)

  return {
    kind: 'species',
    name: record.name,
    markdown: await buildSpeciesMarkdown({
      name: record.name,
      source,
      sizeCodes,
      size: sizeLabel(sizeCodes),
      speed: speedLabel(record.speed),
      creatureType: creatureTypeFromRecord(record.creatureTypes),
      darkvision: darkvisionFromRecord(record.darkvision),
      traits,
      speciesSpellcasting: speciesSpellcastingFromRecord(record, traits),
    }),
  }
}
