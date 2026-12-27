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
      .replace('</title>', '</title>\n<meta name="claude:search" content="A test build of the full game of Something Under the Snow, a rescue game in a tilted view, at night. From a map of a mountain you pick one of five levels, read a briefing, then parachute onto a big scrolling snowfield or frozen lake, find a snowmobile, and bring people back one at a time from cabins and cocoons to a helicopter, a buried truck or a snowmobile garage, while creatures tunnelling under the snow hunt you by sound and by footprints. Your people can be seized and taken away under the snow, and rescued again later. You can do the escape job yourself as a timing minigame, call a radio pickup, and everyone you save comes back to a camp. After the last level the camp is raided and you ride down the mountain to a base. It looks like a dark blue snowfield lit by headlights, with pine trees, small huts and little figures, with health and warmth bars, a pause menu and a mountain map with numbered stops.">');;
  }
});

// The photograph camp is only there to compare with the drawn one (?campphoto, meta/base.js), so the picture (150 KB)
// is left out of the builds players get.
const noPhotoCamp = () => ({ name: 'no-photo-camp', enforce: 'pre', apply: 'build', load: id => (/\/art\/gen\/camp\.webp$/.test(id) ? 'export default null' : null) });

// `--mode pwa` builds the F12 Games web app (dist-pwa/) instead of the RUN game (dist/)
export default defineConfig(({ mode }) => ({
  plugins: mode === 'demo' ? [demo()] : mode === 'pwa' ? [noPhotoCamp(), f12Pwa()] : [noPhotoCamp(), rundotGameLibrariesPlugin()],
  base: './',
  // the SDK uses top-level await
  build: { outDir: mode === 'demo' ? 'dist-demo' : 'dist', emptyOutDir: true, target: 'es2022' },
  esbuild: { target: 'es2022' },
  optimizeDeps: { esbuildOptions: { target: 'es2022' } },
  server: { watch: { ignored: ['**/*.zip', '**/dist/**', '**/dist-pwa/**', '**/dist-demo/**'] } }
}));
