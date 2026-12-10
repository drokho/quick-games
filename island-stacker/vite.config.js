import { defineConfig } from 'vite';
import { f12Pwa } from '../f12-games/platform/vite-plugin';

// Default build: RUN (dist/). `--mode pwa`: the F12 Games web app (dist-pwa/), with the RUN SDK swapped for the F12 shim.
// Games are served from a subdirectory, so every asset path must be relative.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'pwa' ? [f12Pwa()] : [],
  build: mode === 'pwa' ? { chunkSizeWarningLimit: 1500 } : { outDir: 'dist', chunkSizeWarningLimit: 1500 },
}));
