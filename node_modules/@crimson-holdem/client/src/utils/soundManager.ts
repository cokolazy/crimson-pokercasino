import type { ClassId, EmoteId } from '@crimson-holdem/shared';

export type SfxKey =
  | 'card_deal'
  | 'chip_clink'
  | 'player_hit'
  | 'turn_notify'
  | 'victory'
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
const DEFAULT_BGM_VOLUME = 0.42;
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

const SFX_FILES: Record<SfxKey, string> = {
  card_deal: '/assets/sfx/card_deal.wav',
  chip_clink: '/assets/sfx/chip_clink.wav',
  player_hit: '/assets/sfx/player_hit.wav',
  turn_notify: '/assets/sfx/turn_notify.wav',
  victory: '/assets/sfx/victory_fanfare.wav',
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

const EMOTE_GLOBAL_COOLDOWN_MS = 220;
const EMOTE_PER_TYPE_COOLDOWN_MS = 420;

class SoundManager {
  private muted = false;
  private bgmVolume = DEFAULT_BGM_VOLUME;
  private sfxVolume = DEFAULT_SFX_VOLUME;
  private cache = new Map<SfxKey, HTMLAudioElement>();
  private bgmAudio: HTMLAudioElement | null = null;
  private audioCtx: AudioContext | null = null;
  private bgmGain: GainNode | null = null;
  private bgmBuffer: AudioBuffer | null = null;
  private bgmSource: AudioBufferSourceNode | null = null;
  private bgmLoading: Promise<AudioBuffer | null> | null = null;
  private bgmWanted = true;
  private bgmUseFallback = false;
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

  private bindLifecycleListeners(): void {
    if (this.lifecycleListenersBound) return;
    this.lifecycleListenersBound = true;

    const onUserGesture = () => {
      if (this.muted || !this.bgmWanted) return;
      if (!this.isBgmPlaying()) {
        this.ensureBgmStarted();
      }
    };

    window.addEventListener('pointerdown', onUserGesture, { passive: true });
    window.addEventListener('touchstart', onUserGesture, { passive: true });
    window.addEventListener('keydown', onUserGesture, { passive: true });
    window.addEventListener('click', onUserGesture, { passive: true });

    const onResumeCheck = () => {
      if (document.visibilityState === 'hidden') return;
      if (this.muted || !this.bgmWanted) return;
      if (this.audioCtx && this.audioCtx.state !== 'running') {
        void this.audioCtx.resume().catch(() => {});
      }
      if (!this.isBgmPlaying()) {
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
      return null;
    }
    try {
      const ctx = new AudioCtx();
      const gain = ctx.createGain();
      gain.gain.value = this.bgmVolume;
      gain.connect(ctx.destination);
      ctx.onstatechange = () => {
        if (!this.muted && this.bgmWanted && ctx.state !== 'running') {
          void ctx.resume().catch(() => {});
        }
      };
      this.audioCtx = ctx;
      this.bgmGain = gain;
      return ctx;
    } catch {
      this.bgmUseFallback = true;
      return null;
    }
  }

  private loadBgmBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
    if (this.bgmBuffer) return Promise.resolve(this.bgmBuffer);
    if (this.bgmLoading) return this.bgmLoading;

    this.bgmLoading = fetch(BGM_FILE)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((arr) => ctx.decodeAudioData(arr))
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
    this.persistSettings();
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopBgm();
    } else {
      this.ensureBgmStarted();
      this.applyLiveBgmVolume(0.08);
    }
    this.persistSettings();
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  play(key: SfxKey, volumeOrOptions: number | PlaySfxOptions = 0.7): void {
    if (this.muted || this.sfxVolume <= 0 || typeof window === 'undefined') return;
    this.ensureBgmStarted();

    const opts: PlaySfxOptions =
      typeof volumeOrOptions === 'number' ? { volume: volumeOrOptions } : volumeOrOptions;
    const baseVolume = opts.volume ?? 0.7;
    const finalVolume = Math.max(0, Math.min(1, baseVolume * this.sfxVolume));
    const pitchJitter = opts.pitchJitter ?? 0;
    const delayMs = opts.delayMs ?? 0;

    const trigger = () => {
      if (this.muted || this.sfxVolume <= 0) return;
      try {
        const src = SFX_FILES[key];
        let base = this.cache.get(key);
        if (!base) {
          base = new Audio(src);
          base.preload = 'auto';
          this.cache.set(key, base);
        }
        const instance = base.cloneNode(true) as HTMLAudioElement;
        instance.volume = finalVolume;
        if (pitchJitter > 0) {
          const offset = (Math.random() * 2 - 1) * pitchJitter;
          instance.playbackRate = Math.max(0.75, Math.min(1.35, 1 + offset));
        }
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
    this.play(`skill_${classId}` as SfxKey, { volume: 0.82, pitchJitter: 0.03 });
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
