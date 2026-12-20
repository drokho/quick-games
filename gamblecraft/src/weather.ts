// Clouds and weather: a drifting layer of blocky clouds lit by the time of day, and clear spells,
// rain (snow in snowy places) and thunderstorms that come and go.
//
// The host's game picks the weather and saves it with the world; friends get it with the time of day
// (net.ts). Everything is cheap for old tablets: the clouds are one mesh worked out per corner, the rain
// is one reusable buffer of a few hundred drops drawn in one go, and nothing is allocated per frame.
// Storms only flash and rumble: no fire, no damage, no change to creatures.

import * as THREE from 'three';
import type { Renderer } from './render';
import type { World } from './world/world';
import { B } from './blocks';
import { rainLevel, thunder } from './audio';

export const CLEAR = 0, RAIN = 1, STORM = 2;
/** Saved with the world and sent to friends: [kind, seconds until it changes]. */
export type WeatherSave = [number, number];

// ---------------------------------------------------------------- clouds
// Puffy blocky clouds: a grid of small cells, each a box whose height comes from how cloudy that spot
// is, so a cloud is a stepped dome with a flat-ish base that sags a little under its thick middle.
// The heights are worked out in the vertex shader from the cover (which rises in the rain), so
// the clouds swell and spread as the weather turns without rebuilding anything. Colour is per corner
// too: lit tops, a darker belly (peach over grey-lilac at sunset), thin edges fainter than the middle.
const CELLS = 56, CELL = 6, TILE = CELLS * CELL; // the cloud pattern repeats every 336 blocks
const CLOUD_Y = 122; // well above the world (80 high)
const TOP_H = 6, BELLY = 2; // how far the thickest middles rise and sag

const CLOUD_VERT = `
attribute vec3 cl;
attribute vec2 ls;
uniform float drift;
uniform float cover;
uniform float alpha;
uniform vec3 cloudCol;
uniform vec3 baseCol;
uniform vec3 fogCol;
uniform vec3 zenithCol;
uniform vec3 hazeCol;
uniform vec3 sunDir;
uniform float sunVis;
varying vec4 vC;
float thick(float v) { return clamp((v - cover) * 6.0, 0.0, 1.0); }
// the top and bottom of a cell (0 for a clear one, so a cloud's sides reach down to its edge)
float topY(float v) { return step(cover, v) * (1.0 + sqrt(thick(v)) * ${TOP_H.toFixed(1)}); }
float botY(float v) { return -step(cover, v) * thick(v) * ${BELLY.toFixed(1)}; }
void main() {
  float show = step(cover, cl.z);
  // a cell that's clear sky now: nothing to draw (off screen, skipping the rest)
  if (show < 0.5) { vC = vec4(0.0); gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  // ls.x: which height this corner sits at (1 the top of this cell, -1 its bottom)
  float y = ls.x > 0.0 ? topY(cl.z) : botY(cl.z);
  // the cells wrap around the camera, so the layer never ends
  vec2 rel = mod(cl.xy + vec2(drift, drift * 0.35) - cameraPosition.xz + ${TILE / 2}.0, ${TILE}.0) - ${TILE / 2}.0;
  vec3 wp = vec3(cameraPosition.x + rel.x, ${CLOUD_Y}.0 + y, cameraPosition.z + rel.y) + vec3(position.x, 0.0, position.z) * show;
  float d = length(wp.xz - cameraPosition.xz);
  float fade = smoothstep(${Math.round(TILE * 0.2)}.0, ${Math.round(TILE * 0.48)}.0, d);
  // lit from above: the higher the corner, the more it takes the top colour; ls.y shades each side
  float lit = clamp((y + ${BELLY.toFixed(1)}) / ${(TOP_H + BELLY - 2).toFixed(1)}, 0.0, 1.0);
  vec3 col = mix(baseCol, cloudCol, lit * lit * (3.0 - 2.0 * lit)) * ls.y;
  // far away they melt into the sky behind them (worked out like the sky's own gradient), and only
  // turn see-through at the very end, so the boxes never show through each other
  vec3 dir = normalize(wp - cameraPosition);
  float toSun = max(dot(dir, sunDir), 0.0); toSun *= toSun; toSun *= toSun;
  vec3 sky = mix(fogCol, zenithCol, sqrt(clamp(dir.y, 0.0, 1.0))) + hazeCol * (toSun * toSun * 0.45 * sunVis);
  // thin cells (the edges) are a little see-through, so the outline is softer than a hard sheet
  float soft = 0.8 + 0.2 * smoothstep(0.0, 0.15, thick(cl.z));
  vC = vec4(mix(col, sky, min(1.0, fade + d * 0.0015)), alpha * soft * (1.0 - smoothstep(0.7, 1.0, fade)) * show);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  // past the far end of the view: keep it, just behind everything else (like the sky)
  gl_Position.z = min(gl_Position.z, gl_Position.w * 0.99999);
}`;
const CLOUD_FRAG = `
varying vec4 vC;
void main() { gl_FragColor = vC; }`;

