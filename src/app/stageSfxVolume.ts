import { getActiveUiSfxSynth, type SfxSynth } from '@/app/audio';

/**
 * 웹사이트 효과음 설정(0~100, 음소거)을 전투 iframe 안 스킬 시전음 볼륨(window.__retroSfxVolume, 0~1)으로 바꾼다.
 * 기본값 50 → 약 0.71, 100 → 1. 소리 끔이면 0.
 */
export function toBattleSfxVolume(volume: number, muted: boolean): number {
  if (muted) return 0;
  const v = Math.max(0, Math.min(100, Number.isFinite(volume) ? volume : 0));
  return Math.round(Math.sqrt(v / 100) * 1000) / 1000;
}

/** 값이 바뀔 때만 iframe에 sfxVolume 메시지를 보내는 함수를 만든다. */
export function createSfxVolumeSync(
  post: (data: object) => void,
  getSynth: () => SfxSynth = getActiveUiSfxSynth,
): () => void {
  let last: number | null = null;
  return () => {
    const synth = getSynth();
    const value = toBattleSfxVolume(synth.getMasterVolume(), synth.isMuted());
    if (value === last) return;
    last = value;
    post({ kind: 'sfxVolume', value });
  };
}
