// Creatures and dropped items. Farm animals wander and give food and materials; at night (and deep
// in dark caves) Gloomlings and Mudlumps come out, and they fade away in the morning sun.

import * as THREE from 'three';
import { B, block } from './blocks';
import { I, isBlockItem, itemDef } from './items';
import { Body, move, rayBox } from './physics';
import { faceTiles, itemCanvas, tileUV } from './textures';
import { lightAt } from './world/mesher';
import { World } from './world/world';
import { H } from './world/gen';
import { sfx } from './audio';

export type MobKind = 'sheep' | 'pig' | 'cow' | 'chicken' | 'gloomling' | 'mudlump';
interface MobDef { name: string; hp: number; w: number; h: number; speed: number; hostile: boolean; drops: [string, number, number][] }
export const MOBS: Record<MobKind, MobDef> = {
  sheep: { name: 'Sheep', hp: 8, w: 0.85, h: 1.25, speed: 1.1, hostile: false, drops: [['wool_white', 1, 2], ['raw_meat', 1, 1]] },
  pig: { name: 'Pig', hp: 10, w: 0.85, h: 0.9, speed: 1.1, hostile: false, drops: [['raw_meat', 1, 3]] },
  cow: { name: 'Cow', hp: 10, w: 0.9, h: 1.35, speed: 1, hostile: false, drops: [['raw_meat', 1, 2], ['leather', 0, 2]] },
  chicken: { name: 'Chicken', hp: 4, w: 0.45, h: 0.7, speed: 1.2, hostile: false, drops: [['raw_chicken', 1, 1], ['feather', 0, 2]] },
  gloomling: { name: 'Gloomling', hp: 10, w: 0.8, h: 0.8, speed: 2.6, hostile: true, drops: [['goo', 1, 2]] },
  mudlump: { name: 'Mudlump', hp: 16, w: 0.75, h: 1.7, speed: 1.7, hostile: true, drops: [['string', 0, 2], ['clay_ball', 0, 2]] },
};

export interface Mob {
  kind: MobKind; body: Body; yaw: number; hp: number; group: THREE.Group; mats: { m: THREE.MeshBasicMaterial; c: THREE.Color }[];
  legs: THREE.Object3D[]; walk: number; timer: number; dir: number; moving: boolean; flee: number; hurt: number;
  attackCd: number; fade: number; dead: boolean; id: number;
  /** Seconds until this creature makes its noise. */
  call?: number;
  /** Where the host says it is (guests only draw creatures; the host moves them). */
  tx?: number; ty?: number; tz?: number; tyaw?: number;
}
export interface Target { id: string; x: number; y: number; z: number; heldId: number; alive: boolean }
export const MOB_KINDS: MobKind[] = ['sheep', 'pig', 'cow', 'chicken', 'gloomling', 'mudlump'];
export interface Drop { id: number; n: number; d?: number; body: Body; mesh: THREE.Object3D; age: number; delay: number; mats: THREE.Material[] }

let nextMobId = 1;
const boxGeo = new THREE.BoxGeometry(1, 1, 1);

function part(g: THREE.Object3D, mats: Mob['mats'], color: number, w: number, h: number, d: number, x: number, y: number, z: number) {
  const c = new THREE.Color(color);
  const m = new THREE.MeshBasicMaterial({ color: c.clone() });
  mats.push({ m, c });
  const mesh = new THREE.Mesh(boxGeo, m);
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  g.add(mesh);
  return mesh;
}
/** A leg that swings from its top. */
function leg(g: THREE.Object3D, mats: Mob['mats'], color: number, w: number, h: number, x: number, y: number, z: number) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  part(pivot, mats, color, w, h, w, 0, -h / 2, 0);
  g.add(pivot);
  return pivot;
}

