import type { Card } from '@crimson-holdem/shared';

export interface EvaluatedHand {
  tier: number;
  handName: string;
  tieBreakers: number[];
  bestCards: Card[];
}

export interface PlayerHandEntry {
  playerId: string;
  cards: Card[];
}

export interface WinnerDeterminationResult {
  winnerIds: string[];
  winningHand: EvaluatedHand;
}

/**
 * Menghasilkan semua kombinasi tepat 5 kartu dari array kartu (5 sampai 7 kartu).
 */
function getFiveCardCombinations(cards: Card[]): Card[][] {
  const combinations: Card[][] = [];
  const n = cards.length;

  for (let a = 0; a < n - 4; a++) {
    for (let b = a + 1; b < n - 3; b++) {
      for (let c = b + 1; c < n - 2; c++) {
        for (let d = c + 1; d < n - 1; d++) {
          for (let e = d + 1; e < n; e++) {
            const c1 = cards[a];
            const c2 = cards[b];
            const c3 = cards[c];
            const c4 = cards[d];
            const c5 = cards[e];
            if (c1 && c2 && c3 && c4 && c5) {
              combinations.push([c1, c2, c3, c4, c5]);
            }
          }
        }
      }
    }
  }

  return combinations;
}

/**
 * Mengecek apakah 5 rank unik yang sudah terurut menurun membentuk Straight.
 * Mendukung wheel straight A-2-3-4-5 dengan nilai tertinggi 5.
 * Mengembalikan nilai tertinggi straight atau null jika bukan straight.
 */
function getStraightHighRank(uniqueDescRanks: number[]): number | null {
  if (uniqueDescRanks.length !== 5) {
    return null;
  }

  const r0 = uniqueDescRanks[0];
  const r1 = uniqueDescRanks[1];
  const r2 = uniqueDescRanks[2];
  const r3 = uniqueDescRanks[3];
  const r4 = uniqueDescRanks[4];

  if (
    r0 === undefined ||
    r1 === undefined ||
    r2 === undefined ||
    r3 === undefined ||
    r4 === undefined
  ) {
    return null;
  }

  // Wheel straight: A-5-4-3-2 -> high rank = 5
  if (r0 === 14 && r1 === 5 && r2 === 4 && r3 === 3 && r4 === 2) {
    return 5;
  }

  // Straight standar: selisih antara tertinggi dan terendah adalah 4
  if (r0 - r4 === 4) {
    return r0;
  }

  return null;
}

/**
 * Mengevaluasi tepat 5 kartu menjadi EvaluatedHand.
 */
