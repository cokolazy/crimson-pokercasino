import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type {
  ChatMessagePayload,
  ClientToServerEvents,
  PlayerActionPayload,
  RoomState,
  SendChatPayload,
  ServerToClientEvents,
  UseSkillPayload,
  VfxEventPayload,
} from '@crimson-holdem/shared';

type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export interface UseGameSocketReturn {
  connected: boolean;
  playerId: string | null;
  roomState: RoomState | null;
  lastVfxEvent: (VfxEventPayload & { seq: number }) | null;
  chatMessages: ChatMessagePayload[];
  errorMessage: string | null;
  clearError: () => void;
  createRoom: (nickname: string) => void;
  joinRoom: (roomCode: string, nickname: string) => void;
  leaveRoom: () => void;
  rerollClass: () => void;
  startGame: () => void;
  nextRound: () => void;
  sendPlayerAction: (payload: Omit<PlayerActionPayload, 'roomCode'>) => void;
  sendUseSkill: (payload?: Omit<UseSkillPayload, 'roomCode'>) => void;
  sendChat: (payload: Omit<SendChatPayload, 'roomCode'>) => void;
}

export function normalizeSocketUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';

  if (/^https:\/\//i.test(trimmed)) {
    return `wss://${trimmed.slice('https://'.length)}`;
  }
  if (/^http:\/\//i.test(trimmed)) {
    return `ws://${trimmed.slice('http://'.length)}`;
  }
  if (/^wss:\/\//i.test(trimmed)) {
    return `wss://${trimmed.slice('wss://'.length)}`;
  }
  if (/^ws:\/\//i.test(trimmed)) {
    return `ws://${trimmed.slice('ws://'.length)}`;
  }

  const isLocalHost =
    /^(localhost|127\.0\.0\.1|0\.0\.0\.0|192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)/i.test(
      trimmed
    );
  return `${isLocalHost ? 'ws' : 'wss'}://${trimmed}`;
}

function resolveDefaultServerUrl(): string {
  const envUrl = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env
    ?.VITE_SERVER_URL;
  if (envUrl && envUrl.trim().length > 0) {
    return normalizeSocketUrl(envUrl);
  }
  if (typeof window !== 'undefined' && window.location.hostname) {
    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProtocol}//${window.location.hostname}:3001`;
  }
  return 'ws://localhost:3001';
}

const DEFAULT_SERVER_URL = resolveDefaultServerUrl();

export function useGameSocket(serverUrl = DEFAULT_SERVER_URL): UseGameSocketReturn {
  const socketRef = useRef<GameSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [roomState, setRoomState] = useState<RoomState | null>(null);
  const [lastVfxEvent, setLastVfxEvent] = useState<(VfxEventPayload & { seq: number }) | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessagePayload[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const vfxSeqRef = useRef(0);

  useEffect(() => {
    const targetUrl = normalizeSocketUrl(serverUrl) || DEFAULT_SERVER_URL;
    const instance: GameSocket = io(targetUrl, {
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });
    socketRef.current = instance;

    instance.on('connect', () => {
      setConnected(true);
      setPlayerId(instance.id ?? null);
    });

    instance.on('disconnect', () => {
      setConnected(false);
    });

    const handleState = (state: RoomState) => {
      setRoomState(state);
      setErrorMessage(null);
    };

    instance.on('room_state', handleState);
    instance.on('state_sync', handleState);
    instance.on('room_updated', handleState);
    instance.on('game_started', handleState);

    instance.on('vfx_event', (payload) => {
      vfxSeqRef.current += 1;
      setLastVfxEvent({ ...payload, seq: vfxSeqRef.current });
    });

    instance.on('chat_message', (payload) => {
      setChatMessages((prev) => [...prev.slice(-29), payload]);
    });

    const handleError = (payload: { code: string; message: string }) => {
      setErrorMessage(payload.message);
    };
    instance.on('error', handleError);
    instance.on('error_message', handleError);

    return () => {
      instance.disconnect();
      socketRef.current = null;
    };
  }, [serverUrl]);

  const clearError = useCallback(() => setErrorMessage(null), []);

  const createRoom = useCallback((nickname: string) => {
    setErrorMessage(null);
    socketRef.current?.emit('create_room', { nickname });
  }, []);

  const joinRoom = useCallback((roomCode: string, nickname: string) => {
    setErrorMessage(null);
    socketRef.current?.emit('join_room', {
      roomCode: roomCode.trim().toUpperCase(),
      nickname,
    });
  }, []);

  const leaveRoom = useCallback(() => {
    if (roomState?.roomCode) {
      socketRef.current?.emit('leave_room', { roomCode: roomState.roomCode });
    }
    setRoomState(null);
    setChatMessages([]);
    setErrorMessage(null);
  }, [roomState?.roomCode]);

  const rerollClass = useCallback(() => {
    if (!roomState?.roomCode) return;
    socketRef.current?.emit('reroll_class', { roomCode: roomState.roomCode });
  }, [roomState?.roomCode]);

  const startGame = useCallback(() => {
    if (!roomState?.roomCode) return;
    socketRef.current?.emit('start_game', { roomCode: roomState.roomCode });
  }, [roomState?.roomCode]);

  const nextRound = useCallback(() => {
    if (!roomState?.roomCode) return;
    socketRef.current?.emit('next_round', { roomCode: roomState.roomCode });
  }, [roomState?.roomCode]);

  const sendPlayerAction = useCallback(
    (payload: Omit<PlayerActionPayload, 'roomCode'>) => {
      if (!roomState?.roomCode) return;
      socketRef.current?.emit('player_action', {
        ...payload,
        roomCode: roomState.roomCode,
      });
    },
    [roomState?.roomCode]
  );

  const sendUseSkill = useCallback(
    (payload: Omit<UseSkillPayload, 'roomCode'> = {}) => {
      if (!roomState?.roomCode) return;
      socketRef.current?.emit('use_skill', {
        ...payload,
        roomCode: roomState.roomCode,
      });
    },
    [roomState?.roomCode]
  );

  const sendChat = useCallback(
    (payload: Omit<SendChatPayload, 'roomCode'>) => {
      if (!roomState?.roomCode) return;
      socketRef.current?.emit('send_chat', {
        ...payload,
        roomCode: roomState.roomCode,
      });
    },
    [roomState?.roomCode]
  );

  return {
    connected,
    playerId,
    roomState,
    lastVfxEvent,
    chatMessages,
    errorMessage,
    clearError,
    createRoom,
    joinRoom,
    leaveRoom,
    rerollClass,
    startGame,
    nextRound,
    sendPlayerAction,
    sendUseSkill,
    sendChat,
  };
}
