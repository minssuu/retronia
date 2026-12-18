import { DEFAULT_SFX_VOLUME } from './sfxPresets';

export type FileSfxId =
  | 'siren'
  | 'glitch_a'
  | 'glitch_b'
  | 'glitch_c'
  | 'glitch_long'
  | 'glass_break'
  | 'type_1'
  | 'type_2'
  | 'type_3'
  | 'whoosh_in';

export const FILE_SFX_FILES: Record<FileSfxId, string> = {
  siren: 'siren.mp3',
  glitch_a: 'glitch_a.mp3',
  glitch_b: 'glitch_b.mp3',
  glitch_c: 'glitch_c.mp3',
  glitch_long: 'glitch_long.mp3',
  glass_break: 'glass_break.mp3',
  type_1: 'type_1.mp3',
  type_2: 'type_2.mp3',
  type_3: 'type_3.mp3',
  whoosh_in: 'whoosh_in.mp3',
};

export const FILE_SFX_IDS: readonly FileSfxId[] = [
  'siren',
  'glitch_a',
  'glitch_b',
  'glitch_c',
  'glitch_long',
  'glass_break',
  'type_1',
  'type_2',
  'type_3',
  'whoosh_in',
];

export const TYPE_FILE_SFX_SEQUENCE: readonly FileSfxId[] = ['type_1', 'type_2', 'type_3'];

