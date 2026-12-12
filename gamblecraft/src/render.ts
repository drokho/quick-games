// Three.js side: the chunk meshes and their light shader, sky colours, fog, the sun and moon,
// the block outline and cracks, and resolution scaling for slower tablets.

import * as THREE from 'three';
import { atlas, tileCanvas } from './textures';
import { ChunkMesh, MeshData } from './world/mesher';
import { CS, H } from './world/gen';

const VERT = `
attribute vec4 lt;
uniform float fogNear;
uniform float fogFar;
varying vec2 vUv;
varying vec3 vLt;
varying float vFog;
void main() {
  vUv = uv;
  vLt = lt.xyz;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vFog = clamp((length(mv.xyz) - fogNear) / (fogFar - fogNear), 0.0, 1.0);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
uniform sampler2D map;
uniform float daylight;
uniform vec3 fogColor;
uniform float opacity;
uniform float cut;
varying vec2 vUv;
varying vec3 vLt;
varying float vFog;
void main() {
  vec4 c = texture2D(map, vUv);
  if (c.a < cut) discard;
  float s = vLt.x * 15.0 * daylight;
  float b = vLt.y * 15.0;
  float l = max(s, b);
  float bright = max(0.045, max(pow(0.8, 15.0 - s), pow(0.87, 15.0 - b)));
  vec3 warm = mix(vec3(1.0), vec3(1.12, 0.98, 0.78), clamp((b - s) / 8.0, 0.0, 1.0));
  vec3 col = c.rgb * bright * vLt.z * warm;
  gl_FragColor = vec4(mix(col, fogColor, vFog), opacity * c.a);
}`;

export class Renderer {
  three: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  tex: THREE.CanvasTexture;
  solidMat: THREE.ShaderMaterial;
  waterMat: THREE.ShaderMaterial;
  meshes = new Map<string, { solid?: THREE.Mesh; water?: THREE.Mesh }>();
  outline: THREE.LineSegments;
  cracks: THREE.Mesh;
  crackTex: THREE.CanvasTexture[] = [];
  sun: THREE.Mesh; moon: THREE.Mesh;
  skyColor = new THREE.Color();
  scale = 1;
  maxPixelRatio = 2;
  /** Things that follow the camera (the held item). */
  hand = new THREE.Group();

