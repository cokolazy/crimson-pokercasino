import {
  HAND_BASE_DAMAGE,
  POT_DAMAGE_RATIO,
  type Card,
  type CombatResult,
  type PlayerState,
} from '@crimson-holdem/shared';
import { determineWinners } from './HandEvaluator';

const FOLD_POT_DAMAGE_RATIO = 0.15;
const PYROMANCER_BURN_DAMAGE = 8;
const PYROMANCER_MIN_TIER = 5;
const ROGUE_MAX_CRIT_TIER = 2;
const ROGUE_CRIT_MULTIPLIER = 1.25;
const TRICKSTER_COUNTER_MULTIPLIER = 1.15;
const WARLOCK_LIFESTEAL_RATIO = 0.25;

export interface StartOfRoundEffectsResult {
  burnedPlayers: Record<string, number>;
  eliminatedIds: string[];
}

export interface DamageApplicationResult {
  totalApplied: number;
  shieldLost: number;
  hpLost: number;
  eliminated: boolean;
}

/**
 * Menerapkan damage masuk dengan aturan Shield-first:
 * Shield (armor) menyerap damage terlebih dahulu sebelum mengurangi HP.
 */
export function applyDamageWithShield(
  target: PlayerState,
  incomingDamage: number
): DamageApplicationResult {
  const dmg = Math.max(0, Math.floor(incomingDamage));
  if (dmg === 0) {
    return { totalApplied: 0, shieldLost: 0, hpLost: 0, eliminated: target.hp <= 0 };
  }

  const shieldLost = Math.min(Math.max(0, target.armor), dmg);
  target.armor = Math.max(0, target.armor - shieldLost);

  const hpLost = dmg - shieldLost;
  target.hp = Math.max(0, target.hp - hpLost);

  const eliminated = target.hp <= 0;
  if (eliminated) {
    target.hp = 0;
    target.status = 'eliminated';
  }

  return {
    totalApplied: shieldLost + hpLost,
    shieldLost,
    hpLost,
    eliminated,
  };
}

/**
 * Menghitung damage setelah modifier pasif kelas pemenang.
 */
function applyWinnerClassDamageModifier(
  winner: PlayerState,
  rawDamage: number,
  handTier: number,
  targets: PlayerState[]
): number {
  let modifiedDamage = rawDamage;

  if (winner.classId === 'rogue' && handTier <= ROGUE_MAX_CRIT_TIER) {
    modifiedDamage = Math.round(modifiedDamage * ROGUE_CRIT_MULTIPLIER);
  } else if (winner.classId === 'trickster') {
    const hasHigherBetOpponent = targets.some((target) => target.currentBet > winner.currentBet);
    if (hasHigherBetOpponent) {
      modifiedDamage = Math.round(modifiedDamage * TRICKSTER_COUNTER_MULTIPLIER);
    }
  }

  return modifiedDamage;
}

/**
 * Mengembalikan HP yang dipertaruhkan (currentBet) kepada pemenang ronde
 * agar pemenang tidak mengalami pengurangan HP bersih saat menang (clamped <= maxHp).
 */
function refundWinnerStake(
  winner: PlayerState,
  healAmounts: Record<string, number>
): void {
  const staked = Math.max(0, Math.floor(winner.currentBet));
  if (staked <= 0) return;

  const recovered = Math.max(0, Math.min(winner.maxHp - winner.hp, staked));
  if (recovered > 0) {
    winner.hp = Math.min(winner.maxHp, winner.hp + recovered);
    healAmounts[winner.id] = (healAmounts[winner.id] ?? 0) + recovered;
  }
}

/**
 * Menyelesaikan kemenangan karena semua lawan melakukan fold.
 * Pemenang mendapatkan kembali taruhan HP-nya dan melancarkan serangan ringan (Tier 0 + 15% potEnergy).
 */
export function resolveFoldVictory(
  winner: PlayerState,
  activeOpponents: PlayerState[],
  potEnergy: number
): CombatResult {
  const baseDamage = HAND_BASE_DAMAGE[0] ?? 8;
  const potBonusDamage = Math.floor(potEnergy * FOLD_POT_DAMAGE_RATIO);
  const totalDamage = baseDamage + potBonusDamage;

  const targets = activeOpponents.filter(
    (opponent) => opponent.id !== winner.id && opponent.status !== 'eliminated'
  );

  const targetDamages: Record<string, number> = {};
  const shieldDamages: Record<string, number> = {};
  const hpDamages: Record<string, number> = {};
  const healAmounts: Record<string, number> = {};
  const eliminatedIds: string[] = [];

  // Pemenang ronde tidak boleh kehilangan HP akibat menang: kembalikan taruhan HP-nya
  refundWinnerStake(winner, healAmounts);

  if (targets.length > 0) {
    const perTargetDamage = Math.ceil(totalDamage / targets.length);

    for (const target of targets) {
      const applied = applyDamageWithShield(target, perTargetDamage);
      targetDamages[target.id] = applied.totalApplied;
      shieldDamages[target.id] = applied.shieldLost;
      hpDamages[target.id] = applied.hpLost;

      if (applied.eliminated) {
        eliminatedIds.push(target.id);
      }
    }
  }

  return {
    winnerIds: [winner.id],
    handName: 'Fold Victory',
    handTier: 0,
    baseDamage,
    potBonusDamage,
    totalDamage,
    targetDamages,
    shieldDamages,
    hpDamages,
    healAmounts,
    eliminatedIds,
  };
}

