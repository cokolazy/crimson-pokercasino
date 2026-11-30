import {
  BIG_BLIND_COST,
  MAX_PLAYERS,
  MIN_PLAYERS,
  NEXT_ROUND_TIMER_SECONDS,
  SMALL_BLIND_COST,
  TURN_TIMER_SECONDS,
  type Card,
  type CombatResult,
  type GamePhase,
  type PlayerActionPayload,
  type PlayerState,
  type RoomState,
  type UseSkillPayload,
  type VfxEventPayload,
} from '@crimson-holdem/shared';
import { ClassManager } from '../engine/ClassManager';
import {
  applyStartOfRoundEffects,
  resolveFoldVictory,
  resolveShowdown,
} from '../engine/CombatSystem';
import { Deck } from '../engine/Deck';
import { sanitizeState } from '../utils/sanitizeState';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BETTING_PHASES: readonly GamePhase[] = ['preflop', 'flop', 'turn', 'river'];
const DEFAULT_RUNOUT_STEP_DELAY_MS = 850;

interface ManagedRoom {
  state: RoomState;
  deck: Deck;
  fullCommunityCards: Card[];
  actedThisStreet: Set<string>;
  peekGrants: Map<string, Set<string>>;
  nextRoundReadyIds: Set<string>;
  turnTimer: ReturnType<typeof setTimeout> | null;
  runoutTimer: ReturnType<typeof setTimeout> | null;
  nextRoundTimer: ReturnType<typeof setTimeout> | null;
}

export interface RoomManagerCallbacks {
  onStateChange?: (roomCode: string) => void;
  onVfxEvent?: (roomCode: string, payload: VfxEventPayload) => void;
  onRoundResolved?: (roomCode: string, result: CombatResult) => void;
  /** Delay antar street saat All-In auto-runout (default 850ms; 0 untuk eksekusi sinkron di unit test). */
  runoutStepDelayMs?: number;
  /** Timeout cadangan otomatis setelah Showdown sebelum lanjut ronde (default 10_000ms). */
  nextRoundTimeoutMs?: number;
}

export class RoomManager {
  private readonly rooms = new Map<string, ManagedRoom>();
  private readonly playerRoomMap = new Map<string, string>();
  private readonly classManager = new ClassManager();
  private readonly callbacks: RoomManagerCallbacks;