function build(kind: MobKind): { group: THREE.Group; mats: Mob['mats']; legs: THREE.Object3D[] } {
  const group = new THREE.Group(), mats: Mob['mats'] = [], legs: THREE.Object3D[] = [];
  const g = new THREE.Group(); // faces +z
  group.add(g);
  const eyes = (y: number, z: number, sep: number, color = 0x1a1a22, s = 0.1) => {
    part(g, mats, color, s, s, 0.02, -sep, y, z); part(g, mats, color, s, s, 0.02, sep, y, z);
  };
  switch (kind) {
    case 'sheep':
      part(g, mats, 0xf2f2f2, 0.85, 0.7, 1.1, 0, 0.8, 0);
      part(g, mats, 0xe6d7c8, 0.45, 0.45, 0.45, 0, 1.0, 0.68);
      part(g, mats, 0xf2f2f2, 0.55, 0.2, 0.3, 0, 1.25, 0.62);
      eyes(1.05, 0.91, 0.11);
      for (const [x, z] of [[-0.25, 0.35], [0.25, 0.35], [-0.25, -0.35], [0.25, -0.35]]) legs.push(leg(g, mats, 0xe6d7c8, 0.18, 0.45, x, 0.45, z));
      break;
    case 'pig':
      part(g, mats, 0xf4a6b8, 0.8, 0.55, 1.05, 0, 0.55, 0);
      part(g, mats, 0xf4a6b8, 0.55, 0.5, 0.45, 0, 0.7, 0.68);
      part(g, mats, 0xe58aa0, 0.28, 0.18, 0.08, 0, 0.62, 0.93);
      eyes(0.8, 0.91, 0.14);
      for (const [x, z] of [[-0.22, 0.32], [0.22, 0.32], [-0.22, -0.32], [0.22, -0.32]]) legs.push(leg(g, mats, 0xe58aa0, 0.2, 0.3, x, 0.3, z));
      break;
    case 'cow':
      part(g, mats, 0x7a4a2a, 0.9, 0.75, 1.25, 0, 0.95, 0);
      part(g, mats, 0xf4f0e8, 0.92, 0.35, 0.5, 0, 1.0, -0.15);
      part(g, mats, 0x7a4a2a, 0.55, 0.55, 0.45, 0, 1.2, 0.8);
      part(g, mats, 0xf0c8b0, 0.4, 0.22, 0.1, 0, 1.03, 1.05);
      part(g, mats, 0xf4f0e8, 0.1, 0.18, 0.1, -0.3, 1.52, 0.8); part(g, mats, 0xf4f0e8, 0.1, 0.18, 0.1, 0.3, 1.52, 0.8);
      eyes(1.28, 1.03, 0.15);
      for (const [x, z] of [[-0.27, 0.4], [0.27, 0.4], [-0.27, -0.4], [0.27, -0.4]]) legs.push(leg(g, mats, 0x5a3a20, 0.22, 0.58, x, 0.58, z));
      break;
    case 'chicken':
      part(g, mats, 0xfafafa, 0.4, 0.38, 0.5, 0, 0.42, 0);
      part(g, mats, 0xfafafa, 0.28, 0.32, 0.25, 0, 0.7, 0.22);
      part(g, mats, 0xf0a020, 0.14, 0.08, 0.14, 0, 0.66, 0.4);
      part(g, mats, 0xe03030, 0.06, 0.12, 0.12, 0, 0.88, 0.24);
      eyes(0.74, 0.35, 0.09, 0x1a1a22, 0.06);
      for (const x of [-0.1, 0.1]) legs.push(leg(g, mats, 0xf0a020, 0.06, 0.24, x, 0.24, 0));
      break;
    case 'gloomling':
      part(g, mats, 0x4a2a7a, 0.8, 0.7, 0.8, 0, 0.35, 0);
      part(g, mats, 0x6a3aaa, 0.6, 0.15, 0.6, 0, 0.75, 0);
      eyes(0.45, 0.41, 0.18, 0xffe060, 0.16);
      part(g, mats, 0x1a0a2a, 0.3, 0.06, 0.02, 0, 0.25, 0.41);
      break;
    case 'mudlump':
      part(g, mats, 0x6a4a2a, 0.75, 0.9, 0.55, 0, 1.0, 0);
      part(g, mats, 0x7a5a36, 0.6, 0.5, 0.5, 0, 1.65, 0);
      part(g, mats, 0x5a3a1e, 0.3, 0.25, 0.3, 0.28, 1.95, 0.05);
      eyes(1.7, 0.26, 0.13, 0x9aff7a, 0.12);
      legs.push(leg(g, mats, 0x5a3a1e, 0.22, 0.6, -0.2, 0.6, 0), leg(g, mats, 0x5a3a1e, 0.22, 0.6, 0.2, 0.6, 0));
      // arms reaching forward
      { const a = leg(g, mats, 0x6a4a2a, 0.18, 0.7, -0.48, 1.4, 0); a.rotation.x = -1.3; const b = leg(g, mats, 0x6a4a2a, 0.18, 0.7, 0.48, 1.4, 0); b.rotation.x = -1.3; }
      break;
  }
  return { group, mats, legs };
}

