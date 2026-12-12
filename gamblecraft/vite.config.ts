import { defineConfig } from 'vite';
import { f12Pwa } from '../f12-games/platform/vite-plugin';

// GambleCraft is F12 Games only: the RUN SDK import is always swapped for the F12 shim.
export default defineConfig({
  plugins: [f12Pwa()],
  base: './',
  server: { allowedHosts: true },
  esbuild: { target: 'es2020' },
  optimizeDeps: { esbuildOptions: { target: 'es2020' } },
  build: { target: 'es2020', chunkSizeWarningLimit: 1500 },
});
