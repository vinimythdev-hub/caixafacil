import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function swBuildVersionPlugin(): Plugin {
  return {
    name: 'caixafacil-sw-build-version',
    apply: 'build',
    closeBundle() {
      const swPath = path.resolve(__dirname, 'app-dist', 'sw.js');
      if (!fs.existsSync(swPath)) return;
      const buildId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      const content = fs.readFileSync(swPath, 'utf8').replaceAll('__CAIXAFACIL_BUILD_ID__', buildId);
      fs.writeFileSync(swPath, content, 'utf8');
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), swBuildVersionPlugin()],
  build: {
    outDir: 'app-dist',
    emptyOutDir: true,
  },
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8080',
      '/health': 'http://127.0.0.1:8080',
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'server/**/*.test.ts'],
  },
});
