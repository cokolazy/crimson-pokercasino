import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLASSES,
  HAND_BASE_DAMAGE,
  POT_DAMAGE_RATIO,
  type Card,
  type ClassId,
  type PlayerState,
  type Rank,
  type Suit,
} from '@crimson-holdem/shared';
import { Deck } from '../Deck';
import { compareHands, determineWinners, evaluateHand } from '../HandEvaluator';
import {
  applyStartOfRoundEffects,
  resolveFoldVictory,
  resolveShowdown,
} from '../CombatSystem';

function card(rank: Rank, suit: Suit): Card {
  return { rank, suit };
}

function makePlayer(
  id: string,
  classId: ClassId,
  overrides: Partial<PlayerState> = {}
): PlayerState {
  const def = CLASSES[classId];
  return {
    id,
    nickname: id,
    classId,
    hp: def.baseHp,
    maxHp: def.baseHp,
    mana: def.baseMana,
    armor: def.baseArmor,
    burnDamage: 0,
    status: 'active',
    holeCards: null,
    currentBet: 10,
    skillCooldownLeft: 0,
    hasRerolledClass: false,
    ...overrides,
  };
}

describe('Deck', () => {
  it('initializes 52 unique cards, draws accurately, and throws when overdrawn', () => {
    const deck = new Deck();
    assert.equal(deck.remaining(), 52);

    const drawn = deck.draw(5);
    assert.equal(drawn.length, 5);
    assert.equal(deck.remaining(), 47);

    const rest = deck.draw(47);
    const all = [...drawn, ...rest];
    const uniqueKeys = new Set(all.map((c) => `${c.suit}-${c.rank}`));
    assert.equal(uniqueKeys.size, 52);
    assert.equal(deck.remaining(), 0);

    assert.throws(() => deck.draw(1), /Not enough cards/);

    deck.reset();
    assert.equal(deck.remaining(), 52);
  });
});

