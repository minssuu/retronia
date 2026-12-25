import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createDefaultSaveData,
  getAppearanceFaceUrl,
  getAppearanceStandingUrl,
  getSelectableAppearances,
  migrateSaveData,
} from '@/services';
import type { CreateGame, GameStartOptions } from '@/shared/game-interface';
import { lucidQs } from './lucidAppearance';
import { createStage11Game } from './stage11Game';
import { createStage12Game } from './stage12Game';
import { createStage21Game } from './stage21Game';
import { createStage31Game } from './stage31Game';
import { createStage41Game } from './stage41Game';
import { createStage55Game } from './stage51Game';

function stageSrc(create: CreateGame, appearanceId: string): string {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const game = create(host, {
    stageId: 'stage_1_1',
    companions: [],
    avatar: { appearanceId },
    seenEventIds: [],
    data: { testValues: {}, combat: {}, skills: {}, stage: {} },
    assetBaseUrl: '/assets/game/',
  } as unknown as GameStartOptions);
  const src = host.querySelector('iframe')?.getAttribute('src') ?? '';
  game.destroy();
  return src;
}

describe('루시드 외형 선택', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('여자·남자 두 가지만 고를 수 있고 그림 파일이 있다', () => {
    expect(getSelectableAppearances().map((a) => a.id)).toEqual(['lucid_01', 'lucid_m1']);
    for (const url of ['lucid_01', 'lucid_m1'].flatMap((id) => [
      getAppearanceStandingUrl(id, '/'),
      getAppearanceFaceUrl(id, '/'),
    ])) {
      expect(fs.existsSync(path.join(process.cwd(), url.slice(1)))).toBe(true);
    }
  });

  it('옛 외형과 알 수 없는 외형은 여자 루시드로 보인다', () => {
    expect(getAppearanceFaceUrl('lucid_03', '/')).toBe(getAppearanceFaceUrl('lucid_01', '/'));
    expect(lucidQs('lucid_03')).toBe('');
    expect(lucidQs(undefined)).toBe('');
  });

  it('남자 선택은 저장본을 다시 읽어도 유지된다', () => {
    const save = { ...createDefaultSaveData(), wardrobe: { appearanceId: 'lucid_m1' } };
    expect(migrateSaveData(JSON.parse(JSON.stringify(save))).wardrobe.appearanceId).toBe('lucid_m1');
  });

  it.each([
    ['1-1', createStage11Game],
    ['1-2', createStage12Game],
    ['2-1', createStage21Game],
    ['3-1', createStage31Game],
    ['4-1', createStage41Game],
    ['5-5', createStage55Game],
  ])('%s 주소에 고른 외형을 넘긴다', (_name, create) => {
    expect(stageSrc(create, 'lucid_m1')).toContain('&lucid=m');
    expect(stageSrc(create, 'lucid_01')).not.toContain('lucid=');
  });

  it('모든 스테이지가 남자 루시드 그림 4장을 바꿔 부르고 파일이 실제로 있다', () => {
    const pub = path.join(process.cwd(), 'public');
    const stages = fs.readdirSync(pub).filter((d) => /^stage\d+$/.test(d));
    expect(stages).toHaveLength(25);
    for (const stage of stages) {
      const html = fs.readFileSync(path.join(pub, stage, 'index.html'), 'utf8');
      const swaps = html.match(/const swaps=male\?\{([^}]+)\}/)?.[1] ?? '';
      const files = [...swaps.matchAll(/:'([^']+)'/g)].map((m) => m[1]!);
      expect(files, stage).toHaveLength(4);
      // 배포할 때 vite.config.ts 가 '../shared/<해시>-<이름>' 으로 주소를 바꿔도 찾아야 한다
      const pickSrc = html.match(/const pick=(.+)/)?.[1] ?? '';
      const pick = new Function(`const swaps={${swaps}};return ${pickSrc}`)() as (u: string) => string;
      expect(pick('assets/ab68247627.webp'), stage).toBe(`../assets/lucid/${files[0]}`);
      expect(pick('../shared/4f9e47b8e6a0-ab68247627.webp'), stage).toBe(`../assets/lucid/${files[0]}`);
      expect(pick('assets/b34954b80d.webp')).toBe('assets/b34954b80d.webp');
      for (const f of files) expect(fs.existsSync(path.join(pub, 'assets/lucid', f)), f).toBe(true);
    }
  });
});
