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

export type ConnectionStatus = 'connecting' | 'online' | 'offline';

export interface UseGameSocketReturn {
  connected: boolean;
  connectionStatus: ConnectionStatus;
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
  const trimmed = rawUrl
    .trim()
    .replace(/\/socket\.io\/?$/i, '')
    .replace(/\/+$/, '');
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
  const activeSessionRef = useRef<{ roomCode: string; nickname: string } | null>(null);
  const pendingNicknameRef = useRef<string>('Player');
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting');
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [roomState, setRoomState] = useState<RoomState | null>(null);
  const [lastVfxEvent, setLastVfxEvent] = useState<(VfxEventPayload & { seq: number }) | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessagePayload[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const vfxSeqRef = useRef(0);

  const connected = connectionStatus === 'online';

  useEffect(() => {
    const targetUrl = normalizeSocketUrl(serverUrl) || DEFAULT_SERVER_URL;
    setConnectionStatus('connecting');

    const instance: GameSocket = io(targetUrl, {
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 4000,
      timeout: 8000,
    });
    socketRef.current = instance;

    const handleConnect = () => {
      setConnectionStatus('online');
      setPlayerId(instance.id ?? null);
      setErrorMessage(null);

      // Auto-rejoin room setelah koneksi sempat tersendat / reconnect
      const session = activeSessionRef.current;
      if (session) {
        instance.emit('join_room', {
          roomCode: session.roomCode,
          nickname: session.nickname,
        });
      }
    };

    const handleDisconnect = (reason: string) => {
      if (reason === 'io client disconnect') {
        setConnectionStatus('offline');
        return;
      }
      setConnectionStatus('connecting');
      if (activeSessionRef.current) {
        setErrorMessage('Koneksi ke server terputus. Mencoba menyambung kembali...');
      }
    };

    const handleConnectError = () => {
      setConnectionStatus('offline');
      if (activeSessionRef.current) {
        setErrorMessage('Koneksi ke server multiplayer terputus. Periksa jaringan Anda.');
      }
    };

    const handleReconnectAttempt = () => {
      setConnectionStatus('connecting');
    };

    const handleReconnectFailed = () => {
      setConnectionStatus('offline');
      setErrorMessage('Gagal terhubung ke server multiplayer. Pastikan server aktif atau coba Mode VS AI.');
    };

    const handleState = (state: RoomState) => {
      setRoomState(state);
      setErrorMessage(null);
      const mySeat = state.players.find((p) => p.id === instance.id);
      activeSessionRef.current = {
        roomCode: state.roomCode,
        nickname: mySeat?.nickname ?? pendingNicknameRef.current,
      };
    };

    const handleVfx = (payload: VfxEventPayload) => {
      vfxSeqRef.current += 1;
      setLastVfxEvent({ ...payload, seq: vfxSeqRef.current });
    };

    const handleChat = (payload: ChatMessagePayload) => {
      setChatMessages((prev) => [...prev.slice(-29), payload]);
    };

    const handleError = (payload: { code: string; message: string }) => {
      setErrorMessage(payload.message);
      // Jika auto-rejoin gagal karena room sudah bubar/hilang, bersihkan sesi lokal
      if (
        payload.code === 'JOIN_ROOM_FAILED' &&
        /tidak ditemukan|sudah dimulai|penuh/i.test(payload.message)
      ) {
        activeSessionRef.current = null;
        setRoomState(null);
      }
    };

    instance.on('connect', handleConnect);
    instance.on('disconnect', handleDisconnect);
    instance.on('connect_error', handleConnectError);
    instance.io.on('reconnect_attempt', handleReconnectAttempt);
    instance.io.on('reconnect_failed', handleReconnectFailed);

    // Dengarkan event utama saja (room_state & error_message) untuk mencegah double-event
    instance.on('room_state', handleState);
    instance.on('vfx_event', handleVfx);
    instance.on('chat_message', handleChat);
    instance.on('error_message', handleError);

    return () => {
      instance.io.off('reconnect_attempt', handleReconnectAttempt);
      instance.io.off('reconnect_failed', handleReconnectFailed);
      instance.removeAllListeners();
      instance.disconnect();
      socketRef.current = null;
    };
  }, [serverUrl]);

  const clearError = useCallback(() => setErrorMessage(null), []);

  const createRoom = useCallback((nickname: string) => {
    const clean = nickname.trim().slice(0, 16) || 'Player';
    pendingNicknameRef.current = clean;
    if (!socketRef.current?.connected) {
      setErrorMessage('Server multiplayer belum terhubung. Tunggu status SERVER ONLINE atau mainkan Mode VS AI.');
      return;
    }
    setErrorMessage(null);
    socketRef.current.emit('create_room', { nickname: clean });
  }, []);

  const joinRoom = useCallback((roomCode: string, nickname: string) => {
    const cleanCode = roomCode.trim().toUpperCase();
    const cleanName = nickname.trim().slice(0, 16) || 'Player';
    pendingNicknameRef.current = cleanName;
    if (!socketRef.current?.connected) {
      setErrorMessage('Server multiplayer belum terhubung. Tunggu status SERVER ONLINE atau mainkan Mode VS AI.');
      return;
    }
    if (cleanCode.length !== 4) {
      setErrorMessage('Masukkan kode room 4 karakter yang valid.');
      return;
    }
    setErrorMessage(null);
    socketRef.current.emit('join_room', {
      roomCode: cleanCode,
      nickname: cleanName,
    });
  }, []);

  const leaveRoom = useCallback(() => {
    const code = roomState?.roomCode ?? activeSessionRef.current?.roomCode;
    if (code && socketRef.current?.connected) {
      socketRef.current.emit('leave_room', { roomCode: code });
    }
    activeSessionRef.current = null;
    setRoomState(null);
    setChatMessages([]);
    setLastVfxEvent(null);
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
    connectionStatus,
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
