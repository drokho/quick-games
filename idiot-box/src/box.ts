// Box building blocks: a cardboard box with a hinged lid, labels, tape, and the prize that pops out.
import * as THREE from 'three';
import { mat, labelPlane } from './stage';

export interface BoxParts {
  group: THREE.Group;     // the whole box; drag-rotating turns this
  body: THREE.Mesh;
  lidPivot: THREE.Group;  // hinge along the back top edge: rotate .x negative to open
  lid: THREE.Mesh;
  w: number; h: number; d: number;
}

/** Tag a mesh (and its children) as a named part the input system reports. */
export function part<T extends THREE.Object3D>(o: T, name: string): T {
  o.userData.part = name;
  return o;
}

export function shadows(o: THREE.Object3D) {
  o.traverse(c => { if ((c as THREE.Mesh).isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  return o;
}

export function makeBox(o: { w?: number; h?: number; d?: number; color?: number; lidColor?: number; inside?: number } = {}): BoxParts {
  const w = o.w ?? 1.8, h = o.h ?? 1.3, d = o.d ?? 1.5, color = o.color ?? 0xd9a066;
  const group = new THREE.Group();
  const side = mat(color), inside = mat(o.inside ?? 0x5a3a20);
  // BoxGeometry material order: +x, -x, +y, -y, +z, -z; the top face shows the dark inside
  const body = part(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [side, side, inside, side, side, side]), 'box');
  body.position.y = h / 2;
  group.add(body);
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, h, -d / 2);
  const lid = part(new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.12, d + 0.08), mat(o.lidColor ?? color)), 'lid');
  lid.position.set(0, 0.06, d / 2);
  lidPivot.add(lid);
  group.add(lidPivot);
  // cardboard edge lines
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(body.geometry), new THREE.LineBasicMaterial({ color: 0x8a5a33, transparent: true, opacity: 0.45 }));
  body.add(edges);
  shadows(group);
  return { group, body, lidPivot, lid, w, h, d };
}

/** A label stuck on the front face of a box. */
export function frontLabel(b: BoxParts, lines: string[], o: { w?: number; h?: number; y?: number; bg?: string; fg?: string; border?: string } = {}) {
  const lw = o.w ?? b.w * 0.8, lh = o.h ?? b.h * 0.5;
  const p = labelPlane(lines, lw, lh, { bg: o.bg ?? '#fff7e6', fg: o.fg, border: o.border });
  p.position.set(0, o.y ?? b.h * 0.5, b.d / 2 + 0.006);
  b.group.add(p);
  return p;
}

/** A label on top of the lid (moves with the lid). */
export function lidLabel(b: BoxParts, lines: string[], o: { w?: number; h?: number; bg?: string; fg?: string } = {}) {
  const p = labelPlane(lines, o.w ?? b.w * 0.7, o.h ?? b.d * 0.4, { bg: o.bg ?? '#fff7e6', fg: o.fg });
  p.rotation.x = -Math.PI / 2;
  p.position.set(0, 0.125, b.d / 2);
  b.lidPivot.add(p);
  return p;
}

/** Packing tape over the lid's front edge. */
export function tape(b: BoxParts) {
  const t = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, b.d * 0.55), mat(0xc9b87a, { transparent: true, opacity: 0.85 }));
  t.position.set(0, 0.13, b.d * 0.78);
  b.lidPivot.add(t);
  const t2 = new THREE.Mesh(new THREE.BoxGeometry(0.42, b.h * 0.32, 0.02), mat(0xc9b87a, { transparent: true, opacity: 0.85 }));
  t2.position.set(0, b.h - b.h * 0.16, b.d / 2 + 0.012);
  b.group.add(t2);
  return [t, t2];
}

/** The gold star prize inside every box. */
export function makePrize() {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.16 : 0.38, a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 });
  geo.center();
  const star = new THREE.Mesh(geo, mat(0xffd23d, { emissive: 0x6a4a00 }));
  star.visible = false;
  return shadows(star);
}

export function easeOutBack(t: number) { const c = 1.7; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }
export function easeInOut(t: number) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
