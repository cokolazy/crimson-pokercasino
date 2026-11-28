import type { ClassId, EmoteId } from '@crimson-holdem/shared';

export type ActionSfxType = 'fold' | 'check' | 'call' | 'raise' | 'skill';

export type SfxKey =
  | 'card_deal'
  | 'chip_clink'
  | 'player_hit'
  | 'turn_notify'
  | 'victory'
  | 'action_fold'
  | 'action_check'
  | 'action_call'
  | 'action_raise'
  | 'action_skill'
  | 'emote_taunt'
  | 'emote_angry'
  | 'emote_smile'
  | 'emote_laugh'
  | 'skill_pyromancer'
  | 'skill_rogue'
  | 'skill_vanguard'
  | 'skill_chronomancer'
  | 'skill_warlock'
  | 'skill_trickster';

export interface PlaySfxOptions {
  volume?: number;
  pitchJitter?: number;
  delayMs?: number;
}

const BGM_FILE = '/assets/sfx/bgm_casino_rpg.mp3';
const AUDIO_STORAGE_KEY = 'crimson_holdem_audio_v1';
const DEFAULT_BGM_VOLUME = 0.62;
const DEFAULT_SFX_VOLUME = 0.85;

export interface AudioSettings {
  bgmVolume: number;
  sfxVolume: number;
  muted: boolean;
}

function clampUnit(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

function loadStoredAudioSettings(): AudioSettings {
  const defaults: AudioSettings = {
    bgmVolume: DEFAULT_BGM_VOLUME,
    sfxVolume: DEFAULT_SFX_VOLUME,
    muted: false,
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(AUDIO_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AudioSettings>;
    return {
      bgmVolume: clampUnit(Number(parsed.bgmVolume), DEFAULT_BGM_VOLUME),
      sfxVolume: clampUnit(Number(parsed.sfxVolume), DEFAULT_SFX_VOLUME),
      muted: Boolean(parsed.muted),
    };
  } catch {
    return defaults;
  }
}

function saveStoredAudioSettings(settings: AudioSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota / private mode restrictions
  }
}

function decodeAudioDataCompat(ctx: AudioContext, raw: ArrayBuffer): Promise<AudioBuffer> {
  const copy = raw.slice(0);
  return new Promise((resolve, reject) => {
    try {
      const maybePromise = ctx.decodeAudioData(
        copy,
        (decoded) => resolve(decoded),
        (err) => reject(err ?? new Error('decodeAudioData failed'))
      );
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(resolve, reject);
      }
    } catch (err) {
      reject(err);
    }
  });
}

const SFX_FILES: Record<SfxKey, string> = {
  card_deal: '/assets/sfx/card_deal.wav',
  chip_clink: '/assets/sfx/chip_clink.wav',
  player_hit: '/assets/sfx/player_hit.wav',
  turn_notify: '/assets/sfx/turn_notify.wav',
  victory: '/assets/sfx/victory_fanfare.wav',
  action_fold: '/assets/sfx/card_deal.wav',
  action_check: '/assets/sfx/card_deal.wav',
  action_call: '/assets/sfx/chip_clink.wav',
  action_raise: '/assets/sfx/chip_clink.wav',
  action_skill: '/assets/sfx/turn_notify.wav',
  emote_taunt: '/assets/sfx/emote_taunt.wav',
  emote_angry: '/assets/sfx/emote_angry.wav',
  emote_smile: '/assets/sfx/emote_smile.wav',
  emote_laugh: '/assets/sfx/emote_laugh.wav',
  skill_pyromancer: '/assets/sfx/skill_fireball.wav',
  skill_rogue: '/assets/sfx/skill_rogue.wav',
  skill_vanguard: '/assets/sfx/skill_vanguard.wav',
  skill_chronomancer: '/assets/sfx/skill_chronomancer.wav',
  skill_warlock: '/assets/sfx/skill_warlock.wav',
  skill_trickster: '/assets/sfx/skill_trickster.wav',
};

const ACTION_SFX_KEY_MAP: Record<ActionSfxType, SfxKey> = {
  fold: 'action_fold',
  check: 'action_check',
  call: 'action_call',
  raise: 'action_raise',
  skill: 'action_skill',
};

const ACTION_SFX_TYPES: readonly ActionSfxType[] = ['fold', 'check', 'call', 'raise', 'skill'];

