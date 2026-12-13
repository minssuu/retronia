import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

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

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/retronia/',
  plugins: [react(), copyPrototypeToDist()],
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
