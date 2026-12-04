/**
 * Builds Obsidian Markdown for normalized 5etools magic items.
 *
 * The output includes frontmatter, the title/subtitle, description and nested
 * sections, attached-spell tables, item-group variant tables, and vault-item
 * metadata.
 */
import {
  magicItemSpellTable,
  magicItemTags,
  type MagicItemMarkdownData,
} from '../../helpers/items/magicItemHelpers'
import {
  assembleItemNote,
  buildHeading,
  buildItemFrontmatter,
  toYaml,
} from '../itemMarkdownBuilder'

/**
 * Assembles a complete magic-item Markdown note.
 *
 * @param data Normalized magic-item values.
 * @returns Complete Markdown text ending with a newline.
 */
export async function buildMagicItemMarkdown(data: MagicItemMarkdownData): Promise<string> {
  const body = buildMagicItemBody(data)
  return assembleItemNote(
    buildItemFrontmatter({
      name: data.name,
      source: data.source,
      itemType: data.itemType,
      weight: data.weight,
      extra: {
        ...(data.wondrous ? { wondrous: true } : {}),
        ...(data.staff ? { staff: true } : {}),
        ...(data.sentient ? { sentient: true } : {}),
        rarity: data.rarity,
        requires_attunement: data.requiresAttunement,
        ...(data.attunementRestriction ? { attunement_restriction: data.attunementRestriction } : {}),
        ...(data.cursed ? { cursed: true } : {}),
        ...(data.charges !== null ? { charges: data.charges } : {}),
        ...(data.recharge ? { recharge: data.recharge } : {}),
        ...(data.rechargeAmount ? { recharge_amount: data.rechargeAmount } : {}),
        ...(data.bonusAc !== null ? { bonus_ac: `+${data.bonusAc}` } : {}),
        ...(data.bonusWeapon ? { bonus_weapon: data.bonusWeapon } : {}),
        ...(data.bonusSavingThrow !== null ? { bonus_saving_throw: `+${data.bonusSavingThrow}` } : {}),
        ...(data.bonusSpellAttack !== null ? { bonus_spell_attack: `+${data.bonusSpellAttack}` } : {}),
        ...(data.casts.length ? { casts: data.casts } : {}),
        ...(data.summary ? { summary: data.summary } : {}),
        ...(data.variants.length ? { variants: data.variants } : {}),
      },
      tags: magicItemTags(data),
    }),
    body,
  )
}

/**
 * Builds the heading, subtitle, description, charge, spell, and vault-magic-item metadata.
 *
 * @param data Normalized magic-item values.
 * @returns Markdown body excluding frontmatter.
 */
function buildMagicItemBody(data: MagicItemMarkdownData): string {
  const attunementSuffix = data.attunementRestriction
    ? ` (requires attunement ${data.attunementRestriction})`
    : data.requiresAttunement
      ? ' (requires attunement)'
      : ''
  const subtitle = `${data.itemType}, ${data.rarity}${attunementSuffix}`
  const lines = [buildHeading(data.name, subtitle, data.source)]
  if (data.description) lines.push('', data.description)

  if (data.spellCharges.length) {
    lines.push('', '### Spells', '', magicItemSpellTable(data.spellCharges))
  }

  if (data.variants.length) {
    lines.push('', '### Variants', '', '| Variant |', '| --- |', ...data.variants.map((variant: string) => `| ${variant} |`))
  }

  if (data.effects.length > 0) {
    const yaml = toYaml({ effects: data.effects }).trimEnd()
    lines.push('', '```vault-magic-item', yaml, '```')
  }
  return lines.join('\n')
}