const SYNTH_ACTION_KEY_SET: ReadonlySet<SfxKey> = new Set([
  'action_fold',
  'action_check',
  'action_call',
  'action_raise',
  'action_skill',
]);

const FILE_SFX_KEYS = (Object.keys(SFX_FILES) as SfxKey[]).filter(
  (key) => !SYNTH_ACTION_KEY_SET.has(key)
);

function deterministicNoise(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

/**
 * Sintesis AudioBuffer ter-preload untuk 5 aksi utama agar zero-latency
 * dan tiap aksi memiliki karakter suara yang langsung bisa dibedakan.
 */
function synthesizeActionBuffer(ctx: AudioContext, action: ActionSfxType): AudioBuffer {
  const sr = ctx.sampleRate;

  if (action === 'fold') {
    // Suara pelan & meredup: penurunan pitch lembut + gesekan kartu ditutup
    const duration = 0.26;
    const len = Math.floor(sr * duration);
    const buf = ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let phase = 0;
    let lpNoise = 0;

    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const prog = t / duration;
      const freq = 320 * Math.pow(112 / 320, Math.min(1, prog * 1.15));
      phase += (2 * Math.PI * freq) / sr;

      const attack = Math.min(1, t / 0.01);
      const decay = Math.pow(Math.max(0, 1 - prog), 2.15);
      // Warm soft triangle + sine mix
      const tri = (2 / Math.PI) * Math.asin(Math.sin(phase));
      const tone = (Math.sin(phase) * 0.65 + tri * 0.35) * attack * decay * 0.42;

      // Soft low-passed card slide noise during first 120ms
      const rawNoise = deterministicNoise(i + 101);
      lpNoise = lpNoise * 0.86 + rawNoise * 0.14;
      const whooshEnv = t < 0.12 ? Math.sin((t / 0.12) * Math.PI) * 0.18 : 0;

      data[i] = Math.max(-0.95, Math.min(0.95, tone + lpNoise * whooshEnv));
    }
    return buf;
  }

  if (action === 'check') {
    // Ketukan ganda singkat bernada kayu/meja (tap-tap)
    const duration = 0.25;
    const len = Math.floor(sr * duration);
    const buf = ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    const taps = [
      { start: 0.0, f1: 235, f2: 520, f3: 1120, gain: 0.72 },
      { start: 0.095, f1: 265, f2: 575, f3: 1240, gain: 0.8 },
    ];

    for (let i = 0; i < len; i++) {
      const t = i / sr;
      let sample = 0;
      for (const tap of taps) {
        const dt = t - tap.start;
        if (dt < 0 || dt > 0.1) continue;
        const atk = Math.min(1, dt / 0.0022);
        const bodyEnv = Math.exp(-dt * 44);
        const clickEnv = Math.exp(-dt * 190);
        const knock =
          Math.sin(2 * Math.PI * tap.f1 * dt) * 0.62 * bodyEnv +
          Math.sin(2 * Math.PI * tap.f2 * dt) * 0.28 * Math.exp(-dt * 62) +
          Math.sin(2 * Math.PI * tap.f3 * dt) * 0.22 * clickEnv +
          deterministicNoise(i + 307) * 0.12 * clickEnv;
        sample += knock * atk * tap.gain;
      }
      data[i] = Math.max(-0.95, Math.min(0.95, sample));
    }
    return buf;
  }

  if (action === 'call') {
    // Suara tunggal chip kasino keramik yang bersih & renyah
    const duration = 0.2;
    const len = Math.floor(sr * duration);
    const buf = ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);

    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const atk = Math.min(1, t / 0.0015);
      const click = Math.sin(2 * Math.PI * 920 * t) * Math.exp(-t * 170) * 0.32;
      const clink =
        Math.sin(2 * Math.PI * 2240 * t) * Math.exp(-t * 28) * 0.44 +
        Math.sin(2 * Math.PI * 3520 * t) * Math.exp(-t * 36) * 0.3 +
        Math.sin(2 * Math.PI * 5040 * t) * Math.exp(-t * 48) * 0.18 +
        Math.sin(2 * Math.PI * 6580 * t) * Math.exp(-t * 65) * 0.1;
      const spark = deterministicNoise(i + 509) * Math.exp(-t * 260) * 0.14;
      data[i] = Math.max(-0.95, Math.min(0.95, (click + clink + spark) * atk * 0.9));
    }
    return buf;
  }

  if (action === 'raise') {
    // Deretan chip naik bertahap (4 chip dengan pitch menanjak singkat + aksen konfirmasi)
    const duration = 0.36;
    const len = Math.floor(sr * duration);
    const buf = ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    const chips = [
      { start: 0.0, pitch: 1.0, gain: 0.62 },
      { start: 0.055, pitch: 1.15, gain: 0.68 },
      { start: 0.11, pitch: 1.32, gain: 0.76 },
      { start: 0.165, pitch: 1.52, gain: 0.88 },
    ];

    for (let i = 0; i < len; i++) {
      const t = i / sr;
      let sample = 0;
      for (let c = 0; c < chips.length; c++) {
        const chip = chips[c]!;
        const dt = t - chip.start;
        if (dt < 0 || dt > 0.18) continue;
        const atk = Math.min(1, dt / 0.0015);
        const fBase = 2050 * chip.pitch;
        const clink =
          Math.sin(2 * Math.PI * fBase * dt) * Math.exp(-dt * 30) * 0.42 +
          Math.sin(2 * Math.PI * (fBase * 1.57) * dt) * Math.exp(-dt * 40) * 0.28 +
          Math.sin(2 * Math.PI * (fBase * 2.24) * dt) * Math.exp(-dt * 54) * 0.15 +
          Math.sin(2 * Math.PI * (860 * chip.pitch) * dt) * Math.exp(-dt * 150) * 0.22;
        sample += clink * atk * chip.gain;
      }

      // Subtle rising golden accent shimmer on top of final stacked chip
      const tailDt = t - 0.165;
      if (tailDt > 0 && tailDt < 0.18) {
        const tailEnv = Math.min(1, tailDt / 0.008) * Math.exp(-tailDt * 20);
        sample += Math.sin(2 * Math.PI * 1318.5 * tailDt) * tailEnv * 0.2;
      }

      data[i] = Math.max(-0.95, Math.min(0.95, sample * 0.85));
    }
    return buf;
  }

  // action === 'skill': suara chime/sweep bernuansa arcane/khusus RPG
  const duration = 0.48;
  const len = Math.floor(sr * duration);
  const buf = ctx.createBuffer(1, len, sr);
  const data = buf.getChannelData(0);
  const chimeNotes = [
    { start: 0.02, freq: 880.0, gain: 0.34 },   // A5
    { start: 0.06, freq: 1108.73, gain: 0.34 }, // C#6
    { start: 0.1, freq: 1318.51, gain: 0.36 },  // E6
    { start: 0.145, freq: 1760.0, gain: 0.4 },  // A6
  ];
  let sweepPhase = 0;

  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const prog = t / duration;

    // Arcane ascending shimmer sweep (280 Hz -> 1180 Hz)
    const sweepFreq = 280 * Math.pow(1180 / 280, Math.min(1, prog * 1.35));
    const vibrato = 1 + 0.015 * Math.sin(2 * Math.PI * 18 * t);
    sweepPhase += (2 * Math.PI * sweepFreq * vibrato) / sr;
    const sweepEnv = Math.min(1, t / 0.025) * Math.exp(-t * 5.8);
    let sample = (Math.sin(sweepPhase) * 0.28 + Math.sin(sweepPhase * 2) * 0.12) * sweepEnv;

    // Crystalline arcane chime arpeggio
    for (const note of chimeNotes) {
      const dt = t - note.start;
      if (dt < 0) continue;
      const atk = Math.min(1, dt / 0.005);
      const decay = Math.exp(-dt * 9.5);
      const bell =
        Math.sin(2 * Math.PI * note.freq * dt) * 0.68 +
        Math.sin(2 * Math.PI * note.freq * 2 * dt) * 0.22 * Math.exp(-dt * 14) +
        Math.sin(2 * Math.PI * note.freq * 3 * dt) * 0.1 * Math.exp(-dt * 22);
      sample += bell * atk * decay * note.gain;
    }

    data[i] = Math.max(-0.95, Math.min(0.95, sample * 0.85));
  }
  return buf;
}

