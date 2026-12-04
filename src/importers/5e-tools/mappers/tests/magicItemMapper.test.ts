import { describe, expect, it } from 'vitest'
import {
  cleanMagicItemInlineTags,
  importItems,
  mapItem,
  mapMagicItemRecord,
  type ItemVault,
} from '../../'
import { DEFAULT_NOTE_FOLDERS } from '../../../../platform'

const bagOfHolding = {
  name: 'Bag of Holding',
  source: 'XDMG',
  srd52: true,
  basicRules2024: true,
  rarity: 'uncommon',
  wondrous: true,
  weight: 15,
  entries: ['This bag has an extradimensional space.'],
}

const staffOfPower = {
  name: 'Staff of Power',
  source: 'XDMG',
  srd52: true,
  basicRules2024: true,
  type: 'M|XPHB',
  rarity: 'very rare',
  reqAttune: 'by a sorcerer, warlock, or wizard',
  reqAttuneTags: [
    { class: 'sorcerer' },
    { class: 'warlock' },
    { class: 'wizard' },
  ],
  weight: 4,
  weaponCategory: 'simple',
  dmg1: '1d6',
  dmgType: 'B',
  dmg2: '1d8',
  bonusWeapon: '+2',
  bonusSpellAttack: '+2',
  bonusAc: '+2',
  bonusSavingThrow: '+2',
  recharge: 'dawn',
  rechargeAmount: '{@dice 2d8 + 4}',
  charges: 20,
  staff: true,
  entries: [
    'This staff has 20 charges and grants a +2 bonus to {@variantrule Armor Class|XPHB}.',
    {
      type: 'entries',
      name: 'Spells',
      entries: ['Cast {@spell Fireball|XPHB} using {@dc 17} or spend {@chance 50} chance.'],
    },
  ],
  attachedSpells: {
    charges: {
      1: ['magic missile|xphb', 'ray of enfeeblement|xphb'],
      5: ['fireball|xphb', 'cone of cold|xphb'],
    },
  },
}

const beltOfGiantStrength = {
  name: 'Belt of Giant Strength',
  source: 'XDMG',
  srd52: true,
  basicRules2024: true,
  rarity: 'varies',
  reqAttune: true,
  wondrous: true,
  entries: [{
    type: 'table',
    colLabels: ['Belt', 'Str.', 'Rarity'],
    colStyles: ['col-8', 'col-2 text-center', 'col-2'],
    rows: [
      ['{@item Belt of Hill Giant Strength|XDMG}', '21', 'Rare'],
      ['{@item Belt of Frost Giant Strength|XDMG}', '23', 'Very Rare'],
    ],
  }],
  items: [
    'Belt of Cloud Giant Strength|XDMG',
    'Belt of Fire Giant Strength|XDMG',
  ],
  itemsHidden: true,
}