/** Smooth random values that repeat every `p` steps (so the cloud pattern tiles). */
function tiledNoise(p: number, seed: number) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const v = new Float32Array(p * p);
  for (let i = 0; i < v.length; i++) v[i] = rnd();
  return (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const at = (a: number, b: number) => v[(((b % p) + p) % p) * p + (((a % p) + p) % p)];
    const top = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * sx;
    const bot = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * sx;
    return top + (bot - top) * sy;
  };
}

function cloudGeometry() {
  const big = tiledNoise(CELLS / 8, 4242), mid = tiledNoise(CELLS / 4, 777), fine = tiledNoise(CELLS / 2, 9001);
  const val = new Float32Array(CELLS * CELLS);
  for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) {
    val[j * CELLS + i] = big(i / 8, j / 8) * 0.56 + mid(i / 4, j / 4) * 0.3 + fine(i / 2, j / 2) * 0.14;
  }
  const at = (i: number, j: number) => val[(((j % CELLS) + CELLS) % CELLS) * CELLS + (((i % CELLS) + CELLS) % CELLS)];
  const MIN = 0.47; // the thickest the clouds ever get (in storms)
  const pos: number[] = [], cl: number[] = [], ls: number[] = [], index: number[] = [];
  const h = CELL / 2;
  // c: four corners [x, level, z] (level as in the shader's ls.x)
  const quad = (cx: number, cz: number, a: number, shade: number, c: number[]) => {
    const n = pos.length / 3;
    for (let k = 0; k < 12; k += 3) { pos.push(c[k], 0, c[k + 2]); ls.push(c[k + 1], shade); cl.push(cx, cz, a); }
    index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  // a side: this cell's full height (the part beside a thinner cloud cell is hidden inside it)
  const side = (cx: number, cz: number, v: number, shade: number, x0: number, z0: number, x1: number, z1: number) =>
    quad(cx, cz, v, shade, [x0, -1, z0, x1, -1, z1, x1, 1, z1, x0, 1, z0]);
  for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) {
    const v = at(i, j);
    if (v < MIN) continue;
    const cx = i * CELL + h, cz = j * CELL + h;
    quad(cx, cz, v, 1, [-h, 1, -h, -h, 1, h, h, 1, h, h, 1, -h]); // top
    quad(cx, cz, v, 0.92, [-h, -1, -h, h, -1, -h, h, -1, h, -h, -1, h]); // bottom
    // sides only where the next cell is lower (it may be clear when this one is cloud)
    const e = at(i + 1, j), w = at(i - 1, j), s = at(i, j + 1), nn = at(i, j - 1);
    // (corners in the order that faces outward)
    if (e < v) side(cx, cz, v, 0.97, h, h, h, -h);
    if (w < v) side(cx, cz, v, 0.9, -h, -h, -h, h);
    if (s < v) side(cx, cz, v, 0.93, -h, h, h, h);
    if (nn < v) side(cx, cz, v, 0.99, h, -h, -h, -h);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('cl', new THREE.Float32BufferAttribute(cl, 3));
  g.setAttribute('ls', new THREE.Float32BufferAttribute(ls, 2));
  g.setIndex(index);
  return g;
}