const EMOTE_GLOBAL_COOLDOWN_MS = 220;
const EMOTE_PER_TYPE_COOLDOWN_MS = 420;

class SoundManager {
  private muted = false;
  private bgmVolume = DEFAULT_BGM_VOLUME;
  private sfxVolume = DEFAULT_SFX_VOLUME;

  // Web Audio API zero-latency graph (shared AudioContext for BGM + SFX)
  private audioCtx: AudioContext | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private bgmBuffer: AudioBuffer | null = null;
  private bgmSource: AudioBufferSourceNode | null = null;
  private bgmLoading: Promise<AudioBuffer | null> | null = null;
  private bgmWanted = true;
  private bgmUseFallback = false;
  private sfxUseFallback = false;
  private silentUnlockDone = false;

  // Preloaded SFX memory caches (ArrayBuffer fetched immediately; decoded into AudioBuffer)
  private sfxRawCache = new Map<SfxKey, ArrayBuffer>();
  private sfxFetchPending = new Map<SfxKey, Promise<ArrayBuffer | null>>();
  private sfxBufferCache = new Map<SfxKey, AudioBuffer>();
  private sfxDecodePending = new Map<SfxKey, Promise<AudioBuffer | null>>();
  private sfxPreloadTriggered = false;

  // HTMLAudioElement fallback only when Web Audio API is unavailable
  private fallbackSfxCache = new Map<SfxKey, HTMLAudioElement>();
  private bgmAudio: HTMLAudioElement | null = null;

