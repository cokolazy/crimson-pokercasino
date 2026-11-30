import { useEffect, useMemo, useState } from 'react';
import {
  CLASSES,
  MAX_PLAYERS,
  MIN_PLAYERS,
  type ClassId,
  type RoomState,
} from '@crimson-holdem/shared';
import { SpritePortrait } from '../shared/SpritePortrait';
import { soundManager } from '../../utils/soundManager';
import {
  generateAiBotRoster,
  MAX_AI_OPPONENTS,
  type AiOpponentPreview,
} from '../../utils/aiMatchEngine';
import { CasinoWallpaper } from './CasinoWallpaper';
import { QrCodeSvg } from './QrCodeSvg';
import type { ConnectionStatus } from '../../hooks/useGameSocket';

export interface LobbyProps {
  connected: boolean;
  connectionStatus?: ConnectionStatus;
  playerId: string | null;
  roomState: RoomState | null;
  errorMessage: string | null;
  onCreateRoom: (nickname: string) => void;
  onJoinRoom: (roomCode: string, nickname: string) => void;
  onLeaveRoom: () => void;
  onRerollClass: () => void;
  onStartGame: () => void;
  onStartVsAi: (
    nickname: string,
    botCount: number,
    preferredClass?: ClassId,
    botRoster?: AiOpponentPreview[]
  ) => void;
}

const AI_CLASS_OPTIONS: ReadonlyArray<{ id: ClassId | 'random'; label: string }> = [
  { id: 'random', label: 'ACAK' },
  { id: 'rogue', label: 'ROGUE' },
  { id: 'pyromancer', label: 'PYRO' },
  { id: 'vanguard', label: 'VANGUARD' },
  { id: 'chronomancer', label: 'CHRONO' },
  { id: 'warlock', label: 'WARLOCK' },
  { id: 'trickster', label: 'TRICKSTER' },
];

function getInitialRoomCodeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const param = new URLSearchParams(window.location.search).get('room');
  if (!param) return '';
  return param.trim().toUpperCase().slice(0, 4);
}

