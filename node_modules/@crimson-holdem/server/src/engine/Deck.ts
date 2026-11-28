import type { Card, Rank, Suit } from '@crimson-holdem/shared';

const SUITS: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
const RANKS: readonly Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

export class Deck {
  private cards: Card[] = [];

  constructor() {
    this.reset();
  }

  /**
   * Membuat ulang 52 kartu standar Texas Hold'em dan langsung mengocoknya.
   */
  public reset(): void {
    const freshDeck: Card[] = [];

    for (const suit of SUITS) {
      for (const rank of RANKS) {
        freshDeck.push({ suit, rank });
      }
    }

    this.cards = freshDeck;
    this.shuffle();
  }

  /**
   * Mengocok dek menggunakan algoritma Fisher-Yates (Knuth) shuffle.
   */
  public shuffle(): void {
    for (let i = this.cards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const current = this.cards[i];
      const swapTarget = this.cards[j];

      if (current !== undefined && swapTarget !== undefined) {
        this.cards[i] = swapTarget;
        this.cards[j] = current;
      }
    }
  }

  /**
   * Mengambil sejumlah kartu dari atas dek.
   * Melempar error jika jumlah tidak valid atau kartu tersisa tidak cukup.
   */
  public draw(count: number = 1): Card[] {
    if (!Number.isInteger(count) || count < 0) {
      throw new Error(`Invalid draw count: ${count}. Must be a non-negative integer.`);
    }

    if (count > this.cards.length) {
      throw new Error(
        `Not enough cards remaining in deck: requested ${count}, remaining ${this.cards.length}.`
      );
    }

    return this.cards.splice(0, count);
  }

  /**
   * Mengembalikan jumlah kartu yang masih tersisa di dek.
   */
  public remaining(): number {
    return this.cards.length;
  }
}
