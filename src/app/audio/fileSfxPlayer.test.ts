import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FILE_SFX_IDS,
  FileSfxPlayer,
  computeFileSfxGain,
  getFileSfxUrl,
  type FileSfxAudioLike,
  type FileSfxPlayRecord,
} from './fileSfxPlayer';

class FakeFileAudio implements FileSfxAudioLike {
  src: string;
  loop = false;
  preload = '';
  volume = 1;
  playbackRate = 1;
  currentTime = 0;
  paused = true;
  preservesPitch = true;
  playCalls = 0;
  pauseCalls = 0;
  loadCalls = 0;
  private listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();

  constructor(url: string) {
    this.src = url;
  }

  play(): Promise<void> {
    this.playCalls += 1;
    this.paused = false;
    return Promise.resolve();
  }

  pause(): void {
    this.pauseCalls += 1;
    this.paused = true;
  }

  load(): void {
    this.loadCalls += 1;
  }

  addEventListener(type: string, listener: EventListenerOrEventListenerObject): void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void {
    this.listeners.get(type)?.delete(listener);
  }

  emitEnded(): void {
    const ev = new Event('ended');
    for (const l of this.listeners.get('ended') ?? []) {
      if (typeof l === 'function') l(ev);
      else l.handleEvent(ev);
    }
  }
}

describe('FileSfxPlayer (파일 효과음 프리로드 · 겹쳐 재생 · 음량 동기화 · 재생속도 감속)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('builds URLs for all 10 cutscene SFX MP3 files and computes gain with scale & mute', () => {
    expect(FILE_SFX_IDS).toHaveLength(10);
    for (const id of FILE_SFX_IDS) {
      expect(getFileSfxUrl(id, '/')).toBe(`/assets/audio/sfx/${id}.mp3`);
    }

    const normal = computeFileSfxGain(50, false, 1);
    const siren = computeFileSfxGain(50, false, 0.25);
    expect(normal).toBeGreaterThan(0.2);
    expect(siren).toBeCloseTo(normal * 0.25, 6);
    expect(computeFileSfxGain(0, false, 1)).toBe(0);
    expect(computeFileSfxGain(80, true, 1)).toBe(0);
  });

  it('preloads on first use, supports overlapping plays of the same SFX, and syncs live volume/mute', () => {
    const created: FakeFileAudio[] = [];
    const player = new FileSfxPlayer({
      baseUrl: '/',
      initialVolume: 60,
      createAudio: (url) => {
        const a = new FakeFileAudio(url);
        created.push(a);
        return a;
      },
    });
    const records: FileSfxPlayRecord[] = [];
    player.onPlay((rec) => records.push(rec));

    // Overlap two plays of type_1 simultaneously -> distinct instances, neither cuts the other off
    const h1 = player.play('type_1');
    const h2 = player.play('type_1');
    expect(h1).not.toBeNull();
    expect(h2).not.toBeNull();

    // 1 preload instance + 2 live overlapping playback instances
    expect(created).toHaveLength(3);
    expect(created[0]!.loadCalls).toBe(1);
    expect(created[1]!.playCalls).toBe(1);
    expect(created[2]!.playCalls).toBe(1);
    expect(created[1]!.paused).toBe(false);
    expect(created[2]!.paused).toBe(false);
    expect(records.map((r) => r.id)).toEqual(['type_1', 'type_1']);

    // Live volume & mute sync applies to active instances
    player.setMuted(true);
    expect(created[1]!.volume).toBe(0);
    expect(created[2]!.volume).toBe(0);

    player.setMuted(false);
    player.setVolume(100);
    expect(created[1]!.volume).toBeCloseTo(0.9, 4);

    created[1]!.emitEnded();
    player.destroy();
  });

  it('ramps siren playbackRate from 1.0 to 0.5 with preservesPitch=false and fades out cleanly', () => {
    vi.useFakeTimers();
    const created: FakeFileAudio[] = [];
    const player = new FileSfxPlayer({
      baseUrl: '/',
      initialVolume: 50,
      createAudio: (url) => {
        const a = new FakeFileAudio(url);
        created.push(a);
        return a;
      },
    });

    const handle = player.play('siren', {
      loop: true,
      gainScale: 0.25,
      playbackRate: 1,
      preservesPitch: false,
    });
    expect(handle).not.toBeNull();
    const liveAudio = created[1]!;
    expect(liveAudio.loop).toBe(true);
    expect(liveAudio.preservesPitch).toBe(false);
    expect(liveAudio.volume).toBeCloseTo(computeFileSfxGain(50, false, 0.25), 5);

    handle!.rampPlaybackRate(0.5, 1000);
    vi.advanceTimersByTime(1040);
    expect(liveAudio.playbackRate).toBeCloseTo(0.5, 2);

    handle!.fadeOut(200);
    vi.advanceTimersByTime(240);
    expect(liveAudio.paused).toBe(true);

    player.destroy();
  });
});
