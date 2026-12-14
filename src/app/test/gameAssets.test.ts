// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  copyGameAssets,
  getAssetContentType,
  resolveGameAssetPath,
  resolveStaticAssetPath,
} from '../../../vite.config';

describe('game assets dev serving & dist copy', () => {
  const tempDirs: string[] = [];

  function makeTempDir() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'retronia-assets-'));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('copies nested assets/game files to dist/assets/game without touching dist/assets/index-*.js and skips .gitkeep', () => {
    const root = makeTempDir();
    const srcGame = path.join(root, 'assets', 'game');
    const distAssets = path.join(root, 'dist', 'assets');
    const distGame = path.join(distAssets, 'game');

    fs.mkdirSync(path.join(srcGame, 'lucid', 'idle'), { recursive: true });
    fs.writeFileSync(path.join(srcGame, '.gitkeep'), '');
    fs.writeFileSync(
      path.join(srcGame, 'lucid', 'idle', 'sheet.json'),
      JSON.stringify({ frames: 4 }),
    );
    fs.writeFileSync(path.join(srcGame, 'lucid', 'idle', 'body.png'), Buffer.from([137, 80, 78, 71]));

    // Simulate Vite's existing bundle output in dist/assets/
    fs.mkdirSync(distAssets, { recursive: true });
    fs.writeFileSync(path.join(distAssets, 'index-abc123.js'), 'console.log("bundle");');

    const count = copyGameAssets(srcGame, distGame);
    expect(count).toBe(2);
    expect(fs.existsSync(path.join(distGame, 'lucid', 'idle', 'sheet.json'))).toBe(true);
    expect(fs.existsSync(path.join(distGame, 'lucid', 'idle', 'body.png'))).toBe(true);
    expect(fs.existsSync(path.join(distGame, '.gitkeep'))).toBe(false);
    // Vite bundle untouched
    expect(fs.existsSync(path.join(distAssets, 'index-abc123.js'))).toBe(true);
  });

  it('succeeds cleanly when assets/game is empty or only contains .gitkeep', () => {
    const root = makeTempDir();
    const srcGame = path.join(root, 'assets', 'game');
    const distGame = path.join(root, 'dist', 'assets', 'game');

    fs.mkdirSync(srcGame, { recursive: true });
    fs.writeFileSync(path.join(srcGame, '.gitkeep'), '');

    expect(copyGameAssets(srcGame, distGame)).toBe(0);
    expect(fs.existsSync(path.join(distGame, '.gitkeep'))).toBe(false);
  });

  it('resolves dev URLs safely for both / and /retronia/ base paths and blocks path traversal', () => {
    const assetsRoot = path.resolve('assets', 'game');

    expect(
      resolveGameAssetPath('/assets/game/lucid/idle/sheet.json?v=1', '/', assetsRoot),
    ).toBe(path.join(assetsRoot, 'lucid', 'idle', 'sheet.json'));

    expect(
      resolveGameAssetPath('/retronia/assets/game/log/run/body.png', '/retronia/', assetsRoot),
    ).toBe(path.join(assetsRoot, 'log', 'run', 'body.png'));

    // Blocks traversal and .gitkeep
    expect(resolveGameAssetPath('/assets/game/../raw/secret.png', '/', assetsRoot)).toBeNull();
    expect(resolveGameAssetPath('/assets/game/%2e%2e/secret.png', '/', assetsRoot)).toBeNull();
    expect(resolveGameAssetPath('/assets/game/.gitkeep', '/', assetsRoot)).toBeNull();
    expect(resolveGameAssetPath('/assets/index-abc.js', '/', assetsRoot)).toBeNull();

    expect(getAssetContentType('sheet.json')).toBe('application/json; charset=utf-8');
    expect(getAssetContentType('body.png')).toBe('image/png');
    expect(getAssetContentType('bg.webp')).toBe('image/webp');

    const uiRoot = path.resolve('assets', 'ui');
    expect(
      resolveStaticAssetPath('/assets/ui/appearance/lucid_01_standing.png', '/', 'ui', uiRoot),
    ).toBe(path.join(uiRoot, 'appearance', 'lucid_01_standing.png'));
    expect(
      resolveStaticAssetPath('/assets/ui/../raw/secret.png', '/', 'ui', uiRoot),
    ).toBeNull();
  });
});