  constructor(public canvas: HTMLCanvasElement) {
    this.three = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false });
    this.three.setClearColor(0x87c8ff);
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.08, 400);
    this.scene.add(this.camera);
    this.camera.add(this.hand);

    this.tex = new THREE.CanvasTexture(atlas);
    this.tex.magFilter = THREE.NearestFilter;
    this.tex.minFilter = THREE.NearestFilter;
    this.tex.generateMipmaps = false;
    this.tex.colorSpace = THREE.NoColorSpace;
    const uniforms = () => ({
      map: { value: this.tex }, daylight: { value: 1 }, fogColor: { value: new THREE.Color(0x87c8ff) },
      fogNear: { value: 40 }, fogFar: { value: 60 }, opacity: { value: 1 }, cut: { value: 0.5 },
    });
    this.solidMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: uniforms() });
    this.waterMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: uniforms(), transparent: true, depthWrite: false });
    this.waterMat.uniforms.opacity.value = 0.72;
    this.waterMat.uniforms.cut.value = 0.0;

    // block outline
    const e = 0.004;
    const box = new THREE.BoxGeometry(1 + e * 2, 1 + e * 2, 1 + e * 2);
    this.outline = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6 }));
    this.outline.visible = false;
    this.scene.add(this.outline);
    // cracks while mining
    for (let s = 0; s < 5; s++) {
      const t = new THREE.CanvasTexture(tileCanvas(`crack_${s}`));
      t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
      this.crackTex.push(t);
    }
    this.cracks = new THREE.Mesh(new THREE.BoxGeometry(1.01, 1.01, 1.01), new THREE.MeshBasicMaterial({ map: this.crackTex[0], transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
    this.cracks.visible = false;
    this.scene.add(this.cracks);
    // sun and moon: flat squares far away that follow the camera
    const sq = new THREE.PlaneGeometry(1, 1);
    this.sun = new THREE.Mesh(sq, new THREE.MeshBasicMaterial({ color: 0xfff2a0, fog: false, depthWrite: false }));
    this.moon = new THREE.Mesh(sq, new THREE.MeshBasicMaterial({ color: 0xe8eeff, fog: false, depthWrite: false }));
    for (const m of [this.sun, this.moon]) { m.renderOrder = -1; m.frustumCulled = false; this.scene.add(m); }
  }

  resize(w: number, h: number) {
    const pr = Math.min(window.devicePixelRatio || 1, this.maxPixelRatio) * this.scale;
    this.three.setPixelRatio(pr);
    this.three.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setFog(dist: number) {
    for (const m of [this.solidMat, this.waterMat]) { m.uniforms.fogNear.value = dist * 0.55; m.uniforms.fogFar.value = dist * 0.95; }
    this.camera.far = dist + 40;
    this.camera.updateProjectionMatrix();
  }

  /** Sky colour and brightness for the time of day (0 = sunrise, 0.25 noon, 0.5 sunset, 0.75 midnight). */
  setTime(t: number, underwater: boolean) {
    const sunH = Math.sin(t * Math.PI * 2);
    const day = Math.max(0, Math.min(1, sunH * 2.2 + 0.5));
    const daylight = 0.2 + 0.8 * day;
    const dayC = new THREE.Color(0x8ecbff), nightC = new THREE.Color(0x0b1030), dusk = new THREE.Color(0xff9a5a);
    this.skyColor.copy(nightC).lerp(dayC, day);
    const duskAmt = Math.max(0, 1 - Math.abs(sunH) * 4) * 0.45;
    this.skyColor.lerp(dusk, duskAmt);
    if (underwater) this.skyColor.set(0x1d4f9a).multiplyScalar(0.4 + 0.6 * day);
    this.three.setClearColor(this.skyColor);
    for (const m of [this.solidMat, this.waterMat]) { m.uniforms.daylight.value = daylight; m.uniforms.fogColor.value.copy(this.skyColor); }
    // sun and moon positions around the camera
    const a = t * Math.PI * 2, r = 150;
    const cp = this.camera.position;
    this.sun.position.set(cp.x + Math.cos(a) * r, cp.y + Math.sin(a) * r, cp.z + 20);
    this.moon.position.set(cp.x - Math.cos(a) * r, cp.y - Math.sin(a) * r, cp.z + 20);
    this.sun.scale.setScalar(22); this.moon.scale.setScalar(16);
    this.sun.lookAt(cp); this.moon.lookAt(cp);
    return daylight;
  }

  setChunk(key: string, cx: number, cz: number, m: ChunkMesh) {
    this.dropChunk(key);
    const entry: { solid?: THREE.Mesh; water?: THREE.Mesh } = {};
    const make = (d: MeshData, mat: THREE.Material) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(d.uv, 2));
      g.setAttribute('lt', new THREE.BufferAttribute(d.light, 4, true));
      g.setIndex(new THREE.BufferAttribute(d.index, 1));
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx * CS + 8, H / 2, cz * CS + 8), Math.sqrt(8 * 8 * 2 + (H / 2) * (H / 2)));
      const mesh = new THREE.Mesh(g, mat);
      mesh.matrixAutoUpdate = false;
      this.scene.add(mesh);
      return mesh;
    };
    if (m.solid) entry.solid = make(m.solid, this.solidMat);
    if (m.water) { entry.water = make(m.water, this.waterMat); entry.water.renderOrder = 1; }
    this.meshes.set(key, entry);
  }
  dropChunk(key: string) {
    const e = this.meshes.get(key);
    if (!e) return;
    for (const m of [e.solid, e.water]) if (m) { this.scene.remove(m); m.geometry.dispose(); }
    this.meshes.delete(key);
  }
  /** How many triangles are drawn (for the stats corner). */
  tris() { return this.three.info.render.triangles; }

  showTarget(x: number, y: number, z: number, crack: number) {
    this.outline.visible = true;
    this.outline.position.set(x + 0.5, y + 0.5, z + 0.5);
    if (crack >= 0) {
      this.cracks.visible = true;
      this.cracks.position.copy(this.outline.position);
      (this.cracks.material as THREE.MeshBasicMaterial).map = this.crackTex[Math.min(4, crack)];
    } else this.cracks.visible = false;
  }
  hideTarget() { this.outline.visible = false; this.cracks.visible = false; }

  render() {
    // the world first, then the hand in its own pass so water, glass and fog never show through it
    const hv = this.hand.visible;
    this.hand.visible = false;
    this.three.render(this.scene, this.camera);
    if (!hv) return;
    this.hand.visible = true;
    this.three.autoClear = false;
    this.three.clearDepth();
    this.three.render(this.hand, this.camera);
    this.three.autoClear = true;
  }
}
