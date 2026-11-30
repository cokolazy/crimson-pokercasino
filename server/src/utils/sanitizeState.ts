import type { Card, RoomState } from '@crimson-holdem/shared';

/**
 * Menyembunyikan holeCards milik lawan agar tidak bocor ke client, kecuali:
 * 1. Kartu milik viewer sendiri.
 * 2. Fase SHOWDOWN / GAME_OVER untuk pemain yang belum fold.
 * 3. Target yang baru saja diintip oleh Rogue melalui skill Shadow Peek (menampilkan 1 kartu pertama).
 */
export function sanitizeState(
  room: RoomState,
  viewerPlayerId: string,
  peekedTargetIds?: ReadonlySet<string>
): RoomState {
  const isShowdownReveal =
    room.phase === 'showdown' || room.phase === 'game_over' || Boolean(room.isAllInRunout);

  return {
    ...room,
    communityCards: room.communityCards.map((card) => ({ ...card })),
    nextRoundReady: room.nextRoundReady
      ? {
          ...room.nextRoundReady,
          readyPlayerIds: [...room.nextRoundReady.readyPlayerIds],
        }
      : null,
    players: room.players.map((player) => {
      if (player.id === viewerPlayerId) {
        return {
          ...player,
          holeCards: player.holeCards ? player.holeCards.map((card) => ({ ...card })) : null,
        };
      }

      if (
        isShowdownReveal &&
        player.status !== 'folded' &&
        player.status !== 'disconnected' &&
        player.holeCards
      ) {
        return {
          ...player,
          holeCards: player.holeCards.map((card) => ({ ...card })),
        };
      }

      if (peekedTargetIds?.has(player.id) && player.holeCards && player.holeCards.length > 0) {
        const firstCard: Card | undefined = player.holeCards[0];
        return {
          ...player,
          holeCards: firstCard ? [{ ...firstCard }] : null,
        };
      }

      return {
        ...player,
        holeCards: null,
      };
    }),
  };
}
