import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ASSET_CONTENT_TYPES: Record<string, string> = {
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
};

export function getAssetContentType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return ASSET_CONTENT_TYPES[ext] ?? 'application/octet-stream';
}

/**
 * 요청 URL 경로를 `assets/<subDir>` 내부 파일 경로로 안전하게 변환합니다.
 * 상위 디렉터리 탈출(`..`)이나 `.gitkeep` 접근은 null로 차단합니다.
 */
export function resolveStaticAssetPath(
  urlPath: string,
  baseUrl: string,
  subDir: 'game' | 'ui',
  assetsRoot: string,
): string | null {
  const cleanUrl = urlPath.split('?')[0]?.split('#')[0] ?? '';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const prefix = `${normalizedBase}assets/${subDir}/`;

  if (!cleanUrl.startsWith(prefix)) return null;

  const relEncoded = cleanUrl.slice(prefix.length);
  if (!relEncoded) return null;

  let relPath: string;
  try {
    relPath = decodeURIComponent(relEncoded);
  } catch {
    return null;
  }

  if (path.basename(relPath) === '.gitkeep') return null;

  const rootResolved = path.resolve(assetsRoot);
  const targetResolved = path.resolve(rootResolved, relPath);
  const relative = path.relative(rootResolved, targetResolved);

  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    return null;
  }

  return targetResolved;
}

/**
 * 요청 URL 경로를 `assets/game` 내부 파일 경로로 안전하게 변환합니다.
 */
export function resolveGameAssetPath(
  urlPath: string,
  baseUrl: string,
  assetsGameRoot: string,
): string | null {
  return resolveStaticAssetPath(urlPath, baseUrl, 'game', assetsGameRoot);
}

/**
 * `assets/game/**`의 가공 에셋을 `dist/assets/game/`으로 복사합니다.
 * - `.gitkeep`은 배포 산출물에서 제외합니다.
 * - 폴더가 없거나 비어 있어도 오류 없이 완료되며, Vite의 `dist/assets/index-*.{js,css}`와 충돌하지 않습니다.
 */
export function copyGameAssets(srcDir: string, destDir: string): number {
  if (!fs.existsSync(srcDir)) return 0;

  let copiedCount = 0;
  const walk = (currentSrc: string, currentDest: string) => {
    const entries = fs.readdirSync(currentSrc, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === '.gitkeep') continue;
      if (entry.isDirectory() && entry.name === 'incoming') continue;
      const srcPath = path.join(currentSrc, entry.name);
      const destPath = path.join(currentDest, entry.name);
      if (entry.isDirectory()) {
        walk(srcPath, destPath);
      } else if (entry.isFile()) {
        fs.mkdirSync(currentDest, { recursive: true });
        fs.copyFileSync(srcPath, destPath);
        copiedCount += 1;
      }
    }
  };

  walk(srcDir, destDir);
  return copiedCount;
}

/**
 * 여러 스테이지가 똑같이 쓰는 그림·소리를 `dist/shared/` 한곳으로 모으고 본편 html의 주소를 바꿉니다.
 * - 파일 내용이 완전히 같을 때만 합칩니다(이름이 같아도 내용이 다르면 따로 둡니다).
 * - 이름 끝을 원래대로 남겨 `__preloadList`의 끝자리 비교가 그대로 동작합니다.
 * - `public/`의 원본은 건드리지 않습니다.
 */
