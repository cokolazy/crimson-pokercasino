import type { Card } from '@crimson-holdem/shared';

export type OddsStrength = 'low' | 'mid' | 'high';

export interface HandOddsResult {
  handName: string;
  tier: number;
  winPercent: number;
  strength: OddsStrength;
}

const TIER_NAMES: Record<number, string> = {
  0: 'HIGH CARD',
  1: 'PAIR',
  2: 'TWO PAIR',
  3: 'THREE OF A KIND',
  4: 'STRAIGHT',
  5: 'FLUSH',
  6: 'FULL HOUSE',
  7: 'FOUR OF A KIND',
  8: 'STRAIGHT FLUSH',
};

const TIER_BASE_EQUITY: Record<number, number> = {
  0: 26,
  1: 52,
  2: 72,
  3: 82,
  4: 87,
  5: 90,
  6: 95,
  7: 98,
  8: 99,
};

function getStraightHigh(uniqueDescRanks: number[]): number | null {
  if (uniqueDescRanks.length !== 5) return null;
  const r0 = uniqueDescRanks[0] ?? 0;
  const r1 = uniqueDescRanks[1] ?? 0;
  const r2 = uniqueDescRanks[2] ?? 0;
  const r3 = uniqueDescRanks[3] ?? 0;
  const r4 = uniqueDescRanks[4] ?? 0;
  if (r0 === 14 && r1 === 5 && r2 === 4 && r3 === 3 && r4 === 2) return 5;
  if (r0 - r4 === 4) return r0;
  return null;
}

function evaluateFive(cards: Card[]): { tier: number; high: number } {
  const sorted = [...cards].sort((a, b) => b.rank - a.rank);
  const firstSuit = sorted[0]?.suit;
  const isFlush = firstSuit !== undefined && sorted.every((c) => c.suit === firstSuit);

  const counts = new Map<number, number>();
  for (const c of sorted) {
    counts.set(c.rank, (counts.get(c.rank) ?? 0) + 1);
  }
  const groups = Array.from(counts.entries()).sort((a, b) =>
    b[1] !== a[1] ? b[1] - a[1] : b[0] - a[0]
  );

  const uniqueRanks = sorted.map((c) => c.rank).filter((v, i, arr) => arr.indexOf(v) === i);
  const straightHigh = getStraightHigh(uniqueRanks);

  if (isFlush && straightHigh !== null) return { tier: 8, high: straightHigh };
  if (groups[0]?.[1] === 4) return { tier: 7, high: groups[0][0] };
  if (groups[0]?.[1] === 3 && groups[1]?.[1] === 2) return { tier: 6, high: groups[0][0] };
  if (isFlush) return { tier: 5, high: sorted[0]?.rank ?? 0 };
  if (straightHigh !== null) return { tier: 4, high: straightHigh };
  if (groups[0]?.[1] === 3) return { tier: 3, high: groups[0][0] };
  if (groups[0]?.[1] === 2 && groups[1]?.[1] === 2) return { tier: 2, high: groups[0][0] };
  if (groups[0]?.[1] === 2) return { tier: 1, high: groups[0][0] };
  return { tier: 0, high: sorted[0]?.rank ?? 0 };
}

function evaluateBestFive(allCards: Card[]): { tier: number; high: number } {
  let best = { tier: -1, high: 0 };
  const n = allCards.length;
  for (let a = 0; a < n - 4; a++) {
    for (let b = a + 1; b < n - 3; b++) {
      for (let c = b + 1; c < n - 2; c++) {
        for (let d = c + 1; d < n - 1; d++) {
          for (let e = d + 1; e < n; e++) {
            const c1 = allCards[a];
            const c2 = allCards[b];
            const c3 = allCards[c];
            const c4 = allCards[d];
            const c5 = allCards[e];
            if (!c1 || !c2 || !c3 || !c4 || !c5) continue;
            const res = evaluateFive([c1, c2, c3, c4, c5]);
            if (res.tier > best.tier || (res.tier === best.tier && res.high > best.high)) {
              best = res;
            }
          }
        }
      }
    }
  }
  return best.tier < 0 ? { tier: 0, high: 0 } : best;
}

