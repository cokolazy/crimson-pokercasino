import { createServer } from 'node:http';
import { Server } from 'socket.io';
import type {
  ChatMessagePayload,
  ClientToServerEvents,
  EmoteId,
  ServerToClientEvents,
} from '@crimson-holdem/shared';
import { RoomManager } from './rooms/RoomManager';

const VALID_EMOTES: ReadonlySet<EmoteId> = new Set(['taunt', 'angry', 'smile', 'laugh']);

const parsedPort = Number(process.env.PORT);
const PORT = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3001;

const DEFAULT_ALLOWED_ORIGINS: readonly string[] = [
  'https://crimson-pokercasino.vercel.app',
];
const VERCEL_SUBDOMAIN_PATTERN = /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.vercel\.app$/i;
const LOCALHOST_ORIGIN_PATTERN = /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i;

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '');
}

const configuredOrigins = (process.env.CLIENT_ORIGIN ?? '')
  .split(',')
  .map(normalizeOrigin)
  .filter(Boolean);

const allowAllOrigins = configuredOrigins.includes('*');
const allowedExactOrigins = new Set<string>(
  [...DEFAULT_ALLOWED_ORIGINS, ...configuredOrigins]
    .filter((entry) => entry !== '*' && !entry.includes('*'))
    .map((entry) => normalizeOrigin(entry).toLowerCase())
);
const allowedWildcardPatterns: RegExp[] = configuredOrigins
  .filter((entry) => entry !== '*' && entry.includes('*'))
  .map((pattern) => {
    const escaped = pattern
      .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '[a-z0-9-]+(?:\\.[a-z0-9-]+)*');
    return new RegExp(`^${escaped}$`, 'i');
  });

function isOriginAllowed(origin: string): boolean {
  if (allowAllOrigins) return true;
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;
  if (allowedExactOrigins.has(normalized.toLowerCase())) return true;
  if (VERCEL_SUBDOMAIN_PATTERN.test(normalized)) return true;
  if (LOCALHOST_ORIGIN_PATTERN.test(normalized)) return true;
  return allowedWildcardPatterns.some((pattern) => pattern.test(normalized));
}

function buildHttpCorsHeaders(requestOriginHeader?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };

  if (requestOriginHeader) {
    const normalized = normalizeOrigin(requestOriginHeader);
    if (isOriginAllowed(normalized)) {
      headers['Access-Control-Allow-Origin'] = normalized;
      headers['Access-Control-Allow-Credentials'] = 'true';
    }
  } else if (allowAllOrigins) {
    headers['Access-Control-Allow-Origin'] = '*';
  }

  return headers;
}

const httpServer = createServer((req, res) => {
  const pathname = (req.url ?? '/').split('?')[0];
  const corsHeaders = buildHttpCorsHeaders(req.headers.origin);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders);
    res.end();
    return;
  }

  if (pathname === '/' || pathname === '/health') {
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...corsHeaders,
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    res.end(
      JSON.stringify({
        status: 'ok',
        service: 'crimson-holdem-server',
        activeRooms: roomManager.getRoomCount(),
        uptimeSeconds: Math.floor(process.uptime()),
      })
    );
    return;
  }
  res.writeHead(404, corsHeaders);
  res.end();
});

const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  cors: {
    origin: (origin, callback) => {
      if (!origin || isOriginAllowed(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error(`Origin not allowed by CORS: ${origin}`));
    },
    methods: ['GET', 'POST', 'OPTIONS'],
    credentials: true,
  },
});

function broadcastRoomState(roomCode: string): void {
  const room = roomManager.getRoom(roomCode);
  if (!room) return;

  for (const player of room.players) {
    if (player.status === 'disconnected') continue;
    const sanitized = roomManager.getSanitizedStateForPlayer(roomCode, player.id);
    if (!sanitized) continue;
    io.to(player.id).emit('room_state', sanitized);
    io.to(player.id).emit('state_sync', sanitized);
  }
}