// ---------------------------------------------------------------- dropped item looks
const itemTexCache = new Map<number, THREE.CanvasTexture>();
function itemTex(id: number) {
  let t = itemTexCache.get(id);
  if (!t) {
    t = new THREE.CanvasTexture(itemCanvas(id));
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
    itemTexCache.set(id, t);
  }
  return t;
}
export function itemMesh(id: number, atlasTex: THREE.Texture): { mesh: THREE.Object3D; mats: THREE.Material[] } {
  if (isBlockItem(id) && ['cube', 'slab', 'cactus', 'bed', 'fence'].includes(block(id).shape)) {
    const g = new THREE.BoxGeometry(1, block(id).shape === 'slab' ? 0.5 : 1, 1);
    const f = faceTiles(id);
    // BoxGeometry face order: +x, -x, +y, -y, +z, -z (4 verts each)
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let face = 0; face < 6; face++) {
      const [u0, v0, u1, v1] = tileUV(face === 4 ? f[4] : f[face]);
      for (let k = 0; k < 4; k++) {
        const i = face * 4 + k;
        uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
      }
    }
    const m = new THREE.MeshBasicMaterial({ map: atlasTex, alphaTest: 0.5 });
    const mesh = new THREE.Mesh(g, m);
    mesh.scale.setScalar(0.28);
    return { mesh, mats: [m] };
  }
  const m = new THREE.MeshBasicMaterial({ map: itemTex(id), alphaTest: 0.5, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), m);
  return { mesh, mats: [m] };
}

// ---------------------------------------------------------------- the manager
export class Entities {
  mobs: Mob[] = [];
  drops: Drop[] = [];
  spawnTimer = 0;
  /** Guests: creatures are puppets moved by the host. */
  puppet = false;
  constructor(public world: World, public scene: THREE.Scene, public atlasTex: THREE.Texture) {}

  spawnMob(kind: MobKind, x: number, y: number, z: number, id?: number): Mob {
    const d = MOBS[kind];
    const { group, mats, legs } = build(kind);
    const mob: Mob = {
      kind, yaw: Math.random() * Math.PI * 2, hp: d.hp, group, mats, legs, walk: 0, timer: 0, dir: 0, moving: false, flee: 0, hurt: 0, attackCd: 0, fade: 0, dead: false, id: id ?? nextMobId++,
      body: { x, y, z, vx: 0, vy: 0, vz: 0, w: d.w, h: d.h, onGround: false, hitWall: false },
    };
    this.scene.add(group);
    this.mobs.push(mob);
    return mob;
  }
  removeMob(m: Mob) {
    m.dead = true;
    this.scene.remove(m.group);
    for (const x of m.mats) x.m.dispose();
  }

  drop(id: number, n: number, x: number, y: number, z: number, d?: number, vel?: [number, number, number], delay = 0.4) {
    if (!id || n <= 0) return;
    // join a nearby pile of the same thing
    for (const o of this.drops) {
      if (o.id === id && !itemDef(id).tool && !itemDef(id).armor && Math.abs(o.body.x - x) < 0.8 && Math.abs(o.body.y - y) < 0.8 && Math.abs(o.body.z - z) < 0.8 && o.n + n <= 64) { o.n += n; return; }
    }
    const { mesh, mats } = itemMesh(id, this.atlasTex);
    const r = () => (Math.random() - 0.5) * 2;
    const body: Body = { x, y, z, vx: vel ? vel[0] : r() * 1.2, vy: vel ? vel[1] : 3, vz: vel ? vel[2] : r() * 1.2, w: 0.25, h: 0.25, onGround: false, hitWall: false };
    this.scene.add(mesh);
    this.drops.push({ id, n, d, body, mesh, age: 0, delay, mats });
  }
  removeDrop(o: Drop) {
    this.scene.remove(o.mesh);
    for (const m of o.mats) m.dispose();
    this.drops.splice(this.drops.indexOf(o), 1);
  }
  dropLoot(kind: MobKind, x: number, y: number, z: number) {
    for (const [key, lo, hi] of MOBS[kind].drops) {
      const n = lo + Math.floor(Math.random() * (hi - lo + 1));
      if (n > 0) this.drop(I[key], n, x, y + 0.5, z);
    }
  }

  /** The creature a ray hits first (and how far away). */
  rayMob(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): { mob: Mob; dist: number } | null {
    let best: { mob: Mob; dist: number } | null = null;
    for (const m of this.mobs) {
      const b = m.body, r = b.w / 2;
      const t = rayBox(ox, oy, oz, dx, dy, dz, b.x - r, b.y, b.z - r, b.x + r, b.y + b.h, b.z + r);
      if (t !== null && t <= max && (!best || t < best.dist)) best = { mob: m, dist: t };
    }
    return best;
  }