  private lifecycleListenersBound = false;
  private lastEmoteSfxAt = 0;
  private lastEmoteByType: Partial<Record<EmoteId, number>> = {};

  constructor() {
    const stored = loadStoredAudioSettings();
    this.bgmVolume = stored.bgmVolume;
    this.sfxVolume = stored.sfxVolume;
    this.muted = stored.muted;
    this.bgmWanted = !stored.muted;

    if (typeof window !== 'undefined') {
      this.bindLifecycleListeners();
      // Unduh & decode seluruh SFX sejak inisialisasi agar siap diputar 0ms saat aksi pertama
      this.preloadAllSfx();
      // Coba mulai otomatis jika browser mengizinkan autoplay & tidak muted
      if (!this.muted) {
        this.ensureBgmStarted();
      }
    }
  }

  private persistSettings(): void {
    saveStoredAudioSettings({
      bgmVolume: this.bgmVolume,
      sfxVolume: this.sfxVolume,
      muted: this.muted,
    });
  }

  private applyLiveBgmVolume(rampSeconds = 0.08): void {
    const target = this.muted ? 0 : this.bgmVolume;
    if (this.bgmGain && this.audioCtx) {
      const now = this.audioCtx.currentTime;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setTargetAtTime(target, now, rampSeconds);
    }
    if (this.bgmAudio) {
      this.bgmAudio.volume = target;
    }
  }

  private applyLiveSfxVolume(rampSeconds = 0.02): void {
    const target = this.muted ? 0 : this.sfxVolume;
    if (this.sfxGain && this.audioCtx) {
      const now = this.audioCtx.currentTime;
      this.sfxGain.gain.cancelScheduledValues(now);
      this.sfxGain.gain.setTargetAtTime(target, now, rampSeconds);
    }
  }

  /**
   * Auto-unlock AudioContext pada interaksi pertama (iOS Safari & Android Chrome)
   * sekaligus memicu preload & decode seluruh SFX ke dalam AudioBuffer memori.
   */
  unlockAudioContext(): void {
    if (typeof window === 'undefined') return;
    const ctx = this.getOrCreateAudioContext();
    if (!ctx) return;

    if (ctx.state !== 'running') {
      void ctx.resume().catch(() => {
        // Akan dicoba ulang pada interaksi berikutnya
      });
    }

    // Mainkan buffer senyap 1-sample sekali agar output audio iOS Safari langsung terbuka 0ms
    if (!this.silentUnlockDone) {
      this.silentUnlockDone = true;
      try {
        const silentBuffer = ctx.createBuffer(1, 1, 22050);
        const silentSource = ctx.createBufferSource();
        silentSource.buffer = silentBuffer;
        silentSource.connect(ctx.destination);
        silentSource.start(0);
      } catch {
        // Ignore silent unlock errors
      }
    }

    this.preloadAllSfx();
  }

