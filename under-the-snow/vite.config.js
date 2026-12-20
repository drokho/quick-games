import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { rundotGameLibrariesPlugin } from '@series-inc/rundot-game-sdk/vite';
import { f12Pwa } from '../f12-games/platform/vite-plugin';

// `--mode demo` builds a plain web page (dist-demo/) with no RUN or F12 code, for sharing a test
// build: run.js is swapped for run-demo.js and the page gets a search description.
const demo = () => ({
  name: 'under-the-snow-demo',
  enforce: 'pre',
  resolveId(source, importer) {
    if (source === './run.js' && importer && importer.endsWith('/src/main.js')) return fileURLToPath(new URL('./src/run-demo.js', import.meta.url));
  },
  transformIndexHtml(html) {
    return html
      .replace(', viewport-fit=cover', '')
      .replace('</title>', '</title>\n<meta name="claude:search" content="A test build of Something Under the Snow as a fast chase on a small scrolling snowfield, drawn in a tilted view. You drag to walk, run for flags and yellow speed boosts, pick up four members of a research team who follow you in a line, and dodge a long creature tunnelling under the snow that chases sound: stop and it charges at a guess, step aside when it lunges, or throw a noisemaker. At the helipad the mechanic fixes the helicopter for 30 seconds while you draw the creatures away from him. It looks like a pale blue snowfield with pine trees, red flags, little figures in coloured coats and mounds of snow with dark fins.">');;
  }
});

// `--mode pwa` builds the F12 Games web app (dist-pwa/) instead of the RUN game (dist/)
export default defineConfig(({ mode }) => ({
  plugins: mode === 'demo' ? [demo()] : mode === 'pwa' ? [f12Pwa()] : [rundotGameLibrariesPlugin()],
  base: './',
  // the SDK uses top-level await
  build: { outDir: mode === 'demo' ? 'dist-demo' : 'dist', emptyOutDir: true, target: 'es2022' },
  esbuild: { target: 'es2022' },
  optimizeDeps: { esbuildOptions: { target: 'es2022' } },
  server: { watch: { ignored: ['**/*.zip', '**/dist/**', '**/dist-pwa/**', '**/dist-demo/**'] } }
}));
