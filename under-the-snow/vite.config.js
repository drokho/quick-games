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
    // any of the game's modules importing run.js (the RUN SDK wrapper) gets the stand-in instead
    if (/(^|\/)run\.js$/.test(source) && importer && importer.includes('/under-the-snow/src/')) return fileURLToPath(new URL('./src/run-demo.js', import.meta.url));
  },
  transformIndexHtml(html) {
    return html
      .replace(', viewport-fit=cover', '')
      .replace('</title>', '</title>\n<meta name="claude:search" content="A test build of Something Under the Snow as a rescue mission, drawn in a tilted view. You drag to walk across a big scrolling snowfield, find four members of a research team in their buildings and lead them in a line to a helipad, while a long creature tunnelling under the snow hunts you by sound. You have speed boosts, noisemakers, health and warmth bars, and arrows at the screen edge pointing to each person; small bumps in the snow can be dug up for supplies, a stick or a squirrel; at the helipad the helicopter takes 30 seconds of noisy repair before you can leave. It looks like a pale blue snowfield with pine trees, small huts, little figures in coloured coats and mounds of snow with dark fins.">');;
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