describe('HandEvaluator', () => {
  it('evaluates Wheel Straight (A-2-3-4-5) with high rank 5 and loses to 6-high Straight', () => {
    const wheelCards: Card[] = [
      card(14, 'spades'),
      card(2, 'hearts'),
      card(3, 'diamonds'),
      card(4, 'clubs'),
      card(5, 'spades'),
      card(13, 'hearts'),
      card(9, 'clubs'),
    ];

    const regularStraightCards: Card[] = [
      card(2, 'spades'),
      card(3, 'hearts'),
      card(4, 'diamonds'),
      card(5, 'clubs'),
      card(6, 'spades'),
      card(13, 'diamonds'),
      card(9, 'hearts'),
    ];

    const wheel = evaluateHand(wheelCards);
    const regular = evaluateHand(regularStraightCards);

    assert.equal(wheel.tier, 4);
    assert.equal(wheel.handName, 'Straight');
    assert.deepEqual(wheel.tieBreakers, [5]);

    assert.equal(regular.tier, 4);
    assert.equal(regular.handName, 'Straight');
    assert.deepEqual(regular.tieBreakers, [6]);

    assert.ok(compareHands(regular, wheel) > 0);
    assert.ok(compareHands(wheel, regular) < 0);
  });

  it('resolves Full House tie-breakers by trips first, then pair', () => {
    // K-K-K-2-2 vs Q-Q-Q-A-A
    const kingsFullOfTwos = evaluateHand([
      card(13, 'spades'),
      card(13, 'hearts'),
      card(13, 'diamonds'),
      card(2, 'clubs'),
      card(2, 'spades'),
      card(9, 'hearts'),
      card(7, 'clubs'),
    ]);
    const queensFullOfAces = evaluateHand([
      card(12, 'spades'),
      card(12, 'hearts'),
      card(12, 'diamonds'),
      card(14, 'clubs'),
      card(14, 'spades'),
      card(9, 'diamonds'),
      card(7, 'hearts'),
    ]);
    const kingsFullOfQueens = evaluateHand([
      card(13, 'spades'),
      card(13, 'hearts'),
      card(13, 'clubs'),
      card(12, 'clubs'),
      card(12, 'spades'),
      card(4, 'diamonds'),
      card(3, 'hearts'),
    ]);

    assert.equal(kingsFullOfTwos.tier, 6);
    assert.deepEqual(kingsFullOfTwos.tieBreakers, [13, 2]);
    assert.deepEqual(queensFullOfAces.tieBreakers, [12, 14]);
    assert.deepEqual(kingsFullOfQueens.tieBreakers, [13, 12]);

    assert.ok(compareHands(kingsFullOfTwos, queensFullOfAces) > 0);
    assert.ok(compareHands(kingsFullOfQueens, kingsFullOfTwos) > 0);
  });

  it('resolves Two Pair tie-breakers by high pair, low pair, then kicker', () => {
    const board: Card[] = [
      card(11, 'spades'),
      card(11, 'hearts'),
      card(7, 'diamonds'),
      card(7, 'clubs'),
      card(2, 'spades'),
    ];

    const aceKicker = evaluateHand([...board, card(14, 'clubs'), card(3, 'hearts')]);
    const kingKicker = evaluateHand([...board, card(13, 'diamonds'), card(4, 'clubs')]);

    assert.equal(aceKicker.tier, 2);
    assert.deepEqual(aceKicker.tieBreakers, [11, 7, 14]);
    assert.deepEqual(kingKicker.tieBreakers, [11, 7, 13]);
    assert.ok(compareHands(aceKicker, kingKicker) > 0);
  });

  it('supports split pot in determineWinners and detects Royal Flush (tier 8)', () => {
    const board: Card[] = [
      card(10, 'hearts'),
      card(11, 'hearts'),
      card(12, 'hearts'),
      card(13, 'hearts'),
      card(14, 'hearts'),
    ];

    const result = determineWinners([
      { playerId: 'p1', cards: [...board, card(2, 'clubs'), card(3, 'spades')] },
      { playerId: 'p2', cards: [...board, card(4, 'diamonds'), card(5, 'clubs')] },
    ]);

    assert.deepEqual(result.winnerIds, ['p1', 'p2']);
    assert.equal(result.winningHand.tier, 8);
    assert.equal(result.winningHand.handName, 'Royal Flush');
    assert.deepEqual(result.winningHand.tieBreakers, [14]);
  });
});

