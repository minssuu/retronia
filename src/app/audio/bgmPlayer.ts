import { DEFAULT_BGM_VOLUME, normalizeBgmVolume } from '@/services';
import {
  BGM_CROSSFADE_MS,
  computeBgmGain,
  getBgmTrackUrl,
  type BgmTrackId,
} from './bgmRules';

export interface BgmAudioLike {
  src: string;
  loop: boolean;
  preload: string;
  volume: number;
  currentTime: number;
  readonly paused: boolean;
  readonly readyState?: number;
  load?(): void;
  play(): Promise<void> | void;
  pause(): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
}

export interface BgmPlayerOptions {
  createAudio?: (url: string) => BgmAudioLike;
  now?: () => number;
  baseUrl?: string;
  /** 창이 가려져도 계속 재생할지 (기본: 마우스를 쓰는 PC만) */
  playInBackground?: () => boolean;
}

export interface BgmPlaybackOptions {
  crossfadeMs?: number;
  /** 곡의 이 지점(초)부터 재생. 이미 재생 중인 곡이면 그 지점으로 옮긴다 */
  startAtSec?: number;
}

export interface BgmPlayerState {
  currentTrack: BgmTrackId | null;
  soundEnabled: boolean;
  bgmVolume: number;
  ducked: boolean;
  unlocked: boolean;
  waitingForGesture: boolean;
  effectiveGain: number;
}

interface ActiveTrackSlot {
  trackId: BgmTrackId;
  audio: BgmAudioLike;
  fadeGain: number;
  fadeFrom: number;
  fadeTo: number;
  fadeStartMs: number;
  fadeDurationMs: number;
  failed: boolean;
  onError: () => void;
}

function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/** PC에서는 다른 창·탭을 봐도 음악을 이어 간다. 휴대폰은 홈으로 나가거나 화면을 끄면 멈춘다. */
function defaultPlayInBackground(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(hover: hover) and (pointer: fine)')?.matches === true;
}

function seekAudio(audio: BgmAudioLike, sec: number): void {
  const seek = () => {
    try {
      audio.currentTime = sec;
    } catch {
      // ignore
    }
  };
  seek();
  // 아직 곡 정보를 못 받았으면 브라우저에 따라 위치가 무시되므로, 받은 뒤 한 번 더 옮긴다
  if (sec > 0 && audio.readyState === 0) {
    const onReady = () => {
      audio.removeEventListener('loadedmetadata', onReady);
      seek();
    };
    audio.addEventListener('loadedmetadata', onReady);
  }
}

function defaultCreateAudio(url: string): BgmAudioLike {
  const audio = new Audio();
  audio.preload = 'auto';
  audio.loop = true;
  audio.src = url;
  return audio;
}

/**
 * 전역 BGM 플레이어.
 * - 반복 재생(loop), 800ms 크로스페이드, 동일 곡 무중단 유지
 * - 첫 사용자 입력 이후 자동재생 잠금 해제(실패 시 무음 대기, 오류 미표시)
 * - 화면이 가려지면 PC는 계속 재생, 휴대폰은 일시정지/재개. 전투 일시정지 메뉴 시 50% 볼륨 덕킹
 * - 음원 로드/재생 실패 시 무음으로 안전 폴백
 */
export class BgmPlayer {
  private createAudio: (url: string) => BgmAudioLike;
  private now: () => number;
  private baseUrl?: string;

  private active: ActiveTrackSlot | null = null;
  private fadingOut: ActiveTrackSlot[] = [];
  private prepared: { trackId: BgmTrackId; audio: BgmAudioLike } | null = null;

  private soundEnabled = true;
  private bgmVolume = DEFAULT_BGM_VOLUME;
  private ducked = false;
  private extraScale = 1;
  private unlocked = false;
  private waitingForGesture = false;
  private playInBackground: () => boolean;
  /** 화면이 가려져서 음악을 멈춰 둔 상태 (백그라운드 재생이 켜져 있으면 항상 false) */
  private hidden = false;
  private destroyed = false;

  private rafId: number | null = null;
  private timerId: ReturnType<typeof setTimeout> | null = null;
  private listenersBound = false;

  constructor(options?: BgmPlayerOptions) {
    this.createAudio = options?.createAudio ?? defaultCreateAudio;
    this.now = options?.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    this.baseUrl = options?.baseUrl;
    this.playInBackground = options?.playInBackground ?? defaultPlayInBackground;
    this.hidden = this.shouldHoldForHiddenPage();
    this.bindGlobalListeners();
  }

