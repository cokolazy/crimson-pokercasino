import type { Card } from './card';
import type { ClassId } from './class';

export type GamePhase =
  | 'lobby'
  | 'class_roll'
  | 'preflop'
  | 'flop'
  | 'turn'
  | 'river'
  | 'showdown'
  | 'game_over';

export type PlayerStatus = 'active' | 'folded' | 'eliminated' | 'disconnected';

export interface PlayerState {
  id: string;
  nickname: string;
  classId: ClassId | null;
  hp: number;
  maxHp: number;
  mana: number;
  armor: number;
  burnDamage: number;
  status: PlayerStatus;
  holeCards: Card[] | null;
  currentBet: number;
  skillCooldownLeft: number;
  hasRerolledClass: boolean;
}

export interface CombatResult {
  winnerIds: string[];
  handName: string;
  handTier: number;
  baseDamage: number;
  potBonusDamage: number;
  totalDamage: number;
  targetDamages: Record<string, number>;
  shieldDamages?: Record<string, number>;
  hpDamages?: Record<string, number>;
  healAmounts: Record<string, number>;
  eliminatedIds: string[];
}

export interface NextRoundReadyState {
  readyPlayerIds: string[];
  readyCount: number;
  totalCount: number;
  deadline: number;
}

export interface RoomState {
  roomCode: string;
  hostId: string;
  phase: GamePhase;
  players: PlayerState[];
  communityCards: Card[];
  lockedCardIndex: number | null;
  potEnergy: number;
  dealerIndex: number;
  activeTurnPlayerId: string | null;
  turnDeadline: number | null;
  roundNumber: number;
  lastCombatResult: CombatResult | null;
  isAllInRunout?: boolean;
  nextRoundReady?: NextRoundReadyState | null;
}
