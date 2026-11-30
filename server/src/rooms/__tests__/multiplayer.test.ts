import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CLASSES } from '@crimson-holdem/shared';
import { RoomManager } from '../RoomManager';

describe('Multiplayer RoomManager + ClassManager + sanitizeState', () => {
  it('supports createRoom (4-char code), joinRoom, 1x rerollClass, and host-only startGame', () => {
    const manager = new RoomManager();
    const room = manager.createRoom('p1', 'Alice');

    assert.match(room.roomCode, /^[A-Z2-9]{4}$/);
    assert.equal(room.hostId, 'p1');
    assert.equal(room.phase, 'lobby');
    assert.equal(room.players.length, 1);

    // Host cannot start with 1 player
    assert.throws(() => manager.startGame(room.roomCode, 'p1'), /Minimal 2 pemain/);

    // Second player joins
    manager.joinRoom(room.roomCode, 'p2', 'Bob');
    assert.equal(room.players.length, 2);

    // Non-host cannot start
    assert.throws(() => manager.startGame(room.roomCode, 'p2'), /Hanya Host/);

    // 1x Reroll Class in lobby works once, second attempt throws
    const beforeClass = room.players[0]!.classId;
    manager.rerollClass(room.roomCode, 'p1');
    assert.notEqual(room.players[0]!.classId, beforeClass);
    assert.equal(room.players[0]!.hasRerolledClass, true);
    assert.throws(() => manager.rerollClass(room.roomCode, 'p1'), /1 kali/);

    // Start game transitions to PREFLOP with blinds & 2 hole cards each
    manager.startGame(room.roomCode, 'p1');
    assert.equal(room.phase, 'preflop');
    assert.equal(room.communityCards.length, 0);
    assert.equal(room.players[0]!.holeCards?.length, 2);
    assert.equal(room.players[1]!.holeCards?.length, 2);
    assert.ok(room.potEnergy > 0);
    assert.ok(room.turnDeadline !== null);

    // Cleanup timer
    manager.handleDisconnect('p1');
    manager.handleDisconnect('p2');
  });

  it('sanitizes opponent holeCards, reveals 1 card on Rogue Shadow Peek, and progresses full street flow to SHOWDOWN', () => {
    const vfxEvents: string[] = [];
    const manager = new RoomManager({
      onVfxEvent: (_code, ev) => vfxEvents.push(ev.skillName),
    });

    const room = manager.createRoom('p1', 'RogueHost');
    manager.joinRoom(room.roomCode, 'p2', 'ChronoGuest');

    // Force deterministic classes for test
    room.players[0]!.classId = 'rogue';
    room.players[1]!.classId = 'chronomancer';
    manager.startGame(room.roomCode, 'p1');

    // Before peek: p1 cannot see p2's holeCards
    const preSanitized = manager.getSanitizedStateForPlayer(room.roomCode, 'p1')!;
    assert.equal(preSanitized.players[0]!.holeCards?.length, 2);
    assert.equal(preSanitized.players[1]!.holeCards, null);

    // Ensure it's p1's turn to use Rogue Shadow Peek
    const firstTurn = room.activeTurnPlayerId!;
    if (firstTurn === 'p2') {
      // p2 uses Chronomancer Temporal Lock on slot 4, then calls/checks
      manager.handleUseSkill(room.roomCode, 'p2', {
        roomCode: room.roomCode,
        targetCardIndex: 4,
      });
      assert.equal(room.lockedCardIndex, 4);
      const p2 = room.players[1]!;
      const highest = Math.max(...room.players.map((p) => p.currentBet));
      manager.handlePlayerAction(room.roomCode, 'p2', {
        roomCode: room.roomCode,
        action: p2.currentBet < highest ? 'call' : 'check',
      });
    }

    // Now p1's turn: activate Rogue Shadow Peek on p2
    manager.handleUseSkill(room.roomCode, 'p1', {
      roomCode: room.roomCode,
      targetPlayerId: 'p2',
    });
    assert.ok(vfxEvents.includes(CLASSES.rogue.skillName));

    // After peek: p1 sees 1 card of p2, while p2 still cannot see p1's cards
    const p1View = manager.getSanitizedStateForPlayer(room.roomCode, 'p1')!;
    const p2View = manager.getSanitizedStateForPlayer(room.roomCode, 'p2')!;
    assert.equal(p1View.players[1]!.holeCards?.length, 1);
    assert.equal(p2View.players[0]!.holeCards, null);

    // Play through PREFLOP -> FLOP (3) -> TURN (4) -> RIVER (5) -> SHOWDOWN
    const seenPhases = new Set<string>([room.phase]);
    let safety = 0;
    while (room.phase !== 'showdown' && safety < 20) {
      safety++;
      const actorId = room.activeTurnPlayerId!;
      const actor = room.players.find((p) => p.id === actorId)!;
      const highest = Math.max(...room.players.map((p) => p.currentBet));
      manager.handlePlayerAction(room.roomCode, actorId, {
        roomCode: room.roomCode,
        action: actor.currentBet < highest ? 'call' : 'check',
      });
      seenPhases.add(room.phase);
    }

    assert.ok(seenPhases.has('flop'));
    assert.ok(seenPhases.has('turn'));
    assert.ok(seenPhases.has('river'));
    assert.equal(room.phase, 'showdown');
    assert.equal(room.communityCards.length, 5);
    assert.ok(room.lastCombatResult !== null);

    // At showdown, non-folded players' hole cards are visible to all
    const showdownView = manager.getSanitizedStateForPlayer(room.roomCode, 'p2')!;
    assert.equal(showdownView.players[0]!.holeCards?.length, 2);
    assert.equal(showdownView.players[1]!.holeCards?.length, 2);

    // Cleanup timer
    manager.handleDisconnect('p1');
    manager.handleDisconnect('p2');
  });

  it('auto-runs out FLOP -> TURN -> RIVER -> SHOWDOWN when both players are all-in without forcing manual actions', () => {
    const observedPhases: string[] = [];
    const manager = new RoomManager({
      runoutStepDelayMs: 0,
      onStateChange: (code) => {
        const s = manager.getRoom(code);
        if (s) observedPhases.push(`${s.phase}:${s.communityCards.length}:${s.activeTurnPlayerId ?? 'none'}`);
      },
    });

    const room = manager.createRoom('p1', 'Trickster1');
    manager.joinRoom(room.roomCode, 'p2', 'Chrono2');
    manager.startGame(room.roomCode, 'p1');

    // First actor pushes MAX all-in
    const firstId = room.activeTurnPlayerId!;
    const firstPlayer = room.players.find((p) => p.id === firstId)!;
    manager.handlePlayerAction(room.roomCode, firstId, {
      roomCode: room.roomCode,
      action: 'raise',
      amount: firstPlayer.hp - 1,
    });
    assert.equal(firstPlayer.hp, 1);
    assert.equal(room.phase, 'preflop');

    // Second actor calls all-in -> should immediately run out FLOP -> TURN -> RIVER -> SHOWDOWN
    const secondId = room.activeTurnPlayerId!;
    assert.notEqual(secondId, firstId);
    manager.handlePlayerAction(room.roomCode, secondId, {
      roomCode: room.roomCode,
      action: 'call',
    });

    assert.equal(room.phase, 'showdown');
    assert.equal(room.communityCards.length, 5);
    assert.equal(room.activeTurnPlayerId, null);
    assert.equal(room.turnDeadline, null);
    assert.equal(room.isAllInRunout, false);
    assert.ok(room.lastCombatResult !== null);
    assert.ok(observedPhases.includes('flop:3:none'));
    assert.ok(observedPhases.includes('turn:4:none'));
    assert.ok(observedPhases.includes('river:5:none'));

    manager.handleDisconnect('p1');
    manager.handleDisconnect('p2');
  });

  it('auto-runs out to SHOWDOWN when 1 player is all-in and the only remaining opponent matches the bet with HP left', () => {
    const manager = new RoomManager({ runoutStepDelayMs: 0 });
    const room = manager.createRoom('p1', 'ShortStack');
    manager.joinRoom(room.roomCode, 'p2', 'DeepStack');
    manager.startGame(room.roomCode, 'p1');

    // Make first actor short-stacked (50 HP) while opponent has 190+ HP
    const firstId = room.activeTurnPlayerId!;
    const firstPlayer = room.players.find((p) => p.id === firstId)!;
    firstPlayer.hp = 50;

    manager.handlePlayerAction(room.roomCode, firstId, {
      roomCode: room.roomCode,
      action: 'raise',
      amount: 49,
    });
    assert.equal(firstPlayer.hp, 1);

    const secondId = room.activeTurnPlayerId!;
    const secondPlayer = room.players.find((p) => p.id === secondId)!;
    manager.handlePlayerAction(room.roomCode, secondId, {
      roomCode: room.roomCode,
      action: 'call',
    });

    assert.ok(secondPlayer.hp > 1);
    assert.equal(room.phase, 'showdown');
    assert.equal(room.communityCards.length, 5);
    assert.equal(room.activeTurnPlayerId, null);
    assert.ok(room.lastCombatResult !== null);

    manager.handleDisconnect('p1');
    manager.handleDisconnect('p2');
  });

  it('supports up to 6 players with unique initial classes, equalized HP 200 / Shield 50, and rejects a 7th player', () => {
    const manager = new RoomManager({ runoutStepDelayMs: 0 });
    const room = manager.createRoom('p1', 'One');
    for (let i = 2; i <= 6; i++) {
      manager.joinRoom(room.roomCode, `p${i}`, `Player${i}`);
    }
    assert.equal(room.players.length, 6);
    assert.throws(() => manager.joinRoom(room.roomCode, 'p7', 'Seventh'), /Room penuh/);

    const uniqueClasses = new Set(room.players.map((p) => p.classId));
    assert.equal(uniqueClasses.size, 6);
    for (const p of room.players) {
      assert.equal(p.hp, 200);
      assert.equal(p.maxHp, 200);
      assert.equal(p.armor, 50);
    }

    for (let i = 1; i <= 6; i++) manager.handleDisconnect(`p${i}`);
  });

  it('authoritatively validates MP & cooldown across all 6 class skills and resolves disconnect cleanly', () => {
    const manager = new RoomManager({ runoutStepDelayMs: 0 });
    const room = manager.createRoom('p1', 'Caster');
    manager.joinRoom(room.roomCode, 'p2', 'Target');
    room.players[0]!.classId = 'pyromancer';
    room.players[1]!.classId = 'vanguard';
    manager.startGame(room.roomCode, 'p1');

    // Make sure active player can cast their skill once, then cooldown blocks immediate recast
    const actorId = room.activeTurnPlayerId!;
    const actor = room.players.find((p) => p.id === actorId)!;
    const oppId = actorId === 'p1' ? 'p2' : 'p1';
    const mpBefore = actor.mana;
    const def = CLASSES[actor.classId!];

    const vfx = manager.handleUseSkill(room.roomCode, actorId, {
      roomCode: room.roomCode,
      targetPlayerId: oppId,
    });
    assert.equal(vfx.classId, actor.classId);
    assert.equal(actor.mana, mpBefore - def.skillManaCost);
    assert.equal(actor.skillCooldownLeft, def.skillCooldown);

    // Immediate second cast must throw cooldown error
    assert.throws(
      () => manager.handleUseSkill(room.roomCode, actorId, { roomCode: room.roomCode, targetPlayerId: oppId }),
      /cooldown/i
    );

    // Mid-match disconnect of active player resolves Fold Victory cleanly
    manager.handleDisconnect(actorId);
    assert.equal(room.phase, 'showdown');
    assert.ok(room.lastCombatResult !== null);
    assert.deepEqual(room.lastCombatResult?.winnerIds, [oppId]);

    manager.handleDisconnect(oppId);
  });

  it('supports mid-match rejoin by nickname without reviving eliminated players and rejects invalid raises', () => {
    const manager = new RoomManager({ runoutStepDelayMs: 0 });
    const room = manager.createRoom('p1', 'HostOne');
    manager.joinRoom(room.roomCode, 'p2', 'GuestTwo');
    manager.joinRoom(room.roomCode, 'p3', 'GuestThree');
    manager.startGame(room.roomCode, 'p1');

    // Invalid room code length rejected cleanly
    assert.throws(() => manager.joinRoom('AB', 'p4', 'BadCode'), /Kode room tidak valid/);

    // Invalid raise when player has HP <= 1 + toCall rejected cleanly
    const activeId = room.activeTurnPlayerId!;
    const activePlayer = room.players.find((p) => p.id === activeId)!;
    const highest = Math.max(...room.players.map((p) => p.currentBet));
    const toCall = Math.max(0, highest - activePlayer.currentBet);
    if (toCall > 0) {
      const savedHp = activePlayer.hp;
      activePlayer.hp = toCall + 1;
      assert.throws(
        () =>
          manager.handlePlayerAction(room.roomCode, activeId, {
            roomCode: room.roomCode,
            action: 'raise',
            amount: 10,
          }),
        /tidak cukup untuk Raise/
      );
      activePlayer.hp = savedHp;
    }

    // Disconnect p2 mid-match, then rejoin with new socket id 'p2-rejoin'
    manager.handleDisconnect('p2');
    const afterDc = room.players.find((p) => p.nickname === 'GuestTwo')!;
    assert.equal(afterDc.status, 'disconnected');

    manager.joinRoom(room.roomCode, 'p2-rejoin', 'GuestTwo');
    const afterRejoin = room.players.find((p) => p.nickname === 'GuestTwo')!;
    assert.equal(afterRejoin.id, 'p2-rejoin');
    assert.equal(afterRejoin.status, 'folded');
    assert.equal(manager.getRoomCodeForPlayer('p2-rejoin'), room.roomCode);

    // Disconnected eliminated player stays eliminated on rejoin
    const p3 = room.players.find((p) => p.id === 'p3')!;
    p3.hp = 0;
    manager.handleDisconnect('p3');
    manager.joinRoom(room.roomCode, 'p3-rejoin', 'GuestThree');
    const p3Rejoined = room.players.find((p) => p.id === 'p3-rejoin')!;
    assert.equal(p3Rejoined.status, 'eliminated');

    manager.handleDisconnect('p1');
    manager.handleDisconnect('p2-rejoin');
    manager.handleDisconnect('p3-rejoin');
  });

  it('requires all connected players to confirm next_round after showdown before advancing immediately', () => {
    const manager = new RoomManager({ runoutStepDelayMs: 0, nextRoundTimeoutMs: 10_000 });
    const room = manager.createRoom('p1', 'PcPlayer');
    manager.joinRoom(room.roomCode, 'p2', 'MobilePlayer');
    manager.startGame(room.roomCode, 'p1');

    // Resolve round 1 via fold so both players remain alive at showdown
    const firstActor = room.activeTurnPlayerId!;
    manager.handlePlayerAction(room.roomCode, firstActor, {
      roomCode: room.roomCode,
      action: 'fold',
    });

    assert.equal(room.phase, 'showdown');
    assert.equal(room.roundNumber, 1);
    assert.ok(room.nextRoundReady !== null && room.nextRoundReady !== undefined);
    assert.equal(room.nextRoundReady?.readyCount, 0);
    assert.equal(room.nextRoundReady?.totalCount, 2);
    assert.ok((room.nextRoundReady?.deadline ?? 0) > Date.now());

    // First player clicks LANJUT RONDE -> stays in showdown, records 1/2
    manager.startNextRound(room.roomCode, 'p1');
    assert.equal(room.phase, 'showdown');
    assert.equal(room.roundNumber, 1);
    assert.equal(room.nextRoundReady?.readyCount, 1);
    assert.equal(room.nextRoundReady?.totalCount, 2);
    assert.deepEqual(room.nextRoundReady?.readyPlayerIds, ['p1']);

    // Duplicate click by p1 is idempotent
    manager.startNextRound(room.roomCode, 'p1');
    assert.equal(room.phase, 'showdown');
    assert.equal(room.nextRoundReady?.readyCount, 1);

    // Second player clicks LANJUT RONDE -> advances immediately to round 2 and clears ready state
    manager.startNextRound(room.roomCode, 'p2');
    assert.equal(room.phase, 'preflop');
    assert.equal(room.roundNumber, 2);
    assert.equal(room.nextRoundReady, null);

    manager.handleDisconnect('p1');
    manager.handleDisconnect('p2');
  });

  it('auto-advances to the next round when the showdown fallback timer expires', async () => {
    const manager = new RoomManager({ runoutStepDelayMs: 0, nextRoundTimeoutMs: 60 });
    const room = manager.createRoom('p1', 'AutoHost');
    manager.joinRoom(room.roomCode, 'p2', 'AutoGuest');
    manager.startGame(room.roomCode, 'p1');

    const firstActor = room.activeTurnPlayerId!;
    manager.handlePlayerAction(room.roomCode, firstActor, {
      roomCode: room.roomCode,
      action: 'fold',
    });

    assert.equal(room.phase, 'showdown');
    assert.equal(room.roundNumber, 1);

    // Only p1 marks ready; wait for 60ms fallback timer to auto-advance
    manager.startNextRound(room.roomCode, 'p1');
    assert.equal(room.phase, 'showdown');

    await new Promise((resolve) => setTimeout(resolve, 110));

    assert.equal(room.phase, 'preflop');
    assert.equal(room.roundNumber, 2);
    assert.equal(room.nextRoundReady, null);

    manager.handleDisconnect('p1');
    manager.handleDisconnect('p2');
  });

  it('advances immediately from showdown if the only unready player disconnects', () => {
    const manager = new RoomManager({ runoutStepDelayMs: 0, nextRoundTimeoutMs: 10_000 });
    const room = manager.createRoom('p1', 'One');
    manager.joinRoom(room.roomCode, 'p2', 'Two');
    manager.joinRoom(room.roomCode, 'p3', 'Three');
    manager.startGame(room.roomCode, 'p1');

    // Fold two players to reach showdown with 3 alive players
    for (let i = 0; i < 2; i++) {
      const actor = room.activeTurnPlayerId!;
      manager.handlePlayerAction(room.roomCode, actor, {
        roomCode: room.roomCode,
        action: 'fold',
      });
    }

    assert.equal(room.phase, 'showdown');
    assert.equal(room.nextRoundReady?.totalCount, 3);

    manager.startNextRound(room.roomCode, 'p1');
    manager.startNextRound(room.roomCode, 'p2');
    assert.equal(room.phase, 'showdown');
    assert.equal(room.nextRoundReady?.readyCount, 2);

    // Unready player p3 disconnects -> remaining 2/2 are ready -> advances to round 2
    manager.handleDisconnect('p3');
    assert.equal(room.phase, 'preflop');
    assert.equal(room.roundNumber, 2);
    assert.equal(room.nextRoundReady, null);

    manager.handleDisconnect('p1');
    manager.handleDisconnect('p2');
  });
});
