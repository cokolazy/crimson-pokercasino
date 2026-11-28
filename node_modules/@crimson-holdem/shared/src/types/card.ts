export type Suit = 'spades' | 'hearts' | 'diamonds' | 'clubs';

/**
 * Nilai kartu standar Texas Hold'em:
 * 2-10 = angka, 11 = J, 12 = Q, 13 = K, 14 = A
 */
export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;

export interface Card {
  suit: Suit;
  rank: Rank;
}