  private bindLifecycleListeners(): void {
    if (this.lifecycleListenersBound) return;
    this.lifecycleListenersBound = true;

    const onUserGesture = () => {
      this.unlockAudioContext();
      if (!this.muted && this.bgmWanted && !this.isBgmPlaying()) {
        this.ensureBgmStarted();
      }
    };

    // Gunakan capture: true agar AudioContext ter-unlock sebelum handler onClick tombol memutar SFX
    window.addEventListener('pointerdown', onUserGesture, { passive: true, capture: true });
    window.addEventListener('touchstart', onUserGesture, { passive: true, capture: true });
    window.addEventListener('keydown', onUserGesture, { passive: true, capture: true });
    window.addEventListener('click', onUserGesture, { passive: true, capture: true });

    const onResumeCheck = () => {
      if (document.visibilityState === 'hidden') return;
      if (this.audioCtx && this.audioCtx.state !== 'running') {
        void this.audioCtx.resume().catch(() => {});
      }
      if (!this.muted && this.bgmWanted && !this.isBgmPlaying()) {
        this.ensureBgmStarted();
      }
    };

    document.addEventListener('visibilitychange', onResumeCheck);
    window.addEventListener('focus', onResumeCheck);
    window.addEventListener('pageshow', onResumeCheck);
  }

  private isBgmPlaying(): boolean {
    if (this.bgmSource && this.audioCtx && this.audioCtx.state === 'running') {
      return true;
    }
    if (this.bgmAudio && !this.bgmAudio.paused) {
      return true;
    }
    return false;
  }

