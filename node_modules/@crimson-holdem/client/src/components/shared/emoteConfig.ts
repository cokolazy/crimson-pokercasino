import type { EmoteId } from '@crimson-holdem/shared';

export interface EmoteMeta {
  id: EmoteId;
  face: string;
  label: string;
  bg: string;
  border: string;
  text: string;
  defaultQuip: string;
}

export const EMOTE_LIST: readonly EmoteMeta[] = [
  {
    id: 'taunt',
    face: '>:[',
    label: 'EJEK',
    bg: '#3B1854',
    border: '#C084FC',
    text: '#F5D0FE',
    defaultQuip: 'Berani ikut?',
  },
  {
    id: 'angry',
    face: '>:(',
    label: 'MARAH',
    bg: '#5C131C',
    border: '#F87171',
    text: '#FECACA',
    defaultQuip: 'Awas ronde depan!',
  },
  {
    id: 'smile',
    face: ':]',
    label: 'SENYUM',
    bg: '#123D28',
    border: '#4ADE80',
    text: '#BBF7D0',
    defaultQuip: 'Main bagus!',
  },
  {
    id: 'laugh',
    face: ':D',
    label: 'TAWA',
    bg: '#5C3B09',
    border: '#FFE45E',
    text: '#FEF08A',
    defaultQuip: 'Hahaha!',
  },
];

export const EMOTE_MAP: Record<EmoteId, EmoteMeta> = {
  taunt: EMOTE_LIST[0]!,
  angry: EMOTE_LIST[1]!,
  smile: EMOTE_LIST[2]!,
  laugh: EMOTE_LIST[3]!,
};

export interface PlayerChatBubble {
  emote?: EmoteId;
  text?: string;
  key: number;
}
