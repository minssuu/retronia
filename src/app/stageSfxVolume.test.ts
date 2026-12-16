import { describe, expect, it, vi } from 'vitest';
import { SfxSynth } from '@/app/audio';
import { createSfxVolumeSync, toBattleSfxVolume } from './stageSfxVolume';

describe('전투 스킬 시전음 볼륨 연결', () => {
  it('사이트 볼륨을 0~1로 바꾸고 음소거면 0', () => {
    expect(toBattleSfxVolume(100, false)).toBe(1);
    expect(toBattleSfxVolume(50, false)).toBeCloseTo(0.707, 3);
    expect(toBattleSfxVolume(0, false)).toBe(0);
    expect(toBattleSfxVolume(80, true)).toBe(0);
  });

  it('값이 바뀔 때만 iframe에 보낸다', () => {
    const synth = new SfxSynth({ createContext: () => null });
    synth.setMasterVolume(100);
    const post = vi.fn();
    const sync = createSfxVolumeSync(post, () => synth);
    sync();
    sync();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenLastCalledWith({ kind: 'sfxVolume', value: 1 });
    synth.setMuted(true);
    sync();
    expect(post).toHaveBeenLastCalledWith({ kind: 'sfxVolume', value: 0 });
    expect(post).toHaveBeenCalledTimes(2);
  });
});
