/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // E2E runs serve the committed synthetic fixtures (tests/fixtures/data) as /data instead of the real build.
  publicDir: process.env.TELLS_FIXTURES ? 'tests/fixtures' : 'public',
  server: { fs: { allow: ['..'] } }, // zones.json lives in ../pipeline/config (committed, no data)
  build: { chunkSizeWarningLimit: 900 },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    coverage: { include: ['src/engine/**'], reporter: ['text-summary'] },
  },
});
