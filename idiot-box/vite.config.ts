import { defineConfig } from 'vite';
import { rundotGameLibrariesPlugin } from '@series-inc/rundot-game-sdk/vite';
import { f12Pwa } from '../f12-games/platform/vite-plugin';

export default defineConfig(({ mode }) => ({
  // `vite build --mode pwa` builds the F12 Games version (RUN SDK swapped for the F12 shim)
  plugins: mode === 'pwa' ? [f12Pwa()] : [rundotGameLibrariesPlugin()],
  base: './',
  server: { allowedHosts: true },
  esbuild: { target: 'es2022' },
  optimizeDeps: { esbuildOptions: { target: 'es2022' } },
  build: { target: 'es2022' },
}));
