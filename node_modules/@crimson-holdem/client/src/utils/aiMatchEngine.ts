import {
  BIG_BLIND_COST,
  CLASSES,
  HAND_BASE_DAMAGE,
  POT_DAMAGE_RATIO,
  SMALL_BLIND_COST,
  TURN_TIMER_SECONDS,
  type Card,
  type ClassId,
  type CombatResult,
  type EmoteId,
  type GamePhase,
  type PlayerActionType,
  type PlayerState,
  type Rank,
  type RoomState,
  type Suit,
  type VfxEventPayload,
} from '@crimson-holdem/shared';
import { evaluateHandOdds } from './handOdds';

export const HUMAN_PLAYER_ID = 'human-player';
export const MAX_AI_OPPONENTS = 5;

const ALL_CLASSES: readonly ClassId[] = [
  'rogue',
  'pyromancer',
  'vanguard',
  'chronomancer',
  'warlock',
  'trickster',
];

const SUITS: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
const RANKS: readonly Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

const BOT_PROFILES: ReadonlyArray<{ name: string; aggression: number }> = [
  { name: 'BOT Ironwall', aggression: 0.45 },
  { name: 'BOT Cinder', aggression: 0.68 },
  { name: 'BOT Vex', aggression: 0.56 },
  { name: 'BOT Chrono', aggression: 0.52 },
  { name: 'BOT Jester', aggression: 0.72 },
];

export interface AiOpponentPreview {
  name: string;
  classId: ClassId;
  aggression: number;
}

export function generateAiBotRoster(
  botCount: number,
  excludeClass?: ClassId
): AiOpponentPreview[] {
  const count = Math.max(1, Math.min(MAX_AI_OPPONENTS, botCount));
  const pool = ALL_CLASSES.filter((c) => c !== excludeClass);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = pool[i]!;
    pool[i] = pool[j]!;
    pool[j] = tmp;
  }

  return Array.from({ length: count }, (_, i) => {
    const profile = BOT_PROFILES[i] ?? { name: `BOT #${i + 1}`, aggression: 0.55 };
    const cls = pool[i % pool.length] ?? ALL_CLASSES[(i + 1) % ALL_CLASSES.length]!;
    return {
      name: profile.name,
      classId: cls,
      aggression: profile.aggression,
    };
  });
}

const BOT_QUIPS: Record<EmoteId, readonly string[]> = {
  taunt: ['Berani ikut?', 'Jangan ragu!', 'All-in dong!', 'Kartuku lebih panas!'],
  angry: ['Sialan!', 'Tunggu ronde depan!', 'Hoki doang tuh!', 'Awas kau nanti!'],
  smile: ['Main bagus!', 'Menarik sekali.', 'Lumayan juga.', 'Santai dulu.'],
  laugh: ['Hahaha kena!', 'Mudah sekali!', 'Wkwk panik?', 'Hajar terus!'],
};

export function pickBotReaction(
  trigger: 'human_taunt' | 'human_angry' | 'human_smile' | 'human_laugh' | 'human_text' | 'bot_raise' | 'bot_fold' | 'bot_win'
): { emote: EmoteId; text: string } {
  let emote: EmoteId = 'smile';
  if (trigger === 'human_taunt') {
    emote = Math.random() < 0.55 ? 'angry' : 'taunt';
  } else if (trigger === 'human_angry') {
    emote = Math.random() < 0.65 ? 'laugh' : 'taunt';
  } else if (trigger === 'human_smile') {
    emote = Math.random() < 0.7 ? 'smile' : 'laugh';
  } else if (trigger === 'human_laugh') {
    emote = Math.random() < 0.5 ? 'angry' : 'taunt';
  } else if (trigger === 'human_text') {
    const all: EmoteId[] = ['smile', 'taunt', 'laugh'];
    emote = all[Math.floor(Math.random() * all.length)]!;
  } else if (trigger === 'bot_raise') {
    emote = Math.random() < 0.7 ? 'taunt' : 'laugh';
  } else if (trigger === 'bot_fold') {
    emote = 'angry';
  } else if (trigger === 'bot_win') {
    emote = Math.random() < 0.65 ? 'laugh' : 'smile';
  }

  const lines = BOT_QUIPS[emote];
  const text = lines[Math.floor(Math.random() * lines.length)] ?? 'Hmm!';
  return { emote, text };
}

const BETTING_PHASES: readonly GamePhase[] = ['preflop', 'flop', 'turn', 'river'];
const FOLD_POT_DAMAGE_RATIO = 0.15;
const PYROMANCER_BURN_DAMAGE = 8;
const PYROMANCER_MIN_TIER = 5;
const ROGUE_MAX_CRIT_TIER = 2;
const ROGUE_CRIT_MULTIPLIER = 1.25;
const TRICKSTER_COUNTER_MULTIPLIER = 1.15;
const WARLOCK_LIFESTEAL_RATIO = 0.25;

