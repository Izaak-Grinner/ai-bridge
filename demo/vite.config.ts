import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react-swc';
import { defineConfig } from 'vite';

// ライブラリはビルドせず、../src をそのまま使う
const src = (p: string) => fileURLToPath(new URL(`../src/${p}`, import.meta.url));

export default defineConfig({
  // GitHub Pages では /ai-bridge/ の下に置かれるので、相対パスにする
  base: './',
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^ai-bridge\/react$/, replacement: src('react/index.ts') },
      { find: /^ai-bridge$/, replacement: src('index.ts') },
    ],
    // ../src から import する react も、デモと同じものを使う
    dedupe: ['react', 'react-dom'],
  },
});
