// Portals to GambleCraft's other worlds (the generators are in world/realms.ts).
//
//  - Glimmer Realm: a ring of Diamond blocks around an empty space (at least 1 wide and 2 tall, up to
//    6 x 6 inside, corners not needed), opened by tapping the ring with Spark Dust.
//  - Underglow: a ring of Glowcap Bricks (polished slate + a glowshroom), opened by planting a
//    glowshroom on the inside bottom of the ring.
//
// Stand in a portal for 1.5 s to travel. In the overworld the portal's kind decides where it goes;
// in a realm every portal leads home. Worlds line up 1:1, and you arrive next to a matching portal
// (an old one nearby, or a new one on a small platform). Only the world you're in is kept in memory:
// the other one's edits are saved and loaded again when you come back (save.ts, `w:<id>:d<n>:r:...`).
//
// Multiplayer: everyone travels on their own; the others stay where they are until they walk through
// too. A friend (guest) asks the host for the other world's edits (net.ts `go` / `dimw`), then builds or
// finds the return portal in their own game, and those edits go back to the host like any other. The
// host keeps and saves every world a friend is in (net.ts `sides`).

import { B, block, isSolid } from './blocks';
import { I } from './items';
import type { Game } from './game';
import { ck } from './world/world';
import { CS, H } from './world/gen';
import { REALM_NAMES } from './world/realms';
import { loadEdits, saveWorld } from './save';
import { applyEdits } from './net';
import { sfx } from './audio';
import type { Hit } from './physics';

const TRAVEL_TIME = 1.5;
const MAX_INSIDE = 36;
/** The frame each portal needs, and where it leads from the overworld. */
const KINDS: Record<number, { frame: number; dim: number }> = {
  [B.glimmer_portal]: { frame: B.glimmer_block, dim: 1 },
  [B.underglow_portal]: { frame: B.glowcap_bricks, dim: 2 },
};
const PORTAL_OF_DIM: Record<number, number> = { 1: B.glimmer_portal, 2: B.underglow_portal };
/** Plane axes: meta 0 is a portal in an x-y plane (you walk through along z), meta 1 in a z-y plane. */
const PLANE = [[[1, 0, 0], [0, 1, 0]], [[0, 0, 1], [0, 1, 0]]];
const NORMAL = [[0, 0, 1], [1, 0, 0]];

export class Portals {
  /** Seconds spent standing in a portal. */
  private t = 0;
  /** Just arrived (or just joined): step out of the portal first before it can take you again. */
  private needExit = true;
  /** Building or clearing portal blocks: don't react to our own edits. */
  private quiet = false;
  private hintT = 0;
  busy = false;
  private fx: HTMLDivElement;

  constructor(private g: Game) {
    this.fx = document.createElement('div');
    this.fx.className = 'gc-portal-fx';
    if (!document.getElementById('gc-portal-css')) {
      const st = document.createElement('style');
      st.id = 'gc-portal-css';
      st.textContent = `.gc-portal-fx{position:fixed;inset:-25%;pointer-events:none;opacity:0;z-index:2;
        background:conic-gradient(from 0deg,rgba(150,80,255,.55),rgba(60,230,230,.45),rgba(255,170,240,.5),rgba(150,80,255,.55));
        -webkit-mask:radial-gradient(circle,transparent 18%,#000 60%);mask:radial-gradient(circle,transparent 18%,#000 60%);
        animation:gcSwirl 2.2s linear infinite;transition:opacity .25s}
        .gc-portal-fx.warm{background:conic-gradient(from 0deg,rgba(255,150,40,.55),rgba(60,210,170,.45),rgba(255,220,120,.5),rgba(255,150,40,.55))}
        .gc-portal-fx.full{-webkit-mask:none;mask:none}
        @keyframes gcSwirl{to{transform:rotate(360deg)}}`;
      document.head.appendChild(st);
    }
    document.body.appendChild(this.fx);
    // breaking a portal's frame closes it; planting a glowshroom in a Glowcap ring opens one
    g.world.onEdit.push((x, y, z, id) => this.onEdit(x, y, z, id));
  }
  destroy() { this.fx.remove(); }