  private getOrCreateAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.audioCtx) return this.audioCtx;
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      this.bgmUseFallback = true;
      this.sfxUseFallback = true;
      return null;
    }
    try {
      let ctx: AudioContext;
      try {
        ctx = new AudioCtx({ latencyHint: 'interactive' });
      } catch {
        ctx = new AudioCtx();
      }

      const bgmGain = ctx.createGain();
      bgmGain.gain.value = this.muted ? 0 : this.bgmVolume;
      bgmGain.connect(ctx.destination);

      const sfxGain = ctx.createGain();
      sfxGain.gain.value = this.muted ? 0 : this.sfxVolume;
      sfxGain.connect(ctx.destination);

      ctx.onstatechange = () => {
        if (!this.muted && this.bgmWanted && ctx.state !== 'running') {
          void ctx.resume().catch(() => {});
        }
      };

      this.audioCtx = ctx;
      this.bgmGain = bgmGain;
      this.sfxGain = sfxGain;
      return ctx;
    } catch {
      this.bgmUseFallback = true;
      this.sfxUseFallback = true;
      return null;
    }
  }

  private fetchSfxArrayBuffer(key: SfxKey): Promise<ArrayBuffer | null> {
    const cachedRaw = this.sfxRawCache.get(key);
    if (cachedRaw) return Promise.resolve(cachedRaw);

    const pending = this.sfxFetchPending.get(key);
    if (pending) return pending;

    const req = fetch(SFX_FILES[key])
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((raw) => {
        this.sfxRawCache.set(key, raw);
        return raw;
      })
      .catch(() => null)
      .finally(() => {
        this.sfxFetchPending.delete(key);
      });

    this.sfxFetchPending.set(key, req);
    return req;
  }

  private loadSfxBuffer(ctx: AudioContext, key: SfxKey): Promise<AudioBuffer | null> {
    const cached = this.sfxBufferCache.get(key);
    if (cached) return Promise.resolve(cached);

    const pending = this.sfxDecodePending.get(key);
    if (pending) return pending;

    const decodeJob = this.fetchSfxArrayBuffer(key)
      .then((raw) => {
        if (!raw) return null;
        return decodeAudioDataCompat(ctx, raw);
      })
      .then((decoded) => {
        if (decoded) {
          this.sfxBufferCache.set(key, decoded);
        }
        return decoded;
      })
      .catch(() => null)
      .finally(() => {
        this.sfxDecodePending.delete(key);
      });

    this.sfxDecodePending.set(key, decodeJob);
    return decodeJob;
  }

  private ensureSynthesizedActionBuffers(ctx: AudioContext): void {
    for (const action of ACTION_SFX_TYPES) {
      const key = ACTION_SFX_KEY_MAP[action];
      if (!this.sfxBufferCache.has(key)) {
        try {
          this.sfxBufferCache.set(key, synthesizeActionBuffer(ctx, action));
        } catch {
          // Non-critical; fallback path handles missing buffer
        }
      }
    }
  }

  /**
   * Mengunduh dan mendekode semua file SFX ke dalam AudioBuffer di memori
   * serta menyintesis buffer aksi (fold/check/call/raise/skill) untuk 0ms latency.
   */
  preloadAllSfx(): void {
    if (typeof window === 'undefined' || this.sfxUseFallback) return;

    const ctx = this.getOrCreateAudioContext();
    if (!ctx) {
      if (!this.sfxPreloadTriggered) {
        this.sfxPreloadTriggered = true;
        for (const key of FILE_SFX_KEYS) {
          void this.fetchSfxArrayBuffer(key);
        }
      }
      return;
    }

    this.ensureSynthesizedActionBuffers(ctx);

    for (const key of FILE_SFX_KEYS) {
      if (!this.sfxBufferCache.has(key)) {
        void this.loadSfxBuffer(ctx, key);
      }
    }
    this.sfxPreloadTriggered = true;
  }

  private loadBgmBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
    if (this.bgmBuffer) return Promise.resolve(this.bgmBuffer);
    if (this.bgmLoading) return this.bgmLoading;

    this.bgmLoading = fetch(BGM_FILE)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((arr) => decodeAudioDataCompat(ctx, arr))
      .then((decoded) => {
        this.bgmBuffer = decoded;
        return decoded;
      })
      .catch(() => {
        this.bgmUseFallback = true;
        return null;
      })
      .finally(() => {
        this.bgmLoading = null;
      });

    return this.bgmLoading;
  }

  private startWebAudioLoop(ctx: AudioContext, buffer: AudioBuffer): void {
    if (this.muted || !this.bgmWanted || !this.bgmGain) return;
    if (this.bgmSource) return;

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = 0;
    source.loopEnd = buffer.duration;
    source.connect(this.bgmGain);
    source.onended = () => {
      if (this.bgmSource === source) {
        this.bgmSource = null;
        // Jaga agar BGM tidak pernah berhenti sendiri selama game tidak di-mute
        if (!this.muted && this.bgmWanted && this.bgmBuffer && this.audioCtx) {
          this.startWebAudioLoop(this.audioCtx, this.bgmBuffer);
        }
      }
    };

    const now = ctx.currentTime;
    this.bgmGain.gain.cancelScheduledValues(now);
    this.bgmGain.gain.setValueAtTime(0.001, now);
    this.bgmGain.gain.linearRampToValueAtTime(this.bgmVolume, now + 0.55);

    source.start(0);
    this.bgmSource = source;
  }

  private getOrCreateFallbackBgm(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.bgmAudio) {
      const audio = new Audio(BGM_FILE);
      audio.loop = true;
      audio.preload = 'auto';
      audio.volume = this.bgmVolume;
      audio.addEventListener('ended', () => {
        if (!this.muted && this.bgmWanted) {
          audio.currentTime = 0;
          void audio.play().catch(() => {});
        }
      });
      audio.addEventListener('pause', () => {
        if (!this.muted && this.bgmWanted && document.visibilityState !== 'hidden') {
          void audio.play().catch(() => {});
        }
      });
      this.bgmAudio = audio;
    }
    return this.bgmAudio;
  }

  private startFallbackBgm(): void {
    const bgm = this.getOrCreateFallbackBgm();
    if (!bgm) return;
    bgm.loop = true;
    bgm.volume = this.bgmVolume;
    if (!bgm.paused) return;
    void bgm.play().catch(() => {
      // Autoplay belum diizinkan; akan dicoba lagi pada interaksi berikutnya
    });
  }

  private playFallbackHtmlAudio(
    key: SfxKey,
    baseVolume: number,
    playbackRate: number,
    delayMs: number
  ): void {
    const trigger = () => {
      if (this.muted || this.sfxVolume <= 0) return;
      try {
        let base = this.fallbackSfxCache.get(key);
        if (!base) {
          base = new Audio(SFX_FILES[key]);
          base.preload = 'auto';
          this.fallbackSfxCache.set(key, base);
        }
        const instance = base.cloneNode(true) as HTMLAudioElement;
        instance.volume = clampUnit(baseVolume * this.sfxVolume, 0.7);
        instance.playbackRate = playbackRate;
        void instance.play().catch(() => {
          // Ignore browser autoplay restrictions before first user gesture
        });
      } catch {
        // Audio playback is non-critical
      }
    };

    if (delayMs > 0) {
      window.setTimeout(trigger, delayMs);
    } else {
      trigger();
    }
  }

  /**
   * Memulai soundtrack looping dark-fantasy casino secara gapless & terus-menerus
   * menggunakan Web Audio API (dengan fallback HTMLAudioElement).
   */
  ensureBgmStarted(): void {
    this.bgmWanted = true;
    if (this.muted || typeof window === 'undefined') return;

    if (this.bgmUseFallback) {
      this.startFallbackBgm();
      return;
    }

    const ctx = this.getOrCreateAudioContext();
    if (!ctx) {
      this.startFallbackBgm();
      return;
    }

    const resumePromise =
      ctx.state === 'suspended' ? ctx.resume().catch(() => {}) : Promise.resolve();

    void resumePromise.then(() => {
      if (this.muted || !this.bgmWanted) return;
      if (ctx.state !== 'running') return;
      if (this.bgmSource) return;

      void this.loadBgmBuffer(ctx).then((buffer) => {
        if (this.muted || !this.bgmWanted) return;
        if (!buffer) {
          this.startFallbackBgm();
          return;
        }
        this.startWebAudioLoop(ctx, buffer);
      });
    });
  }

  stopBgm(): void {
    this.bgmWanted = false;
    if (this.bgmSource) {
      try {
        this.bgmSource.stop();
        this.bgmSource.disconnect();
      } catch {
        // Ignore already stopped source
      }
      this.bgmSource = null;
    }
    if (this.bgmAudio) {
      this.bgmAudio.pause();
    }
  }

  getAudioSettings(): AudioSettings {
    return {
      bgmVolume: this.bgmVolume,
      sfxVolume: this.sfxVolume,
      muted: this.muted,
    };
  }

  getBgmVolume(): number {
    return this.bgmVolume;
  }

  setBgmVolume(volume: number): void {
    this.bgmVolume = clampUnit(volume, DEFAULT_BGM_VOLUME);
    this.applyLiveBgmVolume(0.05);
    if (!this.muted && this.bgmVolume > 0 && !this.isBgmPlaying()) {
      this.ensureBgmStarted();
    }
    this.persistSettings();
  }

  getSfxVolume(): number {
    return this.sfxVolume;
  }

  setSfxVolume(volume: number): void {
    this.sfxVolume = clampUnit(volume, DEFAULT_SFX_VOLUME);
    this.applyLiveSfxVolume(0.02);
    this.persistSettings();
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyLiveSfxVolume(0.02);
    if (muted) {
      this.stopBgm();
    } else {
      this.unlockAudioContext();
      this.ensureBgmStarted();
      this.applyLiveBgmVolume(0.08);
    }
    this.persistSettings();
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private scheduleWebAudioSfx(
    ctx: AudioContext,
    buffer: AudioBuffer,
    baseVolume: number,
    playbackRate: number,
    delayMs: number
  ): void {
    if (this.muted || this.sfxVolume <= 0 || !this.sfxGain) return;
    try {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = playbackRate;

      const shotGain = ctx.createGain();
      shotGain.gain.value = clampUnit(baseVolume, 0.7);

      source.connect(shotGain);
      shotGain.connect(this.sfxGain);

      source.onended = () => {
        try {
          source.disconnect();
          shotGain.disconnect();
        } catch {
          // Ignore already disconnected nodes
        }
      };

      const startAt = ctx.currentTime + Math.max(0, delayMs) / 1000;
      source.start(startAt);
    } catch {
      // Non-critical audio playback failure
    }
  }

  play(key: SfxKey, volumeOrOptions: number | PlaySfxOptions = 0.7): void {
    if (this.muted || this.sfxVolume <= 0 || typeof window === 'undefined') return;
    this.unlockAudioContext();
    this.ensureBgmStarted();

    const opts: PlaySfxOptions =
      typeof volumeOrOptions === 'number' ? { volume: volumeOrOptions } : volumeOrOptions;
    const baseVolume = clampUnit(opts.volume ?? 0.7, 0.7);
    const pitchJitter = opts.pitchJitter ?? 0;
    const delayMs = Math.max(0, opts.delayMs ?? 0);
    const playbackRate =
      pitchJitter > 0
        ? Math.max(0.75, Math.min(1.35, 1 + (Math.random() * 2 - 1) * pitchJitter))
        : 1;

    if (!this.sfxUseFallback) {
      const ctx = this.getOrCreateAudioContext();
      if (ctx && this.sfxGain) {
        if (ctx.state !== 'running') {
          void ctx.resume().catch(() => {});
        }

        if (SYNTH_ACTION_KEY_SET.has(key) && !this.sfxBufferCache.has(key)) {
          this.ensureSynthesizedActionBuffers(ctx);
        }

        const cachedBuffer = this.sfxBufferCache.get(key);
        if (cachedBuffer) {
          this.scheduleWebAudioSfx(ctx, cachedBuffer, baseVolume, playbackRate, delayMs);
          return;
        }

        const requestedAt = performance.now();
        void this.loadSfxBuffer(ctx, key).then((decoded) => {
          if (this.muted || this.sfxVolume <= 0) return;
          const elapsed = performance.now() - requestedAt;
          const remainingDelay = Math.max(0, delayMs - elapsed);
          if (decoded) {
            this.scheduleWebAudioSfx(ctx, decoded, baseVolume, playbackRate, remainingDelay);
          } else {
            this.playFallbackHtmlAudio(key, baseVolume, playbackRate, remainingDelay);
          }
        });
        return;
      }
    }

    this.playFallbackHtmlAudio(key, baseVolume, playbackRate, delayMs);
  }

  /**
   * Memutar SFX aksi utama yang memiliki karakter suara berbeda untuk tiap aksi
   * (fold, check, call, raise, skill) lewat AudioBuffer ter-preload (zero-latency).
   */
  playAction(action: ActionSfxType, volumeOrOptions: number | PlaySfxOptions = 0.85): void {
    const key = ACTION_SFX_KEY_MAP[action];
    this.play(key, volumeOrOptions);
  }

  playCardDealBurst(count: number, baseVolume = 0.65): void {
    const safeCount = Math.max(1, Math.min(5, count));
    for (let i = 0; i < safeCount; i++) {
      this.play('card_deal', {
        volume: baseVolume,
        pitchJitter: 0.08,
        delayMs: i * 75,
      });
    }
  }

  playChipBurst(count = 2, baseVolume = 0.75): void {
    const safeCount = Math.max(1, Math.min(4, count));
    for (let i = 0; i < safeCount; i++) {
      this.play('chip_clink', {
        volume: baseVolume,
        pitchJitter: 0.07,
        delayMs: i * 65,
      });
    }
  }

  playClassSkill(classId: ClassId): void {
    this.playAction('skill', { volume: 0.72, pitchJitter: 0.02 });
    this.play(`skill_${classId}` as SfxKey, { volume: 0.82, pitchJitter: 0.03, delayMs: 35 });
  }

  /**
   * Memutar SFX 16-bit khusus per jenis emoticon (taunt/angry/smile/laugh)
   * dengan debounce singkat agar tidak menumpuk berisik jika di-spam.
   */
  playEmote(emote: EmoteId, volume = 0.72): void {
    if (this.muted || this.sfxVolume <= 0 || typeof window === 'undefined') return;
    const now = Date.now();
    const lastSame = this.lastEmoteByType[emote] ?? 0;
    if (
      now - this.lastEmoteSfxAt < EMOTE_GLOBAL_COOLDOWN_MS ||
      now - lastSame < EMOTE_PER_TYPE_COOLDOWN_MS
    ) {
      return;
    }
    this.lastEmoteSfxAt = now;
    this.lastEmoteByType[emote] = now;
    this.play(`emote_${emote}` as SfxKey, { volume, pitchJitter: 0.04 });
  }
}

export const soundManager = new SoundManager();

export const CLASS_VFX_ASSETS: Record<ClassId, string> = {
  pyromancer: '/assets/vfx/pyromancer_fireball.png',
  rogue: '/assets/vfx/rogue_slash.png',
  vanguard: '/assets/vfx/vanguard_shield.png',
  chronomancer: '/assets/vfx/chronomancer_lock.png',
  warlock: '/assets/vfx/warlock_drain.png',
  trickster: '/assets/vfx/trickster_mirage.png',
};
