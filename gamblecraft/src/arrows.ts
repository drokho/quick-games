// Arrows from the bow: a light projectile with gravity that points along its flight, hits creatures
// (never players: no PvP), sticks into blocks, can be picked back up by walking over it (survival) and
// is gone after a minute. Only your own arrows are simulated and drawn: friends don't see them (v1).

import * as THREE from 'three';
import { isSolid } from './blocks';
import { Entities, Mob, Paint, Shape, Skin } from './entities';
import { lightAt } from './world/mesher';
import { World } from './world/world';

export interface Arrow {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  age: number; stuck: boolean; dmg: number; pickup: boolean;
  mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial;
}

let kit: { geo: THREE.BufferGeometry; tex: THREE.Texture } | null = null;
/** A stick with a stone tip and two crossed feathers, pointing along +z (Object3D.lookAt aims +z). */
export function arrowKit() {
  if (kit) return kit;
  const S = new Skin(64, 5);
  const fill = (c: number): Paint => p => p.rect(0, 0, p.w, p.h, c);
  const wood: Paint = p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.px(x, y, (x + y) % 4 ? 0xb88a52 : 0x9a6c3c); };
  const feather: Paint = p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.px(x, y, y < p.h / 3 ? 0xd8443a : 0xf4f4f0); };
  const geo = new Shape(S, 32)
    .box(0.045, 0.045, 0.62, 0, 0, -0.02, wood)
    .box(0.08, 0.08, 0.1, 0, 0, 0.32, { all: fill(0x8e8e96), py: fill(0xb4b4bc), ny: fill(0x5c5c66) })
    .box(0.16, 0.012, 0.16, 0, 0, -0.24, feather)
    .box(0.012, 0.16, 0.16, 0, 0, -0.24, feather)
    .build();
  kit = { geo, tex: S.tex };
  return kit;
}

export class Arrows {
  list: Arrow[] = [];
  /** The world (dim) these arrows are in: cleared when you go through a portal. */
  dim = 0;
  constructor(private world: World, private scene: THREE.Scene, private ents: Entities) {}

  shoot(x: number, y: number, z: number, dx: number, dy: number, dz: number, speed: number, dmg: number, pickup: boolean) {
    const k = arrowKit();
    const mat = new THREE.MeshBasicMaterial({ map: k.tex, vertexColors: true });
    const mesh = new THREE.Mesh(k.geo, mat);
    const a: Arrow = { x, y, z, vx: dx * speed, vy: dy * speed, vz: dz * speed, age: 0, stuck: false, dmg, pickup, mesh, mat };
    mesh.position.set(x, y, z);
    mesh.lookAt(x + dx, y + dy, z + dz);
    this.scene.add(mesh);
    this.list.push(a);
    // a few at most: the oldest stuck one goes first
    if (this.list.length > 48) this.remove(this.list.find(o => o.stuck) ?? this.list[0]);
  }
  remove(a: Arrow) {
    this.scene.remove(a.mesh);
    a.mat.dispose();
    const i = this.list.indexOf(a);
    if (i >= 0) this.list.splice(i, 1);
  }
  clear() { for (const a of [...this.list]) this.remove(a); }

  /** solid block at a point? */
  private solidAt(x: number, y: number, z: number) {
    return isSolid[this.world.get(Math.floor(x), Math.floor(y), Math.floor(z))];
  }

  update(dt: number, player: { x: number; y: number; z: number; alive: boolean }, daylight: number,
    onHit: (m: Mob, dmg: number, a: Arrow) => void, onLand: (a: Arrow) => void, onPickup: () => boolean) {
    for (const a of [...this.list]) {
      a.age += dt;
      if (a.age > 60 || a.y < -10) { this.remove(a); continue; }
      if (!a.stuck) {
        a.vy -= 18 * dt;
        const drag = Math.pow(0.99, dt * 60);
        a.vx *= drag; a.vy *= drag; a.vz *= drag;
        const len = Math.hypot(a.vx, a.vy, a.vz) * dt;
        const dx = a.vx * dt / len, dy = a.vy * dt / len, dz = a.vz * dt / len;
        // the first block on the way (sampled finely), then any creature nearer than it
        let tb = Infinity;
        for (let t = 0.06; t <= len + 1e-6; t += 0.06) if (this.solidAt(a.x + dx * t, a.y + dy * t, a.z + dz * t)) { tb = t; break; }
        if (tb === Infinity && this.solidAt(a.x + dx * len, a.y + dy * len, a.z + dz * len)) tb = len;
        const mr = this.ents.rayMob(a.x, a.y, a.z, dx, dy, dz, Math.min(len, tb));
        if (mr && !mr.mob.dead && mr.mob.fade < 0.5) { onHit(mr.mob, a.dmg, a); this.remove(a); continue; }
        if (tb !== Infinity) {
          // stick in: the tip a little way into the block
          const t = Math.max(0, tb - 0.22);
          a.x += dx * t; a.y += dy * t; a.z += dz * t;
          a.stuck = true;
          a.mesh.position.set(a.x, a.y, a.z);
          a.mesh.lookAt(a.x + dx, a.y + dy, a.z + dz);
          onLand(a);
        } else {
          a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz * dt;
          a.mesh.position.set(a.x, a.y, a.z);
          a.mesh.lookAt(a.x + a.vx, a.y + a.vy, a.z + a.vz);
        }
      } else {
        // the block it was in is gone: it drops
        const tipX = a.x, tipY = a.y, tipZ = a.z;
        const f = new THREE.Vector3(0, 0, 0.45).applyQuaternion(a.mesh.quaternion);
        if (!this.solidAt(tipX + f.x, tipY + f.y, tipZ + f.z)) { a.stuck = false; a.vx = 0; a.vy = -1; a.vz = 0; }
        // walk over it to pick it back up
        if (a.pickup && player.alive && Math.hypot(player.x - a.x, player.y + 0.9 - a.y, player.z - a.z) < 1.4 && onPickup()) { this.remove(a); continue; }
      }
      if ((Math.floor(a.age * 10) & 3) === 0 || a.age < 0.1) {
        const [sky, bl] = lightAt(this.world, a.x, a.y, a.z);
        a.mat.color.setScalar(Math.max(0.15, Math.max(sky * (0.2 + 0.8 * daylight), bl)));
      }
    }
  }
}