export function shareStageAssets(distDir: string): { files: number; savedBytes: number } {
  const result = { files: 0, savedBytes: 0 };
  if (!fs.existsSync(distDir)) return result;
  const stages = fs.readdirSync(distDir).filter(
    (name) => /^stage\d+$/.test(name) && fs.existsSync(path.join(distDir, name, 'index.html')),
  );
  const groups = new Map<string, Array<{ stage: string; name: string; file: string }>>();
  for (const stage of stages) {
    const dir = path.join(distDir, stage, 'assets');
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const file = path.join(dir, entry.name);
      const hash = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
      const key = `${hash.slice(0, 12)}-${entry.name}`;
      groups.set(key, [...(groups.get(key) ?? []), { stage, name: entry.name, file }]);
    }
  }

  const html = new Map(
    stages.map((stage) => [stage, fs.readFileSync(path.join(distDir, stage, 'index.html'), 'utf-8')]),
  );
  const sharedDir = path.join(distDir, 'shared');
  for (const [sharedName, copies] of groups) {
    const [first] = copies;
    if (!first || copies.length < 2) continue;
    fs.mkdirSync(sharedDir, { recursive: true });
    const size = fs.statSync(first.file).size;
    fs.copyFileSync(first.file, path.join(sharedDir, sharedName));
    for (const { stage, name, file } of copies) {
      const before = html.get(stage) ?? '';
      const after = before.replaceAll(`assets/${name}`, `../shared/${sharedName}`);
      if (after === before) throw new Error(`${stage}: assets/${name} 주소를 찾지 못했습니다.`);
      html.set(stage, after);
      fs.rmSync(file);
      result.files += 1;
    }
    result.savedBytes += size * (copies.length - 1);
  }
  for (const [stage, text] of html) fs.writeFileSync(path.join(distDir, stage, 'index.html'), text);
  return result;
}

function shareStageAssetsPlugin(): Plugin {
  let outDir = 'dist';
  return {
    name: 'share-stage-assets',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir || 'dist';
    },
    closeBundle() {
      const { files, savedBytes } = shareStageAssets(path.resolve(__dirname, outDir));
      console.log(`shared stage assets: ${files} files, ${(savedBytes / 1e6).toFixed(1)} MB saved`);
    },
  };
}

function copyPrototypeToDist(): Plugin {
  return {
    name: 'copy-prototype-to-dist',
    apply: 'build',
    closeBundle() {
      const srcDir = path.resolve(__dirname, 'prototype');
      const destDir = path.resolve(__dirname, 'dist', 'prototype');
      if (!fs.existsSync(srcDir)) return;
      fs.mkdirSync(destDir, { recursive: true });
      fs.cpSync(srcDir, destDir, { recursive: true });
    },
  };
}

function serveAndCopyGameAssets(): Plugin {
  let resolvedBase = '/';
  let outDir = 'dist';
  const assetDirs: Array<{ subDir: 'game' | 'ui'; srcDir: string }> = [
    { subDir: 'game', srcDir: path.resolve(__dirname, 'assets', 'game') },
    { subDir: 'ui', srcDir: path.resolve(__dirname, 'assets', 'ui') },
  ];

  return {
    name: 'retronia-game-assets',
    configResolved(config) {
      resolvedBase = config.base || '/';
      outDir = config.build.outDir || 'dist';
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url || (req.method !== 'GET' && req.method !== 'HEAD')) {
          next();
          return;
        }
        let filePath: string | null = null;
        for (const { subDir, srcDir } of assetDirs) {
          const candidate = resolveStaticAssetPath(req.url, resolvedBase, subDir, srcDir);
          if (candidate && fs.existsSync(candidate)) {
            filePath = candidate;
            break;
          }
        }
        if (!filePath) {
          next();
          return;
        }
        let stat: fs.Stats;
        try {
          stat = fs.statSync(filePath);
        } catch {
          next();
          return;
        }
        if (!stat.isFile()) {
          next();
          return;
        }

        res.statusCode = 200;
        res.setHeader('Content-Type', getAssetContentType(filePath));
        res.setHeader('Content-Length', String(stat.size));
        res.setHeader('Cache-Control', 'no-cache');

        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        fs.createReadStream(filePath).pipe(res);
      });
    },
    closeBundle() {
      for (const { subDir, srcDir } of assetDirs) {
        const destDir = path.resolve(__dirname, outDir, 'assets', subDir);
        copyGameAssets(srcDir, destDir);
      }
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [react(), copyPrototypeToDist(), serveAndCopyGameAssets(), shareStageAssetsPlugin()],
  // 배포마다 바뀌는 값. 전투 iframe 주소에 붙여 브라우저가 예전 본편(최대 10분 캐시)을 쓰지 않게 한다.
  define: { __BUILD_ID__: JSON.stringify(Date.now().toString(36)) },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@data': path.resolve(__dirname, 'data'),
    },
  },
  server: {
    host: true,
    port: 5173,
  },
});
