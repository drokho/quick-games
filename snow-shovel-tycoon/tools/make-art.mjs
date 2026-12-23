// Renders tools/art.html in headless Chromium and writes public/thumbnail.jpg and f12/icon-*.png.
// Usage (from the game folder): node tools/make-art.mjs   (needs playwright and a free port 4399)
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const server = spawn('npx', ['vite', '--port', '4399', '--strictPort'], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 2500));
try {
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('http://localhost:4399/tools/art.html');
  await p.waitForFunction(() => window.out);
  const out = await p.evaluate(() => window.out);
  const save = (f, d) => writeFileSync(f, Buffer.from(d.split(',')[1], 'base64'));
  save('public/thumbnail.jpg', out.thumb); save('f12/icon-512.png', out.i512); save('f12/icon-192.png', out.i192);
  await b.close();
} finally { server.kill(); }
