import { defineConfig } from 'vite';
import { rundotGameLibrariesPlugin } from '@series-inc/rundot-game-sdk/vite';
import { f12Pwa } from '../f12-games/platform/vite-plugin';

// `--mode pwa` builds the F12 Games web app (dist-pwa/) instead of the RUN game (dist/)
export default defineConfig(({ mode }) => ({
  plugins: mode === 'pwa' ? [f12Pwa()] : [rundotGameLibrariesPlugin()],
  base: './',
  server: { allowedHosts: true, watch: { ignored: ['**/*.zip', '**/dist/**', '**/dist-pwa/**'] } },
  esbuild: { target: 'es2022' },
  optimizeDeps: { esbuildOptions: { target: 'es2022' } },
  build: { target: 'es2022' },
}));