// ---------------------------------------------------------------- rain and snow
// Each drop is one instance of a little square: [x, top, z, start time] and [floor, kind, seed, alive].
// The falling is worked out on the graphics chip; the game only picks a new spot when a drop is done.
const PRECIP_VERT = `
attribute vec4 pa;
attribute vec4 pb;
uniform float now;
uniform float rings;
uniform vec3 rainCol;
uniform vec3 snowCol;
varying vec2 vUv;
varying float vKind;
varying vec4 vC;
void main() {
  float age = now - pa.w;
  float snow = step(0.5, pb.y) * (1.0 - step(1.5, pb.y));
  float water = step(1.5, pb.y);
  float speed = mix(16.0, 2.4, snow);
  float y = pa.y - age * speed;
  vec3 p = vec3(pa.x + snow * sin(age * 1.7 + pb.z * 6.28) * 0.5, y, pa.z + snow * cos(age * 1.3 + pb.z * 4.0) * 0.5);
  vec2 c = position.xy;
  vec3 wp;
  float a = pb.w;
  vKind = snow;
  if (y > pb.x) {
    // falling: a thin streak (rain) or a flake (snow) turned to face you
    vec3 t = cameraPosition - p;
    vec3 side = normalize(vec3(t.z, 0.0, -t.x) + 0.0001);
    wp = snow > 0.5 ? p + side * c.x * 0.07 + vec3(0.0, c.y * 0.07, 0.0)
                    : p + side * c.x * 0.022 + vec3(0.0, (c.y + 1.0) * 0.45, 0.0);
    a *= snow > 0.5 ? 0.9 : 0.42 * (c.y * 0.35 + 0.65);
  } else {
    // landed in water: a ring that spreads and fades
    float g = (pb.x - y) / speed / 0.45;
    wp = vec3(pa.x, pb.x + 0.01, pa.z) + vec3(c.x, 0.0, c.y) * (0.1 + g * 0.32);
    a *= water * rings * (1.0 - g) * step(g, 1.0) * 0.45;
    vKind = 2.0;
  }
  float d = distance(wp, cameraPosition);
  a *= (1.0 - smoothstep(11.0, 15.0, d)) * smoothstep(0.7, 2.2, d);
  vUv = c;
  vC = vec4(snow > 0.5 ? snowCol : rainCol, a);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  if (a <= 0.003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // nothing to draw: off screen
}`;
const PRECIP_FRAG = `
varying vec2 vUv;
varying float vKind;
varying vec4 vC;
void main() {
  float r = length(vUv);
  float a = vKind > 1.5 ? smoothstep(0.55, 0.75, r) * (1.0 - smoothstep(0.85, 1.0, r))
          : vKind > 0.5 ? 1.0 - smoothstep(0.4, 1.0, r) : 1.0 - abs(vUv.x);
  gl_FragColor = vec4(vC.rgb, vC.a * a);
}`;

/** Additive blending that leaves the glow mark (alpha) of what's behind alone, like the water. */
const keepAlpha = {
  transparent: true, depthWrite: false, blending: THREE.CustomBlending,
  blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
} as const;

const toward = (v: number, t: number, step: number) => (v < t ? Math.min(t, v + step) : Math.max(t, v - step));
const C = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
const STORM_GREY = C(0.42, 0.45, 0.5), FLASH = C(0.85, 0.9, 1.05);