export interface AiMatchSession {
  room: RoomState;
  deck: Card[];
  fullCommunityCards: Card[];
  actedThisStreet: string[];
  peekedCardsByHuman: Record<string, Card>;
  botAggression: Record<string, number>;
}

export interface AiTurnOutcome {
  session: AiMatchSession;
  actorId: string;
  actorName: string;
  actionType: 'fold' | 'check' | 'call' | 'raise' | 'skill';
  amount?: number;
  callout: string;
  vfxEvent?: VfxEventPayload;
  toast: string;
}

interface EvaluatedHand {
  tier: number;
  handName: string;
  tieBreakers: number[];
}

function createShuffledDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ rank, suit });
    }
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = deck[i]!;
    deck[i] = deck[j]!;
    deck[j] = tmp;
  }
  return deck;
}

function getStraightHigh(uniqueDesc: number[]): number | null {
  if (uniqueDesc.length !== 5) return null;
  const r0 = uniqueDesc[0]!;
  const r1 = uniqueDesc[1]!;
  const r2 = uniqueDesc[2]!;
  const r3 = uniqueDesc[3]!;
  const r4 = uniqueDesc[4]!;
  if (r0 === 14 && r1 === 5 && r2 === 4 && r3 === 3 && r4 === 2) return 5;
  if (r0 - r4 === 4) return r0;
  return null;
}

function evaluateFive(five: Card[]): EvaluatedHand {
  const sorted = [...five].sort((a, b) => b.rank - a.rank);
  const first = sorted[0]!;
  const isFlush = sorted.every((c) => c.suit === first.suit);
  const counts = new Map<number, number>();
  for (const c of sorted) {
    counts.set(c.rank, (counts.get(c.rank) ?? 0) + 1);
  }
  const groups = Array.from(counts.entries()).sort((a, b) =>
    b[1] !== a[1] ? b[1] - a[1] : b[0] - a[0]
  );
  const uniqueDesc: number[] = [];
  for (const c of sorted) {
    if (!uniqueDesc.includes(c.rank)) uniqueDesc.push(c.rank);
  }
  const straightHigh = getStraightHigh(uniqueDesc);

  if (isFlush && straightHigh !== null) {
    return {
      tier: 8,
      handName: straightHigh === 14 ? 'Royal Flush' : 'Straight Flush',
      tieBreakers: [straightHigh],
    };
  }
  const g0 = groups[0]!;
  const g1 = groups[1];
  if (g1 && g0[1] === 4) {
    return { tier: 7, handName: 'Four of a Kind', tieBreakers: [g0[0], g1[0]] };
  }
  if (g1 && g0[1] === 3 && g1[1] === 2) {
    return { tier: 6, handName: 'Full House', tieBreakers: [g0[0], g1[0]] };
  }
  if (isFlush) {
    return { tier: 5, handName: 'Flush', tieBreakers: sorted.map((c) => c.rank) };
  }
  if (straightHigh !== null) {
    return { tier: 4, handName: 'Straight', tieBreakers: [straightHigh] };
  }
  if (g0[1] === 3) {
    return {
      tier: 3,
      handName: 'Three of a Kind',
      tieBreakers: [g0[0], ...groups.slice(1).map((g) => g[0])],
    };
  }
  if (g1 && g0[1] === 2 && g1[1] === 2) {
    return {
      tier: 2,
      handName: 'Two Pair',
      tieBreakers: [g0[0], g1[0], groups[2]?.[0] ?? 0],
    };
  }
  if (g0[1] === 2) {
    return {
      tier: 1,
      handName: 'One Pair',
      tieBreakers: [g0[0], ...groups.slice(1).map((g) => g[0])],
    };
  }
  return { tier: 0, handName: 'High Card', tieBreakers: sorted.map((c) => c.rank) };
}