  update(dt: number, targets: Target[], daylight: number, hostileCap: number,
    onAttack: (dmg: number, from: Mob, target: string) => void, onPickup: (o: Drop) => boolean) {
    const w = this.world, player = targets[0];
    if (this.puppet) this.puppets(dt, daylight);
    // creatures call out now and then when you're near
    if (player) for (const m of this.mobs) {
      m.call = (m.call ?? 3 + Math.random() * 15) - dt;
      if (m.call > 0) continue;
      m.call = 8 + Math.random() * 14;
      const dd = Math.hypot(player.x - m.body.x, player.y - m.body.y, player.z - m.body.z);
      if (dd < 18 && !m.dead && m.fade < 0.5) sfx.mobIdle(m.kind, dd);
    }
    // ---- spawning
    this.spawnTimer -= dt;
    if (!this.puppet && this.spawnTimer <= 0) {
      this.spawnTimer = 2.5;
      const passive = this.mobs.filter(m => !MOBS[m.kind].hostile).length;
      const hostile = this.mobs.length - passive;
      if (passive < 10) this.trySpawnPassive(player);
      if (hostile < hostileCap) this.trySpawnHostile(player, daylight);
    }
    // ---- creatures
    if (!this.puppet) for (const m of this.mobs) {
      const d = MOBS[m.kind], b = m.body;
      const dist0 = Math.hypot(player.x - b.x, player.z - b.z);
      if (dist0 > 72 || b.y < -10) { this.removeMob(m); continue; }
      // hostile creatures go after whoever is nearest
      let tgt = player;
      if (d.hostile) for (const t of targets) if (t.alive && Math.hypot(t.x - b.x, t.z - b.z) < Math.hypot(tgt.x - b.x, tgt.z - b.z) || !tgt.alive) tgt = t;
      const dx = tgt.x - b.x, dz = tgt.z - b.z, dist = Math.hypot(dx, dz);
      if (!w.isLoaded(Math.floor(b.x), Math.floor(b.z))) continue;
      m.timer -= dt; m.hurt = Math.max(0, m.hurt - dt); m.attackCd -= dt; m.flee -= dt;
      let speed = 0;
      if (d.hostile) {
        // morning sun makes them fade away
        if (daylight > 0.75 && w.skyAt(Math.floor(b.x), Math.floor(b.y + b.h), Math.floor(b.z))) m.fade += dt * 0.5;
        if (m.fade >= 1) { this.removeMob(m); continue; }
        if (tgt.alive && dist < 18 && Math.abs(tgt.y - b.y) < 8) {
          m.dir = Math.atan2(dx, dz); m.moving = true;
          speed = d.speed;
          if (m.kind === 'gloomling') {
            // hops toward you
            if (b.onGround && m.timer <= 0) { b.vy = 6.5; m.timer = 0.9; }
            if (b.onGround) speed = 0;
          }
          if (dist < d.w / 2 + 0.75 && Math.abs(tgt.y - b.y) < 1.6 && m.attackCd <= 0) {
            m.attackCd = 1.1;
            onAttack(m.kind === 'mudlump' ? 3 : 2, m, tgt.id);
          }
        } else if (m.timer <= 0) { m.timer = 2 + Math.random() * 4; m.moving = Math.random() < 0.5; m.dir = Math.random() * Math.PI * 2; }
        if (!m.moving && dist >= 18) speed = 0;
        else if (speed === 0 && m.moving && m.kind !== 'gloomling') speed = d.speed * 0.5;
      } else {
        const tempting = player.alive && dist0 < 9 && dist0 > 1.8 && dist < 9 && dist > 1.8 && ((m.kind === 'chicken' && player.heldId === I.seeds) || (m.kind !== 'chicken' && player.heldId === I.wheat_item));
        if (m.flee > 0) { speed = d.speed * 2; m.moving = true; }
        else if (tempting) { m.dir = Math.atan2(player.x - b.x, player.z - b.z); m.moving = true; speed = d.speed; }
        else {
          if (m.timer <= 0) { m.timer = 2 + Math.random() * 5; m.moving = Math.random() < 0.45; m.dir = Math.random() * Math.PI * 2; }
          speed = m.moving ? d.speed * 0.6 : 0;
        }
      }
      // turn smoothly toward where it's going
      let dy = m.dir - m.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      m.yaw += dy * Math.min(1, dt * 6);
      const inWater = w.get(Math.floor(b.x), Math.floor(b.y + 0.3), Math.floor(b.z)) === B.water;
      const k = b.onGround ? 1 : 0.3;
      const tx = Math.sin(m.dir) * speed, tz = Math.cos(m.dir) * speed;
      b.vx += (tx - b.vx) * Math.min(1, dt * 8 * k);
      b.vz += (tz - b.vz) * Math.min(1, dt * 8 * k);
      if (inWater) { b.vy = Math.min(b.vy + 20 * dt, 2.2); b.vx *= 0.8; b.vz *= 0.8; }
      else b.vy -= 26 * dt;
      b.vy = Math.max(b.vy, -40);
      move(w, b, dt, 0.55);
      if (b.hitWall && b.onGround && speed > 0) b.vy = 7.2;
      // ledges: passive animals don't walk off cliffs on purpose (simple: just let them)
      m.walk += Math.hypot(b.vx, b.vz) * dt * 3.2;
      const swing = Math.sin(m.walk) * Math.min(1, Math.hypot(b.vx, b.vz)) * 0.7;
      m.legs.forEach((l, i) => { l.rotation.x = i % 2 === (i < 2 ? 0 : 1) ? swing : -swing; });
      if (m.kind === 'mudlump') { m.legs[0].rotation.x = swing; m.legs[1].rotation.x = -swing; }
      m.group.position.set(b.x, b.y, b.z);
      m.group.rotation.y = m.yaw;
      if (m.kind === 'gloomling') m.group.scale.set(1 + (b.onGround ? 0.1 : -0.05), b.onGround ? 0.85 : 1.1, 1 + (b.onGround ? 0.1 : -0.05));
      // light it like the world around it
      const [sky, bl] = lightAt(w, b.x, b.y + b.h * 0.6, b.z);
      const br = Math.max(0.12, Math.max(sky * (0.2 + 0.8 * daylight), bl));
      for (const x of m.mats) {
        x.m.color.copy(x.c).multiplyScalar(br);
        if (m.hurt > 0) x.m.color.lerp(new THREE.Color(0xff3030), 0.55);
        if (m.fade > 0) { x.m.transparent = true; x.m.opacity = 1 - m.fade; }
      }
    }
    this.mobs = this.mobs.filter(m => !m.dead);

    // ---- dropped items
    for (const o of [...this.drops]) {
      o.age += dt; o.delay -= dt;
      const b = o.body;
      if (o.age > 300 || b.y < -10) { this.removeDrop(o); continue; }
      const inWater = w.get(Math.floor(b.x), Math.floor(b.y), Math.floor(b.z)) === B.water;
      b.vy = inWater ? Math.min(b.vy + 12 * dt, 1) : b.vy - 18 * dt;
      if (b.onGround) { b.vx *= 0.85; b.vz *= 0.85; }
      move(w, b, dt);
      // pull toward the player when close, then pick up
      const px = player.x - b.x, py = player.y + 0.8 - b.y, pz = player.z - b.z;
      const pd = Math.hypot(px, py, pz);
      if (player.alive && o.delay <= 0 && pd < 2.2) {
        if (pd < 0.9) { if (onPickup(o)) { this.removeDrop(o); continue; } }
        else { b.vx = px / pd * 5; b.vz = pz / pd * 5; b.vy = py / pd * 5; }
      }
      o.mesh.position.set(b.x, b.y + 0.18 + Math.sin(o.age * 2.5) * 0.06, b.z);
      o.mesh.rotation.y = o.age * 1.6;
      const [sky, bl] = lightAt(w, b.x, b.y + 0.3, b.z);
      const br = Math.max(0.15, Math.max(sky * (0.2 + 0.8 * daylight), bl));
      for (const m of o.mats) (m as THREE.MeshBasicMaterial).color.setScalar(br);
    }
  }