export class Weather {
  kind = CLEAR;
  /** Seconds until the weather changes (the host counts down; friends are told). */
  left = 300;
  /** How rainy and how stormy it is now (fade slowly toward the kind). */
  rain = 0; storm = 0;
  /** Settings: weather off shows clear skies (the host still keeps the weather going for friends). */
  on = true;
  private flash = 0; private flashT = 8; private boomT = -1; private boomNear = 0;
  private clock = 0;
  private drift = 0;
  private clouds: THREE.Mesh;
  private cloudU = {
    drift: { value: 0 }, cover: { value: 0.55 }, alpha: { value: 0.82 }, cloudCol: { value: new THREE.Color(1, 1, 1) }, baseCol: { value: new THREE.Color() }, fogCol: { value: new THREE.Color() },
  };
  // rain and snow
  private precip: THREE.Mesh;
  private pg: THREE.InstancedBufferGeometry;
  private pa: THREE.InstancedBufferAttribute; private pb: THREE.InstancedBufferAttribute;
  private die: Float32Array;
  private max = 0; private count = 0;
  private precipU = { now: { value: 0 }, rings: { value: 1 }, rainCol: { value: new THREE.Color() }, snowCol: { value: new THREE.Color() } };
  private soundT = 0; private roofed = false; private here = 1;
  private tmp = new THREE.Color();