  // ---------------------------------------------------------------- every frame (2 block lookups)
  tick(dt: number) {
    const g = this.g, b = g.body, w = g.world;
    // the Glimmer Realm's void: the stars catch you and bring you back to the portal, unhurt
    if (g.dim === 1 && b.y < -6 && g.alive) {
      const s = g.save.realmSpots?.[1];
      if (s) { g.teleport(s[0] + 0.5, s[1], s[2] + 0.5); g.ui.toast('✨ The stars caught you and carried you back!'); return; }
    }
    const fx = Math.floor(b.x), fz = Math.floor(b.z);
    let id = w.get(fx, Math.floor(b.y + 0.3), fz);
    if (!KINDS[id]) id = w.get(fx, Math.floor(b.y + 1.4), fz);
    if (!KINDS[id] || !g.alive) {
      this.needExit = false;
      this.t = Math.max(0, this.t - dt * 2);
      this.show(this.t / TRAVEL_TIME, id);
      return;
    }
    if (this.needExit) return;
    if (this.t === 0) sfx.portal();
    this.t += dt;
    this.show(this.t / TRAVEL_TIME, id);
    if (this.t >= TRAVEL_TIME) {
      const to = g.dim === 0 ? KINDS[id].dim : 0;
      if (g.dim === 0) g.save.home = [fx, Math.floor(b.y), fz];
      void this.travelTo(to);
    }
  }
  private show(k: number, id: number) {
    const el = this.fx;
    if (k <= 0.001) { if (el.style.opacity !== '0') el.style.opacity = '0'; return; }
    el.classList.toggle('warm', id === B.underglow_portal || (this.g.dim === 2 && !KINDS[id]));
    el.style.opacity = String(Math.min(1, k));
  }

  // ---------------------------------------------------------------- opening a portal
  /** A tap with the held item on a block: Spark Dust on a Diamond ring opens it. True if it did something. */
  tap(hit: Hit, heldId: number): boolean {
    if (heldId !== I.sparkdust || hit.id !== B.glimmer_block) return false;
    const g = this.g;
    if (this.openRing(hit.x, hit.y, hit.z, B.glimmer_portal)) {
      if (!g.creative) { const s = g.inv.held!; if (--s.n <= 0) g.inv.slots[g.inv.sel] = null; g.inv.changed(); }
      return true;
    }
    this.hint('Make a ring of Diamond blocks around an empty space (at least 1 wide and 2 tall), then tap the ring with Spark Dust.');
    return true;
  }
  private hint(t: string) { const now = performance.now(); if (now - this.hintT > 3000) { this.hintT = now; this.g.ui.toast(t); } }