  /** Guests: glide each creature to where the host says it is. */
  private puppets(dt: number, daylight: number) {
    const k = Math.min(1, dt * 8);
    for (const m of this.mobs) {
      const b = m.body;
      if (m.tx === undefined) continue;
      const ox = b.x, oz = b.z;
      b.x += (m.tx - b.x) * k; b.y += (m.ty! - b.y) * k; b.z += (m.tz! - b.z) * k;
      let dy = m.tyaw! - m.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
      m.yaw += dy * k;
      const sp = Math.hypot(b.x - ox, b.z - oz) / Math.max(dt, 1e-3);
      m.walk += sp * dt * 3.2;
      const swing = Math.sin(m.walk) * Math.min(1, sp) * 0.7;
      m.legs.forEach((l, i) => { l.rotation.x = i % 2 === (i < 2 ? 0 : 1) ? swing : -swing; });
      m.hurt = Math.max(0, m.hurt - dt);
      m.group.position.set(b.x, b.y, b.z);
      m.group.rotation.y = m.yaw;
      const [sky, bl] = lightAt(this.world, b.x, b.y + b.h * 0.6, b.z);
      const br = Math.max(0.12, Math.max(sky * (0.2 + 0.8 * daylight), bl));
      for (const x of m.mats) {
        x.m.color.copy(x.c).multiplyScalar(br);
        if (m.hurt > 0) x.m.color.lerp(new THREE.Color(0xff3030), 0.55);
        if (m.fade > 0) { x.m.transparent = true; x.m.opacity = 1 - m.fade; }
      }
    }
  }
  /** Guests: the host's list of creatures [id, kind, x, y, z, yaw, fade]. */
  applyMobs(list: number[][]) {
    const seen = new Set<number>();
    for (const r of list) {
      if (!Array.isArray(r) || r.length < 7 || !r.every(Number.isFinite)) continue;
      const [id, k, x, y, z, yaw, fade] = r;
      const kind = MOB_KINDS[k];
      if (!kind) continue;
      seen.add(id);
      let m = this.mobs.find(q => q.id === id);
      if (!m) { m = this.spawnMob(kind, x, y, z, id); m.yaw = yaw; }
      m.tx = x; m.ty = y; m.tz = z; m.tyaw = yaw; m.fade = fade;
    }
    for (const m of [...this.mobs]) if (!seen.has(m.id)) this.removeMob(m);
    this.mobs = this.mobs.filter(m => !m.dead);
  }
  /** Host: what to send guests. */
  mobList(): number[][] {
    const r = (v: number) => Math.round(v * 100) / 100;
    return this.mobs.map(m => [m.id, MOB_KINDS.indexOf(m.kind), r(m.body.x), r(m.body.y), r(m.body.z), r(m.yaw), r(m.fade)]);
  }

