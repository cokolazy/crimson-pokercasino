import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CLASSES,
  TURN_TIMER_SECONDS,
  type ChatMessagePayload,
  type ClassId,
  type EmoteId,
  type PlayerActionType,
  type PlayerState,
} from '@crimson-holdem/shared';
import {
  TopBar,
  CenterTable,
  LiveFloorBackdrop,
  ClassCinematicOverlay,
  loadCinematicVfxEnabled,
  saveCinematicVfxEnabled,
  type ClassCinematicState,
} from './components/Table';
import type { TableActionEffect } from './components/Table/CenterTable';
import {
  TableCutscenes,
  type AllInCutsceneState,
  type RoundStartCutsceneState,
  type SkillCutsceneState,
} from './components/Table/TableCutscenes';
import { OpponentPanel } from './components/Opponents';
import type { FloatingCombatText } from './components/Opponents/OpponentPanel';
import { PlayerHud } from './components/PlayerHud';
import type { PlayerChatBubble } from './components/shared/emoteConfig';
import { ShowdownOverlay } from './components/ShowdownModal';
import {
  VictoryFinisher,
  type VictoryFinisherState,
} from './components/ShowdownModal/VictoryFinisher';
import { VictoryModal } from './components/ShowdownModal/VictoryModal';
import { Lobby } from './components/Lobby';
import { useGameSocket } from './hooks/useGameSocket';
import { soundManager } from './utils/soundManager';
import { evaluateHandOdds } from './utils/handOdds';
import {
  HUMAN_PLAYER_ID,
  applyAiMatchAction,
  applyAiMatchSkill,
  createAiMatchSession,
  executeBotTurn,
  pickBotReaction,
  startNextAiRound,
  stepAiMatchRunout,
  type AiMatchSession,
  type AiOpponentPreview,
} from './utils/aiMatchEngine';

type ActionToastTone = 'raise' | 'call' | 'check' | 'fold' | 'allin' | 'skill' | 'info';

interface ActionLogToast {
  text: string;
  tone: ActionToastTone;
  key: number;
}

const ACTION_TOAST_STYLE: Record<ActionToastTone, string> = {
  raise: 'bg-[#2B1B07]/95 border-[#FFE45E] text-[#FFE45E]',
  allin: 'bg-[#450A0A]/95 border-[#EF4444] text-[#FEF08A] shadow-[0_0_16px_rgba(239,68,68,0.65),0_3px_0_#000]',
  call: 'bg-[#0E291C]/95 border-[#4ADE80] text-[#86EFAC]',
  check: 'bg-[#122233]/95 border-[#7DD3FC] text-[#BAE6FD]',
  fold: 'bg-[#2B1218]/95 border-[#F87171] text-[#FECACA]',
  skill: 'bg-[#0B2638]/95 border-[#38BDF8] text-[#7DD3FC] shadow-[0_0_16px_rgba(56,189,248,0.55),0_3px_0_#000]',
  info: 'bg-[#181D2D]/95 border-[#F2B84B] text-[#FFE45E]',
};

// Natural pacing constants for VS AI mode so players can comfortably follow every bot move & phase change
const AI_PRE_THINK_AFTER_HUMAN_MS = 260;
const AI_PRE_THINK_BETWEEN_BOTS_MS = 520;
const AI_PRE_THINK_AFTER_SKILL_MS = 1050;
const AI_PRE_THINK_PHASE_CHANGE_MS = 950;
const AI_PRE_THINK_ROUND_START_MS = 1200;
const AI_THINK_BASE_MS = 1150;
const AI_THINK_JITTER_MS = 550;
const AI_ALLIN_RUNOUT_STEP_MS = 1250;