  constructor(callbacks: RoomManagerCallbacks = {}) {
    this.callbacks = callbacks;
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 100; attempt++) {
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)] ?? 'A';
      }
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('Gagal membuat kode room unik.');
  }

  private normalizeCode(raw: string): string {
    return raw.trim().toUpperCase();
  }

  private getManagedRoom(roomCode: string): ManagedRoom {
    const code = this.normalizeCode(roomCode);
    const managed = this.rooms.get(code);
    if (!managed) {
      throw new Error(`Room "${code}" tidak ditemukan.`);
    }
    return managed;
  }

  private clearTurnTimer(managed: ManagedRoom): void {
    if (managed.turnTimer !== null) {
      clearTimeout(managed.turnTimer);
      managed.turnTimer = null;
    }
  }

  private clearRunoutTimer(managed: ManagedRoom): void {
    if (managed.runoutTimer !== null) {
      clearTimeout(managed.runoutTimer);
      managed.runoutTimer = null;
    }
  }

  private clearNextRoundTimer(managed: ManagedRoom): void {
    if (managed.nextRoundTimer !== null) {
      clearTimeout(managed.nextRoundTimer);
      managed.nextRoundTimer = null;
    }
  }

  private clearAllTimers(managed: ManagedRoom): void {
    this.clearTurnTimer(managed);
    this.clearRunoutTimer(managed);
    this.clearNextRoundTimer(managed);
  }

  private getRunoutStepDelayMs(): number {
    return this.callbacks.runoutStepDelayMs ?? DEFAULT_RUNOUT_STEP_DELAY_MS;
  }

  private getNextRoundTimeoutMs(): number {
    return this.callbacks.nextRoundTimeoutMs ?? NEXT_ROUND_TIMER_SECONDS * 1000;
  }

  private getReadyEligiblePlayerIds(state: RoomState): string[] {
    return state.players
      .filter((p) => p.status !== 'disconnected')
      .map((p) => p.id);
  }

  private syncNextRoundReadyState(managed: ManagedRoom): boolean {
    const eligibleIds = this.getReadyEligiblePlayerIds(managed.state);
    const eligibleSet = new Set(eligibleIds);
    for (const id of managed.nextRoundReadyIds) {
      if (!eligibleSet.has(id)) {
        managed.nextRoundReadyIds.delete(id);
      }
    }

    const readyPlayerIds = Array.from(managed.nextRoundReadyIds);
    const existingDeadline =
      managed.state.nextRoundReady?.deadline ?? Date.now() + this.getNextRoundTimeoutMs();

    managed.state.nextRoundReady = {
      readyPlayerIds,
      readyCount: readyPlayerIds.length,
      totalCount: eligibleIds.length,
      deadline: existingDeadline,
    };

    return eligibleIds.length > 0 && readyPlayerIds.length >= eligibleIds.length;
  }

  private enterShowdownReadyPhase(managed: ManagedRoom): void {
    this.clearNextRoundTimer(managed);
    managed.nextRoundReadyIds.clear();

    const eligibleIds = this.getReadyEligiblePlayerIds(managed.state);
    const timeoutMs = Math.max(0, this.getNextRoundTimeoutMs());
    const deadline = Date.now() + timeoutMs;

    managed.state.nextRoundReady = {
      readyPlayerIds: [],
      readyCount: 0,
      totalCount: eligibleIds.length,
      deadline,
    };

    if (eligibleIds.length === 0) return;

    const roomCode = managed.state.roomCode;
    managed.nextRoundTimer = setTimeout(() => {
      this.handleNextRoundTimeout(roomCode);
    }, timeoutMs);
  }

  private handleNextRoundTimeout(roomCode: string): void {
    const managed = this.rooms.get(roomCode);
    if (!managed) return;
    managed.nextRoundTimer = null;
    if (managed.state.phase !== 'showdown') return;
    this.beginNewRound(managed);
  }

  private emitStateChange(roomCode: string): void {
    this.callbacks.onStateChange?.(roomCode);
  }

  public getRoom(roomCode: string): RoomState | undefined {
    return this.rooms.get(this.normalizeCode(roomCode))?.state;
  }

  public getRoomCount(): number {
    return this.rooms.size;
  }

  public getRoomCodeForPlayer(playerId: string): string | undefined {
    return this.playerRoomMap.get(playerId);
  }

  public getSanitizedStateForPlayer(roomCode: string, viewerPlayerId: string): RoomState | undefined {
    const managed = this.rooms.get(this.normalizeCode(roomCode));
    if (!managed) return undefined;
    const peeks = managed.peekGrants.get(viewerPlayerId);
    return sanitizeState(managed.state, viewerPlayerId, peeks);
  }

  public createRoom(hostId: string, nickname: string): RoomState {
    const cleanName = nickname.trim().slice(0, 16) || 'Player';
    const existingCode = this.playerRoomMap.get(hostId);
    if (existingCode) {
      this.leaveRoom(existingCode, hostId);
    }

    const roomCode = this.generateRoomCode();
    const classDef = this.classManager.rollRandomClass();

    const hostPlayer: PlayerState = {
      id: hostId,
      nickname: cleanName,
      classId: classDef.id,
      hp: classDef.baseHp,
      maxHp: classDef.baseHp,
      mana: classDef.baseMana,
      armor: classDef.baseArmor,
      burnDamage: 0,
      status: 'active',
      holeCards: null,
      currentBet: 0,
      skillCooldownLeft: 0,
      hasRerolledClass: false,
    };

    const state: RoomState = {
      roomCode,
      hostId,
      phase: 'lobby',
      players: [hostPlayer],
      communityCards: [],
      lockedCardIndex: null,
      potEnergy: 0,
      dealerIndex: 0,
      activeTurnPlayerId: null,
      turnDeadline: null,
      roundNumber: 0,
      lastCombatResult: null,
      isAllInRunout: false,
      nextRoundReady: null,
    };

    this.rooms.set(roomCode, {
      state,
      deck: new Deck(),
      fullCommunityCards: [],
      actedThisStreet: new Set<string>(),
      peekGrants: new Map<string, Set<string>>(),
      nextRoundReadyIds: new Set<string>(),
      turnTimer: null,
      runoutTimer: null,
      nextRoundTimer: null,
    });
    this.playerRoomMap.set(hostId, roomCode);
    this.emitStateChange(roomCode);
    return state;
  }

  public joinRoom(roomCode: string, playerId: string, nickname: string): RoomState {
    const code = this.normalizeCode(roomCode);
    if (code.length !== 4) {
      throw new Error('Kode room tidak valid. Masukkan 4 karakter kode room.');
    }
    const managed = this.getManagedRoom(code);
    const cleanName = nickname.trim().slice(0, 16) || 'Player';

    // Cek reconnect pemain yang terputus (termasuk spectator eliminated yang sempat terputus)
    const disconnected = managed.state.players.find(
      (p) =>
        (p.status === 'disconnected' ||
          (p.status === 'eliminated' && !this.playerRoomMap.has(p.id))) &&
        p.nickname.toLowerCase() === cleanName.toLowerCase()
    );
    if (disconnected) {
      const oldId = disconnected.id;
      disconnected.id = playerId;
      disconnected.status =
        disconnected.hp <= 0
          ? 'eliminated'
          : managed.state.phase === 'lobby'
            ? 'active'
            : 'folded';
      if (managed.state.hostId === oldId) {
        managed.state.hostId = playerId;
      }
      if (managed.actedThisStreet.has(oldId)) {
        managed.actedThisStreet.delete(oldId);
        managed.actedThisStreet.add(playerId);
      }
      if (managed.nextRoundReadyIds.has(oldId)) {
        managed.nextRoundReadyIds.delete(oldId);
        managed.nextRoundReadyIds.add(playerId);
      }
      const oldPeeks = managed.peekGrants.get(oldId);
      if (oldPeeks) {
        managed.peekGrants.delete(oldId);
        managed.peekGrants.set(playerId, oldPeeks);
      }
      for (const targets of managed.peekGrants.values()) {
        if (targets.has(oldId)) {
          targets.delete(oldId);
          targets.add(playerId);
        }
      }
      if (managed.state.phase === 'showdown' && managed.state.nextRoundReady) {
        this.syncNextRoundReadyState(managed);
      }
      this.playerRoomMap.delete(oldId);
      this.playerRoomMap.set(playerId, code);
      this.emitStateChange(code);
      return managed.state;
    }

    if (managed.state.players.some((p) => p.id === playerId)) {
      return managed.state;
    }
    if (managed.state.phase !== 'lobby') {
      throw new Error('Pertandingan sudah dimulai. Tidak bisa bergabung.');
    }
    if (managed.state.players.length >= MAX_PLAYERS) {
      throw new Error(`Room penuh (maksimal ${MAX_PLAYERS} pemain).`);
    }

    const takenClasses = managed.state.players.map((p) => p.classId);
    const classDef = this.classManager.rollRandomClass(takenClasses);

    const newPlayer: PlayerState = {
      id: playerId,
      nickname: cleanName,
      classId: classDef.id,
      hp: classDef.baseHp,
      maxHp: classDef.baseHp,
      mana: classDef.baseMana,
      armor: classDef.baseArmor,
      burnDamage: 0,
      status: 'active',
      holeCards: null,
      currentBet: 0,
      skillCooldownLeft: 0,
      hasRerolledClass: false,
    };

    managed.state.players.push(newPlayer);
    this.playerRoomMap.set(playerId, code);
    this.emitStateChange(code);
    return managed.state;
  }

  public leaveRoom(roomCode: string, playerId: string): void {
    const code = this.normalizeCode(roomCode);
    const managed = this.rooms.get(code);
    if (!managed) return;

    this.playerRoomMap.delete(playerId);

    if (managed.state.phase === 'lobby') {
      managed.state.players = managed.state.players.filter((p) => p.id !== playerId);
      if (managed.state.players.length === 0) {
        this.clearAllTimers(managed);
        this.rooms.delete(code);
        return;
      }
      if (managed.state.hostId === playerId) {
        managed.state.hostId = managed.state.players[0]!.id;
      }
      this.emitStateChange(code);
      return;
    }

    // Sedang dalam pertandingan: tandai disconnected dan auto-fold jika gilirannya
    const player = managed.state.players.find((p) => p.id === playerId);
    if (!player) return;

    const wasActiveTurn = managed.state.activeTurnPlayerId === playerId;
    player.status = 'disconnected';
    managed.nextRoundReadyIds.delete(playerId);

    if (managed.state.hostId === playerId) {
      const nextHost = managed.state.players.find((p) => p.status !== 'disconnected');
      if (nextHost) managed.state.hostId = nextHost.id;
    }

    const connectedCount = managed.state.players.filter((p) => p.status !== 'disconnected').length;
    if (connectedCount === 0) {
      this.clearAllTimers(managed);
      managed.nextRoundReadyIds.clear();
      this.rooms.delete(code);
      return;
    }

    if (managed.state.phase === 'showdown') {
      const allReady = this.syncNextRoundReadyState(managed);
      if (allReady) {
        this.beginNewRound(managed);
        return;
      }
      this.emitStateChange(code);
      return;
    }

    if (wasActiveTurn && BETTING_PHASES.includes(managed.state.phase)) {
      this.advanceAfterAction(managed, playerId);
    } else {
      this.checkFoldVictoryOrGameOver(managed);
    }

    this.emitStateChange(code);
  }

  public handleDisconnect(playerId: string): void {
    const code = this.playerRoomMap.get(playerId);
    if (code) {
      this.leaveRoom(code, playerId);
    }
  }

  public rerollClass(roomCode: string, playerId: string): RoomState {
    const managed = this.getManagedRoom(roomCode);
    if (managed.state.phase !== 'lobby') {
      throw new Error('Reroll class hanya tersedia di fase LOBBY.');
    }

    const player = managed.state.players.find((p) => p.id === playerId);
    if (!player) {
      throw new Error('Pemain tidak ditemukan di room.');
    }

    const otherClasses = managed.state.players
      .filter((p) => p.id !== playerId)
      .map((p) => p.classId);

    this.classManager.rerollClass(player, otherClasses);
    this.emitStateChange(managed.state.roomCode);
    return managed.state;
  }

  public startGame(roomCode: string, requesterId: string): RoomState {
    const managed = this.getManagedRoom(roomCode);
    if (managed.state.hostId !== requesterId) {
      throw new Error('Hanya Host yang dapat memulai pertandingan.');
    }
    if (managed.state.players.length < MIN_PLAYERS) {
      throw new Error(`Minimal ${MIN_PLAYERS} pemain untuk memulai pertandingan.`);
    }

    // Reset seluruh stat pemain ke awal kelas
    for (const p of managed.state.players) {
      const cls = p.classId ?? this.classManager.rollRandomClass().id;
      this.classManager.applyClassStats(p, cls);
      p.status = 'active';
      p.currentBet = 0;
      p.holeCards = null;
    }

    managed.state.roundNumber = 0;
    managed.state.dealerIndex = managed.state.players.length - 1;
    this.beginNewRound(managed);
    return managed.state;
  }

  public startNextRound(roomCode: string, requesterId: string): RoomState {
    const managed = this.getManagedRoom(roomCode);
    if (managed.state.phase !== 'showdown' && managed.state.phase !== 'game_over') {
      throw new Error('Ronde baru hanya bisa dimulai setelah Showdown.');
    }
    if (managed.state.phase === 'game_over') {
      return this.startGame(roomCode, requesterId);
    }

    const player = managed.state.players.find((p) => p.id === requesterId);
    if (!player || player.status === 'disconnected') {
      throw new Error('Pemain tidak terhubung di room ini.');
    }

    managed.nextRoundReadyIds.add(requesterId);
    const allReady = this.syncNextRoundReadyState(managed);
    if (allReady) {
      this.beginNewRound(managed);
      return managed.state;
    }

    this.emitStateChange(managed.state.roomCode);
    return managed.state;
  }

  private beginNewRound(managed: ManagedRoom): void {
    this.clearAllTimers(managed);
    managed.nextRoundReadyIds.clear();
    const { state } = managed;
    state.isAllInRunout = false;
    state.nextRoundReady = null;

    // Efek awal ronde (burn tick + cooldown -1)
    if (state.roundNumber > 0) {
      applyStartOfRoundEffects(state.players);
    }

    const aliveIndices = state.players
      .map((p, i) => (p.hp > 0 && p.status !== 'eliminated' && p.status !== 'disconnected' ? i : -1))
      .filter((i) => i >= 0);

    if (aliveIndices.length <= 1) {
      state.phase = 'game_over';
      state.activeTurnPlayerId = null;
      state.turnDeadline = null;
      this.emitStateChange(state.roomCode);
      return;
    }

    state.roundNumber += 1;
    state.lastCombatResult = null;
    state.lockedCardIndex = null;
    state.potEnergy = 0;
    state.communityCards = [];
    managed.actedThisStreet.clear();
    managed.peekGrants.clear();
    managed.deck.reset();

    // Rotasi dealer ke pemain hidup berikutnya
    state.dealerIndex = this.findNextAliveIndex(state.players, state.dealerIndex);

    // Reset status & bagi 2 hole cards ke pemain hidup (Shield/armor tersisa dipertahankan antar ronde)
    for (const p of state.players) {
      p.currentBet = 0;
      if (p.hp > 0 && p.status !== 'eliminated' && p.status !== 'disconnected') {
        p.status = 'active';
        p.holeCards = managed.deck.draw(2);
      } else {
        p.holeCards = null;
      }
    }

    // Siapkan 5 kartu meja (dibuka bertahap di FLOP, TURN, RIVER)
    managed.fullCommunityCards = managed.deck.draw(5);

    // Posting Small Blind & Big Blind
    const sbIndex =
      aliveIndices.length === 2
        ? state.dealerIndex
        : this.findNextAliveIndex(state.players, state.dealerIndex);
    const bbIndex = this.findNextAliveIndex(state.players, sbIndex);

    const sbPlayer = state.players[sbIndex];
    const bbPlayer = state.players[bbIndex];

    if (sbPlayer) {
      const sbCost = Math.min(SMALL_BLIND_COST, Math.max(0, sbPlayer.hp - 1));
      sbPlayer.hp -= sbCost;
      sbPlayer.currentBet = sbCost;
      state.potEnergy += sbCost;
    }
    if (bbPlayer) {
      const bbCost = Math.min(BIG_BLIND_COST, Math.max(0, bbPlayer.hp - 1));
      bbPlayer.hp -= bbCost;
      bbPlayer.currentBet = bbCost;
      state.potEnergy += bbCost;
    }

    state.phase = 'preflop';
    if (this.shouldAutoRunout(state)) {
      this.startAllInRunout(managed);
      return;
    }

    const firstTurnIdx = this.findNextActionableIndex(state.players, bbIndex);
    this.setActiveTurn(managed, firstTurnIdx >= 0 ? state.players[firstTurnIdx]!.id : null);
    this.emitStateChange(state.roomCode);
  }

  public handlePlayerAction(
    roomCode: string,
    playerId: string,
    payload: PlayerActionPayload
  ): RoomState {
    const managed = this.getManagedRoom(roomCode);
    const { state } = managed;

    if (payload.action === 'use_skill') {
      this.handleUseSkill(roomCode, playerId, {
        roomCode,
        targetPlayerId: payload.targetPlayerId,
        targetCardIndex: payload.cardIndex,
      });
      return state;
    }

    if (state.isAllInRunout) {
      throw new Error('Semua taruhan sudah All-In. Menunggu pembukaan kartu.');
    }
    if (!BETTING_PHASES.includes(state.phase)) {
      throw new Error('Tidak dapat melakukan aksi poker di fase ini.');
    }
    if (state.activeTurnPlayerId !== playerId) {
      throw new Error('Bukan giliran Anda.');
    }

    const player = state.players.find((p) => p.id === playerId);
    if (!player || player.status !== 'active') {
      throw new Error('Pemain tidak aktif.');
    }

    const highestBet = this.getHighestBet(state.players);
    const toCall = Math.max(0, highestBet - player.currentBet);

    switch (payload.action) {
      case 'fold': {
        player.status = 'folded';
        managed.actedThisStreet.add(playerId);
        break;
      }

      case 'check': {
        if (toCall > 0) {
          throw new Error(`Tidak bisa CHECK, harus CALL minimal ${toCall}.`);
        }
        managed.actedThisStreet.add(playerId);
        break;
      }

      case 'call': {
        const pay = Math.min(toCall, Math.max(0, player.hp - 1));
        player.hp -= pay;
        player.currentBet += pay;
        state.potEnergy += pay;
        managed.actedThisStreet.add(playerId);
        break;
      }

      case 'raise': {
        const rawAmount =
          typeof payload.amount === 'number' && Number.isFinite(payload.amount)
            ? payload.amount
            : BIG_BLIND_COST;
        const requestedRaise = Math.max(SMALL_BLIND_COST, Math.floor(rawAmount));
        const maxPayable = Math.max(0, player.hp - 1);
        const totalPay = Math.min(maxPayable, toCall + requestedRaise);
        if (totalPay <= 0 || maxPayable <= toCall) {
          throw new Error('HP/Energi tidak cukup untuk Raise. Silakan CALL atau FOLD.');
        }
        player.hp -= totalPay;
        player.currentBet += totalPay;
        state.potEnergy += totalPay;
        managed.actedThisStreet.clear();
        managed.actedThisStreet.add(playerId);
        break;
      }

      default: {
        throw new Error('Aksi poker tidak dikenali.');
      }
    }

    this.advanceAfterAction(managed, playerId);
    this.emitStateChange(state.roomCode);
    return state;
  }

  public handleUseSkill(
    roomCode: string,
    playerId: string,
    payload: UseSkillPayload
  ): VfxEventPayload {
    const managed = this.getManagedRoom(roomCode);
    const { state } = managed;

    if (state.isAllInRunout) {
      throw new Error('Skill tidak dapat dipakai saat All-In runout berlangsung.');
    }
    if (!BETTING_PHASES.includes(state.phase)) {
      throw new Error('Skill hanya dapat dipakai saat ronde berlangsung.');
    }
    if (state.activeTurnPlayerId !== playerId) {
      throw new Error('Skill hanya dapat dipakai saat giliran Anda.');
    }

    const vfx = this.classManager.useSkill(state, playerId, {
      targetPlayerId: payload.targetPlayerId,
      targetCardIndex: payload.targetCardIndex,
      deck: managed.deck,
      peekGrants: managed.peekGrants,
    });

    this.callbacks.onVfxEvent?.(state.roomCode, vfx);
    this.checkFoldVictoryOrGameOver(managed);
    this.emitStateChange(state.roomCode);
    return vfx;
  }

  private shouldAutoRunout(state: RoomState): boolean {
    if (!BETTING_PHASES.includes(state.phase)) return false;
    const activePlayers = state.players.filter((p) => p.status === 'active');
    if (activePlayers.length < 2) return false;

    const highestBet = this.getHighestBet(state.players);
    const playersAbleToBet = activePlayers.filter((p) => p.hp > 1);

    // Semua pemain aktif sudah all-in (hp <= 1)
    if (playersAbleToBet.length === 0) return true;

    // Hanya tersisa 1 pemain yang masih punya HP > 1, dan ia sudah menyamai taruhan tertinggi
    if (playersAbleToBet.length === 1 && playersAbleToBet[0]!.currentBet >= highestBet) {
      return true;
    }

    return false;
  }

  private startAllInRunout(managed: ManagedRoom): void {
    this.clearAllTimers(managed);
    const { state } = managed;
    state.isAllInRunout = true;
    state.activeTurnPlayerId = null;
    state.turnDeadline = null;
    managed.actedThisStreet.clear();

    const stepDelay = this.getRunoutStepDelayMs();

    const advanceOneRunoutStep = () => {
      // Pastikan room masih ada dan belum berakhir karena disconnect
      const liveManaged = this.rooms.get(state.roomCode);
      if (!liveManaged || liveManaged !== managed) return;
      if (!BETTING_PHASES.includes(state.phase)) return;
      if (this.checkFoldVictoryOrGameOver(managed)) {
        this.emitStateChange(state.roomCode);
        return;
      }

      if (state.phase === 'preflop') {
        state.phase = 'flop';
        state.communityCards = managed.fullCommunityCards.slice(0, 3);
      } else if (state.phase === 'flop') {
        state.phase = 'turn';
        state.communityCards = managed.fullCommunityCards.slice(0, 4);
      } else if (state.phase === 'turn') {
        state.phase = 'river';
        state.communityCards = managed.fullCommunityCards.slice(0, 5);
      } else if (state.phase === 'river') {
        this.resolveRoomShowdown(managed);
        this.emitStateChange(state.roomCode);
        return;
      }

      this.emitStateChange(state.roomCode);
      scheduleNext();
    };

    const scheduleNext = () => {
      if (stepDelay <= 0) {
        advanceOneRunoutStep();
        return;
      }
      managed.runoutTimer = setTimeout(() => {
        managed.runoutTimer = null;
        advanceOneRunoutStep();
      }, stepDelay);
    };

    // Emit state awal (timer mati & status all-in runout aktif), lalu buka street berikutnya bertahap
    this.emitStateChange(state.roomCode);
    scheduleNext();
  }

  private advanceAfterAction(managed: ManagedRoom, lastActorId: string): void {
    const { state } = managed;

    if (this.checkFoldVictoryOrGameOver(managed)) {
      return;
    }

    // Jika semua pemain aktif sudah all-in atau hanya tersisa 1 pemain bertaruh yg sudah match bet -> auto-runout!
    if (this.shouldAutoRunout(state)) {
      this.startAllInRunout(managed);
      return;
    }

    const activePlayers = state.players.filter((p) => p.status === 'active');
    const highestBet = this.getHighestBet(state.players);
    const playersAbleToBet = activePlayers.filter((p) => p.hp > 1);
    const allActionableMatched = playersAbleToBet.every(
      (p) => managed.actedThisStreet.has(p.id) && p.currentBet >= highestBet
    );

    if (allActionableMatched) {
      this.advancePhase(managed);
      return;
    }

    const actorIdx = state.players.findIndex((p) => p.id === lastActorId);
    const nextIdx = this.findNextActionableIndex(state.players, actorIdx);
    if (nextIdx < 0) {
      this.startAllInRunout(managed);
      return;
    }
    this.setActiveTurn(managed, state.players[nextIdx]!.id);
  }

  private checkFoldVictoryOrGameOver(managed: ManagedRoom): boolean {
    const { state } = managed;
    if (!BETTING_PHASES.includes(state.phase)) return false;

    const activePlayers = state.players.filter((p) => p.status === 'active');
    if (activePlayers.length > 1) return false;

    this.clearAllTimers(managed);
    state.isAllInRunout = false;
    state.activeTurnPlayerId = null;
    state.turnDeadline = null;

    const winner = activePlayers[0];
    if (winner) {
      const opponents = state.players.filter(
        (p) => p.id !== winner.id && p.status !== 'eliminated'
      );
      const result = resolveFoldVictory(winner, opponents, state.potEnergy);
      state.lastCombatResult = result;
      state.phase = 'showdown';
      this.enterShowdownReadyPhase(managed);
      this.callbacks.onRoundResolved?.(state.roomCode, result);
    } else {
      state.phase = 'game_over';
    }
    return true;
  }

  private advancePhase(managed: ManagedRoom): void {
    const { state } = managed;
    managed.actedThisStreet.clear();

    if (state.phase === 'preflop') {
      state.phase = 'flop';
      state.communityCards = managed.fullCommunityCards.slice(0, 3);
    } else if (state.phase === 'flop') {
      state.phase = 'turn';
      state.communityCards = managed.fullCommunityCards.slice(0, 4);
    } else if (state.phase === 'turn') {
      state.phase = 'river';
      state.communityCards = managed.fullCommunityCards.slice(0, 5);
    } else if (state.phase === 'river') {
      this.resolveRoomShowdown(managed);
      return;
    }

    if (this.shouldAutoRunout(state)) {
      this.startAllInRunout(managed);
      return;
    }

    const nextIdx = this.findNextActionableIndex(state.players, state.dealerIndex);
    if (nextIdx < 0) {
      this.startAllInRunout(managed);
      return;
    }
    this.setActiveTurn(managed, state.players[nextIdx]!.id);
  }

  private resolveRoomShowdown(managed: ManagedRoom): void {
    this.clearAllTimers(managed);
    const { state } = managed;
    state.isAllInRunout = false;
    state.communityCards = managed.fullCommunityCards.slice(0, 5);
    state.activeTurnPlayerId = null;
    state.turnDeadline = null;

    const result = resolveShowdown(state.players, state.communityCards, state.potEnergy);
    state.lastCombatResult = result;
    state.phase = 'showdown';
    this.enterShowdownReadyPhase(managed);
    this.callbacks.onRoundResolved?.(state.roomCode, result);
  }

  private setActiveTurn(managed: ManagedRoom, playerId: string | null): void {
    this.clearTurnTimer(managed);
    managed.state.activeTurnPlayerId = playerId;

    if (!playerId) {
      managed.state.turnDeadline = null;
      return;
    }

    managed.state.turnDeadline = Date.now() + TURN_TIMER_SECONDS * 1000;
    managed.turnTimer = setTimeout(() => {
      this.handleTurnTimeout(managed.state.roomCode, playerId);
    }, TURN_TIMER_SECONDS * 1000);
  }

  private handleTurnTimeout(roomCode: string, expectedPlayerId: string): void {
    const managed = this.rooms.get(roomCode);
    if (!managed) return;
    if (managed.state.activeTurnPlayerId !== expectedPlayerId) return;
    if (!BETTING_PHASES.includes(managed.state.phase)) return;

    const player = managed.state.players.find((p) => p.id === expectedPlayerId);
    if (!player || player.status !== 'active') return;

    const highestBet = this.getHighestBet(managed.state.players);
    const action = player.currentBet >= highestBet ? 'check' : 'fold';

    try {
      this.handlePlayerAction(roomCode, expectedPlayerId, { roomCode, action });
    } catch {
      // Abaikan jika state sudah berubah tepat saat timeout
    }
  }

  private getHighestBet(players: PlayerState[]): number {
    return players.reduce((max, p) => Math.max(max, p.currentBet), 0);
  }

  private findNextAliveIndex(players: PlayerState[], startIdx: number): number {
    const n = players.length;
    for (let offset = 1; offset <= n; offset++) {
      const idx = (startIdx + offset) % n;
      const p = players[idx];
      if (p && p.hp > 0 && p.status !== 'eliminated' && p.status !== 'disconnected') {
        return idx;
      }
    }
    return 0;
  }

  private findNextActionableIndex(players: PlayerState[], startIdx: number): number {
    const n = players.length;
    for (let offset = 1; offset <= n; offset++) {
      const idx = (startIdx + offset) % n;
      const p = players[idx];
      if (p && p.status === 'active' && p.hp > 1) {
        return idx;
      }
    }
    return -1;
  }
}