  /** From a frame block: try the empty space next to it in both planes. */
  private openRing(x: number, y: number, z: number, portal: number): boolean {
    for (let ax = 0; ax < 2; ax++) for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [U, V] = PLANE[ax];
      const sx = x + U[0] * u + V[0] * v, sy = y + U[1] * u + V[1] * v, sz = z + U[2] * u + V[2] * v;
      const cells = this.inside(sx, sy, sz, ax, KINDS[portal].frame, -1);
      if (cells) { this.fill(cells, portal, ax); return true; }
    }
    return false;
  }
  /** The empty cells enclosed by a ring of `frame` in one plane, starting at (x, y, z); null if it isn't closed. */
  private inside(x: number, y: number, z: number, ax: number, frame: number, allow: number): number[][] | null {
    const w = this.g.world, [U, V] = PLANE[ax];
    const open = (id: number) => id === 0 || id === allow || (block(id).replaceable && id !== B.water);
    if (!open(w.get(x, y, z))) return null;
    const seen = new Set<string>([`${x},${y},${z}`]), cells: number[][] = [], q = [[x, y, z]];
    let minY = y, maxY = y;
    while (q.length) {
      const c = q.pop()!;
      cells.push(c);
      if (cells.length > MAX_INSIDE) return null;
      minY = Math.min(minY, c[1]); maxY = Math.max(maxY, c[1]);
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = [c[0] + U[0] * a + V[0] * b, c[1] + U[1] * a + V[1] * b, c[2] + U[2] * a + V[2] * b];
        const k = `${n[0]},${n[1]},${n[2]}`;
        if (seen.has(k)) continue;
        seen.add(k);
        if (n[1] < 0 || n[1] >= H || !w.isLoaded(n[0], n[2])) return null;
        const id = w.get(n[0], n[1], n[2]);
        if (id === frame) continue;
        if (!open(id)) return null; // something else in the ring: not a portal
        q.push(n);
      }
    }
    return maxY - minY >= 1 ? cells : null;
  }
  private fill(cells: number[][], portal: number, ax: number) {
    this.quiet = true;
    for (const [x, y, z] of cells) this.g.world.set(x, y, z, portal, ax);
    this.quiet = false;
    sfx.portal();
    this.g.ui.toast(portal === B.glimmer_portal ? '✨ The portal is open! Step in to visit the Glimmer Realm.' : '🍄 The Underglow portal is open! Step in to go down to the Underglow.');
  }

  /** Every local block change: a ring that loses a block closes; a glowshroom planted in a Glowcap ring opens it. */
  private onEdit(x: number, y: number, z: number, id: number) {
    if (this.quiet) return;
    const w = this.g.world;
    if (id === B.glowshroom && w.get(x, y - 1, z) === B.glowcap_bricks) {
      for (let ax = 0; ax < 2; ax++) {
        const cells = this.inside(x, y, z, ax, B.glowcap_bricks, B.glowshroom);
        if (cells) { this.fill(cells, B.underglow_portal, ax); return; }
      }
      this.hint('Close the ring of Glowcap Bricks all the way round (at least 1 wide and 2 tall) to wake the portal.');
      return;
    }
    if (KINDS[id]) return;
    // a block in the portal's own plane changed (its frame): the portal goes out
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const n = w.get(x + dx, y + dy, z + dz);
      if (!KINDS[n]) continue;
      const ax = w.getMeta(x + dx, y + dy, z + dz) & 1, N = NORMAL[ax];
      if (dx * N[0] + dy * N[1] + dz * N[2] !== 0) continue; // in front of or behind it: fine
      if (id === KINDS[n].frame) continue;
      this.close(x + dx, y + dy, z + dz, n);
    }
  }
  private close(x: number, y: number, z: number, portal: number) {
    const w = this.g.world, q = [[x, y, z]], seen = new Set<string>();
    this.quiet = true;
    while (q.length && seen.size < 100) {
      const [a, b, c] = q.pop()!;
      const k = `${a},${b},${c}`;
      if (seen.has(k) || w.get(a, b, c) !== portal) continue;
      seen.add(k);
      w.set(a, b, c, 0);
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) q.push([a + dx, b + dy, c + dz]);
    }
    this.quiet = false;
    sfx.fade();
  }

  // ---------------------------------------------------------------- travelling
  /** Moves the game to another dimension (saving this one first) and arrives next to a portal there. */
  async travelTo(to: number) {
    const g = this.g;
    if (this.busy || to === g.dim || !(to in REALM_NAMES)) return;
    this.busy = true;
    this.fx.classList.add('full'); this.fx.style.opacity = '1';
    const from = g.dim, b = g.body, net = g.net, guest = !!net?.isGuest;
    try {
      // where to come out: going home, at the portal you left from; going out, at the same x, z
      const target: [number, number, number] = to === 0 && g.save.home ? g.save.home : [Math.floor(b.x), Math.floor(b.y), Math.floor(b.z)];
      net?.flush();
      // a friend's game asks the host for the other world; the host (or you alone) saves this one first
      let got: Awaited<ReturnType<NonNullable<typeof net>['worldOf']>> = null;
      if (guest) {
        got = await net!.worldOf(to);
        if (!got) { g.ui.toast('The portal flickered... try again in a moment.'); this.needExit = true; this.t = 0; return; }
      } else {
        await saveWorld(g.snapshot(), g.world);
        if (net) await net.saveSides();
      }
      for (const k of [...g.renderer.meshes.keys()]) g.renderer.dropChunk(k);
      g.pets.travel(to); // pets following you come along (pets.ts)
      g.farming.putAllAway(); // farm animals wait here for you (farming.ts)
      g.ents.clear();
      g.ents.realm = to;
      g.world.reset(to);
      if (to) g.save.info.dim = to; else delete g.save.info.dim;
      if (got) {
        applyEdits(g.world, got.edits);
        for (const [k, e] of got.ents) g.world.entities.set(k, e);
      } else {
        await loadEdits(g.save.info.id, g.save, g.world);
        net?.hostMoving(from, to);
      }
      g.renderer.setRealmSky(null);
      const portal = to === 0 ? PORTAL_OF_DIM[from] : PORTAL_OF_DIM[to];
      const spot = this.arrive(target, portal, to);
      g.teleport(spot[0] + 0.5, spot[1], spot[2] + 0.5, spot[3]);
      if (to) { if (!g.save.realmSpots) g.save.realmSpots = {}; g.save.realmSpots[to] = [spot[0], spot[1], spot[2]]; }
      g.loadedOnce = false;
      this.needExit = true; this.t = 0;
      if (!guest) await saveWorld(g.snapshot(), g.world);
      g.ui.toast(to === 1 ? '✨ Welcome to the Glimmer Realm!' : to === 2 ? '🍄 Welcome to the Underglow!' : '🏡 Home again!');
      sfx.portal();
    } finally {
      this.busy = false;
      this.fx.classList.remove('full');
      this.fx.style.opacity = '0';
    }
  }

  /** Finds a portal of this kind near the target, or builds one on a safe platform. Returns where to stand [x, y, z, yaw]. */
  private arrive(target: [number, number, number], portal: number, dim: number): [number, number, number, number] {
    const w = this.g.world, [tx, , tz] = target;
    const ccx = Math.floor(tx / CS), ccz = Math.floor(tz / CS);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) w.load(ccx + dx, ccz + dz);
    // an old portal nearby: the lowest cell of the closest one
    let best: number[] | null = null, bestD = Infinity;
    for (let z = tz - 10; z <= tz + 10; z++) for (let x = tx - 10; x <= tx + 10; x++) {
      const c = w.chunks.get(ck(Math.floor(x / CS), Math.floor(z / CS)));
      if (!c) continue;
      for (let y = 1; y < Math.min(H - 1, c.top); y++) {
        if (w.get(x, y, z) !== portal || w.get(x, y - 1, z) === portal) continue;
        const d = Math.hypot(x - tx, z - tz, (y - target[1]) * 0.3);
        if (d < bestD) { bestD = d; best = [x, y, z]; }
      }
    }
    if (best) return this.standBy(best[0], best[1], best[2]);
    return this.build(tx, tz, portal, dim);
  }
  /** A spot to stand in front of (or behind) a portal cell, cleared and floored if need be. */
  private standBy(x: number, y: number, z: number): [number, number, number, number] {
    const w = this.g.world, ax = w.getMeta(x, y, z) & 1, N = NORMAL[ax];
    for (const s of [1, -1]) {
      const sx = x + N[0] * s, sz = z + N[2] * s;
      if (!isSolid[w.get(sx, y, sz)] && !isSolid[w.get(sx, y + 1, sz)] && isSolid[w.get(sx, y - 1, sz)]) return [sx, y, sz, yawToward(-N[0] * s, -N[2] * s)];
    }
    // nothing to stand on: make room on the +side
    const sx = x + N[0], sz = z + N[2];
    this.quiet = true;
    w.set(sx, y, sz, 0); w.set(sx, y + 1, sz, 0);
    if (!isSolid[w.get(sx, y - 1, sz)]) w.set(sx, y - 1, sz, platformOf(this.g.dim));
    this.quiet = false;
    return [sx, y, sz, yawToward(-N[0], -N[2])];
  }
  /** A new portal on a little platform: 2 wide and 3 tall inside, facing +z, with you standing in front. */
  private build(tx: number, tz: number, portal: number, dim: number): [number, number, number, number] {
    const w = this.g.world, frame = KINDS[portal].frame;
    const y = this.floorNear(tx, tz, dim);
    const pz = tz + 2;
    this.quiet = true;
    // room to stand, and a floor under it all
    for (let z = tz - 1; z <= tz + 3; z++) for (let x = tx - 2; x <= tx + 3; x++) {
      for (let k = 0; k <= 4; k++) if (isSolid[w.get(x, y + k, z)] || w.get(x, y + k, z) === B.water) w.set(x, y + k, z, 0);
      if (!isSolid[w.get(x, y - 1, z)]) w.set(x, y - 1, z, platformOf(dim));
    }
    // the ring and its shimmering middle
    for (let x = tx - 1; x <= tx + 2; x++) for (let k = -1; k <= 3; k++) {
      const edge = x === tx - 1 || x === tx + 2 || k === -1 || k === 3;
      w.set(x, y + k, pz, edge ? frame : portal, 0);
    }
    this.quiet = false;
    return [tx, y, tz, yawToward(0, 1)];
  }
  /** The y to stand at near a column: a floor with room above (realms), or the surface (overworld). */
  private floorNear(x: number, z: number, dim: number): number {
    const w = this.g.world;
    if (dim === 0) return Math.max(2, w.surface(x, z) + 1);
    const ok = (y: number) => isSolid[w.get(x, y - 1, z)] && !isSolid[w.get(x, y, z)] && !isSolid[w.get(x, y + 1, z)] && !isSolid[w.get(x, y + 2, z)] && w.get(x, y, z) !== B.water;
    if (dim === 2) { for (let y = 14; y < H - 6; y++) if (ok(y)) return y; return 30; }
    for (let y = H - 14; y > 4; y--) if (ok(y)) return y;
    return 40; // open void: the platform is built in mid air
  }
}

/** Yaw that looks along (dx, dz) (the camera looks down -z at yaw 0). */
const yawToward = (dx: number, dz: number) => Math.atan2(-dx, -dz);
const platformOf = (dim: number) => (dim === 1 ? B.palestone : dim === 2 ? B.duskstone : B.cobble);
