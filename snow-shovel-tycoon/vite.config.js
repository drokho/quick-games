import { defineConfig } from 'vite';
import { rundotGameLibrariesPlugin } from '@series-inc/rundot-game-sdk/vite';
import { f12Pwa } from '../f12-games/platform/vite-plugin';

// `--mode pwa` builds the F12 Games web app (dist-pwa/) instead of the RUN game (dist/)
export default defineConfig(({ mode }) => ({
  plugins: mode === 'pwa' ? [f12Pwa()] : [rundotGameLibrariesPlugin()],
  base: './',
  // the SDK uses top-level await
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2022' },
  esbuild: { target: 'es2022' },
  optimizeDeps: { esbuildOptions: { target: 'es2022' } },
  server: { watch: { ignored: ['**/dist/**', '**/dist-pwa/**', '**/screenshots/**'] } }
}));