export function App() {
  const socketApi = useGameSocket();
  const [vsAiMode, setVsAiMode] = useState(false);
  const [aiSession, setAiSession] = useState<AiMatchSession | null>(null);
  const [vsAiConfig, setVsAiConfig] = useState<{
    nickname: string;
    botCount: number;
    preferredClass?: ClassId;
    botRoster?: AiOpponentPreview[];
  }>({ nickname: 'Player', botCount: 3 });
  const [vsAiChatMessages, setVsAiChatMessages] = useState<ChatMessagePayload[]>([]);
  const [chatBubbles, setChatBubbles] = useState<Record<string, PlayerChatBubble | null>>({});
  const [audioSettings, setAudioSettings] = useState(() => soundManager.getAudioSettings());
  const [secondsLeft, setSecondsLeft] = useState(TURN_TIMER_SECONDS);
  const [skillTargeting, setSkillTargeting] = useState(false);
  const [activeVfxClass, setActiveVfxClass] = useState<ClassId | null>(null);
  const [vfxKey, setVfxKey] = useState(0);
  const [hitPlayerIds, setHitPlayerIds] = useState<Record<string, boolean>>({});
  const [tableShakeMode, setTableShakeMode] = useState<'light' | 'heavy' | null>(null);
  const [potAnimKey, setPotAnimKey] = useState(0);
  const [betAnimKey, setBetAnimKey] = useState(0);
  const [floatingTexts, setFloatingTexts] = useState<Record<string, FloatingCombatText | null>>({});
  const [tableEffect, setTableEffect] = useState<TableActionEffect | null>(null);
  const [victoryFinisher, setVictoryFinisher] = useState<VictoryFinisherState | null>(null);
  const [cinematicEnabled, setCinematicEnabled] = useState<boolean>(() => loadCinematicVfxEnabled());
  const [classCinematic, setClassCinematic] = useState<ClassCinematicState | null>(null);
  const [completedCinematicFingerprint, setCompletedCinematicFingerprint] = useState<string | null>(null);
  const [allInCutscene, setAllInCutscene] = useState<AllInCutsceneState | null>(null);
  const [roundStartCutscene, setRoundStartCutscene] = useState<RoundStartCutsceneState | null>(null);
  const [skillCutscene, setSkillCutscene] = useState<SkillCutsceneState | null>(null);
  const [actionToast, setActionToast] = useState<ActionLogToast | null>(null);
  const [thinkingBotId, setThinkingBotId] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const aiAuxTimersRef = useRef<Set<number>>(new Set());
  const aiPacingMetaRef = useRef<{
    roundNumber: number;
    phase: string;
    lastActorWasBot: boolean;
    lastWasSkill: boolean;
  }>({ roundNumber: 0, phase: 'lobby', lastActorWasBot: false, lastWasSkill: false });
  const lastUrgentBeepSecondRef = useRef<number | null>(null);
  const shakeTimerRef = useRef<number | null>(null);
  const lastFinisherKeyRef = useRef<string | null>(null);
  const cinematicEnabledRef = useRef<boolean>(cinematicEnabled);
  cinematicEnabledRef.current = cinematicEnabled;
  const lastSkillImpactRef = useRef<{
    classId: ClassId;
    actorName: string;
    targetId?: string;
    at: number;
  } | null>(null);
  const lastMidRoundKoKeyRef = useRef<string | null>(null);
  const prevPlayersSnapRef = useRef<Record<string, { hp: number; currentBet: number; status: string }>>({});
  const prevRoomMetaRef = useRef<{
    roomCode: string;
    roundNumber: number;
    activeTurnPlayerId: string | null;
    highestBet: number;
  } | null>(null);
  const lastRoundCutsceneRef = useRef<string | null>(null);
  const prevCommunityCountRef = useRef<number>(0);
  const lastChatBubbleMsgIdRef = useRef<string | null>(null);
  const latestPlayersRef = useRef<PlayerState[]>([]);

  const isLiveMode = !vsAiMode;
  const activeRoom = isLiveMode ? socketApi.roomState : aiSession?.room ?? null;
  const chatMessages = isLiveMode ? socketApi.chatMessages : vsAiChatMessages;
  latestPlayersRef.current = activeRoom?.players ?? [];

  const spawnChatBubble = (playerId: string, payload: { emote?: EmoteId; text?: string }) => {
    const key = Date.now() + Math.floor(Math.random() * 10000);
    setChatBubbles((prev) => ({
      ...prev,
      [playerId]: { emote: payload.emote, text: payload.text, key },
    }));
    window.setTimeout(() => {
      setChatBubbles((prev) =>
        prev[playerId]?.key === key ? { ...prev, [playerId]: null } : prev
      );
    }, 2800);
  };

  const pushVsAiChatMessage = (
    sender: PlayerState,
    payload: { emote?: EmoteId; text?: string }
  ) => {
    const msg: ChatMessagePayload = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      roomCode: 'VS-AI',
      senderId: sender.id,
      senderName: sender.nickname,
      senderClassId: sender.classId,
      emote: payload.emote,
      text: payload.text,
      timestamp: Date.now(),
    };
    setVsAiChatMessages((prev) => [...prev.slice(-29), msg]);
  };

  const clearAiAuxTimers = () => {
    for (const id of aiAuxTimersRef.current) {
      window.clearTimeout(id);
    }
    aiAuxTimersRef.current.clear();
  };

  const scheduleAiAuxTimer = (fn: () => void, delayMs: number) => {
    const id = window.setTimeout(() => {
      aiAuxTimersRef.current.delete(id);
      fn();
    }, delayMs);
    aiAuxTimersRef.current.add(id);
    return id;
  };

  useEffect(() => {
    return () => {
      clearAiAuxTimers();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
    };
  }, []);

  const showToast = (text: string, tone: ActionToastTone = 'info') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    const key = Date.now() + Math.floor(Math.random() * 10000);
    setActionToast({ text, tone, key });
    toastTimerRef.current = window.setTimeout(() => {
      setActionToast((current) => (current?.key === key ? null : current));
    }, 2400);
  };

  const triggerTableShake = (mode: 'light' | 'heavy' = 'light') => {
    if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
    setTableShakeMode(null);
    window.requestAnimationFrame(() => {
      setTableShakeMode(mode);
      shakeTimerRef.current = window.setTimeout(
        () => setTableShakeMode(null),
        mode === 'heavy' ? 520 : 380
      );
    });
  };

  const flashHitPlayers = (ids: string[]) => {
    if (ids.length === 0) return;
    setHitPlayerIds((prev) => {
      const next = { ...prev };
      for (const id of ids) next[id] = true;
      return next;
    });
    window.setTimeout(() => {
      setHitPlayerIds((prev) => {
        const next = { ...prev };
        for (const id of ids) delete next[id];
        return next;
      });
    }, 900);
  };

  const spawnFloatingText = (
    playerId: string,
    text: string,
    tone: FloatingCombatText['tone']
  ) => {
    const key = Date.now() + Math.floor(Math.random() * 10000);
    setFloatingTexts((prev) => ({ ...prev, [playerId]: { text, tone, key } }));
    window.setTimeout(() => {
      setFloatingTexts((prev) =>
        prev[playerId]?.key === key ? { ...prev, [playerId]: null } : prev
      );
    }, 1500);
  };

  const triggerTableEffect = (effect: Omit<TableActionEffect, 'key'>) => {
    const key = Date.now() + Math.floor(Math.random() * 10000);
    setTableEffect({ ...effect, key });
    window.setTimeout(() => {
      setTableEffect((prev) => (prev?.key === key ? null : prev));
    }, 1150);
  };

  const triggerVfx = (
    classId: ClassId,
    hitTargetId?: string,
    calloutText?: string,
    meta?: { casterName?: string; skillName?: string }
  ) => {
    const classDef = CLASSES[classId];
    const cutsceneKey = Date.now() + Math.floor(Math.random() * 10000);
    const resolvedCasterName = meta?.casterName ?? classDef.name;

    lastSkillImpactRef.current = {
      classId,
      actorName: resolvedCasterName,
      targetId: hitTargetId,
      at: Date.now(),
    };

    setActiveVfxClass(classId);
    setVfxKey((k) => k + 1);
    setSkillCutscene({
      casterName: resolvedCasterName,
      classId,
      skillName: meta?.skillName ?? classDef.skillName,
      callout: calloutText ?? `${classDef.skillName.toUpperCase()}!`,
      key: cutsceneKey,
    });
    soundManager.playClassSkill(classId);
    triggerTableShake('light');

    triggerTableEffect({
      type: 'skill',
      classId,
    });

    if (hitTargetId) {
      flashHitPlayers([hitTargetId]);
      soundManager.play('player_hit', { volume: 0.78, pitchJitter: 0.06, delayMs: 140 });
    }
    window.setTimeout(() => setActiveVfxClass(null), 820);
    window.setTimeout(() => {
      setSkillCutscene((curr) => (curr?.key === cutsceneKey ? null : curr));
    }, 1180);
  };

  // Pop a 16-bit speech/emote bubble & play dedicated emote SFX whenever a new chat/emote arrives
  useEffect(() => {
    const latest = chatMessages[chatMessages.length - 1];
    if (!latest || latest.id === lastChatBubbleMsgIdRef.current) return;
    lastChatBubbleMsgIdRef.current = latest.id;
    spawnChatBubble(latest.senderId, { emote: latest.emote, text: latest.text });

    const localId = isLiveMode ? socketApi.playerId : HUMAN_PLAYER_ID;
    if (latest.emote) {
      soundManager.playEmote(latest.emote, latest.senderId === localId ? 0.74 : 0.62);
    } else if (latest.senderId !== localId) {
      soundManager.play('card_deal', { volume: 0.36, pitchJitter: 0.06 });
    }
  }, [chatMessages, isLiveMode, socketApi.playerId]);

  // Sync live server VFX events & push 1-line skill action log
  useEffect(() => {
    if (!isLiveMode || !socketApi.lastVfxEvent) return;
    const ev = socketApi.lastVfxEvent;
    const caster = latestPlayersRef.current.find((p) => p.id === ev.casterId);
    const target = ev.targetPlayerId
      ? latestPlayersRef.current.find((p) => p.id === ev.targetPlayerId)
      : null;
    const casterName = caster?.nickname ?? CLASSES[ev.classId].name;
    triggerVfx(ev.classId, ev.targetPlayerId, ev.callout, {
      casterName,
      skillName: ev.skillName,
    });
    showToast(
      `⚡ ${casterName} → ${ev.skillName.toUpperCase()}${target ? ` (${target.nickname})` : ''}`,
      'skill'
    );
    if (ev.targetPlayerId && ev.damage) {
      spawnFloatingText(ev.targetPlayerId, `-${ev.damage} HP`, 'damage');
    }
    if (ev.heal && ev.heal > 0) {
      spawnFloatingText(ev.casterId, `+${ev.heal} HP`, 'heal');
    }
  }, [isLiveMode, socketApi.lastVfxEvent]);

  // Unified Showdown & Game Over class-skill cinematic finisher (Live & VS AI)
  useEffect(() => {
    if (!activeRoom || (activeRoom.phase !== 'showdown' && activeRoom.phase !== 'game_over')) {
      lastFinisherKeyRef.current = null;
      setVictoryFinisher(null);
      setCompletedCinematicFingerprint(null);
      if (!activeRoom || activeRoom.phase === 'lobby') {
        setClassCinematic(null);
      } else {
        setClassCinematic((curr) => (curr && curr.trigger !== 'knockout' ? null : curr));
      }
      return;
    }

    if (activeRoom.phase === 'showdown' && activeRoom.lastCombatResult) {
      const res = activeRoom.lastCombatResult;
      const fingerprint = `${activeRoom.roomCode}-${activeRoom.roundNumber}-showdown-${res.winnerIds.join(',')}-${res.totalDamage}`;
      if (lastFinisherKeyRef.current === fingerprint) return;
      lastFinisherKeyRef.current = fingerprint;

      const winners = activeRoom.players.filter((p) => res.winnerIds.includes(p.id));
      const primaryWinner = winners[0];
      const winnerClass: ClassId = primaryWinner?.classId ?? 'rogue';
      const winnerClassName = CLASSES[winnerClass].name.toUpperCase();
      const winnerHeadline =
        winners.length > 1
          ? `${winners.map((w) => CLASSES[w.classId ?? 'rogue'].name.toUpperCase()).join(' & ')} WIN!`
          : `${winnerClassName} WINS!`;
      const winnerNames = winners.map((w) => w.nickname.toUpperCase()).join(' & ');
      const eliminatedNames = res.eliminatedIds.map(
        (id) => activeRoom.players.find((p) => p.id === id)?.nickname ?? id
      );
      const hasKnockout = eliminatedNames.length > 0;
      const finisherKey = Date.now();

      setSkillCutscene(null);
      setVictoryFinisher(null);

      if (cinematicEnabledRef.current) {
        setClassCinematic({
          key: finisherKey,
          classId: winnerClass,
          trigger: hasKnockout ? 'knockout' : 'round_victory',
          actorName: winnerNames || winnerClassName,
          headline: hasKnockout ? 'KNOCKOUT!' : winnerHeadline,
          subtitle: `${res.handName.toUpperCase()} · ${res.totalDamage} DMG`,
          eliminatedNames: hasKnockout ? eliminatedNames : undefined,
          durationMs: hasKnockout ? 2000 : 1850,
        });
      } else {
        setClassCinematic(null);
        setCompletedCinematicFingerprint(fingerprint);
      }

      triggerTableShake('heavy');
      soundManager.playClassSkill(winnerClass);

      const damagedIds: string[] = [];
      for (const [pid, dmg] of Object.entries(res.targetDamages)) {
        if (dmg <= 0) continue;
        damagedIds.push(pid);
        const shd = res.shieldDamages?.[pid] ?? 0;
        const hpL = res.hpDamages?.[pid] ?? Math.max(0, dmg - shd);
        const label =
          shd > 0 && hpL > 0
            ? `-${shd} SHD / -${hpL} HP`
            : shd > 0
              ? `-${shd} SHD`
              : `-${hpL} HP`;
        spawnFloatingText(pid, label, 'damage');
      }

      if (damagedIds.length > 0) {
        flashHitPlayers(damagedIds);
        soundManager.play('player_hit', { volume: 0.82, pitchJitter: 0.05, delayMs: 170 });
      }

      for (const [pid, heal] of Object.entries(res.healAmounts)) {
        if (heal > 0) {
          spawnFloatingText(pid, `+${heal} HP`, 'heal');
        }
      }

      soundManager.play('victory', { volume: 0.82, delayMs: 280 });

      // In VS AI mode, let a winning AI bot occasionally celebrate with a fitting emote/quip
      if (vsAiMode && primaryWinner && primaryWinner.id !== HUMAN_PLAYER_ID && Math.random() < 0.7) {
        const reaction = pickBotReaction('bot_win');
        scheduleAiAuxTimer(() => {
          pushVsAiChatMessage(primaryWinner, reaction);
        }, 550);
      }
      return;
    }

    if (activeRoom.phase === 'game_over') {
      const fingerprint = `${activeRoom.roomCode}-${activeRoom.roundNumber}-game_over`;
      if (lastFinisherKeyRef.current === fingerprint) return;
      lastFinisherKeyRef.current = fingerprint;

      const champ =
        activeRoom.players.find((p) => p.hp > 0 && p.status !== 'eliminated') ??
        activeRoom.players[0];
      const winnerClass: ClassId = champ?.classId ?? 'rogue';
      const className = CLASSES[winnerClass].name.toUpperCase();
      const eliminatedNames = (activeRoom.lastCombatResult?.eliminatedIds ?? []).map(
        (id) => activeRoom.players.find((p) => p.id === id)?.nickname ?? id
      );
      const finisherKey = Date.now();

      setSkillCutscene(null);
      setVictoryFinisher(null);

      if (cinematicEnabledRef.current) {
        setClassCinematic({
          key: finisherKey,
          classId: winnerClass,
          trigger: 'match_victory',
          actorName: champ ? champ.nickname : className,
          headline: `${className} WINS!`,
          subtitle: activeRoom.lastCombatResult
            ? `${activeRoom.lastCombatResult.handName.toUpperCase()} · CHAMPION`
            : 'CHAMPION',
          eliminatedNames: eliminatedNames.length > 0 ? eliminatedNames : undefined,
          durationMs: 2150,
        });
      } else {
        setClassCinematic(null);
        setCompletedCinematicFingerprint(fingerprint);
      }

      triggerTableShake('heavy');
      soundManager.playClassSkill(winnerClass);
      soundManager.play('victory', { volume: 0.88, delayMs: 260 });
    }
  }, [activeRoom?.phase, activeRoom?.roundNumber, activeRoom?.lastCombatResult]);

  // Sync server error messages as toast
  useEffect(() => {
    if (isLiveMode && socketApi.errorMessage && activeRoom && activeRoom.phase !== 'lobby') {
      showToast(socketApi.errorMessage);
    }
  }, [isLiveMode, socketApi.errorMessage, activeRoom]);

  // Trigger pot animation on pot change in live mode
  useEffect(() => {
    if (!activeRoom || activeRoom.phase === 'lobby') return;
    setPotAnimKey((k) => k + 1);
  }, [activeRoom?.potEnergy]);

  // Play crisp card deal SFX whenever new community cards reveal (Live & VS AI, incl. All-In auto-runout)
  useEffect(() => {
    if (!activeRoom || activeRoom.phase === 'lobby') {
      prevCommunityCountRef.current = 0;
      return;
    }
    const nextLen = activeRoom.communityCards.length;
    const prevLen = prevCommunityCountRef.current;
    if (nextLen > prevLen) {
      soundManager.playCardDealBurst(nextLen - prevLen, 0.65);
    }
    prevCommunityCountRef.current = nextLen;
  }, [activeRoom?.phase, activeRoom?.communityCards.length]);

  // Detect ALL-IN transitions, mid-round knockouts, + live multiplayer opponent action logs
  useEffect(() => {
    if (!activeRoom || activeRoom.phase === 'lobby') {
      prevPlayersSnapRef.current = {};
      prevRoomMetaRef.current = null;
      lastMidRoundKoKeyRef.current = null;
      setAllInCutscene(null);
      return;
    }

    const isBettingPhase =
      activeRoom.phase === 'preflop' ||
      activeRoom.phase === 'flop' ||
      activeRoom.phase === 'turn' ||
      activeRoom.phase === 'river';

    const prevMap = prevPlayersSnapRef.current;
    const prevMeta = prevRoomMetaRef.current;
    const sameRound =
      prevMeta !== null &&
      prevMeta.roomCode === activeRoom.roomCode &&
      prevMeta.roundNumber === activeRoom.roundNumber;

    if (isBettingPhase) {
      // Detect mid-round eliminations (e.g., lethal Warlock Soul Siphon or start-of-round Pyromancer Burn)
      const newlyEliminated = activeRoom.players.filter((p) => {
        const prev = prevMap[p.id];
        if (!prev) return false;
        const wasAlive = prev.status !== 'eliminated' && prev.hp > 0;
        const isNowOut = p.status === 'eliminated' || p.hp <= 0;
        return wasAlive && isNowOut;
      });

      if (newlyEliminated.length > 0) {
        const koFingerprint = `${activeRoom.roomCode}-${activeRoom.roundNumber}-ko-${newlyEliminated.map((p) => p.id).join(',')}`;
        if (lastMidRoundKoKeyRef.current !== koFingerprint) {
          lastMidRoundKoKeyRef.current = koFingerprint;
          const victimIds = newlyEliminated.map((p) => p.id);
          const victimNames = newlyEliminated.map((p) => p.nickname);
          const recentSkill = lastSkillImpactRef.current;
          const matchedSkill =
            recentSkill && Date.now() - recentSkill.at <= 4500 ? recentSkill : null;
          const fallbackActor =
            activeRoom.players.find(
              (p) => p.id === (prevMeta?.activeTurnPlayerId ?? activeRoom.activeTurnPlayerId)
            ) ?? activeRoom.players.find((p) => p.status !== 'eliminated');
          const killerClass: ClassId =
            matchedSkill?.classId ?? fallbackActor?.classId ?? 'warlock';
          const killerName =
            matchedSkill?.actorName ?? fallbackActor?.nickname ?? CLASSES[killerClass].name;

          flashHitPlayers(victimIds);
          triggerTableShake('heavy');
          soundManager.playClassSkill(killerClass);
          soundManager.play('player_hit', { volume: 0.85, pitchJitter: 0.05, delayMs: 140 });

          if (cinematicEnabledRef.current) {
            setSkillCutscene(null);
            setClassCinematic({
              key: Date.now() + Math.floor(Math.random() * 1000),
              classId: killerClass,
              trigger: 'knockout',
              actorName: killerName,
              headline: 'KNOCKOUT!',
              subtitle: `${victimNames.join(' & ').toUpperCase()} ELIMINATED!`,
              eliminatedNames: victimNames,
              durationMs: 1750,
            });
          }
        }
      }

      let liveActionLogged = false;

      for (const p of activeRoom.players) {
        const prev = prevMap[p.id];
        if (!prev) continue;

        const justWentAllIn =
          prev.hp > 1 &&
          p.hp <= 1 &&
          p.status === 'active' &&
          p.currentBet > prev.currentBet;

        if (justWentAllIn) {
          const cutsceneKey = Date.now() + Math.floor(Math.random() * 1000);
          setAllInCutscene({
            playerName: p.nickname,
            classId: p.classId ?? 'rogue',
            betAmount: p.currentBet,
            potEnergy: activeRoom.potEnergy,
            key: cutsceneKey,
          });
          soundManager.playChipBurst(4, 0.85);
          triggerTableShake('light');
          if (isLiveMode && sameRound) {
            showToast(`🔥 ${p.nickname} ALL-IN (${p.currentBet})!`, 'allin');
            liveActionLogged = true;
          }
          window.setTimeout(() => {
            setAllInCutscene((curr) => (curr?.key === cutsceneKey ? null : curr));
          }, 1980);
          break;
        }
      }

      // Live multiplayer 1-line action feed for other players' fold / raise / call / check
      if (isLiveMode && sameRound && !liveActionLogged) {
        for (const p of activeRoom.players) {
          if (p.id === socketApi.playerId) continue;
          const prev = prevMap[p.id];
          if (!prev) continue;

          if (prev.status !== 'folded' && p.status === 'folded') {
            showToast(`${p.nickname} FOLD`, 'fold');
            liveActionLogged = true;
            break;
          }
          if (p.currentBet > prev.currentBet) {
            const delta = p.currentBet - prev.currentBet;
            if (p.currentBet > prevMeta.highestBet) {
              const raiseBy = p.currentBet - prevMeta.highestBet;
              showToast(`${p.nickname} RAISE +${raiseBy} (Bet ${p.currentBet})`, 'raise');
            } else {
              showToast(`${p.nickname} CALL ${delta}`, 'call');
            }
            liveActionLogged = true;
            break;
          }
        }

        if (
          !liveActionLogged &&
          prevMeta.activeTurnPlayerId &&
          prevMeta.activeTurnPlayerId !== activeRoom.activeTurnPlayerId &&
          prevMeta.activeTurnPlayerId !== socketApi.playerId
        ) {
          const prevActor = activeRoom.players.find((p) => p.id === prevMeta.activeTurnPlayerId);
          const prevActorSnap = prevMap[prevMeta.activeTurnPlayerId];
          if (
            prevActor &&
            prevActorSnap &&
            prevActor.status === 'active' &&
            prevActor.currentBet === prevActorSnap.currentBet
          ) {
            showToast(`${prevActor.nickname} CHECK`, 'check');
          }
        }
      }
    }

    const nextSnap: Record<string, { hp: number; currentBet: number; status: string }> = {};
    let maxBet = 0;
    for (const p of activeRoom.players) {
      nextSnap[p.id] = { hp: p.hp, currentBet: p.currentBet, status: p.status };
      if (p.currentBet > maxBet) maxBet = p.currentBet;
    }
    prevPlayersSnapRef.current = nextSnap;
    prevRoomMetaRef.current = {
      roomCode: activeRoom.roomCode,
      roundNumber: activeRoom.roundNumber,
      activeTurnPlayerId: activeRoom.activeTurnPlayerId,
      highestBet: maxBet,
    };
  }, [activeRoom, isLiveMode, socketApi.playerId]);

  // Detect Round Start / Round Transition (Live & Demo) -> 16-bit "ROUND X — RONDE DIMULAI" cutscene
  useEffect(() => {
    if (!activeRoom || activeRoom.phase === 'lobby' || activeRoom.phase === 'game_over') {
      if (!activeRoom || activeRoom.phase === 'lobby') {
        lastRoundCutsceneRef.current = null;
      }
      setRoundStartCutscene(null);
      return;
    }
    if (activeRoom.roundNumber <= 0) return;

    const roundFingerprint = `${activeRoom.roomCode}-${activeRoom.roundNumber}`;
    if (lastRoundCutsceneRef.current === roundFingerprint) return;
    lastRoundCutsceneRef.current = roundFingerprint;

    const dealer = activeRoom.players[activeRoom.dealerIndex];
    const cutsceneKey = Date.now() + Math.floor(Math.random() * 1000);
    setRoundStartCutscene({
      roundNumber: activeRoom.roundNumber,
      dealerName: dealer?.nickname ?? 'DEALER',
      phaseLabel: activeRoom.phase.toUpperCase(),
      key: cutsceneKey,
    });
    soundManager.play('turn_notify', { volume: 0.68 });

    const timer = window.setTimeout(() => {
      setRoundStartCutscene((curr) => (curr?.key === cutsceneKey ? null : curr));
    }, 1880);
    return () => window.clearTimeout(timer);
  }, [activeRoom?.roomCode, activeRoom?.roundNumber, activeRoom?.phase]);

  // VS AI Mode: Natural-paced AI Bot Turn Scheduler (breathing gap + THINKING... indicator + skill/phase pauses)
  useEffect(() => {
    if (!vsAiMode || !aiSession || classCinematic) {
      setThinkingBotId(null);
      return;
    }
    const { room } = aiSession;
    if (
      room.isAllInRunout ||
      room.phase === 'showdown' ||
      room.phase === 'game_over' ||
      room.phase === 'lobby'
    ) {
      setThinkingBotId(null);
      return;
    }
    const activeId = room.activeTurnPlayerId;
    if (!activeId || activeId === HUMAN_PLAYER_ID) {
      setThinkingBotId(null);
      aiPacingMetaRef.current = {
        roundNumber: room.roundNumber,
        phase: room.phase,
        lastActorWasBot: false,
        lastWasSkill: false,
      };
      return;
    }

    const meta = aiPacingMetaRef.current;
    const isNewRound = meta.roundNumber !== room.roundNumber;
    const isPhaseChange = !isNewRound && meta.phase !== room.phase;

    let preThinkMs = AI_PRE_THINK_AFTER_HUMAN_MS;
    if (isNewRound) {
      preThinkMs = AI_PRE_THINK_ROUND_START_MS;
    } else if (meta.lastWasSkill) {
      preThinkMs = AI_PRE_THINK_AFTER_SKILL_MS;
    } else if (isPhaseChange) {
      preThinkMs = AI_PRE_THINK_PHASE_CHANGE_MS;
    } else if (meta.lastActorWasBot) {
      preThinkMs = AI_PRE_THINK_BETWEEN_BOTS_MS;
    }

    const thinkDurationMs = AI_THINK_BASE_MS + Math.floor(Math.random() * AI_THINK_JITTER_MS);

    let actionTimer: number | null = null;
    const thinkStartTimer = window.setTimeout(() => {
      setThinkingBotId(activeId);

      actionTimer = window.setTimeout(() => {
        setThinkingBotId(null);
        const outcome = executeBotTurn(aiSession);
        if (!outcome) return;

        aiPacingMetaRef.current = {
          roundNumber: outcome.session.room.roundNumber,
          phase: outcome.session.room.phase,
          lastActorWasBot: true,
          lastWasSkill: outcome.actionType === 'skill',
        };

        setAiSession(outcome.session);
        const botToastTone: ActionToastTone =
          outcome.callout === 'ALL IN!'
            ? 'allin'
            : outcome.actionType === 'skill'
              ? 'skill'
              : outcome.actionType === 'raise'
                ? 'raise'
                : outcome.actionType === 'call'
                  ? 'call'
                  : outcome.actionType === 'fold'
                    ? 'fold'
                    : 'check';
        showToast(outcome.toast, botToastTone);

        if (outcome.actionType === 'skill' && outcome.vfxEvent) {
          const ev = outcome.vfxEvent;
          triggerVfx(ev.classId, ev.targetPlayerId, ev.callout, {
            casterName: outcome.actorName,
            skillName: ev.skillName,
          });
          if (ev.targetPlayerId && ev.damage) {
            spawnFloatingText(ev.targetPlayerId, `-${ev.damage} HP`, 'damage');
          }
          if (ev.heal && ev.heal > 0) {
            spawnFloatingText(ev.casterId, `+${ev.heal} HP`, 'heal');
          }
        } else if (outcome.actionType === 'raise') {
          soundManager.playChipBurst(3, 0.78);
          setPotAnimKey((k) => k + 1);
          triggerTableEffect({ type: 'raise', amount: outcome.amount, callout: outcome.callout });
          spawnFloatingText(outcome.actorId, outcome.callout, 'status');
          const botPlayer = outcome.session.room.players.find((p) => p.id === outcome.actorId);
          if (botPlayer && ((outcome.amount ?? 0) >= 15 || outcome.callout === 'ALL IN!') && Math.random() < 0.45) {
            pushVsAiChatMessage(botPlayer, pickBotReaction('bot_raise'));
          }
        } else if (outcome.actionType === 'call') {
          soundManager.playChipBurst(2, 0.72);
          setPotAnimKey((k) => k + 1);
          triggerTableEffect({ type: 'call', amount: outcome.amount, callout: outcome.callout });
          spawnFloatingText(outcome.actorId, outcome.callout, 'status');
        } else if (outcome.actionType === 'check') {
          soundManager.play('card_deal', { volume: 0.6, pitchJitter: 0.05 });
          triggerTableEffect({ type: 'call', amount: 0, callout: outcome.callout });
        } else if (outcome.actionType === 'fold') {
          soundManager.play('card_deal', { volume: 0.62, pitchJitter: 0.06 });
          triggerTableEffect({ type: 'fold', callout: outcome.callout });
          const botPlayer = outcome.session.room.players.find((p) => p.id === outcome.actorId);
          if (botPlayer && Math.random() < 0.35) {
            pushVsAiChatMessage(botPlayer, pickBotReaction('bot_fold'));
          }
        }
      }, thinkDurationMs);
    }, preThinkMs);

    return () => {
      window.clearTimeout(thinkStartTimer);
      if (actionTimer !== null) window.clearTimeout(actionTimer);
      setThinkingBotId(null);
    };
  }, [vsAiMode, aiSession, classCinematic]);

  // VS AI Mode: All-In Auto-Runout Stepper (opens remaining streets with comfortable dramatic cadence -> Showdown)
  useEffect(() => {
    if (!vsAiMode || !aiSession) return;
    const { room } = aiSession;
    if (!room.isAllInRunout || room.phase === 'showdown' || room.phase === 'game_over') {
      return;
    }

    const timer = window.setTimeout(() => {
      setAiSession((prev) => (prev ? stepAiMatchRunout(prev) : prev));
    }, AI_ALLIN_RUNOUT_STEP_MS);

    return () => window.clearTimeout(timer);
  }, [vsAiMode, aiSession]);

  // Turn countdown timer (stopped during All-In Runout, Showdown, Game Over, Lobby)
  useEffect(() => {
    if (
      !activeRoom ||
      activeRoom.isAllInRunout ||
      activeRoom.phase === 'lobby' ||
      activeRoom.phase === 'showdown' ||
      activeRoom.phase === 'game_over'
    ) {
      return;
    }

    const updateFromDeadline = () => {
      if (!activeRoom.turnDeadline) {
        setSecondsLeft(0);
        return;
      }
      const remaining = Math.max(0, Math.ceil((activeRoom.turnDeadline - Date.now()) / 1000));
      setSecondsLeft(remaining);

      // In VS AI mode, auto-check or auto-fold when human timer reaches 0
      if (
        vsAiMode &&
        remaining === 0 &&
        activeRoom.activeTurnPlayerId === HUMAN_PLAYER_ID
      ) {
        const me = activeRoom.players.find((p) => p.id === HUMAN_PLAYER_ID);
        const highest = Math.max(...activeRoom.players.map((p) => p.currentBet));
        const needsCall = me ? Math.max(0, highest - me.currentBet) > 0 : false;
        setAiSession((prev) =>
          prev
            ? applyAiMatchAction(prev, HUMAN_PLAYER_ID, needsCall ? 'fold' : 'check')
            : prev
        );
      }
    };

    updateFromDeadline();
    const id = window.setInterval(updateFromDeadline, 250);
    return () => window.clearInterval(id);
  }, [vsAiMode, activeRoom]);

  // Measured urgent turn warning audio when <= 5s left on local player's turn
  useEffect(() => {
    if (
      !activeRoom ||
      activeRoom.isAllInRunout ||
      activeRoom.phase === 'lobby' ||
      activeRoom.phase === 'showdown' ||
      activeRoom.phase === 'game_over'
    ) {
      lastUrgentBeepSecondRef.current = null;
      return;
    }
    const localId = isLiveMode ? socketApi.playerId : HUMAN_PLAYER_ID;
    const myTurnNow = activeRoom.activeTurnPlayerId === localId;
    if (myTurnNow && secondsLeft <= 5 && secondsLeft > 0) {
      if (lastUrgentBeepSecondRef.current !== secondsLeft) {
        lastUrgentBeepSecondRef.current = secondsLeft;
        soundManager.play('turn_notify', {
          volume: secondsLeft <= 2 ? 0.72 : 0.52,
          pitchJitter: 0.02,
        });
      }
    } else if (secondsLeft > 5 || !myTurnNow) {
      lastUrgentBeepSecondRef.current = null;
    }
  }, [activeRoom, isLiveMode, socketApi.playerId, secondsLeft]);

  // Dynamic Hand Strength & Win Rate indicator (hidden when player is K.O. or folded)
  const handOdds = useMemo(() => {
    if (!activeRoom || activeRoom.phase === 'lobby') return null;
    const localId = isLiveMode ? socketApi.playerId : HUMAN_PLAYER_ID;
    const me = activeRoom.players.find((p) => p.id === localId) ?? activeRoom.players[0];
    if (!me || me.status === 'eliminated' || me.status === 'folded' || me.hp <= 0) {
      return null;
    }
    const activeOpps = activeRoom.players.filter(
      (p) => p.id !== me.id && p.status === 'active'
    ).length;
    return evaluateHandOdds(me.holeCards, activeRoom.communityCards, Math.max(1, activeOpps));
  }, [activeRoom, isLiveMode, socketApi.playerId]);

  const isLobbyView =
    (isLiveMode && (!socketApi.roomState || socketApi.roomState.phase === 'lobby')) ||
    (vsAiMode && !aiSession);

  // Lock root viewport scrolling only while on the active poker table (GameArena);
  // keep native vertical touch scrolling enabled on Lobby & Waiting Room screens.
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    if (isLobbyView) {
      html.classList.remove('arena-scroll-lock');
      body.classList.remove('arena-scroll-lock');
      window.scrollTo(0, 0);
    } else {
      html.classList.add('arena-scroll-lock');
      body.classList.add('arena-scroll-lock');
    }
    return () => {
      html.classList.remove('arena-scroll-lock');
      body.classList.remove('arena-scroll-lock');
    };
  }, [isLobbyView]);

  // Render 16-bit Lobby when not in an active Live match or VS AI match
  if (isLobbyView) {
    return (
      <Lobby
        connected={socketApi.connected}
        connectionStatus={socketApi.connectionStatus}
        playerId={socketApi.playerId}
        roomState={socketApi.roomState}
        errorMessage={socketApi.errorMessage}
        onCreateRoom={socketApi.createRoom}
        onJoinRoom={socketApi.joinRoom}
        onLeaveRoom={socketApi.leaveRoom}
        onRerollClass={socketApi.rerollClass}
        onStartGame={socketApi.startGame}
        onStartVsAi={(nickname, botCount, preferredClass, botRoster) => {
          clearAiAuxTimers();
          setThinkingBotId(null);
          aiPacingMetaRef.current = {
            roundNumber: 0,
            phase: 'lobby',
            lastActorWasBot: false,
            lastWasSkill: false,
          };
          const cleanName = nickname.trim().slice(0, 16) || 'Player';
          setVsAiConfig({ nickname: cleanName, botCount, preferredClass, botRoster });
          setAiSession(createAiMatchSession(cleanName, botCount, preferredClass, botRoster));
          setVsAiChatMessages([]);
          setChatBubbles({});
          setVsAiMode(true);
          setSkillTargeting(false);
          setVictoryFinisher(null);
          setClassCinematic(null);
          setCompletedCinematicFingerprint(null);
          setSecondsLeft(TURN_TIMER_SECONDS);
        }}
      />
    );
  }

  const roomState = activeRoom!;
  const myId = isLiveMode ? socketApi.playerId : HUMAN_PLAYER_ID;
  const localIndex = Math.max(
    0,
    roomState.players.findIndex((p) => p.id === myId)
  );
  const localPlayer = roomState.players[localIndex]!;
  const opponentsWithIndex = roomState.players
    .map((player, index) => ({ player, index }))
    .filter(({ player }) => player.id !== localPlayer.id);

  const isMyTurn = roomState.activeTurnPlayerId === localPlayer.id;
  const highestBet = Math.max(...roomState.players.map((p) => p.currentBet));
  const callAmount = Math.max(0, highestBet - localPlayer.currentBet);
  const localClass: ClassId = localPlayer.classId ?? 'rogue';
  const needsCommunityTarget = skillTargeting && localClass === 'chronomancer';
  const needsOpponentTarget =
    skillTargeting && (localClass === 'rogue' || localClass === 'pyromancer' || localClass === 'warlock');

  const handleToggleMute = () => {
    soundManager.toggleMute();
    setAudioSettings(soundManager.getAudioSettings());
  };

  const handleChangeBgmVolume = (volume: number) => {
    soundManager.setBgmVolume(volume);
    setAudioSettings(soundManager.getAudioSettings());
  };

  const handleChangeSfxVolume = (volume: number) => {
    soundManager.setSfxVolume(volume);
    setAudioSettings(soundManager.getAudioSettings());
  };

  const handleToggleCinematic = () => {
    setCinematicEnabled((prev) => {
      const next = !prev;
      saveCinematicVfxEnabled(next);
      if (!next) {
        setClassCinematic(null);
        setVictoryFinisher(null);
        if (lastFinisherKeyRef.current) {
          setCompletedCinematicFingerprint(lastFinisherKeyRef.current);
        }
      }
      return next;
    });
  };

  const handleSendChat = (payload: { text?: string; emote?: EmoteId }) => {
    if (isLiveMode) {
      socketApi.sendChat(payload);
      return;
    }

    pushVsAiChatMessage(localPlayer, payload);

    // Occasional lively AI bot response to player chat/emote
    const aliveBots = roomState.players.filter(
      (p) => p.id !== HUMAN_PLAYER_ID && p.status !== 'eliminated'
    );
    if (aliveBots.length > 0 && Math.random() < 0.72) {
      const responder = aliveBots[Math.floor(Math.random() * aliveBots.length)]!;
      const trigger = payload.emote
        ? (`human_${payload.emote}` as const)
        : ('human_text' as const);
      const reply = pickBotReaction(trigger);
      const delay = 900 + Math.floor(Math.random() * 650);
      scheduleAiAuxTimer(() => {
        pushVsAiChatMessage(responder, reply);
      }, delay);
    }
  };

  const handleAction = (action: PlayerActionType, amount?: number) => {
    setSkillTargeting(false);

    if (action === 'fold') {
      soundManager.play('card_deal', { volume: 0.65, pitchJitter: 0.05 });
      soundManager.play('player_hit', { volume: 0.3, pitchJitter: 0.05, delayMs: 50 });
      triggerTableEffect({ type: 'fold', callout: 'FOLD!' });
      showToast(`${localPlayer.nickname} FOLD`, 'fold');
    } else if (action === 'raise' && amount) {
      soundManager.playChipBurst(3, 0.8);
      setBetAnimKey((k) => k + 1);
      setPotAnimKey((k) => k + 1);
      const isAllInBet = callAmount + amount >= Math.max(0, localPlayer.hp - 1);
      triggerTableEffect({ type: 'raise', amount, callout: isAllInBet ? 'ALL-IN!' : `RAISE +${amount}!` });
      spawnFloatingText(localPlayer.id, isAllInBet ? 'ALL-IN!' : `RAISE +${amount}`, 'status');
      showToast(
        isAllInBet
          ? `🔥 ${localPlayer.nickname} ALL-IN (+${amount})!`
          : `${localPlayer.nickname} RAISE +${amount}`,
        isAllInBet ? 'allin' : 'raise'
      );
    } else if (action === 'call' && callAmount > 0) {
      soundManager.playChipBurst(2, 0.75);
      setBetAnimKey((k) => k + 1);
      setPotAnimKey((k) => k + 1);
      triggerTableEffect({ type: 'call', amount: callAmount, callout: `CALL ${callAmount}!` });
      spawnFloatingText(localPlayer.id, `CALL ${callAmount}`, 'status');
      showToast(`${localPlayer.nickname} CALL ${callAmount}`, 'call');
    } else {
      soundManager.play('card_deal', { volume: 0.65, pitchJitter: 0.05 });
      triggerTableEffect({ type: 'call', amount: 0, callout: 'CHECK!' });
      showToast(`${localPlayer.nickname} CHECK`, 'check');
    }

    if (isLiveMode) {
      socketApi.sendPlayerAction({ action, amount });
      return;
    }

    setAiSession((prev) =>
      prev ? applyAiMatchAction(prev, HUMAN_PLAYER_ID, action, amount) : prev
    );
  };

  const executeHumanAiSkill = (opts: { targetPlayerId?: string; targetCardIndex?: number } = {}) => {
    if (!aiSession) return;
    const { session, vfxEvent } = applyAiMatchSkill(aiSession, HUMAN_PLAYER_ID, opts);
    setAiSession(session);
    if (!vfxEvent) return;

    triggerVfx(vfxEvent.classId, vfxEvent.targetPlayerId, vfxEvent.callout, {
      casterName: localPlayer.nickname,
      skillName: vfxEvent.skillName,
    });
    if (vfxEvent.targetPlayerId && vfxEvent.damage) {
      spawnFloatingText(vfxEvent.targetPlayerId, `-${vfxEvent.damage} HP`, 'damage');
    } else if (vfxEvent.classId === 'pyromancer' && vfxEvent.targetPlayerId) {
      spawnFloatingText(vfxEvent.targetPlayerId, 'BURN +8', 'damage');
    } else if (vfxEvent.classId === 'rogue' && vfxEvent.targetPlayerId) {
      spawnFloatingText(vfxEvent.targetPlayerId, 'PEEKED!', 'status');
    } else if (vfxEvent.classId === 'vanguard') {
      spawnFloatingText(HUMAN_PLAYER_ID, '+8 SHD', 'status');
    } else if (vfxEvent.classId === 'trickster') {
      spawnFloatingText(HUMAN_PLAYER_ID, 'KARTU DITUKAR!', 'status');
    }
    if (vfxEvent.heal && vfxEvent.heal > 0) {
      spawnFloatingText(HUMAN_PLAYER_ID, `+${vfxEvent.heal} HP`, 'heal');
    }
    showToast(`⚡ ${localPlayer.nickname} → ${vfxEvent.skillName.toUpperCase()}!`, 'skill');
  };

  const handleToggleSkillTarget = () => {
    if (skillTargeting) {
      setSkillTargeting(false);
      return;
    }
    const def = CLASSES[localClass];

    if (localClass === 'chronomancer') {
      setSkillTargeting(true);
      soundManager.play('turn_notify', { volume: 0.55, pitchJitter: 0.04 });
      showToast('TEMPORAL LOCK: KLIK COMMUNITY CARD', 'skill');
      return;
    }
    if (localClass === 'rogue' || localClass === 'pyromancer' || localClass === 'warlock') {
      setSkillTargeting(true);
      soundManager.play('turn_notify', { volume: 0.55, pitchJitter: 0.04 });
      showToast(`${def.skillName.toUpperCase()}: KLIK KARTU LAWAN TARGET`, 'skill');
      return;
    }

    if (isLiveMode) {
      socketApi.sendUseSkill({});
      return;
    }

    executeHumanAiSkill({});
  };

  const handleSelectOpponentCard = (targetPlayerId: string) => {
    if (!needsOpponentTarget) return;
    setSkillTargeting(false);

    if (isLiveMode) {
      socketApi.sendUseSkill({ targetPlayerId });
      return;
    }

    executeHumanAiSkill({ targetPlayerId });
  };

  const handleSelectCommunityCard = (cardIndex: number) => {
    if (!needsCommunityTarget) return;
    setSkillTargeting(false);

    if (isLiveMode) {
      socketApi.sendUseSkill({ targetCardIndex: cardIndex });
      return;
    }

    executeHumanAiSkill({ targetCardIndex: cardIndex });
  };

  const handleNextRoundOrClose = () => {
    if (isLiveMode) {
      socketApi.nextRound();
      return;
    }
    clearAiAuxTimers();
    setThinkingBotId(null);
    setVictoryFinisher(null);
    setClassCinematic(null);
    setCompletedCinematicFingerprint(null);
    setAiSession((prev) => (prev ? startNextAiRound(prev) : prev));
  };

  const currentEndPhaseFingerprint =
    roomState.phase === 'showdown' && roomState.lastCombatResult
      ? `${roomState.roomCode}-${roomState.roundNumber}-showdown-${roomState.lastCombatResult.winnerIds.join(',')}-${roomState.lastCombatResult.totalDamage}`
      : roomState.phase === 'game_over'
        ? `${roomState.roomCode}-${roomState.roundNumber}-game_over`
        : null;

  const isEndCinematicPending =
    Boolean(classCinematic) ||
    (cinematicEnabled &&
      currentEndPhaseFingerprint !== null &&
      completedCinematicFingerprint !== currentEndPhaseFingerprint);

  const handleCinematicComplete = () => {
    setClassCinematic(null);
    if (currentEndPhaseFingerprint) {
      setCompletedCinematicFingerprint(currentEndPhaseFingerprint);
    }
  };

  const survivorWinner =
    roomState.phase === 'game_over'
      ? roomState.players.find((p) => p.hp > 0 && p.status !== 'eliminated') ?? roomState.players[0]
      : null;

  const activeWinnerIds =
    roomState.phase === 'showdown' && roomState.lastCombatResult
      ? roomState.lastCombatResult.winnerIds
      : roomState.phase === 'game_over' && survivorWinner
        ? [survivorWinner.id]
        : [];

  const isRevealPhase =
    Boolean(roomState.isAllInRunout) ||
    roomState.phase === 'showdown' ||
    roomState.phase === 'game_over';

  const handleExitToLobby = () => {
    clearAiAuxTimers();
    setThinkingBotId(null);
    setVictoryFinisher(null);
    setClassCinematic(null);
    setCompletedCinematicFingerprint(null);
    setSkillCutscene(null);
    if (isLiveMode) {
      socketApi.leaveRoom();
    } else {
      setVsAiMode(false);
      setAiSession(null);
      setVsAiChatMessages([]);
      setChatBubbles({});
    }
  };

  const oppCount = opponentsWithIndex.length;
  const mobileOpponentsLayout =
    oppCount >= 3
      ? 'grid grid-cols-3 gap-1 -mb-2'
      : oppCount === 2
        ? 'grid grid-cols-2 gap-2 -mb-6'
        : 'flex justify-center -mb-8';

  return (
    <div className="relative flex h-dvh w-screen flex-col justify-between overflow-hidden bg-[#120A08]">
      {/* LIVE 16-BIT DARK-FANTASY TAVERN / CASINO FLOOR WALLPAPER */}
      <LiveFloorBackdrop />

      {/* TOP BAR */}
      <TopBar
        phase={roomState.phase}
        roomCode={roomState.roomCode}
        muted={audioSettings.muted}
        bgmVolume={audioSettings.bgmVolume}
        sfxVolume={audioSettings.sfxVolume}
        cinematicEnabled={cinematicEnabled}
        onToggleMute={handleToggleMute}
        onChangeBgmVolume={handleChangeBgmVolume}
        onChangeSfxVolume={handleChangeSfxVolume}
        onToggleCinematic={handleToggleCinematic}
        onBackToLobby={handleExitToLobby}
      />

      {/* Non-blocking live reconnect banner if multiplayer connection drops mid-match */}
      {isLiveMode && socketApi.connectionStatus !== 'online' && (
        <div
          role="status"
          className="relative z-40 w-full bg-[#4A141C]/95 border-b-2 border-[#EF4444] px-3 py-1 text-center font-pixel-ui text-[10px] sm:text-xs text-[#FECACA]"
        >
          {socketApi.connectionStatus === 'connecting'
            ? 'Koneksi server terputus — mencoba menyambung kembali otomatis...'
            : 'Server multiplayer offline — periksa koneksi atau kembali ke Lobby.'}
        </div>
      )}

      {/* MAIN FULL-SCALE 16-BIT CASINO TABLE STAGE (dense seated POV, unified table on mobile & desktop) */}
      <main
        className={`relative z-20 flex-1 flex flex-col items-center justify-end px-1 sm:px-2 min-h-0 ${
          tableShakeMode === 'heavy'
            ? 'animate-table-shake-heavy'
            : tableShakeMode === 'light'
              ? 'animate-table-shake'
              : ''
        }`}
      >
        {/* Opponents Strip: responsive 2-row max-3-col grid on mobile (<640px), unchanged full flex row on desktop (sm+) */}
        <section
          aria-label="Opponents"
          className={`relative z-30 w-full max-w-[1440px] px-1.5 sm:px-4 pt-1 sm:pt-2 sm:flex sm:items-start sm:justify-between sm:gap-3.5 sm:-mb-12 md:-mb-14 ${mobileOpponentsLayout}`}
        >
          {opponentsWithIndex.map(({ player: opp, index: playerGlobalIndex }, idx) => {
            const angle =
              opponentsWithIndex.length === 1
                ? 'center'
                : idx === 0
                  ? 'left'
                  : idx === opponentsWithIndex.length - 1
                    ? 'right'
                    : 'center';
            const peekedCard = isLiveMode
              ? opp.holeCards?.[0] ?? null
              : aiSession?.peekedCardsByHuman[opp.id] ?? null;
            const revealedCards = isLiveMode
              ? opp.holeCards && opp.holeCards.length > 1
                ? opp.holeCards
                : null
              : isRevealPhase && opp.status !== 'folded' && opp.holeCards && opp.holeCards.length > 1
                ? opp.holeCards
                : null;
            return (
              <OpponentPanel
                key={opp.id}
                player={opp}
                isDealer={roomState.dealerIndex === playerGlobalIndex}
                isActiveTurn={roomState.activeTurnPlayerId === opp.id && !roomState.isAllInRunout}
                isThinking={vsAiMode && thinkingBotId === opp.id && !roomState.isAllInRunout}
                isWinner={activeWinnerIds.includes(opp.id)}
                secondsLeft={secondsLeft}
                isHit={Boolean(hitPlayerIds[opp.id])}
                floatingText={floatingTexts[opp.id] ?? null}
                chatBubble={chatBubbles[opp.id] ?? null}
                selectableForSkill={needsOpponentTarget && !roomState.isAllInRunout}
                peekedCard={peekedCard}
                revealedCards={revealedCards}
                onSelectOpponentCard={(pid) => handleSelectOpponentCard(pid)}
                angle={angle}
                compactMobile={oppCount >= 3}
              />
            );
          })}
        </section>

        {/* Dense Full-Width 3D Perspective Mahogany & Emerald Felt Table (natural height on mobile portrait) */}
        <div className="table-pov-stage relative w-[106vw] sm:w-[100vw] max-w-[1560px] flex-1 min-h-[250px] sm:min-h-[320px] -mb-4 sm:-mb-12 flex items-center justify-center overflow-hidden sm:overflow-visible">
          <div className="table-pov-surface pointer-events-none absolute inset-0 flex items-center justify-center">
            <img
              src="/assets/table/casino_table_oval.png"
              alt="16-Bit Mahogany Poker Table"
              draggable={false}
              className="h-full w-full object-cover object-top sm:object-fill pixelated drop-shadow-[0_14px_26px_rgba(0,0,0,0.8)]"
            />
          </div>

          <div className="relative z-10 flex items-center justify-center pt-5 pb-8 sm:pt-14 sm:pb-14">
            <CenterTable
              communityCards={roomState.communityCards}
              potEnergy={roomState.potEnergy}
              potAnimKey={potAnimKey}
              localBet={localPlayer.currentBet}
              betAnimKey={betAnimKey}
              lockedCardIndex={roomState.lockedCardIndex}
              selectableForSkill={needsCommunityTarget && !roomState.isAllInRunout}
              onSelectCommunityCard={handleSelectCommunityCard}
              activeVfxClass={activeVfxClass}
              vfxKey={vfxKey}
              actionToast={
                actionToast &&
                !victoryFinisher &&
                !classCinematic &&
                !allInCutscene &&
                !roundStartCutscene &&
                !skillCutscene
                  ? {
                      text: actionToast.text,
                      className: ACTION_TOAST_STYLE[actionToast.tone],
                      key: actionToast.key,
                    }
                  : null
              }
              tableEffect={tableEffect}
              isAllInRunout={Boolean(roomState.isAllInRunout)}
            />
          </div>
        </div>
      </main>

      {/* 16-BIT ROUND START, ALL-IN, & SKILL CAST CUTSCENE BANNERS */}
      <TableCutscenes
        allInCutscene={allInCutscene}
        roundStartCutscene={roundStartCutscene}
        skillCutscene={skillCutscene}
      />

      {/* FULL-STAGE CLASS-SKILL VICTORY FINISHER OVERLAY (non-blocking beam, VFX sweep, chip burst, VICTORY banner) */}
      <VictoryFinisher finisher={victoryFinisher} />

      {/* CLASS CINEMATIC FINISHER / KNOCKOUT OVERLAY (video-first with 16-bit pixel-art fallback + SKIP) */}
      <ClassCinematicOverlay
        cinematic={classCinematic}
        onComplete={handleCinematicComplete}
      />

      {/* SOLID FULL-WIDTH BOTTOM HUD BAR */}
      <PlayerHud
        player={localPlayer}
        isMyTurn={isMyTurn}
        isAllInRunout={Boolean(roomState.isAllInRunout)}
        isWinner={activeWinnerIds.includes(localPlayer.id)}
        secondsLeft={secondsLeft}
        callAmount={callAmount}
        isHit={Boolean(hitPlayerIds[localPlayer.id])}
        floatingText={floatingTexts[localPlayer.id] ?? null}
        chatBubble={chatBubbles[localPlayer.id] ?? null}
        chatMessages={chatMessages}
        handOdds={handOdds}
        skillTargetingActive={skillTargeting}
        onAction={handleAction}
        onToggleSkillTarget={handleToggleSkillTarget}
        onSendChat={handleSendChat}
        onBackToLobby={handleExitToLobby}
      />

      {/* SHOWDOWN MODAL OVERLAY */}
      <ShowdownOverlay
        result={
          roomState.phase === 'showdown' && !isEndCinematicPending
            ? roomState.lastCombatResult
            : null
        }
        players={roomState.players}
        localPlayerId={localPlayer.id}
        nextRoundReady={isLiveMode ? (roomState.nextRoundReady ?? null) : null}
        skipIntro
        onClose={handleNextRoundOrClose}
      />

      {/* GAME OVER VICTORY SHOW-OFF MODAL */}
      {roomState.phase === 'game_over' && !isEndCinematicPending && (
        <VictoryModal
          winner={survivorWinner ?? null}
          players={roomState.players}
          roundNumber={roomState.roundNumber}
          potEnergy={roomState.potEnergy}
          lastCombatResult={roomState.lastCombatResult}
          canRestart={!isLiveMode || roomState.hostId === myId}
          onRestart={() => {
            clearAiAuxTimers();
            setThinkingBotId(null);
            aiPacingMetaRef.current = {
              roundNumber: 0,
              phase: 'lobby',
              lastActorWasBot: false,
              lastWasSkill: false,
            };
            setVictoryFinisher(null);
            setClassCinematic(null);
            setCompletedCinematicFingerprint(null);
            if (isLiveMode) {
              socketApi.startGame();
            } else {
              setAiSession(
                createAiMatchSession(
                  vsAiConfig.nickname,
                  vsAiConfig.botCount,
                  vsAiConfig.preferredClass,
                  vsAiConfig.botRoster
                )
              );
              setVsAiChatMessages([]);
              setChatBubbles({});
              setSecondsLeft(TURN_TIMER_SECONDS);
            }
          }}
          onBackToLobby={handleExitToLobby}
        />
      )}
    </div>
  );
}

export default App;
