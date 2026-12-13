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
 * 요청 URL 경로를 `assets/game` 내부 파일 경로로 안전하게 변환합니다.
 * 상위 디렉터리 탈출(`..`)이나 `.gitkeep` 접근은 null로 차단합니다.
 */
export function resolveGameAssetPath(
  urlPath: string,
  baseUrl: string,
  assetsGameRoot: string,
): string | null {
  const cleanUrl = urlPath.split('?')[0]?.split('#')[0] ?? '';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const prefix = `${normalizedBase}assets/game/`;

  if (!cleanUrl.startsWith(prefix)) return null;

  let relEncoded = cleanUrl.slice(prefix.length);
  if (!relEncoded) return null;

  let relPath: string;
  try {
    relPath = decodeURIComponent(relEncoded);
  } catch {
    return null;
  }

  if (path.basename(relPath) === '.gitkeep') return null;

  const rootResolved = path.resolve(assetsGameRoot);
  const targetResolved = path.resolve(rootResolved, relPath);
  const relative = path.relative(rootResolved, targetResolved);

  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    return null;
  }

  return targetResolved;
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
  const assetsGameDir = path.resolve(__dirname, 'assets', 'game');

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
        const filePath = resolveGameAssetPath(req.url, resolvedBase, assetsGameDir);
        if (!filePath || !fs.existsSync(filePath)) {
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
      const destDir = path.resolve(__dirname, outDir, 'assets', 'game');
      copyGameAssets(assetsGameDir, destDir);
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [react(), copyPrototypeToDist(), serveAndCopyGameAssets()],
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