  private trySpawnPassive(p: { x: number; z: number }) {
    const w = this.world;
    const a = Math.random() * Math.PI * 2, r = 20 + Math.random() * 24;
    const x = Math.floor(p.x + Math.cos(a) * r), z = Math.floor(p.z + Math.sin(a) * r);
    if (!w.isLoaded(x, z)) return;
    const y = w.surface(x, z);
    const g = w.get(x, y, z);
    if (g !== B.grass && g !== B.snowy_grass) return;
    if (w.get(x, y + 1, z) !== 0 && !block(w.get(x, y + 1, z)).replaceable) return;
    const kinds: MobKind[] = ['sheep', 'pig', 'cow', 'chicken'];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    const n = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) this.spawnMob(kind, x + 0.5 + (Math.random() - 0.5), y + 1.05, z + 0.5 + (Math.random() - 0.5));
  }
  private trySpawnHostile(p: { x: number; y: number; z: number }, daylight: number) {
    const w = this.world;
    const a = Math.random() * Math.PI * 2, r = 14 + Math.random() * 18;
    const x = Math.floor(p.x + Math.cos(a) * r), z = Math.floor(p.z + Math.sin(a) * r);
    if (!w.isLoaded(x, z)) return;
    const top = w.surface(x, z);
    // at night on the surface; any time deep in dark caves
    const night = daylight < 0.4;
    const tryY = night && Math.random() < 0.6 ? top + 1 : Math.floor(4 + Math.random() * Math.max(1, top - 8));
    if (tryY <= 1 || tryY >= H - 2) return;
    if (w.get(x, tryY, z) !== 0 || w.get(x, tryY + 1, z) !== 0 || !block(w.get(x, tryY - 1, z)).solid) return;
    if (w.get(x, tryY - 1, z) === B.water) return;
    const [sky, bl] = lightAt(w, x + 0.5, tryY + 0.5, z + 0.5);
    if (bl > 0.25) return;
    if (sky > 0.5 && !night) return;
    if (Math.hypot(x - p.x, z - p.z) < 12) return;
    this.spawnMob(Math.random() < 0.55 ? 'gloomling' : 'mudlump', x + 0.5, tryY + 0.02, z + 0.5);
  }

  clear() {
    for (const m of this.mobs) this.removeMob(m);
    this.mobs = [];
    for (const o of [...this.drops]) this.removeDrop(o);
  }
}
