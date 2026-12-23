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
    // the sound-waves demo (VITE_WAVES_DEMO=1): its own title and description
    if (process.env.VITE_WAVES_DEMO) html = html.replace(/<title>[^<]*<\/title>/, '<title>Sound waves demo - Something Under the Snow</title>\n<meta name="claude:search" content="A test build of Something Under the Snow that starts straight in the first level, to try out sound waves. You steer a small figure across a pale blue snowfield with a joystick; ripples spread over the snow from your feet, faster and farther the more noise you make, and none when you creep. Two small switches at the top compare the new and old joystick feel and how the ripples are drawn. A creature under the snow hunts by sound.">');
    return html
      .replace(', viewport-fit=cover', '')
      .replace(process.env.VITE_WAVES_DEMO ? '\u0000' : '</title>', '</title>\n<meta name="claude:search" content="A test build of the full game of Something Under the Snow, a rescue game in a tilted view. From a map of a mountain you pick one of five levels, read a briefing, then parachute onto a big scrolling snowfield or frozen lake, find the people sheltering in buildings and lead them in a line to a helicopter, a buried truck or a snowmobile garage, while creatures tunnelling under the snow hunt you by sound and by footprints. Your people can be seized and eaten, you can do the escape job yourself as a timing minigame, call a radio pickup, and everyone you save comes back to a camp. It looks like a pale blue snowfield with pine trees, small huts and little figures, with health and warmth bars, a pause menu and a mountain map with numbered stops.">');;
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