export function Lobby({
  connected,
  connectionStatus,
  playerId,
  roomState,
  errorMessage,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onRerollClass,
  onStartGame,
  onStartVsAi,
}: LobbyProps) {
  const initialRoomFromUrl = useMemo(() => getInitialRoomCodeFromUrl(), []);
  const [nickname, setNickname] = useState('Player');
  const [roomCodeInput, setRoomCodeInput] = useState(initialRoomFromUrl);
  const [aiBotCount, setAiBotCount] = useState<number>(3);
  const [aiClassChoice, setAiClassChoice] = useState<ClassId | 'random'>('random');
  const [aiRoster, setAiRoster] = useState<AiOpponentPreview[]>(() => generateAiBotRoster(3));
  const [copiedMode, setCopiedMode] = useState<'code' | 'link' | null>(null);

  const handleSelectAiCount = (count: number) => {
    setAiBotCount(count);
    setAiRoster(generateAiBotRoster(count, aiClassChoice === 'random' ? undefined : aiClassChoice));
    soundManager.play('chip_clink', { volume: 0.45 });
  };

  const handleSelectAiClass = (choice: ClassId | 'random') => {
    setAiClassChoice(choice);
    setAiRoster(generateAiBotRoster(aiBotCount, choice === 'random' ? undefined : choice));
    soundManager.play('card_deal', { volume: 0.4 });
  };

  const handleShuffleAiRoster = () => {
    setAiRoster(
      generateAiBotRoster(aiBotCount, aiClassChoice === 'random' ? undefined : aiClassChoice)
    );
    soundManager.playCardDealBurst(2, 0.55);
  };
  const [lanHostInput, setLanHostInput] = useState('');
  const [cardBurstKey, setCardBurstKey] = useState(0);
  const [rerollFlipKey, setRerollFlipKey] = useState(0);
  const [cardLockedIn, setCardLockedIn] = useState(false);

  const isLocalhost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  const inviteUrl = useMemo(() => {
    if (!roomState || typeof window === 'undefined') return '';
    const customHost = lanHostInput.trim();
    const base =
      customHost.length > 0
        ? `${window.location.protocol}//${customHost.includes(':') ? customHost : `${customHost}${window.location.port ? `:${window.location.port}` : ''}`}`
        : window.location.origin;
    return `${base}?room=${roomState.roomCode}`;
  }, [roomState, lanHostInput]);

  useEffect(() => {
    setCardLockedIn(false);
  }, [roomState?.roomCode]);

  const triggerCardBurst = () => {
    soundManager.ensureBgmStarted();
    soundManager.playCardDealBurst(4, 0.78);
    setCardBurstKey((k) => k + 1);
  };

  const handleCreateClick = () => {
    triggerCardBurst();
    onCreateRoom(nickname);
  };

  const handleJoinClick = () => {
    triggerCardBurst();
    onJoinRoom(roomCodeInput, nickname);
  };

  const handleRerollClick = () => {
    setCardLockedIn(false);
    triggerCardBurst();
    setRerollFlipKey((k) => k + 1);
    onRerollClass();
  };

  const handleChooseThisCard = () => {
    soundManager.ensureBgmStarted();
    soundManager.playChipBurst(2, 0.78);
    soundManager.play('turn_notify', { volume: 0.7 });
    setCardLockedIn(true);
  };

  const handleCopy = async (text: string, mode: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Ignore clipboard failure
    }
    setCopiedMode(mode);
    window.setTimeout(() => setCopiedMode((cur) => (cur === mode ? null : cur)), 1500);
  };

  const handleMobileInputBlur = () => {
    if (typeof window === 'undefined') return;
    window.setTimeout(() => {
      window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
      document.documentElement.scrollLeft = 0;
      document.body.scrollLeft = 0;
    }, 120);
  };

  const effectiveStatus: ConnectionStatus = connectionStatus ?? (connected ? 'online' : 'offline');
  const localPlayer = roomState?.players.find((p) => p.id === playerId) ?? null;
  const localClassDef = localPlayer ? CLASSES[localPlayer.classId ?? 'pyromancer'] : null;
  const isHost = Boolean(roomState && playerId && roomState.hostId === playerId);
  const canStart = Boolean(roomState && isHost && roomState.players.length >= MIN_PLAYERS);

  return (
    <div
      className="lobby-scroll-container relative flex min-h-dvh w-full flex-col items-center px-3 sm:p-6 overflow-y-auto overflow-x-hidden bg-[#120A14]"
      style={{
        WebkitOverflowScrolling: 'touch',
        paddingTop: 'calc(1.25rem + env(safe-area-inset-top, 0px))',
        paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom, 0px))',
      }}
    >
      {/* Animated 16-Bit Dark-Fantasy Casino Pixel-Art Wallpaper + Scrim */}
      <CasinoWallpaper />

      {/* GIANT 16-Bit Card Shuffle & Light Flash Burst on Create, Join, or Reroll */}
      {cardBurstKey > 0 && (
        <div
          key={`lobby-burst-${cardBurstKey}`}
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center"
        >
          <div className="absolute w-72 h-72 sm:w-96 sm:h-96 rounded-full bg-[radial-gradient(circle,rgba(255,228,94,0.75)_0%,rgba(56,189,248,0.35)_45%,transparent_72%)] animate-shuffle-flash" />
          <div className="relative flex items-center justify-center -space-x-6 sm:-space-x-8">
            {[-20, 0, 20].map((rot, idx) => (
              <img
                key={idx}
                src="/assets/ui/card_back.png"
                alt="Card Shuffle"
                draggable={false}
                style={{ animationDelay: `${idx * 80}ms`, rotate: `${rot}deg` }}
                className="w-28 h-40 sm:w-36 sm:h-52 pixelated drop-shadow-[0_10px_0_rgba(0,0,0,0.82)] animate-lobby-card-burst"
              />
            ))}
          </div>
        </div>
      )}

      <div className="relative z-10 w-full max-w-3xl flex flex-col gap-2.5 sm:gap-4 my-auto">
        {/* Title Banner (compact on mobile <640px so Mode VS AI & Waiting Room controls fit above Safari nav bar) */}
        <div className="pixel-panel-active px-2.5 py-1.5 sm:px-6 sm:py-5 text-center bg-[#181B29]/95">
          <div className="flex items-center justify-center gap-1.5 sm:gap-2 mb-0.5 sm:mb-2">
            <img
              src="/assets/ui/dealer_coin.png"
              alt="Dealer Coin"
              className="w-4 h-4 sm:w-8 sm:h-8 pixelated"
            />
            <h1 className="font-pixel-title text-[11px] sm:text-2xl text-[#FFE45E] tracking-widest drop-shadow-[0_3px_0_#000]">
              CRIMSON HOLD&apos;EM
            </h1>
            <img
              src="/assets/ui/pot_chips.png"
              alt="Chips"
              className="w-6 h-3.5 sm:w-12 sm:h-7 object-contain pixelated"
            />
          </div>
          <p className="hidden sm:block font-pixel-ui text-xs text-[#CBD5E1]">
            16-BIT PIXEL RPG TEXAS HOLD&apos;EM — MULTIPLAYER ARENA
          </p>

          <div className="mt-1 sm:mt-3 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 border-2 border-[#0B0D14] text-[8px] sm:text-[10px] font-pixel-title ${
                effectiveStatus === 'online'
                  ? 'bg-[#123D28] text-[#4ADE80]'
                  : effectiveStatus === 'connecting'
                    ? 'bg-[#3B2A0C] text-[#FDE68A]'
                    : 'bg-[#4A141C] text-[#FCA5A5]'
              }`}
            >
              <span
                className={`inline-block w-1.5 h-1.5 sm:w-2 sm:h-2 ${
                  effectiveStatus === 'online'
                    ? 'bg-[#4ADE80]'
                    : effectiveStatus === 'connecting'
                      ? 'bg-[#FACC15] animate-pulse'
                      : 'bg-[#EF4444] animate-pulse'
                }`}
              />
              {effectiveStatus === 'online'
                ? 'SERVER ONLINE'
                : effectiveStatus === 'connecting'
                  ? 'CONNECTING...'
                  : 'SERVER OFFLINE'}
            </span>
            {effectiveStatus === 'connecting' && (
              <span className="font-pixel-ui text-[9px] sm:text-[11px] text-[#FDE68A]">
                Menghubungkan ke server multiplayer...
              </span>
            )}
            {effectiveStatus === 'offline' && (
              <span className="font-pixel-ui text-[9px] sm:text-[11px] text-[#FDE68A]">
                Mode VS AI siap dimainkan langsung
              </span>
            )}
          </div>
        </div>

        {/* Error Banner */}
        {errorMessage && (
          <div className="pixel-panel border-[#EF4444] bg-[#3B1018]/95 px-3 py-1.5 sm:py-2 text-center font-pixel-ui text-[11px] sm:text-xs text-[#FECACA]">
            {errorMessage}
          </div>
        )}

        {/* SCREEN A: Create / Join Room + VS AI */}
        {!roomState ? (
          <div className="pixel-panel bg-[#181C2A]/95 p-2 sm:p-6 flex flex-col gap-2 sm:gap-5">
            {/* Auto-detected ?room=XXXX notice */}
            {initialRoomFromUrl && (
              <div className="bg-[#0B2D3D] border-2 border-[#38BDF8] px-2.5 py-1.5 sm:px-3 sm:py-2 text-center font-pixel-ui text-[10px] sm:text-xs text-[#BAE6FD]">
                Link undangan terdeteksi! Kode room{' '}
                <span className="font-pixel-title text-[#FFE45E]">#{initialRoomFromUrl}</span> siap
                digabung — isi nama lalu klik <span className="font-bold">JOIN ROOM</span>.
              </div>
            )}

            {/* Nickname (inline compact row on mobile, stacked on desktop) */}
            <div className="flex flex-row sm:flex-col items-center sm:items-stretch gap-2 sm:gap-1.5">
              <label
                htmlFor="nickname-input"
                className="font-pixel-title text-[9px] sm:text-xs text-[#FFE45E] whitespace-nowrap shrink-0"
              >
                NAMA<span className="hidden sm:inline"> PEMAIN</span>
              </label>
              <input
                id="nickname-input"
                type="text"
                maxLength={16}
                autoComplete="off"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                onBlur={handleMobileInputBlur}
                placeholder="Masukkan nickname..."
                className="w-full min-w-0 bg-[#0E111A] border-2 sm:border-[3px] border-[#3B445E] px-2.5 py-1.5 sm:px-3 sm:py-2.5 font-pixel-ui text-base sm:text-sm leading-tight text-[#F8F9FA] focus:border-[#FFE45E] focus:outline-none"
              />
            </div>

            {/* Multiplayer Create + Join (side-by-side 2-col compact on mobile too; prioritized below VS AI on mobile unless ?room= invite) */}
            <div
              className={`flex flex-col gap-1.5 sm:gap-2.5 ${
                initialRoomFromUrl ? 'order-1' : 'order-2 sm:order-1'
              }`}
            >
              {!connected && (
                <div
                  className={`flex items-center justify-between gap-2 px-2.5 py-1 sm:px-3 sm:py-1.5 border ${
                    effectiveStatus === 'connecting'
                      ? 'bg-[#2C200B]/90 border-[#A16207]'
                      : 'bg-[#2B1117]/90 border-[#7F1D1D]'
                  }`}
                >
                  <span
                    className={`font-pixel-ui text-[9px] sm:text-[11px] leading-tight ${
                      effectiveStatus === 'connecting' ? 'text-[#FDE68A]' : 'text-[#FCA5A5]'
                    }`}
                  >
                    {effectiveStatus === 'connecting'
                      ? 'Sedang menyambungkan ke server multiplayer... Tunggu sebentar atau mainkan Mode VS AI.'
                      : 'Server multiplayer belum terhubung — tombol Create & Join dinonaktifkan sementara.'}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 sm:gap-4">
                {/* Create Room Card */}
                <div className="bg-[#121622]/95 border-2 border-[#2D354D] p-2 sm:p-4 flex flex-col justify-between gap-2 sm:gap-3">
                  <div>
                    <h2 className="font-pixel-title text-[9px] sm:text-xs text-[#4ADE80] mb-0.5 sm:mb-1">
                      BUAT ROOM<span className="hidden sm:inline"> BARU</span>
                    </h2>
                    <p className="hidden sm:block font-pixel-ui text-[11px] text-[#94A3B8]">
                      Buat meja baru dengan kode unik 4 huruf &amp; QR Code untuk 2–6 pemain.
                    </p>
                    <p className="sm:hidden font-pixel-ui text-[9px] text-[#94A3B8] leading-tight">
                      {connected ? 'Meja 2–6 pemain + QR' : 'Butuh server online'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!connected || nickname.trim().length === 0}
                    title={!connected ? 'Server multiplayer belum terhubung' : 'Buat Room Baru'}
                    onClick={handleCreateClick}
                    className="pixel-btn w-full bg-[#2F7A46] py-2 sm:py-3 font-pixel-title text-[9px] sm:text-xs text-white tracking-wider"
                  >
                    CREATE ROOM
                  </button>
                </div>

                {/* Join Room Card */}
                <div
                  className={`bg-[#121622]/95 border-2 p-2 sm:p-4 flex flex-col justify-between gap-2 sm:gap-3 ${
                    initialRoomFromUrl ? 'border-[#38BDF8]' : 'border-[#2D354D]'
                  }`}
                >
                  <div className="flex flex-col gap-1 sm:gap-2">
                    <h2 className="font-pixel-title text-[9px] sm:text-xs text-[#38BDF8]">
                      GABUNG ROOM
                    </h2>
                    <input
                      type="text"
                      maxLength={4}
                      autoComplete="off"
                      value={roomCodeInput}
                      onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                      onBlur={handleMobileInputBlur}
                      placeholder="KODE ROOM"
                      className="w-full min-w-0 bg-[#0A0D14] border-2 border-[#3B445E] px-2 py-1 sm:px-3 sm:py-2 font-pixel-ui sm:font-pixel-title text-base sm:text-xs font-bold leading-tight text-[#FFE45E] uppercase tracking-wider sm:tracking-widest focus:border-[#38BDF8] focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={
                      !connected ||
                      nickname.trim().length === 0 ||
                      roomCodeInput.trim().length < 4
                    }
                    title={!connected ? 'Server multiplayer belum terhubung' : 'Gabung Room'}
                    onClick={handleJoinClick}
                    className="pixel-btn w-full bg-[#1B86A8] py-2 sm:py-3 font-pixel-title text-[9px] sm:text-xs text-[#E0F7FF] tracking-wider"
                  >
                    JOIN ROOM
                  </button>
                </div>
              </div>
            </div>

            {/* Single-Player VS AI / Komputer Mode (prioritized at top on mobile <640px so it is never clipped) */}
            <div
              className={`sm:border-t-2 sm:border-[#2A3147] sm:pt-4 flex flex-col gap-2 sm:gap-3 ${
                initialRoomFromUrl ? 'order-2' : 'order-1 sm:order-2'
              }`}
            >
              <div className="bg-[#121622]/95 border-2 border-[#C48A2B] p-2.5 sm:p-4 flex flex-col gap-2 sm:gap-3 shadow-[inset_0_0_0_1px_#6B4A14]">
                <div className="flex flex-row items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                      <h2 className="font-pixel-title text-[10px] sm:text-xs text-[#FFE45E] tracking-wider">
                        MODE VS AI (KOMPUTER)
                      </h2>
                      <span className="bg-[#2D1A4A] border border-[#C084FC] px-1.5 py-0.5 font-pixel-title text-[7px] sm:text-[8px] text-[#E9D5FF]">
                        SOLO
                      </span>
                    </div>
                    <p className="hidden sm:block mt-1 font-pixel-ui text-[11px] text-[#CBD5E1]">
                      Pilih 1–{MAX_AI_OPPONENTS} lawan AI (maks. {MAX_PLAYERS} pemain di meja) dengan HP 200 &amp; Shield 50 setara.
                    </p>
                    <p className="sm:hidden mt-0.5 font-pixel-ui text-[9px] text-[#CBD5E1] leading-tight">
                      1–{MAX_AI_OPPONENTS} AI · HP 200 &amp; SHD 50 · Main offline kapan saja
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={nickname.trim().length === 0}
                    onClick={() => {
                      triggerCardBurst();
                      onStartVsAi(
                        nickname,
                        aiBotCount,
                        aiClassChoice === 'random' ? undefined : aiClassChoice,
                        aiRoster
                      );
                    }}
                    className="pixel-btn shrink-0 bg-[#C48A2B] px-3 py-2 sm:px-5 sm:py-2.5 font-pixel-title text-[10px] sm:text-xs text-[#FFFBEB] tracking-wider"
                  >
                    <span className="pixel-text-outline">MAIN VS AI</span>
                  </button>
                </div>

                {/* Compact Bot Count & Starting Class Picker */}
                <div className="flex flex-col gap-1.5 sm:gap-2.5 pt-1.5 sm:pt-2 border-t border-[#262E45]">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
                    <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
                      <span className="font-pixel-title text-[7px] sm:text-[9px] text-[#94A3B8] mr-0.5">
                        LAWAN AI:
                      </span>
                      {[1, 2, 3, 4, 5].map((count) => (
                        <button
                          key={count}
                          type="button"
                          onClick={() => handleSelectAiCount(count)}
                          className={`pixel-chip-btn px-1.5 py-0.5 sm:px-2 sm:py-1 font-pixel-title text-[8px] sm:text-[9px] ${
                            aiBotCount === count
                              ? 'bg-[#FFE45E] text-[#140C04]'
                              : 'bg-[#222B42] text-[#E2E8F0]'
                          }`}
                        >
                          {count === 1 ? '1v1' : `${count} AI`}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={handleShuffleAiRoster}
                      className="pixel-chip-btn bg-[#29344E] px-1.5 py-0.5 sm:px-2 sm:py-1 font-pixel-title text-[7px] sm:text-[8px] text-[#7DD3FC]"
                    >
                      🎲 ACAK
                    </button>
                  </div>

                  {/* Live Preview of AI Opponents (ultra-compact 3-col on mobile, rich cards on desktop) */}
                  <div className="grid grid-cols-3 sm:grid-cols-2 md:grid-cols-3 gap-1 sm:gap-1.5">
                    {aiRoster.map((bot) => {
                      const def = CLASSES[bot.classId];
                      return (
                        <div
                          key={bot.name}
                          className="flex items-center gap-1.5 sm:gap-2 bg-[#0D111C] border border-[#2D3650] px-1.5 py-1 sm:px-2 sm:py-1.5"
                        >
                          <img
                            src={`/assets/portraits/${bot.classId}.png`}
                            alt={def.name}
                            draggable={false}
                            className="w-6 h-6 sm:w-8 sm:h-8 border border-[#090B12] object-cover pixelated shrink-0"
                          />
                          <div className="min-w-0 flex-1 leading-tight">
                            <div className="font-pixel-ui text-[9px] sm:text-[10px] font-bold text-[#F8FAFC] truncate">
                              {bot.name}
                            </div>
                            <div className="font-pixel-title text-[6px] sm:text-[7px] text-[#FFE45E] truncate">
                              {def.name.toUpperCase()}
                            </div>
                            <div className="hidden sm:block font-pixel-ui text-[8px] text-[#94A3B8]">
                              HP {def.baseHp} · SHD {def.baseArmor}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    <span className="font-pixel-title text-[7px] sm:text-[9px] text-[#94A3B8] mr-0.5">
                      KELAS:
                    </span>
                    {AI_CLASS_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleSelectAiClass(opt.id)}
                        className={`pixel-chip-btn px-1.5 py-0.5 font-pixel-title text-[7px] sm:text-[8px] ${
                          aiClassChoice === opt.id
                            ? 'bg-[#38BDF8] text-[#082032]'
                            : 'bg-[#1D2438] text-[#CBD5E1]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* SCREEN B: Inside Room Waiting Lobby + QR Code Invite (compact & scrollable on mobile) */
          <div className="pixel-panel bg-[#181C2A]/95 p-2.5 sm:p-6 flex flex-col gap-2.5 sm:gap-4">
            {/* Room Code + QR Invite Header */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-4 border-b-2 border-[#2E364F] pb-2.5 sm:pb-4">
              {/* QR Code Box */}
              <div className="flex items-center gap-2.5 sm:gap-3.5">
                <QrCodeSvg value={inviteUrl} sizeClass="w-20 h-20 sm:w-32 sm:h-32 shrink-0" />
                <div className="min-w-0 flex-1 flex flex-col gap-1 sm:gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-pixel-ui text-[9px] sm:text-[10px] text-[#94A3B8]">
                      SCAN QR / KODE:
                    </span>
                    <button
                      type="button"
                      onClick={onLeaveRoom}
                      className="sm:hidden pixel-btn bg-[#8B1E29] px-2 py-1 font-pixel-title text-[8px] text-white shrink-0"
                    >
                      LEAVE
                    </button>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="font-pixel-title text-base sm:text-2xl text-[#FFE45E] tracking-widest drop-shadow-[0_2px_0_#000]">
                      #{roomState.roomCode}
                    </div>
                    <span className="sm:hidden font-pixel-ui text-[10px] text-[#CBD5E1]">
                      {roomState.players.length}/{MAX_PLAYERS} PEMAIN
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCopy(roomState.roomCode, 'code')}
                      className="pixel-chip-btn bg-[#26324A] px-2 py-1 sm:px-2.5 font-pixel-title text-[8px] sm:text-[9px] text-[#F8F9FA]"
                    >
                      {copiedMode === 'code' ? 'COPIED!' : 'COPY CODE'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopy(inviteUrl, 'link')}
                      className="pixel-chip-btn bg-[#1B86A8] px-2 py-1 sm:px-2.5 font-pixel-title text-[8px] sm:text-[9px] text-[#E0F7FF]"
                    >
                      {copiedMode === 'link' ? 'LINK COPIED!' : 'COPY LINK'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Right: Desktop Player Count + Leave + LAN IP Helper */}
              <div className="w-full sm:w-auto flex flex-col items-stretch sm:items-end gap-1.5 sm:gap-2">
                <div className="hidden sm:flex items-center justify-end gap-2">
                  <span className="font-pixel-ui text-xs text-[#CBD5E1]">
                    PEMAIN: {roomState.players.length}/{MAX_PLAYERS}
                  </span>
                  <button
                    type="button"
                    onClick={onLeaveRoom}
                    className="pixel-btn bg-[#8B1E29] px-3 py-1.5 font-pixel-title text-[10px] text-white"
                  >
                    LEAVE
                  </button>
                </div>

                {isLocalhost && (
                  <div className="bg-[#101420] border border-[#323B54] p-1.5 sm:p-2 flex flex-col gap-1 sm:max-w-[260px]">
                    <span className="font-pixel-ui text-[9px] text-[#94A3B8] leading-tight">
                      Mabar via HP (Wi-Fi sama)? Isi IP lokal PC agar QR tidak memakai localhost:
                    </span>
                    <input
                      type="text"
                      autoComplete="off"
                      value={lanHostInput}
                      onChange={(e) => setLanHostInput(e.target.value)}
                      onBlur={handleMobileInputBlur}
                      placeholder="mis. 192.168.1.10"
                      className="w-full min-w-0 bg-[#090C12] border border-[#3B445E] px-2 py-1 font-pixel-ui text-base sm:text-[10px] leading-tight text-[#FFE45E] focus:border-[#38BDF8] focus:outline-none"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Interactive Your Class Card Showcase + REROLL CARD / CHOOSE THIS CARD */}
            {localPlayer && localClassDef && (
              <div
                key={`my-card-${rerollFlipKey}`}
                className={`p-2.5 sm:p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-4 border-[3px] bg-[#111522] ${
                  cardLockedIn
                    ? 'border-[#4ADE80] animate-card-lock-in'
                    : 'border-[#F2B84B] animate-card-flip'
                }`}
              >
                <div className="flex items-center gap-2.5 sm:contents">
                  <SpritePortrait
                    classId={localClassDef.id}
                    sizeClass="w-14 h-14 sm:w-24 sm:h-24 shrink-0"
                  />

                  <div className="min-w-0 flex-1 text-left flex flex-col gap-1 sm:gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                      <span className="font-pixel-ui text-xs sm:text-sm font-bold text-[#F8F9FA] truncate">
                        {localPlayer.nickname}
                      </span>
                      <span className="font-pixel-title text-[10px] sm:text-sm text-[#FFE45E]">
                        {localClassDef.name.toUpperCase()}
                      </span>
                      {cardLockedIn && (
                        <span className="bg-[#123D28] border border-[#4ADE80] px-1.5 sm:px-2 py-0.5 font-pixel-title text-[8px] sm:text-[9px] text-[#4ADE80]">
                          LOCKED ✓
                        </span>
                      )}
                    </div>

                    <p className="font-pixel-ui text-[10px] sm:text-[11px] text-[#CBD5E1] leading-snug">
                      <span className="text-[#38BDF8] font-bold">{localClassDef.skillName}:</span>{' '}
                      {localClassDef.description}
                    </p>

                    <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 text-[10px] sm:text-xs font-pixel-ui text-[#F8F9FA]">
                      <span className="flex items-center gap-1">
                        <img src="/assets/ui/icon_hp.png" alt="HP" className="w-3.5 h-3.5 sm:w-4 sm:h-4 pixelated" />
                        HP {localClassDef.baseHp}
                      </span>
                      <span className="flex items-center gap-1">
                        <img src="/assets/ui/icon_armor.png" alt="Shield" className="w-3.5 h-3.5 sm:w-4 sm:h-4 pixelated" />
                        SHD {localClassDef.baseArmor}
                      </span>
                      <span className="flex items-center gap-1">
                        <img src="/assets/ui/icon_mp.png" alt="MP" className="w-3.5 h-3.5 sm:w-4 sm:h-4 pixelated" />
                        MP {localClassDef.baseMana}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Interactive Reroll & Choose Card Buttons */}
                <div className="grid grid-cols-2 sm:flex sm:flex-col gap-2 w-full sm:w-auto shrink-0">
                  <button
                    type="button"
                    disabled={localPlayer.hasRerolledClass || cardLockedIn}
                    onClick={handleRerollClick}
                    className="pixel-btn bg-[#1B86A8] px-2.5 sm:px-4 py-2 sm:py-2.5 font-pixel-title text-[8px] sm:text-[10px] text-[#E0F7FF] tracking-wide"
                  >
                    {localPlayer.hasRerolledClass ? 'REROLL USED' : 'REROLL (1×)'}
                  </button>
                  <button
                    type="button"
                    disabled={cardLockedIn}
                    onClick={handleChooseThisCard}
                    className={`pixel-btn px-2.5 sm:px-4 py-2 sm:py-2.5 font-pixel-title text-[8px] sm:text-[10px] tracking-wide ${
                      cardLockedIn
                        ? 'bg-[#155E34] text-[#86EFAC]'
                        : 'bg-[#2F7A46] text-white'
                    }`}
                  >
                    {cardLockedIn ? 'LOCKED IN ✓' : 'CHOOSE CARD'}
                  </button>
                </div>
              </div>
            )}

            {/* Players Grid (2-col compact on mobile, spacious on desktop) */}
            <div className="grid grid-cols-2 gap-1.5 sm:gap-3">
              {roomState.players.map((player) => {
                const clsId: ClassId = player.classId ?? 'pyromancer';
                const def = CLASSES[clsId];
                const isMe = player.id === playerId;
                const isRoomHost = player.id === roomState.hostId;
                return (
                  <div
                    key={player.id}
                    className={`p-2 sm:p-3 flex items-center gap-2 sm:gap-3 ${
                      isMe ? 'pixel-panel-active' : 'bg-[#121622] border-2 border-[#313A54] animate-card-deal'
                    }`}
                  >
                    <SpritePortrait classId={clsId} sizeClass="w-9 h-9 sm:w-12 sm:h-12 shrink-0" />
                    <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-pixel-ui text-[10px] sm:text-xs font-bold text-[#F8F9FA] truncate">
                          {player.nickname} {isMe ? '(YOU)' : ''}
                        </span>
                        {isRoomHost && (
                          <span className="bg-[#C48A2B] border border-[#0B0D14] px-1 sm:px-1.5 py-0.5 font-pixel-title text-[7px] sm:text-[8px] text-[#1A0E06] shrink-0">
                            HOST
                          </span>
                        )}
                      </div>
                      <span className="font-pixel-title text-[8px] sm:text-[10px] text-[#FFE45E] truncate">
                        {def.name.toUpperCase()}
                      </span>
                      <div className="flex items-center gap-1.5 sm:gap-2.5 text-[9px] sm:text-[10px] font-pixel-ui text-[#CBD5E1] mt-0.5">
                        <span className="flex items-center gap-0.5">
                          <img src="/assets/ui/icon_hp.png" alt="HP" className="w-3 h-3 sm:w-3.5 sm:h-3.5 pixelated" />
                          {def.baseHp}
                        </span>
                        <span className="flex items-center gap-0.5">
                          <img src="/assets/ui/icon_armor.png" alt="Shield" className="w-3 h-3 sm:w-3.5 sm:h-3.5 pixelated" />
                          {def.baseArmor}
                        </span>
                        <span className="flex items-center gap-0.5">
                          <img src="/assets/ui/icon_mp.png" alt="MP" className="w-3 h-3 sm:w-3.5 sm:h-3.5 pixelated" />
                          {def.baseMana}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Host Start Match Bar */}
            <div className="flex flex-col sm:flex-row items-center justify-end gap-2 sm:gap-3 pt-2 border-t-2 border-[#2E364F]">
              {isHost ? (
                <button
                  type="button"
                  disabled={!canStart}
                  onClick={onStartGame}
                  className="pixel-btn w-full sm:w-auto bg-[#C48A2B] px-5 py-2.5 sm:px-6 sm:py-3 font-pixel-title text-[10px] sm:text-xs text-[#FFFBEB] tracking-wider"
                >
                  {canStart
                    ? 'START MATCH'
                    : `MENUNGGU PEMAIN (${roomState.players.length}/${MIN_PLAYERS})`}
                </button>
              ) : (
                <span className="font-pixel-title text-[9px] sm:text-[10px] text-[#FFE45E] animate-pulse">
                  MENUNGGU HOST MEMULAI MATCH...
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