/**
 * Menyelesaikan fase showdown untuk semua pemain berstatus 'active'.
 */
export function resolveShowdown(
  players: PlayerState[],
  communityCards: Card[],
  potEnergy: number
): CombatResult {
  const activePlayers = players.filter((player) => player.status === 'active');

  if (activePlayers.length === 0) {
    throw new Error('resolveShowdown requires at least one active player.');
  }

  const entries = activePlayers.map((player) => {
    if (!player.holeCards || player.holeCards.length === 0) {
      throw new Error(`Active player "${player.id}" has no hole cards for showdown.`);
    }
    return {
      playerId: player.id,
      cards: [...player.holeCards, ...communityCards],
    };
  });

  const { winnerIds, winningHand } = determineWinners(entries);
  const winnerIdSet = new Set(winnerIds);

  const winners = activePlayers.filter((player) => winnerIdSet.has(player.id));
  const targets = activePlayers.filter((player) => !winnerIdSet.has(player.id));

  const baseDamage = HAND_BASE_DAMAGE[winningHand.tier] ?? 0;
  const potBonusDamage = Math.floor(potEnergy * POT_DAMAGE_RATIO);
  const combinedBaseTotal = baseDamage + potBonusDamage;

  const targetDamages: Record<string, number> = {};
  const shieldDamages: Record<string, number> = {};
  const hpDamages: Record<string, number> = {};
  const healAmounts: Record<string, number> = {};
  const eliminatedSet = new Set<string>();

  const perWinnerBaseShare = Math.ceil(combinedBaseTotal / winners.length);
  let totalDamageDealtBudget = 0;

  for (const winner of winners) {
    // Kembalikan taruhan HP milik pemenang agar menang ronde tidak mengurangi HP bersihnya
    refundWinnerStake(winner, healAmounts);

    const winnerTotalDamage = applyWinnerClassDamageModifier(
      winner,
      perWinnerBaseShare,
      winningHand.tier,
      targets
    );
    totalDamageDealtBudget += winnerTotalDamage;

    if (targets.length === 0) {
      continue;
    }

    const perTargetDamage = Math.ceil(winnerTotalDamage / targets.length);
    let totalAppliedByWinner = 0;

    for (const target of targets) {
      const applied = applyDamageWithShield(target, perTargetDamage);
      targetDamages[target.id] = (targetDamages[target.id] ?? 0) + applied.totalApplied;
      shieldDamages[target.id] = (shieldDamages[target.id] ?? 0) + applied.shieldLost;
      hpDamages[target.id] = (hpDamages[target.id] ?? 0) + applied.hpLost;
      totalAppliedByWinner += applied.totalApplied;

      // Modifier Pyromancer: Flush (tier >= 5) memberi burnDamage = 8 ke target
      if (winner.classId === 'pyromancer' && winningHand.tier >= PYROMANCER_MIN_TIER) {
        target.burnDamage += PYROMANCER_BURN_DAMAGE;
      }

      if (applied.eliminated) {
        eliminatedSet.add(target.id);
      }
    }

    // Modifier Warlock: lifesteal 25% dari total damage yang diberikan, clamp <= maxHp
    if (winner.classId === 'warlock' && totalAppliedByWinner > 0) {
      const rawHeal = Math.floor(totalAppliedByWinner * WARLOCK_LIFESTEAL_RATIO);
      const actualHeal = Math.max(0, Math.min(winner.maxHp - winner.hp, rawHeal));
      if (actualHeal > 0) {
        winner.hp = Math.min(winner.maxHp, winner.hp + actualHeal);
        healAmounts[winner.id] = (healAmounts[winner.id] ?? 0) + actualHeal;
      }
    }
  }

  return {
    winnerIds,
    handName: winningHand.handName,
    handTier: winningHand.tier,
    baseDamage,
    potBonusDamage,
    totalDamage: totalDamageDealtBudget,
    targetDamages,
    shieldDamages,
    hpDamages,
    healAmounts,
    eliminatedIds: Array.from(eliminatedSet),
  };
}

/**
 * Memproses efek awal ronde baru:
 * - Mengaplikasikan burnDamage yang aktif lalu mereset burnDamage ke 0.
 * - Menandai pemain tereliminasi jika HP <= 0.
 * - Mengurangi skillCooldownLeft sebesar 1 (minimal 0).
 */
export function applyStartOfRoundEffects(players: PlayerState[]): StartOfRoundEffectsResult {
  const burnedPlayers: Record<string, number> = {};
  const eliminatedIds: string[] = [];

  for (const player of players) {
    if (player.status === 'eliminated') {
      continue;
    }

    if (player.burnDamage > 0) {
      const burn = player.burnDamage;
      player.hp = Math.max(0, player.hp - burn);
      burnedPlayers[player.id] = burn;
      player.burnDamage = 0;

      if (player.hp <= 0) {
        player.hp = 0;
        player.status = 'eliminated';
        eliminatedIds.push(player.id);
      }
    }

    player.skillCooldownLeft = Math.max(0, player.skillCooldownLeft - 1);
  }

  return {
    burnedPlayers,
    eliminatedIds,
  };
}