function computeDrawBonus(allCards: Card[], currentTier: number, cardsToCome: number): number {
  if (cardsToCome <= 0 || currentTier >= 5) return 0;

  let bonus = 0;
  // Flush draw (4 of same suit)
  const suitCounts = new Map<string, number>();
  for (const c of allCards) {
    suitCounts.set(c.suit, (suitCounts.get(c.suit) ?? 0) + 1);
  }
  const maxSuit = Math.max(...suitCounts.values());
  if (maxSuit === 4) {
    bonus += cardsToCome === 2 ? 12 : 7;
  }

  // Open-ended / gutshot straight draw check (4 cards within span of 4 or 5)
  if (currentTier < 4) {
    const uniq: number[] = Array.from(new Set(allCards.map((c) => c.rank))).sort((a, b) => a - b);
    if (uniq.includes(14)) uniq.unshift(1);
    for (let i = 0; i <= uniq.length - 4; i++) {
      const span = (uniq[i + 3] ?? 0) - (uniq[i] ?? 0);
      if (span === 3) {
        bonus += cardsToCome === 2 ? 10 : 6;
        break;
      }
      if (span === 4) {
        bonus += cardsToCome === 2 ? 5 : 3;
        break;
      }
    }
  }

  return bonus;
}

function toStrength(winPercent: number): OddsStrength {
  if (winPercent >= 68) return 'high';
  if (winPercent >= 42) return 'mid';
  return 'low';
}

/**
 * Mengevaluasi nama kombinasi tangan poker saat ini & estimasi persentase kemenangan
 * secara dinamis berdasarkan holeCards, communityCards yang terbuka, dan jumlah lawan aktif.
 */
export function evaluateHandOdds(
  holeCards: Card[] | null | undefined,
  communityCards: Card[],
  activeOpponentsCount: number
): HandOddsResult | null {
  if (!holeCards || holeCards.length < 2) {
    return null;
  }

  const opponents = Math.max(1, Math.min(5, activeOpponentsCount));
  const c1 = holeCards[0]!;
  const c2 = holeCards[1]!;

  // PREFLOP (belum ada 3 kartu meja)
  if (communityCards.length < 3) {
    const high = Math.max(c1.rank, c2.rank);
    const low = Math.min(c1.rank, c2.rank);
    const isPair = c1.rank === c2.rank;
    const isSuited = c1.suit === c2.suit;
    const gap = high - low;

    let headUpEquity = 34 + (high - 2) * 1.9 + (low - 2) * 1.1;
    if (isPair) {
      headUpEquity = 50 + (high - 2) * 2.9; // 22 ~50%, AA ~85%
    } else {
      if (isSuited) headUpEquity += 4.5;
      if (gap === 1) headUpEquity += 3.5;
      else if (gap === 2) headUpEquity += 1.5;
      else if (gap >= 5) headUpEquity -= 3;
    }

    // Skala realistis terhadap jumlah lawan aktif (equity ^ exponent)
    const prob = Math.max(0.08, Math.min(0.92, headUpEquity / 100));
    const multiWay = Math.pow(prob, 1 + (opponents - 1) * 0.42);
    const winPercent = Math.max(5, Math.min(95, Math.round(multiWay * 100)));

    return {
      handName: isPair ? 'PAIR' : 'HIGH CARD',
      tier: isPair ? 1 : 0,
      winPercent,
      strength: toStrength(winPercent),
    };
  }

  // FLOP / TURN / RIVER / SHOWDOWN (5–7 kartu)
  const allCards = [...holeCards, ...communityCards];
  const { tier, high } = evaluateBestFive(allCards);
  const cardsToCome = Math.max(0, 5 - communityCards.length);

  const base = TIER_BASE_EQUITY[tier] ?? 30;
  // Bonus kicker/rank tinggi dalam tier yang sama
  const rankAdjust = ((high - 8) / 6) * (tier <= 2 ? 7 : 3);
  const drawBonus = computeDrawBonus(allCards, tier, cardsToCome);

  // Semakin banyak lawan aktif, peluang tangan lemah/menengah turun lebih tajam
  const opponentPenalty =
    tier >= 6
      ? (opponents - 1) * 1.2
      : tier >= 4
        ? (opponents - 1) * 3.5
        : (opponents - 1) * 7.5;

  const rawPercent = base + rankAdjust + drawBonus - opponentPenalty;
  const winPercent = Math.max(4, Math.min(99, Math.round(rawPercent)));

  const handName =
    tier === 8 && high === 14 ? 'ROYAL FLUSH' : (TIER_NAMES[tier] ?? 'HIGH CARD');

  return {
    handName,
    tier,
    winPercent,
    strength: toStrength(winPercent),
  };
}
