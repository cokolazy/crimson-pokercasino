import type { ClassId } from './class';
import type { CombatResult, RoomState } from './game';

export type PlayerActionType = 'fold' | 'check' | 'call' | 'raise' | 'use_skill';

export type EmoteId = 'taunt' | 'angry' | 'smile' | 'laugh';

export interface SendChatPayload {
  roomCode: string;
  text?: string;
  emote?: EmoteId;
}

export interface ChatMessagePayload {
  id: string;
  roomCode: string;
  senderId: string;
  senderName: string;
  senderClassId: ClassId | null;
  text?: string;
  emote?: EmoteId;
  timestamp: number;
}

export interface CreateRoomPayload {
  nickname: string;
}

export interface JoinRoomPayload {
  roomCode: string;
  nickname: string;
}

export interface LeaveRoomPayload {
  roomCode: string;
}

export interface StartGamePayload {
  roomCode: string;
}

export interface NextRoundPayload {
  roomCode: string;
}

export interface RerollClassPayload {
  roomCode: string;
}

export interface PlayerActionPayload {
  roomCode: string;
  action: PlayerActionType;
  amount?: number;
  targetPlayerId?: string;
  cardIndex?: number;
}

export interface UseSkillPayload {
  roomCode: string;
  targetPlayerId?: string;
  targetCardIndex?: number;
}

export interface VfxEventPayload {
  casterId: string;
  classId: ClassId;
  skillName: string;
  targetPlayerId?: string;
  targetCardIndex?: number;
  damage?: number;
  heal?: number;
  callout: string;
}

export interface TurnPromptPayload {
  activePlayerId: string;
  turnDeadline: number;
  minCallAmount: number;
  minRaiseAmount: number;
}

export interface ErrorMessagePayload {
  code: string;
  message: string;
}

export interface ClientToServerEvents {
  create_room: (payload: CreateRoomPayload) => void;
  join_room: (payload: JoinRoomPayload) => void;
  leave_room: (payload: LeaveRoomPayload) => void;
  start_game: (payload: StartGamePayload) => void;
  next_round: (payload: NextRoundPayload) => void;
  reroll_class: (payload: RerollClassPayload) => void;
  player_action: (payload: PlayerActionPayload) => void;
  use_skill: (payload: UseSkillPayload) => void;
  send_chat: (payload: SendChatPayload) => void;
}

export interface ServerToClientEvents {
  room_state: (state: RoomState) => void;
  room_updated: (state: RoomState) => void;
  game_started: (state: RoomState) => void;
  state_sync: (state: RoomState) => void;
  vfx_event: (payload: VfxEventPayload) => void;
  turn_prompt: (payload: TurnPromptPayload) => void;
  round_resolved: (result: CombatResult) => void;
  chat_message: (payload: ChatMessagePayload) => void;
  error: (payload: ErrorMessagePayload) => void;
  error_message: (payload: ErrorMessagePayload) => void;
}