export function getFileSfxUrl(id: FileSfxId, baseUrl = '/'): string {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}assets/audio/sfx/${FILE_SFX_FILES[id]}`;
}

export function computeFileSfxGain(
  sfxVolume: number,
  muted: boolean,
  gainScale = 1,
): number {
  if (muted) return 0;
  const clampedVol = Math.max(0, Math.min(100, Number.isFinite(sfxVolume) ? sfxVolume : 0));
  if (clampedVol <= 0) return 0;
  const clampedScale = Math.max(0, Math.min(2, Number.isFinite(gainScale) ? gainScale : 1));
  const base = Math.pow(clampedVol / 100, 1.4) * 0.9;
  return Math.max(0, Math.min(1, base * clampedScale));
}

export interface FileSfxAudioLike {
  src: string;
  loop: boolean;
  preload: string;
  volume: number;
  playbackRate: number;
  currentTime: number;
  paused: boolean;
  preservesPitch?: boolean;
  mozPreservesPitch?: boolean;
  webkitPreservesPitch?: boolean;
  play: () => Promise<void> | void;
  pause: () => void;
  load?: () => void;
  addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
  removeEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
}

export interface FileSfxPlayOptions {
  /** 개별 효과음 상대 배율 (예: siren = 0.25) */
  gainScale?: number;
  loop?: boolean;
  playbackRate?: number;
  preservesPitch?: boolean;
}

export interface FileSfxPlayRecord {
  id: FileSfxId;
  url: string;
  gainScale: number;
  loop: boolean;
  playbackRate: number;
  volume: number;
}

export interface FileSfxHandle {
  readonly id: FileSfxId;
  stop: () => void;
  fadeOut: (durationMs?: number) => void;
  rampPlaybackRate: (targetRate: number, durationMs: number) => void;
  setGainScale: (nextScale: number) => void;
}

export interface FileSfxPlayerOptions {
  baseUrl?: string;
  initialVolume?: number;
  initialMuted?: boolean;
  createAudio?: (url: string) => FileSfxAudioLike;
}

interface ActiveVoice {
  id: FileSfxId;
  audio: FileSfxAudioLike;
  gainScale: number;
  fadeFactor: number;
  stopped: boolean;
  fadeTimer: ReturnType<typeof setInterval> | null;
  rateTimer: ReturnType<typeof setInterval> | null;
  onEnded: () => void;
}

function defaultCreateAudio(url: string): FileSfxAudioLike {
  const audio = new Audio(url);
  audio.preload = 'auto';
  return audio as unknown as FileSfxAudioLike;
}

function getDefaultBaseUrl(): string {
  try {
    return import.meta.env.BASE_URL || '/';
  } catch {
    return '/';
  }
}

export class FileSfxPlayer {
  private readonly baseUrl: string;
  private readonly createAudio: (url: string) => FileSfxAudioLike;
  private readonly preloaded = new Map<FileSfxId, FileSfxAudioLike>();
  private readonly active = new Set<ActiveVoice>();
  private readonly listeners = new Set<(record: FileSfxPlayRecord) => void>();

  private sfxVolume: number;
  private muted: boolean;
  private destroyed = false;

  constructor(options: FileSfxPlayerOptions = {}) {
    this.baseUrl = options.baseUrl ?? getDefaultBaseUrl();
    this.createAudio = options.createAudio ?? defaultCreateAudio;
    this.sfxVolume = options.initialVolume ?? DEFAULT_SFX_VOLUME;
    this.muted = options.initialMuted ?? false;
  }

  preload(ids: readonly FileSfxId[] = FILE_SFX_IDS): void {
    if (this.destroyed || typeof Audio === 'undefined' && this.createAudio === defaultCreateAudio) {
      return;
    }
    for (const id of ids) {
      if (this.preloaded.has(id)) continue;
      const url = getFileSfxUrl(id, this.baseUrl);
      try {
        const audio = this.createAudio(url);
        audio.preload = 'auto';
        audio.load?.();
        this.preloaded.set(id, audio);
      } catch {
        // 환경에서 Audio 생성 불가 시 무음 폴백
      }
    }
  }

  setVolume(volume: number): void {
    this.sfxVolume = Math.max(0, Math.min(100, Number.isFinite(volume) ? volume : DEFAULT_SFX_VOLUME));
    this.syncActiveVolumes();
  }

  setMuted(muted: boolean): void {
    this.muted = Boolean(muted);
    this.syncActiveVolumes();
  }

  onPlay(listener: (record: FileSfxPlayRecord) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  play(id: FileSfxId, options: FileSfxPlayOptions = {}): FileSfxHandle | null {
    if (this.destroyed) return null;
    if (typeof document !== 'undefined' && document.hidden) return null;

    this.preload([id]);

    const gainScale = options.gainScale ?? 1;
    const loop = Boolean(options.loop);
    const playbackRate = options.playbackRate ?? 1;
    const url = getFileSfxUrl(id, this.baseUrl);
    const volume = computeFileSfxGain(this.sfxVolume, this.muted, gainScale);

    // 리스너 통지는 테스트·관측을 위해 볼륨/환경과 무관하게 기록
    const record: FileSfxPlayRecord = {
      id,
      url,
      gainScale,
      loop,
      playbackRate,
      volume,
    };
    for (const listener of this.listeners) {
      listener(record);
    }

    if (typeof Audio === 'undefined' && this.createAudio === defaultCreateAudio) {
      return null;
    }

    let audio: FileSfxAudioLike;
    try {
      audio = this.createAudio(url);
    } catch {
      return null;
    }

    audio.preload = 'auto';
    audio.loop = loop;
    audio.volume = volume;
    audio.playbackRate = playbackRate;
    if (options.preservesPitch === false) {
      if ('preservesPitch' in audio) audio.preservesPitch = false;
      if ('mozPreservesPitch' in audio) audio.mozPreservesPitch = false;
      if ('webkitPreservesPitch' in audio) audio.webkitPreservesPitch = false;
    }

    const voice: ActiveVoice = {
      id,
      audio,
      gainScale,
      fadeFactor: 1,
      stopped: false,
      fadeTimer: null,
      rateTimer: null,
      onEnded: () => {
        this.cleanupVoice(voice);
      },
    };

    if (!loop) {
      audio.addEventListener('ended', voice.onEnded);
    }
    this.active.add(voice);

    try {
      const result = audio.play();
      if (result && typeof (result as Promise<void>).catch === 'function') {
        void (result as Promise<void>).catch(() => {
          // 자동재생 차단 시 조용히 무시
        });
      }
    } catch {
      // jsdom 등 play 미구현 환경 무음 폴백
    }

    return {
      id,
      stop: () => this.stopVoice(voice),
      fadeOut: (durationMs = 240) => this.fadeOutVoice(voice, durationMs),
      rampPlaybackRate: (targetRate, durationMs) =>
        this.rampVoicePlaybackRate(voice, targetRate, durationMs),
      setGainScale: (nextScale) => {
        voice.gainScale = nextScale;
        this.applyVoiceVolume(voice);
      },
    };
  }

  stopById(id: FileSfxId, fadeOutMs = 0): void {
    for (const voice of Array.from(this.active)) {
      if (voice.id !== id) continue;
      if (fadeOutMs > 0) this.fadeOutVoice(voice, fadeOutMs);
      else this.stopVoice(voice);
    }
  }

  stopAll(fadeOutMs = 0): void {
    for (const voice of Array.from(this.active)) {
      if (fadeOutMs > 0) this.fadeOutVoice(voice, fadeOutMs);
      else this.stopVoice(voice);
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.stopAll(0);
    this.preloaded.clear();
    this.listeners.clear();
  }

  private applyVoiceVolume(voice: ActiveVoice): void {
    if (voice.stopped) return;
    const target = computeFileSfxGain(this.sfxVolume, this.muted, voice.gainScale) * voice.fadeFactor;
    try {
      voice.audio.volume = Math.max(0, Math.min(1, target));
    } catch {
      // ignore
    }
  }

  private syncActiveVolumes(): void {
    for (const voice of this.active) {
      this.applyVoiceVolume(voice);
    }
  }

  private stopVoice(voice: ActiveVoice): void {
    if (voice.stopped) return;
    voice.stopped = true;
    if (voice.fadeTimer !== null) {
      clearInterval(voice.fadeTimer);
      voice.fadeTimer = null;
    }
    if (voice.rateTimer !== null) {
      clearInterval(voice.rateTimer);
      voice.rateTimer = null;
    }
    try {
      voice.audio.pause();
      voice.audio.currentTime = 0;
    } catch {
      // ignore
    }
    this.cleanupVoice(voice);
  }

  private fadeOutVoice(voice: ActiveVoice, durationMs: number): void {
    if (voice.stopped) return;
    if (voice.fadeTimer !== null) {
      clearInterval(voice.fadeTimer);
      voice.fadeTimer = null;
    }
    if (durationMs <= 16) {
      this.stopVoice(voice);
      return;
    }
    const stepMs = 25;
    const steps = Math.max(1, Math.round(durationMs / stepMs));
    const startFactor = voice.fadeFactor;
    let currentStep = 0;
    voice.fadeTimer = setInterval(() => {
      currentStep += 1;
      const ratio = Math.min(1, currentStep / steps);
      voice.fadeFactor = startFactor * (1 - ratio);
      this.applyVoiceVolume(voice);
      if (ratio >= 1) {
        this.stopVoice(voice);
      }
    }, stepMs);
  }

  private rampVoicePlaybackRate(voice: ActiveVoice, targetRate: number, durationMs: number): void {
    if (voice.stopped) return;
    if (voice.rateTimer !== null) {
      clearInterval(voice.rateTimer);
      voice.rateTimer = null;
    }
    const clampedTarget = Math.max(0.25, Math.min(4, targetRate));
    if (durationMs <= 16) {
      try {
        voice.audio.playbackRate = clampedTarget;
      } catch {
        // ignore
      }
      return;
    }
    const startRate = Number.isFinite(voice.audio.playbackRate) ? voice.audio.playbackRate : 1;
    const stepMs = 40;
    const steps = Math.max(1, Math.round(durationMs / stepMs));
    let currentStep = 0;
    voice.rateTimer = setInterval(() => {
      if (voice.stopped) {
        if (voice.rateTimer !== null) clearInterval(voice.rateTimer);
        voice.rateTimer = null;
        return;
      }
      currentStep += 1;
      const t = Math.min(1, currentStep / steps);
      // 부드러운 감속 곡선 (ease-out)
      const eased = 1 - Math.pow(1 - t, 2);
      const nextRate = startRate + (clampedTarget - startRate) * eased;
      try {
        voice.audio.playbackRate = Math.max(0.25, Math.min(4, nextRate));
      } catch {
        // ignore
      }
      if (t >= 1) {
        if (voice.rateTimer !== null) clearInterval(voice.rateTimer);
        voice.rateTimer = null;
      }
    }, stepMs);
  }

  private cleanupVoice(voice: ActiveVoice): void {
    try {
      voice.audio.removeEventListener('ended', voice.onEnded);
    } catch {
      // ignore
    }
    this.active.delete(voice);
  }
}

export const sharedFileSfxPlayer = new FileSfxPlayer();
let activeFileSfxPlayer: FileSfxPlayer = sharedFileSfxPlayer;

export function getActiveFileSfxPlayer(): FileSfxPlayer {
  return activeFileSfxPlayer;
}

export function setActiveFileSfxPlayer(player: FileSfxPlayer | null): void {
  activeFileSfxPlayer = player ?? sharedFileSfxPlayer;
}

export function preloadCutsceneFileSfx(): void {
  activeFileSfxPlayer.preload(FILE_SFX_IDS);
}

export function playFileSfx(
  id: FileSfxId,
  options?: FileSfxPlayOptions,
): FileSfxHandle | null {
  return activeFileSfxPlayer.play(id, options);
}

export function stopFileSfx(id: FileSfxId, fadeOutMs = 0): void {
  activeFileSfxPlayer.stopById(id, fadeOutMs);
}

export function stopAllFileSfx(fadeOutMs = 0): void {
  activeFileSfxPlayer.stopAll(fadeOutMs);
}