  private get masterGain(): number {
    return computeBgmGain(this.bgmVolume, this.soundEnabled, this.ducked) * this.extraScale;
  }

  private bindGlobalListeners(): void {
    if (this.listenersBound || typeof window === 'undefined') return;
    this.listenersBound = true;

    window.addEventListener('pointerdown', this.handleUserGesture, { capture: true, passive: true });
    window.addEventListener('keydown', this.handleUserGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', this.handleUserGesture, { capture: true, passive: true });
    window.addEventListener('click', this.handleUserGesture, { capture: true, passive: true });

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  private unbindGlobalListeners(): void {
    if (!this.listenersBound || typeof window === 'undefined') return;
    this.listenersBound = false;

    window.removeEventListener('pointerdown', this.handleUserGesture, true);
    window.removeEventListener('keydown', this.handleUserGesture, true);
    window.removeEventListener('touchstart', this.handleUserGesture, true);
    window.removeEventListener('click', this.handleUserGesture, true);

    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  private handleUserGesture = (): void => {
    if (this.destroyed) return;
    this.unlocked = true;
    if (this.waitingForGesture && this.active && !this.active.failed && !this.hidden) {
      this.waitingForGesture = false;
      this.active.fadeGain = 0;
      this.attemptStartSlot(this.active, BGM_CROSSFADE_MS);
    }
  };

  private shouldHoldForHiddenPage(): boolean {
    return typeof document !== 'undefined' && document.hidden && !this.playInBackground();
  }

  private handleVisibilityChange = (): void => {
    if (this.destroyed || typeof document === 'undefined') return;
    this.hidden = this.shouldHoldForHiddenPage();
    // 가려진 화면에서는 requestAnimationFrame 이 멈추므로 진행 중인 페이드를 타이머로 다시 건다
    this.stopLoop();
    this.ensureLoopRunning();
    if (this.hidden) {
      this.pauseAllAudio();
    } else {
      this.resumeActiveAudio();
    }
  };

  private pauseAllAudio(): void {
    if (this.active && !this.active.failed) {
      try {
        this.active.audio.pause();
      } catch {
        // ignore
      }
    }
    if (this.fadingOut.length > 0) {
      for (const slot of this.fadingOut) {
        this.releaseSlot(slot);
      }
      this.fadingOut = [];
    }
  }

  private resumeActiveAudio(): void {
    if (!this.active || this.active.failed) return;
    if (!this.unlocked && this.waitingForGesture) return;
    this.applySlotVolume(this.active);
    this.safePlay(this.active);
    if (this.needsAnimationLoop()) {
      this.ensureLoopRunning();
    }
  }

  private applySlotVolume(slot: ActiveTrackSlot): void {
    if (slot.failed) return;
    try {
      slot.audio.volume = clamp01(slot.fadeGain * this.masterGain);
    } catch {
      // ignore
    }
  }

  private applyAllVolumes(): void {
    if (this.active) {
      this.applySlotVolume(this.active);
    }
    for (const slot of this.fadingOut) {
      this.applySlotVolume(slot);
    }
  }

  private releaseSlot(slot: ActiveTrackSlot): void {
    try {
      slot.audio.removeEventListener('error', slot.onError);
      slot.audio.pause();
      slot.audio.volume = 0;
    } catch {
      // ignore
    }
  }

  private safePlay(slot: ActiveTrackSlot): void {
    if (slot.failed || this.hidden || this.destroyed) return;
    try {
      const res = slot.audio.play();
      if (res && typeof (res as Promise<void>).then === 'function') {
        void (res as Promise<void>)
          .then(() => {
            if (this.destroyed) return;
            this.unlocked = true;
            if (this.active === slot) {
              this.waitingForGesture = false;
            }
          })
          .catch(() => {
            // 브라우저 자동재생 제한 또는 디코드 실패: 경고 없이 조용히 대기/무음 유지
            if (this.destroyed) return;
            if (!this.unlocked && this.active === slot) {
              this.waitingForGesture = true;
            }
          });
      } else {
        this.unlocked = true;
        if (this.active === slot) {
          this.waitingForGesture = false;
        }
      }
    } catch {
      if (!this.unlocked && this.active === slot) {
        this.waitingForGesture = true;
      }
    }
  }

  private attemptStartSlot(slot: ActiveTrackSlot, fadeInMs: number): void {
    if (slot.failed || this.destroyed) return;
    const nowMs = this.now();
    slot.fadeFrom = slot.fadeGain;
    slot.fadeTo = 1;
    slot.fadeStartMs = nowMs;
    slot.fadeDurationMs = Math.max(0, fadeInMs);
    if (slot.fadeDurationMs === 0) {
      slot.fadeGain = 1;
    }
    this.applySlotVolume(slot);
    if (!this.hidden) {
      this.safePlay(slot);
    }
    this.ensureLoopRunning();
  }

  private moveActiveToFadeOut(durationMs: number): void {
    if (!this.active) return;
    const prev = this.active;
    this.active = null;
    this.waitingForGesture = false;

    if (prev.failed || durationMs <= 0 || prev.fadeGain <= 0.001) {
      this.releaseSlot(prev);
      return;
    }

    prev.fadeFrom = prev.fadeGain;
    prev.fadeTo = 0;
    prev.fadeStartMs = this.now();
    prev.fadeDurationMs = durationMs;
    this.fadingOut.push(prev);
    this.ensureLoopRunning();
  }

  private needsAnimationLoop(): boolean {
    if (this.fadingOut.length > 0) return true;
    if (
      this.active &&
      !this.active.failed &&
      this.active.fadeDurationMs > 0 &&
      Math.abs(this.active.fadeGain - this.active.fadeTo) > 0.001
    ) {
      return true;
    }
    return false;
  }

  private stopLoop(): void {
    if (this.rafId !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
  }

  private ensureLoopRunning(): void {
    if (this.destroyed || this.rafId !== null || this.timerId !== null) return;
    if (!this.needsAnimationLoop()) return;

    const pageHidden = typeof document !== 'undefined' && document.hidden;
    if (!pageHidden && typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      this.rafId = window.requestAnimationFrame(this.tick);
    } else {
      this.timerId = setTimeout(this.tick, 16);
    }
  }

  private stepSlot(slot: ActiveTrackSlot, nowMs: number): boolean {
    if (slot.fadeDurationMs <= 0) {
      slot.fadeGain = slot.fadeTo;
      this.applySlotVolume(slot);
      return true;
    }
    const progress = clamp01((nowMs - slot.fadeStartMs) / slot.fadeDurationMs);
    slot.fadeGain = slot.fadeFrom + (slot.fadeTo - slot.fadeFrom) * progress;
    this.applySlotVolume(slot);
    return progress >= 1;
  }

  private tick = (): void => {
    this.rafId = null;
    this.timerId = null;
    if (this.destroyed) return;

    const nowMs = this.now();

    if (this.active) {
      this.stepSlot(this.active, nowMs);
    }

    if (this.fadingOut.length > 0) {
      const remaining: ActiveTrackSlot[] = [];
      for (const slot of this.fadingOut) {
        const done = this.stepSlot(slot, nowMs);
        if (done) {
          this.releaseSlot(slot);
        } else {
          remaining.push(slot);
        }
      }
      this.fadingOut = remaining;
    }

    if (this.needsAnimationLoop()) {
      this.ensureLoopRunning();
    }
  };

  /**
   * 잠시 뒤 탭 없이 시작할 곡을 미리 받아 둡니다. 반드시 탭 처리 안에서 호출하세요.
   * 아이폰은 탭 안에서 load() 한 오디오만 나중에 스스로 재생할 수 있습니다.
   */
  prepareTrack(trackId: BgmTrackId): void {
    if (this.destroyed || this.prepared?.trackId === trackId || this.active?.trackId === trackId) return;
    try {
      const audio = this.createAudio(getBgmTrackUrl(trackId, this.baseUrl));
      audio.loop = true;
      audio.preload = 'auto';
      audio.load?.();
      this.prepared = { trackId, audio };
    } catch {
      this.prepared = null;
    }
  }

  /**
   * 대상 곡으로 전환합니다.
   * - 같은 곡이면 재시작하지 않고 유지합니다.
   * - 다른 곡이면 기본 800ms 크로스페이드로 전환합니다.
   * - null이면 현재 곡을 페이드아웃합니다.
   */
  playTrack(trackId: BgmTrackId | null, options?: BgmPlaybackOptions): void {
    if (this.destroyed) return;
    const crossfadeMs = options?.crossfadeMs ?? BGM_CROSSFADE_MS;

    if (trackId === null) {
      this.fadeOut(crossfadeMs);
      return;
    }

    // 같은 곡이면 끊지 않고 계속 재생
    if (this.active && this.active.trackId === trackId && !this.active.failed) {
      if (options?.startAtSec !== undefined) {
        seekAudio(this.active.audio, options.startAtSec);
        this.active.fadeGain = 0;
        this.attemptStartSlot(this.active, crossfadeMs);
        return;
      }
      if (this.active.fadeTo < 1) {
        this.attemptStartSlot(this.active, crossfadeMs);
      } else if (this.unlocked && !this.hidden && this.active.audio.paused) {
        this.safePlay(this.active);
      }
      return;
    }

    // 이전 곡 크로스페이드 아웃
    this.moveActiveToFadeOut(crossfadeMs);

    const url = getBgmTrackUrl(trackId, this.baseUrl);
    let audio: BgmAudioLike;
    try {
      audio = this.prepared?.trackId === trackId ? this.prepared.audio : this.createAudio(url);
    } catch {
      return;
    }
    if (this.prepared?.trackId === trackId) this.prepared = null;
    audio.loop = true;
    audio.preload = 'auto';

    const slot: ActiveTrackSlot = {
      trackId,
      audio,
      fadeGain: crossfadeMs > 0 ? 0 : 1,
      fadeFrom: crossfadeMs > 0 ? 0 : 1,
      fadeTo: 1,
      fadeStartMs: this.now(),
      fadeDurationMs: Math.max(0, crossfadeMs),
      failed: false,
      onError: () => {
        slot.failed = true;
        if (this.active === slot) {
          this.waitingForGesture = false;
        }
        try {
          slot.audio.pause();
          slot.audio.volume = 0;
        } catch {
          // ignore
        }
      },
    };
    audio.addEventListener('error', slot.onError);

    if (options?.startAtSec !== undefined) seekAudio(audio, options.startAtSec);

    this.active = slot;
    this.applySlotVolume(slot);

    if (this.hidden) {
      return;
    }

    // 첫 사용자 입력 이전에도 play()를 시도해 보고, 브라우저가 차단하면 조용히 제스처 대기
    this.safePlay(slot);
    this.ensureLoopRunning();
  }

  /** 현재 재생 중인 곡을 지정 시간 동안 페이드아웃한 뒤 정지합니다. */
  fadeOut(durationMs: number = BGM_CROSSFADE_MS): void {
    if (this.destroyed) return;
    this.moveActiveToFadeOut(durationMs);
  }

  /** 세이브 설정(sound 음소거 스위치, bgmVolume 0~100)을 실시간 반영합니다. */
  setSettings(settings: { sound?: boolean; bgmVolume?: number }): void {
    if (typeof settings.sound === 'boolean') {
      this.soundEnabled = settings.sound;
    }
    if (typeof settings.bgmVolume === 'number') {
      this.bgmVolume = normalizeBgmVolume(settings.bgmVolume);
    }
    this.applyAllVolumes();
  }

  /** 전투 일시정지 메뉴 열림 시 50% 볼륨 덕킹 / 닫힘 시 복귀 */
  setDucked(ducked: boolean): void {
    if (this.ducked === ducked) return;
    this.ducked = ducked;
    this.applyAllVolumes();
  }

  /** 컷씬 구간별 추가 볼륨 배율(예: 화면 꺼짐 구간 0.4 -> 본명 등장 시 1.0 복귀) */
  setExtraScale(scale: number): void {
    const clamped = clamp01(Number.isFinite(scale) ? scale : 1);
    if (Math.abs(this.extraScale - clamped) < 0.0001) return;
    this.extraScale = clamped;
    this.applyAllVolumes();
  }

  getCurrentTrack(): BgmTrackId | null {
    return this.active && !this.active.failed ? this.active.trackId : null;
  }

  getState(): BgmPlayerState {
    return {
      currentTrack: this.getCurrentTrack(),
      soundEnabled: this.soundEnabled,
      bgmVolume: this.bgmVolume,
      ducked: this.ducked,
      unlocked: this.unlocked,
      waitingForGesture: this.waitingForGesture,
      effectiveGain: this.masterGain,
    };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stopLoop();
    this.unbindGlobalListeners();
    if (this.active) {
      this.releaseSlot(this.active);
      this.active = null;
    }
    for (const slot of this.fadingOut) {
      this.releaseSlot(slot);
    }
    this.fadingOut = [];
    this.prepared = null;
  }
}
