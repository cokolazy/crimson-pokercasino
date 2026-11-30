import type { ClassDefinition, ClassId } from '../types/class';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;

export const TURN_TIMER_SECONDS = 25;
export const NEXT_ROUND_TIMER_SECONDS = 10;

export const SMALL_BLIND_COST = 5;
export const BIG_BLIND_COST = 10;
export const POT_DAMAGE_RATIO = 0.25;

/**
 * Base damage berdasarkan tier kombinasi tangan Texas Hold'em (0-8):
 * 0: High Card
 * 1: One Pair
 * 2: Two Pair
 * 3: Three of a Kind
 * 4: Straight
 * 5: Flush
 * 6: Full House
 * 7: Four of a Kind
 * 8: Straight Flush
 */
export const HAND_BASE_DAMAGE: Record<number, number> = {
  0: 8,
  1: 14,
  2: 22,
  3: 30,
  4: 38,
  5: 45,
  6: 55,
  7: 70,
  8: 90,
};

export const CLASSES: Record<ClassId, ClassDefinition> = {
  pyromancer: {
    id: 'pyromancer',
    name: 'Pyromancer',
    baseHp: 200,
    baseMana: 40,
    baseArmor: 50,
    skillName: 'Ignite',
    skillManaCost: 15,
    skillCooldown: 2,
    description:
      'Menimbulkan efek Burn tambahan saat menang dengan kombinasi tinggi dan membakar HP lawan tiap ronde.',
  },
  rogue: {
    id: 'rogue',
    name: 'Rogue',
    baseHp: 200,
    baseMana: 35,
    baseArmor: 50,
    skillName: 'Shadow Peek',
    skillManaCost: 12,
    skillCooldown: 2,
    description:
      'Memicu Critical Hit pada kombinasi kecil/menengah dan dapat mengintip 1 hole card milik lawan.',
  },
  vanguard: {
    id: 'vanguard',
    name: 'Vanguard',
    baseHp: 200,
    baseMana: 30,
    baseArmor: 50,
    skillName: 'Iron Bulwark',
    skillManaCost: 12,
    skillCooldown: 2,
    description:
      'HP dan Armor tinggi untuk meredam damage masuk serta memperkuat pertahanan saat showdown.',
  },
  chronomancer: {
    id: 'chronomancer',
    name: 'Chronomancer',
    baseHp: 200,
    baseMana: 45,
    baseArmor: 50,
    skillName: 'Temporal Lock',
    skillManaCost: 18,
    skillCooldown: 3,
    description:
      'Mengunci 1 community card atau mengintip kartu meja berikutnya untuk mengendalikan tempo permainan.',
  },
  warlock: {
    id: 'warlock',
    name: 'Warlock',
    baseHp: 200,
    baseMana: 40,
    baseArmor: 50,
    skillName: 'Soul Siphon',
    skillManaCost: 15,
    skillCooldown: 2,
    description:
      'Menyerap sebagian damage yang masuk ke lawan sebagai HP (lifesteal) untuk bertahan lebih lama.',
  },
  trickster: {
    id: 'trickster',
    name: 'Trickster',
    baseHp: 200,
    baseMana: 40,
    baseArmor: 50,
    skillName: 'Sleight of Hand',
    skillManaCost: 14,
    skillCooldown: 2,
    description:
      'Menukar 1 hole card dari deck atau memicu efek counter-bluff untuk mengecoh lawan.',
  },
};
