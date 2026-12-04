/**
 * Builds the final Markdown representation of a normalized species.
 *
 * Frontmatter stays flat for Obsidian properties. The structured
 * `vault-species` fence is consumed by the species catalog and character
 * builder; it carries the parsed traits for each species.
 */
import { buildFrontmatter, buildHeading, renderEntityNote, toYaml } from './baseMarkdownBuilder'
import { speciesTags, type SpeciesMarkdownData } from '../helpers/speciesHelpers'

/**
 * Input for the species Markdown builder.
 * Extends `SpeciesMarkdownData` with the raw `sizeCodes` needed for tag generation.
 */
export interface SpeciesBuilderInput extends SpeciesMarkdownData {
  /** Raw 5e-tools size codes (e.g. `['M']`), used to derive `size/medium` tags. */
  sizeCodes: string[]
}

/**
 * Assembles frontmatter, prose body, and the structured `vault-species` fence.
 *
 * @param data Normalized species data supplied by the mapper.
 * @returns Complete Markdown text ending with a newline.
 */
export async function buildSpeciesMarkdown(data: SpeciesBuilderInput): Promise<string> {
  const body = buildBody(data)
  const tags = speciesTags(data.sizeCodes, data.source)
  const extra: Record<string, unknown> = {
    size: data.size,
    speed: data.speed,
  }
  if (data.creatureType) extra.creature_type = data.creatureType
  if (data.darkvision !== null) extra.darkvision = data.darkvision
  return renderEntityNote(
    buildFrontmatter({
      title: data.name,
      source: data.source,
      extra,
      tags,
      aliases: [data.name],
    }),
    body,
  )
}

function buildBody(data: SpeciesBuilderInput): string {
  const lines: string[] = [buildHeading(data.name, buildSubtitle(data), data.source), '']

  // Prose overview: each trait rendered as "**Name.** text" paragraph
  for (const trait of data.traits) {
    const paragraphs = trait.text.split('\n\n')
    // First paragraph gets the bold name prefix
    lines.push(`**${trait.name}.** ${paragraphs[0]}`)
    for (const para of paragraphs.slice(1)) {
      lines.push('')
      lines.push(para)
    }
    lines.push('')
  }

  // vault-species fence
  lines.push('```vault-species')
  lines.push('traits:')

  for (const trait of data.traits) {
    lines.push(`  - key: ${trait.key}`)
    lines.push(`    name: ${JSON.stringify(trait.name)}`)
    const textLines = trait.text.split('\n')
    if (textLines.length > 1) {
      lines.push('    text: |-')
      for (const textLine of textLines) {
        lines.push(`      ${textLine}`)
      }
    } else {
      lines.push(`    text: ${JSON.stringify(trait.text)}`)
    }
    if (trait.level !== undefined) {
      lines.push(`    level: ${trait.level}`)
    }
  }

  if (data.speciesSpellcasting) {
    lines.push(toYaml({ speciesSpellcasting: data.speciesSpellcasting }).trimEnd())
  }

  lines.push('```')

  return lines.join('\n')
}

function buildSubtitle(data: SpeciesBuilderInput): string {
  return `${data.size}, ${data.speed}`
}