  constructor(private r: Renderer, private world: World, save?: unknown) {
    this.load(save);
    this.clouds = new THREE.Mesh(cloudGeometry(), new THREE.ShaderMaterial({
      vertexShader: CLOUD_VERT, fragmentShader: CLOUD_FRAG, ...keepAlpha, depthWrite: true,
      uniforms: { ...this.cloudU, zenithCol: r.uniforms.zenithCol, hazeCol: r.uniforms.hazeCol, sunDir: r.uniforms.sunDir, sunVis: r.uniforms.sunVis },
    }));
    this.clouds.frustumCulled = false; this.clouds.renderOrder = 11; this.clouds.matrixAutoUpdate = false;
    r.scene.add(this.clouds);

    const MAX = 640;
    const g = this.pg = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.pa = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.pb = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('pa', this.pa); g.setAttribute('pb', this.pb);
    g.instanceCount = 0;
    this.die = new Float32Array(MAX);
    this.precip = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: PRECIP_VERT, fragmentShader: PRECIP_FRAG, uniforms: this.precipU, ...keepAlpha, side: THREE.DoubleSide }));
    this.precip.frustumCulled = false; this.precip.renderOrder = 12; this.precip.matrixAutoUpdate = false;
    this.precip.visible = false;
    r.scene.add(this.precip);
    this.quality(true);
  }

  /** A saved [kind, left], from an old save (nothing: clear) or from the host. */
  load(s: unknown) {
    const a = Array.isArray(s) ? s : [];
    const k = Number(a[0]), l = Number(a[1]);
    this.kind = k === RAIN || k === STORM ? k : CLEAR;
    this.left = Number.isFinite(l) && l > 0 && l < 3600 ? l : 240 + Math.random() * 300;
    this.snap();
  }
  toJSON(): WeatherSave { return [this.kind, Math.round(this.left)]; }
  /** From the host (or a debug call): change now, fading over the next few seconds. */
  set(kind: number, left = this.left) {
    if (kind !== CLEAR && kind !== RAIN && kind !== STORM) return;
    this.kind = kind; this.left = Math.max(1, Math.min(3600, left));
  }
  /** Jump straight to the current kind without the fade (loading a world). */
  snap() { this.rain = this.kind >= RAIN ? 1 : 0; this.storm = this.kind === STORM ? 1 : 0; }

  /** Fewer drops and no rings with Fast graphics. */
  quality(fancy: boolean) {
    this.max = fancy ? 640 : 260;
    this.precipU.rings.value = fancy ? 1 : 0;
    for (let i = this.max; i < this.die.length; i++) this.pb.array[i * 4 + 3] = 0;
    this.pb.needsUpdate = true;
  }

  // ---------------------------------------------------------------- the weather itself
  private next() {
    // sunny spells are the longest; storms are the shortest and rarer than rain
    if (this.kind !== CLEAR) { this.kind = CLEAR; this.left = 240 + Math.random() * 420; return; }
    if (Math.random() < 0.25) { this.kind = STORM; this.left = 70 + Math.random() * 110; }
    else { this.kind = RAIN; this.left = 100 + Math.random() * 180; }
  }

  /** Every frame, after `renderer.setTime` (or `setRealmSky`). `host`: this game decides the weather.
   *  `away`: you're in another world (realms.ts): the overworld's weather keeps going, but none of it
   *  shows or sounds there (no clouds, rain, snow, lightning, rain sound, fog or darkening). */
  frame(dt: number, underwater: boolean, host: boolean, cam: THREE.Vector3, away = false) {
    this.clock = (this.clock + dt) % 3000;
    if (host) { this.left -= dt; if (this.left <= 0) this.next(); }
    else this.left = Math.max(1, this.left - dt);
    const step = dt / 25;
    this.rain = toward(this.rain, this.kind >= RAIN ? 1 : 0, step);
    this.storm = toward(this.storm, this.kind === STORM ? 1 : 0, step);
    if (away) { this.hide(); return; }
    this.world.growth = this.rain > 0.5 ? 1.4 : 1; // crops like the rain

    const rain = this.on ? this.rain : 0, storm = this.on ? this.storm : 0;
    this.lightning(dt, storm);
    this.sky(rain, storm, underwater);
    this.cloudFrame(dt, rain, storm, underwater);
    this.precipFrame(rain, cam, underwater);
    this.sound(dt, rain, cam);
  }

  private lightning(dt: number, storm: number) {
    this.flash = Math.max(0, this.flash - dt * 2.6);
    if (this.boomT > 0) { this.boomT -= dt; if (this.boomT <= 0) thunder(this.boomNear); }
    if (storm < 0.6) return;
    this.flashT -= dt;
    if (this.flashT <= 0) {
      this.flashT = 6 + Math.random() * 14;
      this.flash = 1;
      const delay = 0.4 + Math.random() * 2.8;
      this.boomT = delay; this.boomNear = 1 - (delay - 0.4) / 2.8;
    }
  }
  /** The flash flickers: two quick bright pulses. */
  private flashLevel() {
    const f = this.flash;
    return f <= 0 ? 0 : f > 0.75 ? 1 : f > 0.6 ? 0.25 : f > 0.4 ? 0.8 * f : f * f * 0.6;
  }

  /** Greys and darkens the sky, the light and the fog; lightning lights them all up for a moment. */
  private sky(rain: number, storm: number, under: boolean) {
    const r = this.r, u = r.uniforms, fl = under ? 0 : this.flashLevel();
    const base = r.camera.far - 40; // the view distance setFog was given
    u.fogNear.value = base * 0.55 * (1 - 0.4 * rain - 0.15 * storm);
    u.fogFar.value = base * 0.95 * (1 - 0.12 * rain - 0.1 * storm);
    if ((rain <= 0.001 && fl <= 0) || under) return;
    const grey = this.grey;
    grey(u.fogCol.value, rain * 0.8, 1 - 0.38 * rain - 0.32 * storm);
    u.zenithCol.value.lerp(u.fogCol.value, rain * 0.75).multiplyScalar(1 - 0.2 * rain - 0.25 * storm);
    u.hazeCol.value.multiplyScalar(1 - 0.85 * rain);
    u.sunCol.value.multiplyScalar(1 - 0.72 * rain - 0.18 * storm);
    grey(u.ambCol.value, rain * 0.4, 1 - 0.22 * rain - 0.3 * storm);
    u.sunVis.value *= 1 - rain;
    if (fl > 0) {
      u.ambCol.value.lerp(FLASH, fl * 0.8);
      u.fogCol.value.lerp(FLASH, fl * 0.5);
      u.zenithCol.value.lerp(FLASH, fl * 0.45);
      u.daylight.value = Math.max(u.daylight.value, 0.2 + 0.7 * fl);
    }
    r.fadeLights(1 - rain * 0.97);
    r.skyColor.copy(u.fogCol.value);
    r.three.setClearColor(r.skyColor);
  }

  /** Turns a colour toward a storm grey (k) and darkens it. */
  private grey = (c: THREE.Color, k: number, dark: number) => {
    const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
    this.tmp.setRGB(l, l, l).multiply(STORM_GREY).multiplyScalar(1 / 0.45);
    c.lerp(this.tmp, k).multiplyScalar(dark);
  };

  private cloudFrame(dt: number, rain: number, storm: number, under: boolean) {
    const u = this.r.uniforms, cu = this.cloudU;
    this.clouds.visible = !under;
    this.drift = (this.drift + dt * (1.6 + storm * 2.5)) % TILE;
    cu.drift.value = this.drift;
    cu.cover.value = 0.615 - rain * 0.095 - storm * 0.045;
    cu.alpha.value = 0.98 + rain * 0.02;
    // white at noon, pink and orange at sunset, dim blue-grey at night (the day colours from setTime)
    const day = Math.max(0, (u.daylight.value - 0.2) / 0.8);
    const c = cu.cloudCol.value;
    c.copy(u.sunCol.value).multiplyScalar(1.35)
      .add(this.tmp.copy(u.ambCol.value).multiplyScalar(0.55 * (0.13 + 0.87 * day)))
      .add(this.tmp.copy(u.fogCol.value).multiplyScalar(0.38))
      .add(this.tmp.copy(u.hazeCol.value).multiplyScalar(0.3));
    // too bright: scale it down as a whole (keeps the sunset tint instead of washing it out to cream)
    const mx = Math.max(1, c.r, c.g, c.b); c.multiplyScalar(1 / mx);
    if (rain > 0) {
      const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
      c.lerp(this.tmp.setRGB(l, l, l * 1.06), rain * 0.7).multiplyScalar(1 - rain * 0.35 - storm * 0.3);
    }
    // the belly: lit only by the sky, so a dimmer grey-lilac under the lit top (darker in storms)
    const b = cu.baseCol.value;
    b.copy(c).multiplyScalar(0.6).add(this.tmp.copy(u.zenithCol.value).multiplyScalar(0.14)).add(this.tmp.copy(u.ambCol.value).multiplyScalar(0.1));
    const bl = b.r * 0.3 + b.g * 0.59 + b.b * 0.11;
    b.lerp(this.tmp.setRGB(bl * 0.97, bl * 0.94, bl * 1.08), 0.7).multiplyScalar(1 - rain * 0.3 - storm * 0.25);
    cu.fogCol.value.copy(u.fogCol.value);
  }

  // ---------------------------------------------------------------- rain and snow around you
  private precipFrame(rain: number, cam: THREE.Vector3, under: boolean) {
    const now = this.clock;
    this.precipU.now.value = now;
    const want = under ? 0 : Math.round(this.max * rain);
    if (want === 0 && this.count === 0) { this.precip.visible = false; return; }
    this.precip.visible = true;
    // drops past `want` finish their fall and aren't started again
    const pa = this.pa.array as Float32Array, pb = this.pb.array as Float32Array, die = this.die;
    let lo = -1, hi = -1, live = 0;
    for (let i = 0; i < this.max; i++) {
      if (now >= die[i] || die[i] - now > 30) {
        if (i < want) this.spawn(i, now, cam, pa, pb);
        else { pb[i * 4 + 3] = 0; die[i] = now + 0.5; }
        if (lo < 0) lo = i;
        hi = i;
      }
      if (pb[i * 4 + 3] > 0) live = i + 1;
    }
    this.count = live;
    this.pg.instanceCount = live;
    const u = this.r.uniforms, fl = this.flashLevel();
    this.precipU.rainCol.value.copy(u.ambCol.value).multiplyScalar(0.55 * u.daylight.value).add(this.tmp.copy(u.fogCol.value).multiplyScalar(0.6)).addScalar(0.06 + fl * 0.3);
    this.precipU.snowCol.value.copy(u.ambCol.value).multiplyScalar(0.9 * u.daylight.value).add(this.tmp.copy(u.sunCol.value)).addScalar(0.08 + fl * 0.3);
    if (lo >= 0) {
      for (let k = 0; k < 2; k++) {
        const a = k ? this.pb : this.pa;
        a.clearUpdateRanges(); a.addUpdateRange(lo * 4, (hi - lo + 1) * 4); a.needsUpdate = true;
      }
    }
  }

  /** Starts drop `i` at a new spot near you, unless that spot is under a roof or in a cave. */
  private spawn(i: number, now: number, cam: THREE.Vector3, pa: Float32Array, pb: Float32Array) {
    const w = this.world, o = i * 4;
    const ang = Math.random() * Math.PI * 2, dist = 0.6 + Math.random() * 12.5;
    const x = cam.x + Math.cos(ang) * dist, z = cam.z + Math.sin(ang) * dist;
    const bx = Math.floor(x), bz = Math.floor(z);
    let top = cam.y - 3 + Math.random() * 15;
    let alive = 0, kind = 0, floor = 0;
    if (w.isLoaded(bx, bz)) {
      const s = w.surface(bx, bz);
      const water = w.get(bx, s, bz) === B.water;
      floor = s + (water ? 0.875 : 1);
      // the top of the column is above where the drop would start: it's under cover, so no drop
      if (floor < top - 0.2) {
        const bio = (w.gen.biome?.(bx, bz) ?? 'plains');
        if (bio !== 'desert' && bio !== 'mesa' && bio !== 'savanna') {
          alive = 1;
          kind = bio === 'snowy' || s > 60 ? 1 : water ? 2 : 0;
        }
      }
    }
    if (kind === 1) top = Math.min(top, cam.y + 7);
    pa[o] = x; pa[o + 1] = top; pa[o + 2] = z; pa[o + 3] = now;
    pb[o] = floor; pb[o + 1] = kind; pb[o + 2] = Math.random(); pb[o + 3] = alive;
    const fall = alive ? (top - floor) / (kind === 1 ? 2.4 : 16) : 0.2 + Math.random() * 0.4;
    this.die[i] = now + (alive ? Math.min(kind === 1 ? 6 : 1.6, fall + (kind === 2 ? 0.45 : 0)) : fall);
  }

  // ---------------------------------------------------------------- sound
  private sound(dt: number, rain: number, cam: THREE.Vector3) {
    this.soundT -= dt;
    if (this.soundT <= 0) {
      // a few times a second: is there a roof over you, and is it rain (not snow, not desert) here?
      this.soundT = 0.5;
      const x = Math.floor(cam.x), z = Math.floor(cam.z);
      if (this.world.isLoaded(x, z) && rain > 0) {
        this.roofed = !this.world.skyAt(x, Math.floor(cam.y) + 1, z);
        const bio = (this.world.gen.biome?.(x, z) ?? 'plains');
        this.here = bio === 'desert' || bio === 'mesa' || bio === 'savanna' || bio === 'snowy' || this.world.surface(x, z) > 60 ? 0 : 1;
      }
    }
    rainLevel(rain * this.here * (0.75 + this.storm * 0.25), this.roofed);
  }

  /** In another world: nothing of the overworld's weather (the realm sky from setRealmSky stays as it is). */
  private hide() {
    this.world.growth = 1;
    this.flash = 0; this.boomT = -1;
    const u = this.r.uniforms, base = this.r.camera.far - 40;
    u.fogNear.value = base * 0.55; u.fogFar.value = base * 0.95;
    this.clouds.visible = false;
    this.precip.visible = false; this.count = 0; this.pg.instanceCount = 0; this.die.fill(0);
    rainLevel(0);
  }

  /** Quiet when leaving the world. */
  stop() { rainLevel(0); this.boomT = -1; }
}