describe('magic item mapper', () => {
  it('maps standard magic items with frontmatter and vault-item metadata', async () => {
    const mapped = await mapItem(bagOfHolding)
    const markdown = mapped.markdown
    expect(mapped.kind).toBe('magicItem')
    expect(markdown).toContain('title: "Bag of Holding"')
    expect(markdown).toContain('source: "XDMG"')
    expect(markdown).toContain('item_type: "Wondrous Item"')
    expect(markdown).toContain('rarity: "uncommon"')
    expect(markdown).toContain('requires_attunement: false')
    expect(markdown).toContain('wondrous: true')
    expect(markdown).toContain('weight: 15')
    expect(markdown).toContain('  - "magic-item"')
    expect(markdown).not.toContain('  - "item"\n')
    expect(markdown).not.toContain('item/magic')
    expect(markdown).not.toContain('srd-5-2-1')
    expect(markdown).toContain('*Wondrous Item, uncommon | Source: XDMG*')
    expect(markdown).toContain('This bag has an extradimensional space.')
    expect(markdown).not.toContain('```vault-item')
    expect(markdown).not.toContain('```vault-magic-item')
    expect(markdown).toMatch(/export_hash: "sha256-[0-9a-f]{12}"/)
  })

  it('maps Staff of Power charges, restrictions, bonuses, spells, and inline tags', async () => {
    const markdown = (await mapMagicItemRecord(staffOfPower)).markdown
    expect(markdown).toContain('rarity: "very rare"')
    expect(markdown).toContain('requires_attunement: true')
    expect(markdown).toContain('attunement_restriction:')
    expect(markdown).toContain('charges: 20')
    expect(markdown).toContain('recharge: "dawn"')
    expect(markdown).toContain('recharge_amount: "2d8 + 4"')
    expect(markdown).toContain('bonus_ac: "+2"')
    expect(markdown).toContain('bonus_weapon: "+2"')
    expect(markdown).toContain('bonus_saving_throw: "+2"')
    expect(markdown).toContain('bonus_spell_attack: "+2"')
    expect(markdown).toContain('staff: true')
    expect(markdown).toContain('casts:')
    expect(markdown).toContain('  - "Magic Missile (1 charge)"')
    expect(markdown).toContain('  - "Fireball (5 charges)"')
    expect(markdown).toContain('```vault-magic-item')
    expect(markdown).toContain('  - type: "ac_bonus"\n    amount: 2')
    expect(markdown).toContain('  - type: "weapon_attack_bonus"\n    amount: 2')
    expect(markdown).toContain('  - type: "weapon_damage_bonus"\n    amount: 2')
    expect(markdown).toContain('  - type: "spell_attack_bonus"\n    amount: 2')
    expect(markdown).toContain('| Spell | Charge Cost |')
    expect(markdown).toContain('| Magic Missile | 1 |')
    expect(markdown).toContain('| Cone Of Cold | 5 |')
    expect(markdown).toContain('Armor Class')
    expect(markdown).toContain('DC 17')
    expect(markdown).toContain('50% chance')
    expect(markdown).not.toContain('{@')
  })

  it('maps variable-rarity item groups and table variants', async () => {
    const markdown = (await mapMagicItemRecord(beltOfGiantStrength)).markdown
    expect(markdown).toContain('item_type: "Item Group"')
    expect(markdown).toContain('rarity: "varies"')
    expect(markdown).toContain('requires_attunement: true')
    expect(markdown).toContain('| Belt | Str. | Rarity |')
    expect(markdown).toContain('| Belt of Hill Giant Strength | 21 | Rare |')
    expect(markdown).toContain('Belt of Cloud Giant Strength')
  })

  it('imports magic items into the configured magic-items folder', async () => {
    const created: string[] = []
    const vault: ItemVault = {
      exists: async () => false,
      list: async () => ({ files: [], folders: [] }),
      read: async () => JSON.stringify({
        item: [
          { ...bagOfHolding, srd52: undefined },
          { ...bagOfHolding, name: 'Skipped SRD Item', srd52: true },
        ],
      }),
      create: async path => {
        created.push(path)
      },
    }
    await expect(importItems(vault, 'items.json', DEFAULT_NOTE_FOLDERS)).resolves.toEqual({ imported: 1, skipped: 1 })
    expect(created).toEqual(['Homebrew/5etools/magic-items/bag-of-holding.md'])
  })

  it('cleans inline tags and accepts direct builder use', () => {
    expect(cleanMagicItemInlineTags('{@variantrule Armor Class|XPHB}')).toBe('Armor Class')
    expect(cleanMagicItemInlineTags('{@dice 2d8 + 4}')).toBe('2d8 + 4')
  })

  it('recursively renders Very Cool Tattoo named entries and nested lists', async () => {
    const tattoo = {
      name: 'Very Cool Tattoo',
      source: 'XDMG',
      rarity: 'legendary',
      wondrous: true,
      entries: [{
        type: 'entries',
        name: 'Impresive Strikes',
        entries: [
          'Once on each of your turns, you can deal extra damage.',
          {
            type: 'list',
            items: [
              'The attack deals {@damage 4d6} extra damage.',
              'The tattoo sheds bright light.',
            ],
          },
        ],
      }],
    }

    const markdown = (await mapMagicItemRecord(tattoo)).markdown

    expect(markdown).toContain('**Impresive Strikes.**')
    expect(markdown).toContain('Once on each of your turns, you can deal extra damage.')
    expect(markdown).toContain('- The attack deals 4d6 extra damage.')
    expect(markdown).toContain('- The tattoo sheds bright light.')
  })

  it('maps Great Goggles curse true with charges and recharge metadata', async () => {
    const goggles = {
      name: 'Great Goggles',
      source: 'XDMG',
      rarity: 'rare',
      curse: true,
      wondrous: true,
      charges: 3,
      recharge: 'dawn',
      rechargeAmount: '{@dice 1d3}',
      entries: ['A curse consumes the wearers sight.'],
    }

    const markdown = (await mapMagicItemRecord(goggles)).markdown

    expect(markdown).toContain('cursed: true')
    expect(markdown).toContain('  - "cursed"')
    expect(markdown).toContain('charges: 3')
    expect(markdown).toContain('recharge: "dawn"')
    expect(markdown).toContain('recharge_amount: "1d3"')
  })

  it('distinguishes magic items from wondrous items', async () => {
    const ring = await mapMagicItemRecord({
      name: 'Ring of Protection',
      source: 'DMG',
      type: 'RG',
      rarity: 'rare',
      reqAttune: true,
      bonusAc: '+1',
      bonusSavingThrow: '+1',
      entries: ['You gain a +1 bonus to AC and saving throws while wearing this ring.'],
    })
    expect(ring.markdown).toContain('item_type: "Ring"')
    expect(ring.markdown).not.toContain('wondrous: true')
    expect(ring.markdown).toContain('*Ring, rare (requires attunement) | Source: DMG*')
    expect(ring.markdown).toContain('```vault-magic-item')
    expect(ring.markdown).toContain('  - type: "ac_bonus"\n    amount: 1')

    const genericMagic = await mapMagicItemRecord({
      name: 'Mystery Relic',
      source: 'DMG',
      rarity: 'uncommon',
      entries: ['A mysterious relic.'],
    })
    expect(genericMagic.markdown).toContain('item_type: "Magic Item"')
    expect(genericMagic.markdown).not.toContain('wondrous: true')
  })

  it('imports magicvariants.json with inherits flattening, _copy resolution, and SRD/reprint filtering', async () => {
    const created: Record<string, string> = {}
    const vault: ItemVault = {
      exists: async path => path in created,
      list: async () => ({ files: [], folders: [] }),
      read: async () => JSON.stringify({
        magicvariant: [
          {
            name: '+1 Weapon',
            type: 'GV|DMG',
            requires: [{ weapon: true }],
            inherits: {
              namePrefix: '+1 ',
              source: 'DMG',
              reprintedAs: ['+1 Weapon|XDMG'],
              rarity: 'uncommon',
              bonusWeapon: '+1',
              entries: ['You have a {=bonusWeapon} bonus to attack and damage rolls made with this magic weapon.'],
            },
          },
          {
            name: '+1 Weapon',
            type: 'GV|XDMG',
            requires: [{ weapon: true }],
            inherits: {
              namePrefix: '+1 ',
              source: 'XDMG',
              srd52: true,
              rarity: 'uncommon',
              bonusWeapon: '+1',
              entries: ['You have a {=bonusWeapon} bonus to attack and damage rolls made with this magic weapon.'],
            },
          },
          {
            name: 'Acheron Blade',
            type: 'GV|DMG',
            requires: [{ sword: true }],
            inherits: {
              namePrefix: 'Acheron Blade ',
              source: 'EGW',
              rarity: 'rare',
              reqAttune: true,
              bonusWeapon: '+1',
              entries: ['You gain a {=bonusWeapon} bonus to attack and damage rolls made with this magic weapon.'],
            },
          },
          {
            name: 'Base Guardian Blade',
            type: 'GV|XDMG',
            requires: [{ sword: true }],
            inherits: {
              source: 'AU',
              rarity: 'uncommon',
              reqAttune: true,
              entries: ['Base guardian property.'],
            },
          },
          {
            name: 'Studious Guardian Blade',
            source: 'AU',
            _copy: {
              name: 'Base Guardian Blade',
              source: 'AU',
              _mod: {
                'inherits.entries': {
                  mode: 'appendArr',
                  items: { type: 'entries', name: 'Studious', entries: ['Evolved studious property.'] },
                },
                'inherits.rarity': { mode: 'setProp', value: 'rare' },
              },
            },
          },
        ],
      }),
      create: async (path, content) => {
        created[path] = content
      },
    }

    await expect(importItems(vault, 'magicvariants.json', DEFAULT_NOTE_FOLDERS)).resolves.toEqual({ imported: 3, skipped: 1 })
    expect(Object.keys(created).sort()).toEqual([
      'Homebrew/5etools/magic-items/acheron-blade.md',
      'Homebrew/5etools/magic-items/base-guardian-blade.md',
      'Homebrew/5etools/magic-items/studious-guardian-blade.md',
    ])

    const acheron = created['Homebrew/5etools/magic-items/acheron-blade.md']
    expect(acheron).toContain('item_type: "Weapon"')
    expect(acheron).not.toContain('wondrous: true')
    expect(acheron).toContain('You gain a +1 bonus to attack and damage rolls made with this magic weapon.')
    expect(acheron).toContain('  - type: "weapon_attack_bonus"\n    amount: 1')
    expect(acheron).toContain('  - type: "weapon_damage_bonus"\n    amount: 1')

    const studious = created['Homebrew/5etools/magic-items/studious-guardian-blade.md']
    expect(studious).toContain('rarity: "rare"')
    expect(studious).toContain('Base guardian property.')
    expect(studious).toContain('**Studious.** Evolved studious property.')
  })

  it('resolves {#itemEntry ...} references from itemGroup with and without explicit source', async () => {
    const created: Record<string, string> = {}
    const vault: ItemVault = {
      exists: async path => path in created,
      list: async () => ({ files: [], folders: [] }),
      read: async () => JSON.stringify({
        item: [
          {
            name: 'Acid Absorbing Tattoo',
            source: 'TCE',
            resist: ['acid'],
            rarity: 'very rare',
            reqAttune: true,
            wondrous: true,
            entries: ['{#itemEntry Absorbing Tattoo|TCE}'],
          },
          {
            name: 'Potion of Fire Resistance',
            source: 'DMG',
            type: 'P',
            rarity: 'uncommon',
            entries: ['{#itemEntry Potion of Resistance}'],
          },
        ],
        itemGroup: [
          {
            name: 'Absorbing Tattoo',
            source: 'TCE',
            entries: [
              'Produced by a special needle, this magic tattoo features designs that emphasize one color.',
              {
                type: 'entries',
                name: 'Tattoo Attunement',
                entries: ['To attune to this item, you hold the needle to your skin.'],
              },
              {
                type: 'entries',
                name: 'Damage Absorption',
                entries: ['When you take damage of the chosen type, you can use your reaction to gain immunity.'],
              },
            ],
          },
          {
            name: 'Potion of Resistance',
            source: 'DMG',
            entries: ['When you drink this potion, you gain resistance to one type of damage for 1 hour.'],
          },
        ],
      }),
      create: async (path, content) => {
        created[path] = content
      },
    }

    await expect(importItems(vault, 'items.json', DEFAULT_NOTE_FOLDERS)).resolves.toEqual({ imported: 2, skipped: 0 })

    const tattoo = created['Homebrew/5etools/magic-items/acid-absorbing-tattoo.md']
    expect(tattoo).toContain('Produced by a special needle, this magic tattoo features designs that emphasize one color.')
    expect(tattoo).toContain('**Tattoo Attunement.** To attune to this item, you hold the needle to your skin.')
    expect(tattoo).toContain('**Damage Absorption.** When you take damage of the chosen type, you can use your reaction to gain immunity.')
    expect(tattoo).not.toContain('{#itemEntry')

    const potion = created['Homebrew/5etools/magic-items/potion-of-fire-resistance.md']
    expect(potion).toContain('item_type: "Potion"')
    expect(potion).toContain('When you drink this potion, you gain resistance to one type of damage for 1 hour.')
  })
})