const roomManager = new RoomManager({
  onStateChange: (roomCode) => {
    broadcastRoomState(roomCode);
  },
  onVfxEvent: (roomCode, payload) => {
    io.to(roomCode).emit('vfx_event', payload);
  },
  onRoundResolved: (roomCode, result) => {
    io.to(roomCode).emit('round_resolved', result);
  },
});

function emitSocketError(socketId: string, code: string, error: unknown): void {
  const message = error instanceof Error ? error.message : 'Terjadi kesalahan pada server.';
  io.to(socketId).emit('error', { code, message });
  io.to(socketId).emit('error_message', { code, message });
}

io.on('connection', (socket) => {
  socket.on('create_room', (payload) => {
    try {
      const state = roomManager.createRoom(socket.id, payload.nickname);
      void socket.join(state.roomCode);
      broadcastRoomState(state.roomCode);
    } catch (err) {
      emitSocketError(socket.id, 'CREATE_ROOM_FAILED', err);
    }
  });

  socket.on('join_room', (payload) => {
    try {
      const state = roomManager.joinRoom(payload.roomCode, socket.id, payload.nickname);
      void socket.join(state.roomCode);
      broadcastRoomState(state.roomCode);
    } catch (err) {
      emitSocketError(socket.id, 'JOIN_ROOM_FAILED', err);
    }
  });

  socket.on('leave_room', (payload) => {
    try {
      const code = payload.roomCode.trim().toUpperCase();
      void socket.leave(code);
      roomManager.leaveRoom(code, socket.id);
    } catch (err) {
      emitSocketError(socket.id, 'LEAVE_ROOM_FAILED', err);
    }
  });

  socket.on('reroll_class', (payload) => {
    try {
      roomManager.rerollClass(payload.roomCode, socket.id);
    } catch (err) {
      emitSocketError(socket.id, 'REROLL_FAILED', err);
    }
  });

  socket.on('start_game', (payload) => {
    try {
      roomManager.startGame(payload.roomCode, socket.id);
    } catch (err) {
      emitSocketError(socket.id, 'START_GAME_FAILED', err);
    }
  });

  socket.on('next_round', (payload) => {
    try {
      roomManager.startNextRound(payload.roomCode, socket.id);
    } catch (err) {
      emitSocketError(socket.id, 'NEXT_ROUND_FAILED', err);
    }
  });

  socket.on('player_action', (payload) => {
    try {
      roomManager.handlePlayerAction(payload.roomCode, socket.id, payload);
    } catch (err) {
      emitSocketError(socket.id, 'ACTION_FAILED', err);
    }
  });

  socket.on('use_skill', (payload) => {
    try {
      roomManager.handleUseSkill(payload.roomCode, socket.id, payload);
    } catch (err) {
      emitSocketError(socket.id, 'SKILL_FAILED', err);
    }
  });

  socket.on('send_chat', (payload) => {
    try {
      const code = payload.roomCode.trim().toUpperCase();
      const room = roomManager.getRoom(code);
      if (!room) return;
      const sender = room.players.find((p) => p.id === socket.id);
      if (!sender) return;

      const cleanText = payload.text?.trim().slice(0, 80) || undefined;
      const emote = payload.emote && VALID_EMOTES.has(payload.emote) ? payload.emote : undefined;
      if (!cleanText && !emote) return;

      const message: ChatMessagePayload = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        roomCode: code,
        senderId: sender.id,
        senderName: sender.nickname,
        senderClassId: sender.classId,
        text: cleanText,
        emote,
        timestamp: Date.now(),
      };
      io.to(code).emit('chat_message', message);
    } catch (err) {
      emitSocketError(socket.id, 'CHAT_FAILED', err);
    }
  });

  socket.on('disconnect', () => {
    roomManager.handleDisconnect(socket.id);
  });
});

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`Crimson Hold'em server listening on http://0.0.0.0:${PORT}`);
});