describe('CombatSystem', () => {
  it('applies Shield-first absorption on Vanguard and protects folded players', () => {
    const community: Card[] = [
      card(2, 'spades'),
      card(7, 'hearts'),
      card(9, 'diamonds'),
      card(11, 'clubs'),
      card(13, 'spades'),
    ];

    const chrono = makePlayer('chrono', 'chronomancer', {
      holeCards: [card(14, 'hearts'), card(14, 'diamonds')], // One Pair Aces (tier 1)
    });
    const vanguard = makePlayer('vanguard', 'vanguard', {
      armor: 15,
      holeCards: [card(3, 'clubs'), card(5, 'hearts')], // High Card
    });
    const foldedPlayer = makePlayer('folded', 'rogue', {
      status: 'folded',
      holeCards: [card(4, 'clubs'), card(6, 'diamonds')],
    });

    const potEnergy = 40;
    const result = resolveShowdown([chrono, vanguard, foldedPlayer], community, potEnergy);

    const expectedBase = HAND_BASE_DAMAGE[1] ?? 14;
    const expectedPotBonus = Math.floor(potEnergy * POT_DAMAGE_RATIO); // 10
    const expectedTotal = expectedBase + expectedPotBonus; // 24
    // Shield absorbs 15 first, remaining 9 reduces HP
    assert.deepEqual(result.winnerIds, ['chrono']);
    assert.equal(result.baseDamage, expectedBase);
    assert.equal(result.potBonusDamage, expectedPotBonus);
    assert.equal(result.totalDamage, expectedTotal);
    assert.equal(result.targetDamages['vanguard'], 24);
    assert.equal(result.shieldDamages?.['vanguard'], 15);
    assert.equal(result.hpDamages?.['vanguard'], 9);
    assert.equal(result.targetDamages['folded'], undefined);
    assert.equal(vanguard.armor, 0);
    assert.equal(vanguard.hp, CLASSES.vanguard.baseHp - 9);
    assert.equal(foldedPlayer.hp, CLASSES.rogue.baseHp);
  });

  it('applies Pyromancer Burn on Flush (tier >= 5) and processes start-of-round burn + cooldown', () => {
    const community: Card[] = [
      card(2, 'hearts'),
      card(6, 'hearts'),
      card(9, 'hearts'),
      card(12, 'clubs'),
      card(4, 'spades'),
    ];

    const pyro = makePlayer('pyro', 'pyromancer', {
      holeCards: [card(14, 'hearts'), card(10, 'hearts')], // Flush (tier 5)
      skillCooldownLeft: 2,
    });
    const target = makePlayer('target', 'rogue', {
      hp: 60,
      armor: 0,
      holeCards: [card(12, 'diamonds'), card(3, 'clubs')], // One Pair
      skillCooldownLeft: 1,
    });

    const result = resolveShowdown([pyro, target], community, 20);
    // baseDamage = 45, potBonus = floor(20 * 0.25) = 5 -> total = 50 -> target.hp = 10, burnDamage = 8
    assert.deepEqual(result.winnerIds, ['pyro']);
    assert.equal(result.handTier, 5);
    assert.equal(target.hp, 10);
    assert.equal(target.burnDamage, 8);
    assert.deepEqual(result.eliminatedIds, []);

    const roundEffects = applyStartOfRoundEffects([pyro, target]);
    assert.equal(roundEffects.burnedPlayers['target'], 8);
    assert.equal(target.hp, 2);
    assert.equal(target.burnDamage, 0);
    assert.equal(pyro.skillCooldownLeft, 1);
    assert.equal(target.skillCooldownLeft, 0);
    assert.deepEqual(roundEffects.eliminatedIds, []);
  });

  it('applies Warlock 25% lifesteal capped at maxHp and eliminates target at HP <= 0', () => {
    const community: Card[] = [
      card(10, 'spades'),
      card(10, 'hearts'),
      card(10, 'diamonds'),
      card(5, 'clubs'),
      card(2, 'spades'),
    ];

    const warlock = makePlayer('warlock', 'warlock', {
      hp: 95,
      maxHp: 100,
      holeCards: [card(10, 'clubs'), card(14, 'hearts')], // Four of a Kind (tier 7, base 70)
    });
    const victim = makePlayer('victim', 'rogue', {
      hp: 50,
      armor: 0,
      holeCards: [card(5, 'hearts'), card(3, 'diamonds')], // Full House
    });

    const result = resolveShowdown([warlock, victim], community, 40);
    // base 70 + pot 10 = 80 actual damage -> lifesteal floor(80 * 0.25) = 20, capped to 5 (95 -> 100)
    assert.deepEqual(result.winnerIds, ['warlock']);
    assert.equal(result.targetDamages['victim'], 80);
    assert.equal(victim.hp, 0);
    assert.equal(victim.status, 'eliminated');
    assert.deepEqual(result.eliminatedIds, ['victim']);
    assert.equal(warlock.hp, 100);
    assert.equal(result.healAmounts['warlock'], 5);
  });

  it('applies Rogue +25% crit on low tiers, Trickster +15% counter-bluff, and Fold Victory', () => {
    const community: Card[] = [
      card(2, 'spades'),
      card(5, 'hearts'),
      card(8, 'diamonds'),
      card(11, 'clubs'),
      card(13, 'spades'),
    ];

    // Rogue wins with One Pair (tier 1 -> base 14 + pot 6 = 20, * 1.25 = 25)
    const rogue = makePlayer('rogue', 'rogue', {
      holeCards: [card(13, 'hearts'), card(3, 'clubs')],
    });
    const victim1 = makePlayer('v1', 'pyromancer', {
      armor: 0,
      holeCards: [card(4, 'diamonds'), card(6, 'clubs')],
    });
    const rogueRes = resolveShowdown([rogue, victim1], community, 24);
    assert.equal(rogueRes.totalDamage, 25);
    assert.equal(rogueRes.targetDamages['v1'], 25);

    // Trickster wins against higher-betting opponent (+15%)
    const trickster = makePlayer('trickster', 'trickster', {
      currentBet: 10,
      holeCards: [card(13, 'diamonds'), card(14, 'hearts')],
    });
    const highBettor = makePlayer('hb', 'pyromancer', {
      armor: 0,
      currentBet: 40,
      holeCards: [card(4, 'spades'), card(6, 'hearts')],
    });
    const trickRes = resolveShowdown([trickster, highBettor], community, 24);
    // base 14 + pot 6 = 20, * 1.15 = 23
    assert.equal(trickRes.totalDamage, 23);

    // Fold Victory: Tier 0 (8) + floor(40 * 0.15 = 6) = 14 -> Shield 8 absorbed, 6 HP lost
    const foldWinner = makePlayer('fw', 'vanguard');
    const foldLoser = makePlayer('fl', 'vanguard', { status: 'folded', armor: 8 });
    const foldRes = resolveFoldVictory(foldWinner, [foldLoser], 40);
    assert.equal(foldRes.baseDamage, 8);
    assert.equal(foldRes.potBonusDamage, 6);
    assert.equal(foldRes.totalDamage, 14);
    assert.equal(foldRes.targetDamages['fl'], 14);
    assert.equal(foldRes.shieldDamages?.['fl'], 8);
    assert.equal(foldRes.hpDamages?.['fl'], 6);
    assert.equal(foldLoser.armor, 0);
    assert.equal(foldLoser.hp, CLASSES.vanguard.baseHp - 6);
  });

  it('restores staked HP to the round winner on both Fold Victory and Showdown without damaging the winner', () => {
    // Fold Victory after All-In: winner staked 199 HP (200 -> 1), opponent folded -> winner recovers +199 HP
    const allInWinner = makePlayer('w1', 'rogue', {
      hp: 1,
      maxHp: 200,
      currentBet: 199,
      armor: 50,
    });
    const foldedLoser = makePlayer('l1', 'trickster', {
      hp: 185,
      maxHp: 200,
      currentBet: 15,
      armor: 50,
      status: 'folded',
    });

    const foldResult = resolveFoldVictory(allInWinner, [foldedLoser], 214);
    assert.equal(allInWinner.hp, 200);
    assert.equal(foldResult.healAmounts['w1'], 199);
    assert.equal(foldResult.targetDamages['w1'], undefined);
    assert.ok((foldResult.targetDamages['l1'] ?? 0) > 0);
    assert.ok(foldedLoser.armor < 50);

    // Showdown win after staking 120 HP (170 -> 50): winner recovers +120 HP (back to 170) + Warlock lifesteal on top
    const board: Card[] = [
      card(10, 'hearts'),
      card(11, 'hearts'),
      card(12, 'hearts'),
      card(2, 'clubs'),
      card(4, 'spades'),
    ];
    const warlockWinner = makePlayer('w2', 'warlock', {
      hp: 50,
      maxHp: 200,
      currentBet: 120,
      holeCards: [card(14, 'hearts'), card(9, 'hearts')], // Flush (tier 5, base 45)
    });
    const showdownLoser = makePlayer('l2', 'vanguard', {
      hp: 80,
      maxHp: 200,
      armor: 0,
      currentBet: 120,
      holeCards: [card(2, 'diamonds'), card(7, 'clubs')], // One Pair
    });

    const showdownResult = resolveShowdown([warlockWinner, showdownLoser], board, 240);
    // Refund 120 (50 -> 170) + Warlock 25% lifesteal on (45 + 60 = 105 dmg -> floor 26) -> 196 HP total (+146 HP)
    assert.deepEqual(showdownResult.winnerIds, ['w2']);
    assert.equal(showdownResult.targetDamages['w2'], undefined);
    assert.equal(warlockWinner.hp, 196);
    assert.equal(showdownResult.healAmounts['w2'], 146);
    assert.equal(showdownLoser.hp, 0);
    assert.equal(showdownLoser.status, 'eliminated');
  });
});
