// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { shareStageAssets } from '../../../vite.config';

describe('shareStageAssets', () => {
  let dist: string;
  const write = (file: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(dist, file)), { recursive: true });
    fs.writeFileSync(path.join(dist, file), text);
  };
  const read = (file: string) => fs.readFileSync(path.join(dist, file), 'utf-8');

  beforeEach(() => {
    dist = fs.mkdtempSync(path.join(os.tmpdir(), 'retronia-share-'));
  });
  afterEach(() => fs.rmSync(dist, { recursive: true, force: true }));

  it('내용이 같은 파일만 한곳에 모으고 주소를 바꾼다', () => {
    write('stage11/assets/same.webp', 'AAA');
    write('stage12/assets/same.webp', 'AAA');
    write('stage11/assets/diff.webp', 'one');
    write('stage12/assets/diff.webp', 'two');
    const html = `list=["same.webp"];a.src='assets/same.webp';b.src="assets/diff.webp"`;
    write('stage11/index.html', html);
    write('stage12/index.html', html);

    expect(shareStageAssets(dist)).toEqual({ files: 2, savedBytes: 3 });

    const [shared = ''] = fs.readdirSync(path.join(dist, 'shared'));
    expect(shared.endsWith('same.webp')).toBe(true);
    expect(read(`shared/${shared}`)).toBe('AAA');
    for (const stage of ['stage11', 'stage12']) {
      expect(read(`${stage}/index.html`)).toBe(
        `list=["same.webp"];a.src='../shared/${shared}';b.src="assets/diff.webp"`,
      );
      expect(fs.existsSync(path.join(dist, stage, 'assets/same.webp'))).toBe(false);
    }
    expect(read('stage11/assets/diff.webp')).toBe('one');
    expect(read('stage12/assets/diff.webp')).toBe('two');
  });

  it('주소를 찾지 못하면 조용히 넘어가지 않고 멈춘다', () => {
    write('stage11/assets/a.webp', 'A');
    write('stage12/assets/a.webp', 'A');
    write('stage11/index.html', 'none');
    write('stage12/index.html', 'none');
    expect(() => shareStageAssets(dist)).toThrow('stage11');
  });
});