function evaluateFiveCards(fiveCards: Card[]): EvaluatedHand {
  const sortedCards = [...fiveCards].sort((a, b) => b.rank - a.rank);

  const firstCard = sortedCards[0];
  const isFlush =
    firstCard !== undefined && sortedCards.every((card) => card.suit === firstCard.suit);

  // Hitung frekuensi setiap rank
  const rankCounts = new Map<number, number>();
  for (const card of sortedCards) {
    rankCounts.set(card.rank, (rankCounts.get(card.rank) ?? 0) + 1);
  }

  // Urutkan grup berdasarkan frekuensi menurun, lalu rank menurun
  const groups = Array.from(rankCounts.entries()).sort((a, b) => {
    if (b[1] !== a[1]) {
      return b[1] - a[1];
    }
    return b[0] - a[0];
  });

  const uniqueDescRanks = sortedCards.map((c) => c.rank).filter((v, i, arr) => arr.indexOf(v) === i);
  const straightHigh = getStraightHighRank(uniqueDescRanks);

  // Susun kartu wheel straight agar A berada di belakang (5-4-3-2-A)
  const orderedStraightCards =
    straightHigh === 5
      ? [...sortedCards.filter((c) => c.rank !== 14), ...sortedCards.filter((c) => c.rank === 14)]
      : sortedCards;

  // Tier 8: Straight Flush (termasuk Royal Flush)
  if (isFlush && straightHigh !== null) {
    return {
      tier: 8,
      handName: straightHigh === 14 ? 'Royal Flush' : 'Straight Flush',
      tieBreakers: [straightHigh],
      bestCards: orderedStraightCards,
    };
  }

  const firstGroup = groups[0];
  const secondGroup = groups[1];

  // Tier 7: Four of a Kind
  if (firstGroup && secondGroup && firstGroup[1] === 4) {
    return {
      tier: 7,
      handName: 'Four of a Kind',
      tieBreakers: [firstGroup[0], secondGroup[0]],
      bestCards: sortedCards,
    };
  }

  // Tier 6: Full House
  if (firstGroup && secondGroup && firstGroup[1] === 3 && secondGroup[1] === 2) {
    return {
      tier: 6,
      handName: 'Full House',
      tieBreakers: [firstGroup[0], secondGroup[0]],
      bestCards: sortedCards,
    };
  }

  // Tier 5: Flush
  if (isFlush) {
    return {
      tier: 5,
      handName: 'Flush',
      tieBreakers: sortedCards.map((c) => c.rank),
      bestCards: sortedCards,
    };
  }

  // Tier 4: Straight
  if (straightHigh !== null) {
    return {
      tier: 4,
      handName: 'Straight',
      tieBreakers: [straightHigh],
      bestCards: orderedStraightCards,
    };
  }

  // Tier 3: Three of a Kind
  if (firstGroup && firstGroup[1] === 3) {
    const kickers = groups.slice(1).map((g) => g[0]);
    return {
      tier: 3,
      handName: 'Three of a Kind',
      tieBreakers: [firstGroup[0], ...kickers],
      bestCards: sortedCards,
    };
  }

  // Tier 2: Two Pair
  if (firstGroup && secondGroup && firstGroup[1] === 2 && secondGroup[1] === 2) {
    const kicker = groups[2]?.[0] ?? 0;
    return {
      tier: 2,
      handName: 'Two Pair',
      tieBreakers: [firstGroup[0], secondGroup[0], kicker],
      bestCards: sortedCards,
    };
  }

  // Tier 1: One Pair
  if (firstGroup && firstGroup[1] === 2) {
    const kickers = groups.slice(1).map((g) => g[0]);
    return {
      tier: 1,
      handName: 'One Pair',
      tieBreakers: [firstGroup[0], ...kickers],
      bestCards: sortedCards,
    };
  }

  // Tier 0: High Card
  return {
    tier: 0,
    handName: 'High Card',
    tieBreakers: sortedCards.map((c) => c.rank),
    bestCards: sortedCards,
  };
}

/**
 * Membandingkan dua tangan yang telah dievaluasi.
 * Return > 0 jika a menang, < 0 jika b menang, 0 jika seri persis.
 */
export function compareHands(a: EvaluatedHand, b: EvaluatedHand): number {
  if (a.tier !== b.tier) {
    return a.tier - b.tier;
  }

  const maxLen = Math.max(a.tieBreakers.length, b.tieBreakers.length);
  for (let i = 0; i < maxLen; i++) {
    const valA = a.tieBreakers[i] ?? 0;
    const valB = b.tieBreakers[i] ?? 0;
    if (valA !== valB) {
      return valA - valB;
    }
  }

  return 0;
}

/**
 * Mengevaluasi 5 sampai 7 kartu untuk menemukan kombinasi 5 kartu terbaik.
 */
export function evaluateHand(cards: Card[]): EvaluatedHand {
  if (cards.length < 5 || cards.length > 7) {
    throw new Error(`evaluateHand requires 5 to 7 cards, received ${cards.length}.`);
  }

  const combinations = getFiveCardCombinations(cards);
  let bestHand: EvaluatedHand | null = null;

  for (const combo of combinations) {
    const evaluated = evaluateFiveCards(combo);
    if (bestHand === null || compareHands(evaluated, bestHand) > 0) {
      bestHand = evaluated;
    }
  }

  if (bestHand === null) {
    throw new Error('Failed to evaluate hand combinations.');
  }

  return bestHand;
}

/**
 * Menentukan daftar pemenang (mendukung split pot jika seri) beserta tangan pemenang.
 */
export function determineWinners(entries: PlayerHandEntry[]): WinnerDeterminationResult {
  if (entries.length === 0) {
    throw new Error('determineWinners requires at least one player entry.');
  }

  let winningHand: EvaluatedHand | null = null;
  let winnerIds: string[] = [];

  for (const entry of entries) {
    const evaluated = evaluateHand(entry.cards);

    if (winningHand === null) {
      winningHand = evaluated;
      winnerIds = [entry.playerId];
      continue;
    }

    const cmp = compareHands(evaluated, winningHand);
    if (cmp > 0) {
      winningHand = evaluated;
      winnerIds = [entry.playerId];
    } else if (cmp === 0) {
      winnerIds.push(entry.playerId);
    }
  }

  if (winningHand === null) {
    throw new Error('Failed to determine winning hand.');
  }

  return {
    winnerIds,
    winningHand,
  };
}