function compareHands(a: EvaluatedHand, b: EvaluatedHand): number {
  if (a.tier !== b.tier) return a.tier - b.tier;
  const maxLen = Math.max(a.tieBreakers.length, b.tieBreakers.length);
  for (let i = 0; i < maxLen; i++) {
    const diff = (a.tieBreakers[i] ?? 0) - (b.tieBreakers[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function evaluateBestHand(cards: Card[]): EvaluatedHand {
  const n = cards.length;
  let best: EvaluatedHand | null = null;
  for (let a = 0; a < n - 4; a++) {
    for (let b = a + 1; b < n - 3; b++) {
      for (let c = b + 1; c < n - 2; c++) {
        for (let d = c + 1; d < n - 1; d++) {
          for (let e = d + 1; e < n; e++) {
            const ev = evaluateFive([cards[a]!, cards[b]!, cards[c]!, cards[d]!, cards[e]!]);
            if (!best || compareHands(ev, best) > 0) best = ev;
          }
        }
      }
    }
  }
  return best ?? { tier: 0, handName: 'High Card', tieBreakers: [0] };
}

function cloneSession(s: AiMatchSession): AiMatchSession {
  return {
    room: {
      ...s.room,
      players: s.room.players.map((p) => ({
        ...p,
        holeCards: p.holeCards ? p.holeCards.map((c) => ({ ...c })) : null,
      })),
      communityCards: s.room.communityCards.map((c) => ({ ...c })),
    },
    deck: s.deck.map((c) => ({ ...c })),
    fullCommunityCards: s.fullCommunityCards.map((c) => ({ ...c })),
    actedThisStreet: [...s.actedThisStreet],
    peekedCardsByHuman: { ...s.peekedCardsByHuman },
    botAggression: { ...s.botAggression },
  };
}

function applyDamageWithShield(target: PlayerState, incoming: number) {
  const dmg = Math.max(0, Math.floor(incoming));
  const shieldLost = Math.min(Math.max(0, target.armor), dmg);
  target.armor = Math.max(0, target.armor - shieldLost);
  const hpLost = dmg - shieldLost;
  target.hp = Math.max(0, target.hp - hpLost);
  const eliminated = target.hp <= 0;
  if (eliminated) {
    target.hp = 0;
    target.status = 'eliminated';
  }
  return { totalApplied: shieldLost + hpLost, shieldLost, hpLost, eliminated };
}

function refundWinnerStake(winner: PlayerState, healAmounts: Record<string, number>) {
  const staked = Math.max(0, Math.floor(winner.currentBet));
  if (staked <= 0) return;
  const recovered = Math.max(0, Math.min(winner.maxHp - winner.hp, staked));
  if (recovered > 0) {
    winner.hp = Math.min(winner.maxHp, winner.hp + recovered);
    healAmounts[winner.id] = (healAmounts[winner.id] ?? 0) + recovered;
  }
}

function getHighestBet(players: PlayerState[]): number {
  return players.reduce((max, p) => Math.max(max, p.currentBet), 0);
}

function findNextAliveIndex(players: PlayerState[], startIdx: number): number {
  const n = players.length;
  for (let offset = 1; offset <= n; offset++) {
    const idx = (startIdx + offset) % n;
    const p = players[idx];
    if (p && p.hp > 0 && p.status !== 'eliminated') return idx;
  }
  return 0;
}

function findNextActionableIndex(players: PlayerState[], startIdx: number): number {
  const n = players.length;
  for (let offset = 1; offset <= n; offset++) {
    const idx = (startIdx + offset) % n;
    const p = players[idx];
    if (p && p.status === 'active' && p.hp > 1) return idx;
  }
  return -1;
}

function shouldAutoRunout(state: RoomState): boolean {
  if (!BETTING_PHASES.includes(state.phase)) return false;
  const active = state.players.filter((p) => p.status === 'active');
  if (active.length < 2) return false;
  const highest = getHighestBet(state.players);
  const able = active.filter((p) => p.hp > 1);
  if (able.length === 0) return true;
  if (able.length === 1 && able[0]!.currentBet >= highest) return true;
  return false;
}

function resolveFoldWin(state: RoomState, winner: PlayerState): CombatResult {
  const baseDamage = HAND_BASE_DAMAGE[0] ?? 8;
  const potBonusDamage = Math.floor(state.potEnergy * FOLD_POT_DAMAGE_RATIO);
  const totalDamage = baseDamage + potBonusDamage;
  const targets = state.players.filter(
    (p) => p.id !== winner.id && p.status !== 'eliminated'
  );
  const targetDamages: Record<string, number> = {};
  const shieldDamages: Record<string, number> = {};
  const hpDamages: Record<string, number> = {};
  const healAmounts: Record<string, number> = {};
  const eliminatedIds: string[] = [];

  refundWinnerStake(winner, healAmounts);

  if (targets.length > 0) {
    const perTarget = Math.ceil(totalDamage / targets.length);
    for (const target of targets) {
      const applied = applyDamageWithShield(target, perTarget);
      targetDamages[target.id] = applied.totalApplied;
      shieldDamages[target.id] = applied.shieldLost;
      hpDamages[target.id] = applied.hpLost;
      if (applied.eliminated) eliminatedIds.push(target.id);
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

function resolveFullShowdown(state: RoomState): CombatResult {
  const active = state.players.filter((p) => p.status === 'active');
  let bestHand: EvaluatedHand | null = null;
  let winnerIds: string[] = [];

  for (const p of active) {
    const cards = [...(p.holeCards ?? []), ...state.communityCards];
    const ev = cards.length >= 5 ? evaluateBestHand(cards) : { tier: 0, handName: 'High Card', tieBreakers: [0] };
    if (!bestHand) {
      bestHand = ev;
      winnerIds = [p.id];
    } else {
      const cmp = compareHands(ev, bestHand);
      if (cmp > 0) {
        bestHand = ev;
        winnerIds = [p.id];
      } else if (cmp === 0) {
        winnerIds.push(p.id);
      }
    }
  }

  const winningHand = bestHand ?? { tier: 0, handName: 'High Card', tieBreakers: [0] };
  const winnerSet = new Set(winnerIds);
  const winners = active.filter((p) => winnerSet.has(p.id));
  const targets = active.filter((p) => !winnerSet.has(p.id));

  const baseDamage = HAND_BASE_DAMAGE[winningHand.tier] ?? 8;
  const potBonusDamage = Math.floor(state.potEnergy * POT_DAMAGE_RATIO);
  const combinedBase = baseDamage + potBonusDamage;
  const perWinnerShare = Math.ceil(combinedBase / Math.max(1, winners.length));

  const targetDamages: Record<string, number> = {};
  const shieldDamages: Record<string, number> = {};
  const hpDamages: Record<string, number> = {};
  const healAmounts: Record<string, number> = {};
  const eliminatedSet = new Set<string>();
  let totalBudget = 0;

  for (const winner of winners) {
    refundWinnerStake(winner, healAmounts);

    let modified = perWinnerShare;
    if (winner.classId === 'rogue' && winningHand.tier <= ROGUE_MAX_CRIT_TIER) {
      modified = Math.round(modified * ROGUE_CRIT_MULTIPLIER);
    } else if (
      winner.classId === 'trickster' &&
      targets.some((t) => t.currentBet > winner.currentBet)
    ) {
      modified = Math.round(modified * TRICKSTER_COUNTER_MULTIPLIER);
    }
    totalBudget += modified;

    if (targets.length === 0) continue;
    const perTarget = Math.ceil(modified / targets.length);
    let dealtByWinner = 0;

    for (const target of targets) {
      const applied = applyDamageWithShield(target, perTarget);
      targetDamages[target.id] = (targetDamages[target.id] ?? 0) + applied.totalApplied;
      shieldDamages[target.id] = (shieldDamages[target.id] ?? 0) + applied.shieldLost;
      hpDamages[target.id] = (hpDamages[target.id] ?? 0) + applied.hpLost;
      dealtByWinner += applied.totalApplied;
      if (winner.classId === 'pyromancer' && winningHand.tier >= PYROMANCER_MIN_TIER) {
        target.burnDamage += PYROMANCER_BURN_DAMAGE;
      }
      if (applied.eliminated) eliminatedSet.add(target.id);
    }

    if (winner.classId === 'warlock' && dealtByWinner > 0) {
      const rawHeal = Math.floor(dealtByWinner * WARLOCK_LIFESTEAL_RATIO);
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
    totalDamage: totalBudget,
    targetDamages,
    shieldDamages,
    hpDamages,
    healAmounts,
    eliminatedIds: Array.from(eliminatedSet),
  };
}

function finalizeToShowdownOrGameOver(session: AiMatchSession, result: CombatResult) {
  const { room } = session;
  room.lastCombatResult = result;
  room.isAllInRunout = false;
  room.activeTurnPlayerId = null;
  room.turnDeadline = null;
  room.phase = 'showdown';
}

function advanceAfterActionInSession(session: AiMatchSession, lastActorId: string) {
  const { room } = session;
  const active = room.players.filter((p) => p.status === 'active');

  if (active.length <= 1) {
    const winner = active[0];
    if (winner) {
      finalizeToShowdownOrGameOver(session, resolveFoldWin(room, winner));
    } else {
      room.phase = 'game_over';
      room.activeTurnPlayerId = null;
      room.turnDeadline = null;
    }
    return;
  }

  if (shouldAutoRunout(room)) {
    room.isAllInRunout = true;
    room.activeTurnPlayerId = null;
    room.turnDeadline = null;
    session.actedThisStreet = [];
    return;
  }

  const highest = getHighestBet(room.players);
  const able = active.filter((p) => p.hp > 1);
  const allMatched = able.every(
    (p) => session.actedThisStreet.includes(p.id) && p.currentBet >= highest
  );

  if (allMatched) {
    session.actedThisStreet = [];
    if (room.phase === 'preflop') {
      room.phase = 'flop';
      room.communityCards = session.fullCommunityCards.slice(0, 3);
    } else if (room.phase === 'flop') {
      room.phase = 'turn';
      room.communityCards = session.fullCommunityCards.slice(0, 4);
    } else if (room.phase === 'turn') {
      room.phase = 'river';
      room.communityCards = session.fullCommunityCards.slice(0, 5);
    } else if (room.phase === 'river') {
      room.communityCards = session.fullCommunityCards.slice(0, 5);
      finalizeToShowdownOrGameOver(session, resolveFullShowdown(room));
      return;
    }

    if (shouldAutoRunout(room)) {
      room.isAllInRunout = true;
      room.activeTurnPlayerId = null;
      room.turnDeadline = null;
      return;
    }

    const nextIdx = findNextActionableIndex(room.players, room.dealerIndex);
    if (nextIdx < 0) {
      room.isAllInRunout = true;
      room.activeTurnPlayerId = null;
      room.turnDeadline = null;
      return;
    }
    room.activeTurnPlayerId = room.players[nextIdx]!.id;
    room.turnDeadline = Date.now() + TURN_TIMER_SECONDS * 1000;
    return;
  }

  const actorIdx = room.players.findIndex((p) => p.id === lastActorId);
  const nextIdx = findNextActionableIndex(room.players, actorIdx);
  if (nextIdx < 0) {
    room.isAllInRunout = true;
    room.activeTurnPlayerId = null;
    room.turnDeadline = null;
    return;
  }
  room.activeTurnPlayerId = room.players[nextIdx]!.id;
  room.turnDeadline = Date.now() + TURN_TIMER_SECONDS * 1000;
}

function dealNewRoundInPlace(session: AiMatchSession) {
  const { room } = session;

  if (room.roundNumber > 0) {
    for (const p of room.players) {
      if (p.status === 'eliminated') continue;
      if (p.burnDamage > 0) {
        p.hp = Math.max(0, p.hp - p.burnDamage);
        p.burnDamage = 0;
        if (p.hp <= 0) {
          p.hp = 0;
          p.status = 'eliminated';
        }
      }
      p.skillCooldownLeft = Math.max(0, p.skillCooldownLeft - 1);
    }
  }

  const aliveIndices = room.players
    .map((p, i) => (p.hp > 0 && p.status !== 'eliminated' ? i : -1))
    .filter((i) => i >= 0);

  if (aliveIndices.length <= 1) {
    room.phase = 'game_over';
    room.isAllInRunout = false;
    room.activeTurnPlayerId = null;
    room.turnDeadline = null;
    return;
  }

  const deck = createShuffledDeck();
  session.deck = deck;
  session.actedThisStreet = [];
  session.peekedCardsByHuman = {};

  room.roundNumber += 1;
  room.lastCombatResult = null;
  room.lockedCardIndex = null;
  room.potEnergy = 0;
  room.isAllInRunout = false;
  room.communityCards = [];
  room.dealerIndex = findNextAliveIndex(room.players, room.dealerIndex);

  for (const p of room.players) {
    p.currentBet = 0;
    if (p.hp > 0 && p.status !== 'eliminated') {
      p.status = 'active';
      p.holeCards = [deck.pop()!, deck.pop()!];
    } else {
      p.holeCards = null;
    }
  }

  session.fullCommunityCards = [
    deck.pop()!,
    deck.pop()!,
    deck.pop()!,
    deck.pop()!,
    deck.pop()!,
  ];

  const sbIndex =
    aliveIndices.length === 2
      ? room.dealerIndex
      : findNextAliveIndex(room.players, room.dealerIndex);
  const bbIndex = findNextAliveIndex(room.players, sbIndex);

  const sbPlayer = room.players[sbIndex];
  const bbPlayer = room.players[bbIndex];
  if (sbPlayer) {
    const cost = Math.min(SMALL_BLIND_COST, Math.max(0, sbPlayer.hp - 1));
    sbPlayer.hp -= cost;
    sbPlayer.currentBet = cost;
    room.potEnergy += cost;
  }
  if (bbPlayer) {
    const cost = Math.min(BIG_BLIND_COST, Math.max(0, bbPlayer.hp - 1));
    bbPlayer.hp -= cost;
    bbPlayer.currentBet = cost;
    room.potEnergy += cost;
  }

  room.phase = 'preflop';
  if (shouldAutoRunout(room)) {
    room.isAllInRunout = true;
    room.activeTurnPlayerId = null;
    room.turnDeadline = null;
    return;
  }

  const firstIdx = findNextActionableIndex(room.players, bbIndex);
  room.activeTurnPlayerId = firstIdx >= 0 ? room.players[firstIdx]!.id : null;
  room.turnDeadline = firstIdx >= 0 ? Date.now() + TURN_TIMER_SECONDS * 1000 : null;
}

export function createAiMatchSession(
  humanNickname: string,
  botCount = 3,
  preferredHumanClass?: ClassId,
  customBotRoster?: AiOpponentPreview[]
): AiMatchSession {
  const cleanName = humanNickname.trim().slice(0, 16) || 'Player';
  const clampedBots = Math.max(1, Math.min(MAX_AI_OPPONENTS, botCount));

  const pool = [...ALL_CLASSES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = pool[i]!;
    pool[i] = pool[j]!;
    pool[j] = tmp;
  }

  const humanClass: ClassId = preferredHumanClass ?? pool[0]!;
  const roster =
    customBotRoster && customBotRoster.length === clampedBots
      ? customBotRoster
      : generateAiBotRoster(clampedBots, humanClass);

  const makeSeat = (id: string, nickname: string, classId: ClassId): PlayerState => {
    const def = CLASSES[classId];
    return {
      id,
      nickname,
      classId,
      hp: def.baseHp,
      maxHp: def.baseHp,
      mana: def.baseMana,
      armor: def.baseArmor,
      burnDamage: 0,
      status: 'active',
      holeCards: null,
      currentBet: 0,
      skillCooldownLeft: 0,
      hasRerolledClass: false,
    };
  };

  const players: PlayerState[] = [makeSeat(HUMAN_PLAYER_ID, cleanName, humanClass)];
  const botAggression: Record<string, number> = {};

  for (let i = 0; i < roster.length; i++) {
    const entry = roster[i]!;
    const botId = `ai-bot-${i + 1}`;
    players.push(makeSeat(botId, entry.name, entry.classId));
    botAggression[botId] = entry.aggression;
  }

  const session: AiMatchSession = {
    room: {
      roomCode: 'VS-AI',
      hostId: HUMAN_PLAYER_ID,
      phase: 'preflop',
      players,
      communityCards: [],
      lockedCardIndex: null,
      potEnergy: 0,
      dealerIndex: players.length - 1,
      activeTurnPlayerId: null,
      turnDeadline: null,
      roundNumber: 0,
      lastCombatResult: null,
      isAllInRunout: false,
    },
    deck: [],
    fullCommunityCards: [],
    actedThisStreet: [],
    peekedCardsByHuman: {},
    botAggression,
  };

  dealNewRoundInPlace(session);
  return session;
}

export function applyAiMatchAction(
  prev: AiMatchSession,
  actorId: string,
  action: PlayerActionType,
  amount?: number
): AiMatchSession {
  const next = cloneSession(prev);
  const { room } = next;
  if (!BETTING_PHASES.includes(room.phase) || room.isAllInRunout) return next;
  if (room.activeTurnPlayerId !== actorId) return next;

  const actor = room.players.find((p) => p.id === actorId);
  if (!actor || actor.status !== 'active') return next;

  const highest = getHighestBet(room.players);
  const toCall = Math.max(0, highest - actor.currentBet);

  if (action === 'fold') {
    actor.status = 'folded';
    if (!next.actedThisStreet.includes(actorId)) next.actedThisStreet.push(actorId);
  } else if (action === 'check') {
    if (toCall === 0 && !next.actedThisStreet.includes(actorId)) {
      next.actedThisStreet.push(actorId);
    }
  } else if (action === 'call') {
    const pay = Math.min(toCall, Math.max(0, actor.hp - 1));
    actor.hp -= pay;
    actor.currentBet += pay;
    room.potEnergy += pay;
    if (!next.actedThisStreet.includes(actorId)) next.actedThisStreet.push(actorId);
  } else if (action === 'raise') {
    const requested = Math.max(SMALL_BLIND_COST, Math.floor(amount ?? BIG_BLIND_COST));
    const maxPay = Math.max(0, actor.hp - 1);
    const totalPay = Math.min(maxPay, toCall + requested);
    if (totalPay > 0) {
      actor.hp -= totalPay;
      actor.currentBet += totalPay;
      room.potEnergy += totalPay;
      next.actedThisStreet = [actorId];
    }
  }

  advanceAfterActionInSession(next, actorId);
  return next;
}

export function applyAiMatchSkill(
  prev: AiMatchSession,
  casterId: string,
  opts: { targetPlayerId?: string; targetCardIndex?: number } = {}
): { session: AiMatchSession; vfxEvent: VfxEventPayload | null } {
  const next = cloneSession(prev);
  const { room } = next;
  if (!BETTING_PHASES.includes(room.phase) || room.isAllInRunout) {
    return { session: next, vfxEvent: null };
  }
  if (room.activeTurnPlayerId !== casterId) {
    return { session: next, vfxEvent: null };
  }

  const caster = room.players.find((p) => p.id === casterId);
  if (!caster || caster.status !== 'active') {
    return { session: next, vfxEvent: null };
  }
  const classId: ClassId = caster.classId ?? 'rogue';
  const def = CLASSES[classId];
  if (caster.skillCooldownLeft > 0 || caster.mana < def.skillManaCost) {
    return { session: next, vfxEvent: null };
  }

  caster.mana = Math.max(0, caster.mana - def.skillManaCost);
  caster.skillCooldownLeft = def.skillCooldown;

  const opponents = room.players.filter((p) => p.id !== casterId && p.status === 'active');
  const chosenTarget =
    (opts.targetPlayerId ? opponents.find((p) => p.id === opts.targetPlayerId) : null) ??
    opponents[0];

  let vfxEvent: VfxEventPayload = {
    casterId,
    classId,
    skillName: def.skillName,
    callout: `${def.skillName.toUpperCase()}!`,
  };

  if (classId === 'vanguard') {
    caster.armor += 8;
    vfxEvent = { ...vfxEvent, callout: 'IRON BULWARK +8 SHD!' };
  } else if (classId === 'pyromancer' && chosenTarget) {
    chosenTarget.burnDamage += PYROMANCER_BURN_DAMAGE;
    vfxEvent = {
      ...vfxEvent,
      targetPlayerId: chosenTarget.id,
      callout: `IGNITE! BURN +${PYROMANCER_BURN_DAMAGE}`,
    };
  } else if (classId === 'warlock' && chosenTarget) {
    const applied = applyDamageWithShield(chosenTarget, 10);
    const heal = Math.min(caster.maxHp - caster.hp, 10);
    caster.hp = Math.min(caster.maxHp, caster.hp + heal);
    vfxEvent = {
      ...vfxEvent,
      targetPlayerId: chosenTarget.id,
      damage: applied.totalApplied,
      heal,
      callout: 'SOUL SIPHON!',
    };
  } else if (classId === 'rogue' && chosenTarget) {
    if (casterId === HUMAN_PLAYER_ID && chosenTarget.holeCards?.[0]) {
      next.peekedCardsByHuman[chosenTarget.id] = chosenTarget.holeCards[0];
    }
    vfxEvent = {
      ...vfxEvent,
      targetPlayerId: chosenTarget.id,
      callout: 'SHADOW PEEK!',
    };
  } else if (classId === 'chronomancer') {
    const slot =
      typeof opts.targetCardIndex === 'number'
        ? Math.max(0, Math.min(4, opts.targetCardIndex))
        : Math.min(4, room.communityCards.length);
    room.lockedCardIndex = slot;
    vfxEvent = {
      ...vfxEvent,
      targetCardIndex: slot,
      callout: 'TEMPORAL LOCK!',
    };
  } else if (classId === 'trickster') {
    if (caster.holeCards && caster.holeCards.length === 2 && next.deck.length > 0) {
      const weakestIdx = caster.holeCards[0]!.rank <= caster.holeCards[1]!.rank ? 0 : 1;
      caster.holeCards[weakestIdx] = next.deck.pop()!;
    }
    vfxEvent = { ...vfxEvent, callout: 'SLEIGHT OF HAND!' };
  }

  // Cek jika Warlock Soul Siphon mengeliminasi lawan terakhir
  const aliveActive = room.players.filter((p) => p.status === 'active');
  if (aliveActive.length <= 1 && aliveActive[0]) {
    finalizeToShowdownOrGameOver(next, resolveFoldWin(room, aliveActive[0]));
  }

  return { session: next, vfxEvent };
}

/**
 * Menjalankan 1 keputusan otomatis untuk AI yang sedang mendapat giliran
 * (memilih memakai SKILL kelas atau aksi poker FOLD/CHECK/CALL/RAISE).
 */
export function executeBotTurn(prev: AiMatchSession): AiTurnOutcome | null {
  const { room } = prev;
  const botId = room.activeTurnPlayerId;
  if (!botId || botId === HUMAN_PLAYER_ID || room.isAllInRunout) return null;
  if (!BETTING_PHASES.includes(room.phase)) return null;

  const bot = room.players.find((p) => p.id === botId);
  if (!bot || bot.status !== 'active') return null;

  const classId: ClassId = bot.classId ?? 'vanguard';
  const def = CLASSES[classId];
  const activeOpps = room.players.filter((p) => p.id !== botId && p.status === 'active');
  const odds = evaluateHandOdds(bot.holeCards, room.communityCards, Math.max(1, activeOpps.length));
  const winPct = odds?.winPercent ?? 45;
  const highest = getHighestBet(room.players);
  const toCall = Math.max(0, highest - bot.currentBet);
  const maxPay = Math.max(0, bot.hp - 1);
  const aggression = prev.botAggression[botId] ?? 0.55;

  // 1. Pertimbangkan memakai Skill kelas bila MP & cooldown siap
  const canUseSkill = bot.skillCooldownLeft === 0 && bot.mana >= def.skillManaCost;
  if (canUseSkill && activeOpps.length > 0) {
    const shouldCast =
      (classId === 'vanguard' && (bot.armor < 40 || toCall >= 15) && Math.random() < 0.6) ||
      (classId === 'pyromancer' && activeOpps.some((o) => o.burnDamage === 0) && Math.random() < 0.45) ||
      (classId === 'warlock' && (bot.hp < bot.maxHp - 15 || room.phase === 'turn' || room.phase === 'river') && Math.random() < 0.5) ||
      (classId === 'chronomancer' && room.lockedCardIndex === null && room.phase !== 'river' && Math.random() < 0.4) ||
      (classId === 'trickster' && winPct < 42 && Math.random() < 0.55) ||
      (classId === 'rogue' && room.phase !== 'preflop' && Math.random() < 0.35);

    if (shouldCast) {
      const preferredTarget =
        activeOpps.find((o) => o.id === HUMAN_PLAYER_ID) ?? activeOpps[0];
      const { session, vfxEvent } = applyAiMatchSkill(prev, botId, {
        targetPlayerId: preferredTarget?.id,
        targetCardIndex: Math.min(4, room.communityCards.length),
      });
      if (vfxEvent) {
        return {
          session,
          actorId: botId,
          actorName: bot.nickname,
          actionType: 'skill',
          callout: vfxEvent.callout,
          vfxEvent,
          toast: `${bot.nickname} memakai ${def.skillName.toUpperCase()}!`,
        };
      }
    }
  }

  // 2. Evaluasi aksi poker (FOLD / CHECK / CALL / RAISE) berbasis kekuatan tangan & pot odds
  const roll = Math.random();
  const potOdds = toCall > 0 ? (toCall / Math.max(1, room.potEnergy + toCall)) * 100 : 0;
  const effectiveStrength = winPct + (aggression - 0.5) * 16 + (roll - 0.5) * 14;

  // Jika harus call jumlah besar dengan tangan lemah -> FOLD (kecuali kadang bluff)
  if (toCall > 0 && effectiveStrength < Math.max(28, potOdds * 0.82) && toCall >= 15 && roll > 0.14) {
    const next = applyAiMatchAction(prev, botId, 'fold');
    return {
      session: next,
      actorId: botId,
      actorName: bot.nickname,
      actionType: 'fold',
      callout: `${bot.nickname.toUpperCase()} FOLD`,
      toast: `${bot.nickname} memilih FOLD`,
    };
  }

  // Tangan sangat kuat atau agresif -> RAISE (termasuk peluang ALL-IN saat tangan monster)
  const maxRaiseRoom = Math.max(0, maxPay - toCall);
  if (maxRaiseRoom >= SMALL_BLIND_COST && effectiveStrength >= 62 && roll < aggression + 0.2) {
    let raiseAmt = 10;
    if (effectiveStrength >= 84 && roll < 0.28 && maxRaiseRoom >= 30) {
      raiseAmt = maxRaiseRoom; // Dramatic All-In push
    } else if (effectiveStrength >= 74) {
      raiseAmt = Math.min(maxRaiseRoom, 25);
    } else {
      raiseAmt = Math.min(maxRaiseRoom, 15);
    }
    const clampedRaise = Math.max(SMALL_BLIND_COST, raiseAmt);
    const next = applyAiMatchAction(prev, botId, 'raise', clampedRaise);
    return {
      session: next,
      actorId: botId,
      actorName: bot.nickname,
      actionType: 'raise',
      amount: clampedRaise,
      callout: clampedRaise >= maxRaiseRoom ? 'ALL IN!' : `RAISE +${clampedRaise}!`,
      toast: `${bot.nickname} RAISE +${clampedRaise}!`,
    };
  }

  // Jika tidak ada taruhan untuk di-call -> CHECK (atau sesekali value bet kecil)
  if (toCall === 0) {
    if (maxRaiseRoom >= 10 && effectiveStrength >= 54 && roll < aggression * 0.45) {
      const betAmt = Math.min(maxRaiseRoom, 10);
      const next = applyAiMatchAction(prev, botId, 'raise', betAmt);
      return {
        session: next,
        actorId: botId,
        actorName: bot.nickname,
        actionType: 'raise',
        amount: betAmt,
        callout: `RAISE +${betAmt}!`,
        toast: `${bot.nickname} BET +${betAmt}!`,
      };
    }
    const next = applyAiMatchAction(prev, botId, 'check');
    return {
      session: next,
      actorId: botId,
      actorName: bot.nickname,
      actionType: 'check',
      callout: 'CHECK',
      toast: `${bot.nickname} CHECK`,
    };
  }

  // Default: CALL taruhan
  const actualCall = Math.min(toCall, maxPay);
  const next = applyAiMatchAction(prev, botId, 'call');
  return {
    session: next,
    actorId: botId,
    actorName: bot.nickname,
    actionType: 'call',
    amount: actualCall,
    callout: `CALL ${actualCall}!`,
    toast: `${bot.nickname} CALL ${actualCall}`,
  };
}

export function stepAiMatchRunout(prev: AiMatchSession): AiMatchSession {
  const next = cloneSession(prev);
  const { room } = next;
  if (!room.isAllInRunout || !BETTING_PHASES.includes(room.phase)) return next;

  if (room.phase === 'preflop') {
    room.phase = 'flop';
    room.communityCards = next.fullCommunityCards.slice(0, 3);
  } else if (room.phase === 'flop') {
    room.phase = 'turn';
    room.communityCards = next.fullCommunityCards.slice(0, 4);
  } else if (room.phase === 'turn') {
    room.phase = 'river';
    room.communityCards = next.fullCommunityCards.slice(0, 5);
  } else if (room.phase === 'river') {
    room.communityCards = next.fullCommunityCards.slice(0, 5);
    finalizeToShowdownOrGameOver(next, resolveFullShowdown(room));
  }

  return next;
}

export function startNextAiRound(prev: AiMatchSession): AiMatchSession {
  const next = cloneSession(prev);
  dealNewRoundInPlace(next);
  return next;
}
