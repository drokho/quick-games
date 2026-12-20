// Bits that fly about: puffs of snow, chunks of crust, sparks, the words that pop up, falling snow.
import { G } from './state.js';
import { clamp, rand } from './util.js';
import { H, W, Y, ctx } from './view.js';

export function puff(x, y, n, speed, life) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = rand(0.3, 1) * speed;
    G.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.5, 1) * life, max: life, r: rand(1.5, 4) });
  }
}
// chunks of snow crust thrown up as it ploughs through
export function slab(x, y, a, v) {
  const life = rand(0.6, 1.1);
  G.slabs.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, rot: rand(0, 6), vr: rand(-7, 7), life, l0: life, hop: rand(8, 22), max: 1.1, s: rand(3, 6.5) });
}
export function crack(x, y, n, v) { for (let i = 0; i < n; i++) slab(x, y, rand(0, 6.283), rand(0.4, 1) * v); }
// a four-sided chunk of snow crust, with its shadow
export function drawSlab(x, y, s, rot, alpha) {
  const c = Math.cos(rot), n = Math.sin(rot);
  for (let pass = 0; pass < 2; pass++) {
    const ox = pass ? 0 : 1.5, oy = pass ? 0 : 2.5;
    ctx.fillStyle = pass ? `rgba(252,254,255,${alpha})` : `rgba(84,112,150,${0.45 * alpha})`;
    ctx.beginPath();
    ctx.moveTo(x + ox + c * s, y + oy + n * s);
    ctx.lineTo(x + ox - n * s * 0.8, y + oy + c * s * 0.8);
    ctx.lineTo(x + ox - c * s * 0.9, y + oy - n * s * 0.9);
    ctx.lineTo(x + ox + n * s * 0.6, y + oy - c * s * 0.6);
    ctx.fill();
  }
}
// A jagged spark from one point to another (the mechanic's welding), drawn above the snow.
export function drawZap(z) {
  const n = z.small ? 3 : 7, lift = z.up || (z.small ? 10 : 16);
  ctx.strokeStyle = z.small ? '#f2b10c' : '#ffd21f'; ctx.lineWidth = z.small ? 2.2 : 4.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(z.x0, Y(z.y0) - lift);
  for (let i = 1; i <= n; i++) {
    const k = i / n, j = i === n ? 0 : (z.small ? 5 : 11);
    ctx.lineTo(z.x0 + (z.x1 - z.x0) * k + rand(-j, j), Y(z.y0 + (z.y1 - z.y0) * k) - lift * (1 - k * 0.5) + rand(-j, j));
  }
  ctx.stroke();
  if (!z.small) { ctx.strokeStyle = '#fffbe0'; ctx.lineWidth = 1.6; ctx.stroke(); }
}

export function updateBits(dt) {
  for (const q of G.parts) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 1 - 3 * dt; q.vy *= 1 - 3 * dt; q.life -= dt; }
  G.parts = G.parts.filter(q => q.life > 0);
  for (const q of G.slabs) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 1 - 4 * dt; q.vy *= 1 - 4 * dt; q.rot += q.vr * dt; q.vr *= 1 - 3 * dt; q.life -= dt; }
  G.slabs = G.slabs.filter(q => q.life > 0);
  G.pops = G.pops.filter(q => G.t - q.t < (q.long ? 1.8 : 0.9));
  G.rings = G.rings.filter(r => G.t - r.t < 0.9);
  G.zaps = G.zaps.filter(z => G.t - z.t < (z.small ? 0.16 : 0.4));
  G.finds = G.finds.filter(q => G.t - q.t < 1.1);
  G.shake = Math.max(0, G.shake - dt * 22);
  for (const k of G.flakes) {
    k.x += k.vx * dt; k.y += k.vy * dt;
    if (k.y > H + 5) { k.y = -5; k.x = Math.random() * (W + 200) - 100; }
    if (k.x > W + 5) k.x = -5;
  }
}

// a thump in the snow where a noise is (drawn flat on the ground)
export function drawRings() {
  for (const r of G.rings) {
    const k = (G.t - r.t) / 0.9;
    ctx.strokeStyle = `rgba(52,74,108,${0.5 * (1 - k)})`; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(r.x, r.y, 8 + k * 30, 0, 7); ctx.stroke();
  }
}

export function drawSlabs(put) {
  for (const q of G.slabs) {
    const t = clamp(1 - q.life / q.l0, 0, 1);
    put(q.y, () => drawSlab(q.x, Y(q.y) - 4 * q.hop * t * (1 - t), q.s, q.rot, Math.min(1, q.life / 0.4)));
  }
}

export function drawParts() {
  for (const q of G.parts) {
    const k = q.life / q.max, y = Y(q.y) - 3 - (q.z || 0);
    ctx.fillStyle = `rgba(96,126,164,${0.35 * k})`;
    ctx.beginPath(); ctx.arc(q.x + 1.5, y + 2.5, q.r, 0, 7); ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${k})`;
    ctx.beginPath(); ctx.arc(q.x, y, q.r, 0, 7); ctx.fill();
  }
}

export function drawPops() {
  ctx.font = '900 15px "Avenir Next Condensed", "Arial Narrow", system-ui, sans-serif'; ctx.textAlign = 'center';
  for (const q of G.pops) {
    const k = (G.t - q.t) / (q.long ? 1.8 : 0.9);
    ctx.lineWidth = 3; ctx.strokeStyle = `rgba(244,248,251,${0.9 * (1 - k)})`; ctx.strokeText(q.text, q.x, Y(q.y) - 24 - k * 22);
    ctx.fillStyle = q.gold ? `rgba(150,92,0,${1 - k})` : `rgba(216,58,46,${1 - k})`; ctx.fillText(q.text, q.x, Y(q.y) - 24 - k * 22);
  }
}

export function drawFlakes() {
  for (const k of G.flakes) {
    ctx.fillStyle = 'rgba(110,138,172,.22)';
    ctx.beginPath(); ctx.arc(k.x + 3, k.y + 5, k.r, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.95)';
    ctx.beginPath(); ctx.arc(k.x, k.y, k.r, 0, 7); ctx.fill();
  }
}

// dusk at the edges, and frost creeping in as you get colder
export function drawDusk() {
  const R = Math.hypot(W, H) / 2;
  let g = ctx.createRadialGradient(W / 2, H / 2, R * 0.45, W / 2, H / 2, R);
  g.addColorStop(0, 'rgba(30,48,78,0)'); g.addColorStop(1, 'rgba(30,48,78,.3)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const cold = Math.pow(1 - clamp(G.warm / 100, 0, 1), 1.25);
  if (cold > 0.01) {
    g = ctx.createRadialGradient(W / 2, H / 2, R * (0.95 - cold * 0.85), W / 2, H / 2, R);
    g.addColorStop(0, 'rgba(214,234,252,0)'); g.addColorStop(0.5, `rgba(214,234,252,${0.75 * cold})`);
    g.addColorStop(1, `rgba(236,246,255,${Math.min(1, cold * 1.3)})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
}
