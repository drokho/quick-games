// Three.js side: the chunk meshes and their light shader, the sky, fog, water, wind, the block
// outline and cracks, and resolution scaling for slower tablets.
//
// Light is worked out per corner (not per pixel) so the world shader stays as cheap as it was on old
// tablets: sunlight comes from the sun's direction, the sky fills shadows with a cool light, torches
// are warm, and far things fade into a haze the colour of the horizon. With `effects` on (faster
// devices only) the sun also casts real shadows and bright things glow.

import * as THREE from 'three';
import { atlasCanvas, atlasListeners, tileCanvas } from './textures';
import { ChunkMesh, MeshData } from './world/mesher';
import { CS, H } from './world/gen';
import type { RealmSky } from './world/realms';

// ---------------------------------------------------------------- shaders
const SHARED = `
uniform float time;
uniform float daylight;
uniform vec3 sunDir;
`;
/** Wind: leaves drift a little, plant tops bend. Same in the shadow pass so shadows sway too. */
const WIND = `
float decode(float w, out float face) {
  float c = floor(w * 255.0 + 0.5);
  float kind = floor((c + 0.5) / 7.0);
  face = c - kind * 7.0;
  return kind;
}
vec3 wind(vec3 wp, float kind) {
#ifdef WIND
  // only with Fancy graphics (WIND also turns on the soft light patches on the ground): every corner
  // of the world pays for this, not just the leaves
  float amp = kind < 0.5 || kind > 2.5 ? 0.0 : kind < 1.5 ? 0.035 : 0.08;
  float ph = time * 1.7 + wp.x * 0.55 + wp.z * 0.35;
  wp.x += sin(ph) * amp;
  wp.z += cos(ph * 0.83 + wp.y * 0.4) * amp * 0.8;
#endif
  return wp;
}
vec3 faceNormal(float f) {
  if (f < 0.5) return vec3(1.0, 0.0, 0.0);
  if (f < 1.5) return vec3(-1.0, 0.0, 0.0);
  if (f < 2.5) return vec3(0.0, 1.0, 0.0);
  if (f < 3.5) return vec3(0.0, -1.0, 0.0);
  if (f < 4.5) return vec3(0.0, 0.0, 1.0);
  if (f < 5.5) return vec3(0.0, 0.0, -1.0);
  return vec3(0.0);
}
`;

const VERT = `
attribute vec4 lt;
${SHARED}
uniform float fogNear;
uniform float fogFar;
uniform vec3 sunCol;
uniform vec3 ambCol;
uniform vec3 fogCol;
uniform vec3 hazeCol;
uniform vec3 minLight;
varying vec2 vUv;
// PER_PIXEL (sun shadows, or rippled water) hands the light over in parts; otherwise all the light
// and fog is worked out here and a pixel only does colour * vMul + vAdd, cheaper than before
#if defined(SHADOWS) || defined(RIPPLES)
#define PER_PIXEL
varying vec3 vSkyA;
varying vec3 vSkyS;
varying vec3 vBlk;
varying float vFog;
varying vec3 vFogCol;
varying float vGlow;
#else
varying vec3 vMul;
varying vec3 vAdd;
#endif
#ifdef WATER
uniform vec3 zenithCol;
uniform float under;
uniform float opacity;
#ifdef PER_PIXEL
varying vec3 vWp;
varying vec3 vN;
varying float vOpen;
#else
varying float vAlpha;
#endif
#endif
#ifdef SHADOWS
uniform mat4 shadowMatrix;
varying vec3 vShadow;
#endif
${WIND}
void main() {
  vUv = uv;
  float face;
  float kind = decode(lt.w, face);
  vec3 wp = wind((modelMatrix * vec4(position, 1.0)).xyz, kind);
  vec3 n = faceNormal(face);
  bool card = face > 5.5;

  // sky light: a soft fill from the whole sky (brightest from above) plus the sun from its direction
  float hemi = card ? 0.92 : (n.y >= 0.0 ? 0.88 + 0.12 * n.y : 0.88 + 0.33 * n.y);
  float diff = card ? 0.25 + 0.6 * max(sunDir.y, 0.0) : max(dot(n, sunDir), 0.0);
  float s = lt.x * 15.0 * daylight;
  float skyB = pow(0.8, 15.0 - s);
  float b = lt.y * 15.0;
  float blkB = pow(0.87, 15.0 - b);
  // big soft patches of light and dark so the ground doesn't look like a repeated tile
#ifdef WIND
  float ao = lt.z * (1.0 + 0.05 * sin(wp.x * 0.21 + sin(wp.z * 0.13) * 2.0) * sin(wp.z * 0.19 + wp.x * 0.07));
#else
  float ao = lt.z;
#endif
  vec3 skyA = skyB * ambCol * hemi * ao;
  vec3 skyS = skyB * sunCol * diff * ao;
  vec3 blk = blkB * vec3(1.1, 0.95, 0.75) * ao;

  vec4 mv = viewMatrix * vec4(wp, 1.0);
  float dist = length(mv.xyz);
  // the edge of the loaded world disappears into fog; nearer hills get a light haze
  float edge = smoothstep(fogNear, fogFar, dist);
  float haze = dist / (dist + fogFar * 1.2) * 0.38;
  float fog = max(edge, haze);
  vec3 vd = normalize(wp - cameraPosition);
  float toSun = max(dot(vd, sunDir), 0.0);
  toSun *= toSun; toSun *= toSun * toSun;
  vec3 fogC = mix(fogCol, hazeCol, toSun * 0.8);

#ifdef PER_PIXEL
  vSkyA = skyA; vSkyS = skyS; vBlk = blk; vFog = fog; vFogCol = fogC;
  vGlow = kind > 2.5 ? 1.0 : 0.0;
#ifdef WATER
  vWp = wp; vN = n; vOpen = skyB;
#endif
#else
  vec3 light = max(max(skyA + skyS, blk), minLight);
  vec3 add = vec3(0.0);
#ifdef WATER
  // the sky reflection and sun sparkle per corner, the surface tilting slowly so it still moves
  vec3 wn = n;
  if (n.y > 0.5) wn = normalize(vec3(sin(wp.x * 1.7 + time * 1.3) * 0.06, 1.0, cos(wp.z * 1.9 - time * 1.1) * 0.06));
  vec3 V = -vd;
  float fr = pow(1.0 - max(dot(wn, V), 0.0), 3.0) * (1.0 - under);
  vec3 R = reflect(vd, wn);
  vec3 refl = mix(fogCol, zenithCol, clamp(R.y * 1.5, 0.0, 1.0)) * clamp(skyB * 1.2, 0.0, 1.0)
    + sunCol * pow(max(dot(R, sunDir), 0.0), 60.0) * skyB * (1.0 - under) * 2.0;
  float k = fr * 0.8;
  light *= 1.0 - k;
  add = refl * k;
  vAlpha = mix(opacity, 1.0, fr * 0.6);
#endif
  vMul = light * (1.0 - fog);
  vAdd = add * (1.0 - fog) + fogC * fog;
#endif
#ifdef SHADOWS
  vec3 sp = wp + (card ? vec3(0.0, 0.1, 0.0) : n * 0.08);
  vShadow = (shadowMatrix * vec4(sp, 1.0)).xyz;
#endif
  gl_Position = projectionMatrix * mv;
}`;

const SHADOW_FN = `
#ifdef SHADOWS
#include <packing>
uniform sampler2D shadowMap;
uniform float shadowOn;
uniform float shadowTexel;
varying vec3 vShadow;
float shadowAt(vec2 uv, float d) { return step(d - 0.0006, unpackRGBAToDepth(texture2D(shadowMap, uv))); }
float sunShadow() {
  if (shadowOn < 0.5 || vShadow.x < 0.0 || vShadow.x > 1.0 || vShadow.y < 0.0 || vShadow.y > 1.0 || vShadow.z > 1.0) return 1.0;
  float o = shadowTexel * 0.6;
  float sh = 0.25 * (shadowAt(vShadow.xy + vec2(-o, -o), vShadow.z) + shadowAt(vShadow.xy + vec2(o, -o), vShadow.z)
    + shadowAt(vShadow.xy + vec2(-o, o), vShadow.z) + shadowAt(vShadow.xy + vec2(o, o), vShadow.z));
  // fade out toward the edge of the shadow map instead of a hard line
  vec2 e = min(vShadow.xy, 1.0 - vShadow.xy);
  return mix(1.0, sh, clamp(min(e.x, e.y) * 12.0, 0.0, 1.0));
}
#else
float sunShadow() { return 1.0; }
#endif
`;

const FRAG = `
uniform sampler2D map;
uniform float opacity;
uniform float cut;
uniform vec3 minLight;
varying vec2 vUv;
#ifdef SHADOWS
varying vec3 vSkyA;
varying vec3 vSkyS;
varying vec3 vBlk;
varying float vFog;
varying vec3 vFogCol;
varying float vGlow;
#else
varying vec3 vMul;
varying vec3 vAdd;
#endif
${SHADOW_FN}
void main() {
  vec4 c = texture2D(map, vUv);
  if (c.a < cut) discard;
#ifdef SHADOWS
  vec3 light = max(max(vSkyA + vSkyS * sunShadow(), vBlk), minLight);
  vec3 col = mix(c.rgb * light, vFogCol, vFog);
  // alpha marks what glows (read by the glow pass; ignored on the screen)
#ifdef GLASS
  // blended glass: the texture's alpha says how much of it shows (the blend keeps the glow mark below)
  gl_FragColor = vec4(col, c.a);
#else
  float glow = vGlow * smoothstep(0.55, 0.85, dot(c.rgb, vec3(0.3, 0.59, 0.11)));
  gl_FragColor = vec4(col, 1.0 - glow * (1.0 - vFog));
#endif
#else
#ifdef GLASS
  gl_FragColor = vec4(c.rgb * vMul + vAdd, c.a);
#else
  gl_FragColor = vec4(c.rgb * vMul + vAdd, 1.0);
#endif
#endif
}`;

const WATER_FRAG = `
${SHARED}
uniform sampler2D map;
uniform vec3 minLight;
varying vec2 vUv;
#ifdef RIPPLES
uniform float opacity;
uniform vec3 sunCol;
uniform vec3 fogCol;
uniform vec3 zenithCol;
uniform float under;
varying vec3 vSkyA;
varying vec3 vSkyS;
varying vec3 vBlk;
varying float vFog;
varying vec3 vFogCol;
varying vec3 vWp;
varying vec3 vN;
varying float vOpen;
#else
varying vec3 vMul;
varying vec3 vAdd;
varying float vAlpha;
#endif
void main() {
  vec4 c = texture2D(map, vUv);
#ifndef RIPPLES
  gl_FragColor = vec4(c.rgb * vMul + vAdd, vAlpha);
#else
  vec3 light = max(max(vSkyA + vSkyS, vBlk), minLight);
  vec3 col = c.rgb * light;
  vec3 n = vN;
  if (n.y > 0.5) {
    // little moving ripples on the surface
    float t = time;
    n = normalize(vec3(
      sin(vWp.x * 1.7 + t * 1.3) * 0.05 + sin(vWp.z * 2.9 + vWp.x * 0.6 - t * 1.9) * 0.04,
      1.0,
      cos(vWp.z * 1.9 - t * 1.1) * 0.05 + sin(vWp.x * 2.3 + vWp.z * 1.1 + t * 2.2) * 0.035));
  }
  vec3 V = normalize(cameraPosition - vWp);
  float fr = pow(1.0 - max(dot(n, V), 0.0), 3.0) * (1.0 - under);
  vec3 R = reflect(-V, n);
  // the sky mirrored in the water (only where the water can see the sky)
  vec3 sky = mix(fogCol, zenithCol, clamp(R.y * 1.5, 0.0, 1.0)) * clamp(vOpen * 1.2, 0.0, 1.0);
  col = mix(col, sky, fr * 0.8);
  float spec = pow(max(dot(R, sunDir), 0.0), 90.0) * vOpen * (1.0 - under);
  col += sunCol * spec * 2.5;
  col = mix(col, vFogCol, vFog);
  gl_FragColor = vec4(col, mix(opacity, 1.0, fr * 0.6));
#endif
}`;

const DEPTH_VERT = `
attribute vec4 lt;
${SHARED}
varying vec2 vUv;
${WIND}
void main() {
  vUv = uv;
  float face;
  float kind = decode(lt.w, face);
  vec3 wp = wind((modelMatrix * vec4(position, 1.0)).xyz, kind);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;
const DEPTH_FRAG = `
#include <packing>
uniform sampler2D map;
varying vec2 vUv;
void main() {
  if (texture2D(map, vUv).a < 0.5) discard;
  gl_FragColor = packDepthToRGBA(gl_FragCoord.z);
}`;

const SKY_VERT = `
${SHARED}
uniform vec3 fogCol;
uniform vec3 zenithCol;
uniform vec3 hazeCol;
uniform float sunVis;
varying vec3 vCol;
void main() {
  // the sky is a smooth gradient, so working it out per corner is plenty (and costs pixels nothing)
  vec3 d = normalize(position);
  float h = d.y;
  vec3 col = mix(fogCol, zenithCol, pow(clamp(h, 0.0, 1.0), 0.55));
  col = mix(col, fogCol * 0.82, clamp(-h * 5.0, 0.0, 1.0));
  col += hazeCol * pow(max(dot(d, sunDir), 0.0), 8.0) * 0.45 * sunVis;
  vCol = col;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position.z = gl_Position.w * 0.99999; // always behind the world
}`;
const SKY_FRAG = `
varying vec3 vCol;
void main() { gl_FragColor = vec4(vCol, 1.0); }`;

// ---------------------------------------------------------------- the glow pass (effects only)
const POST_VERT = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const BRIGHT_FRAG = `
uniform sampler2D src;
uniform vec2 texel;
varying vec2 vUv;
vec3 tap(vec2 o) { vec4 c = texture2D(src, vUv + o * texel); return c.rgb * (1.0 - c.a); }
void main() {
  vec3 c = tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0));
  gl_FragColor = vec4(c * 0.25, 1.0);
}`;
const BLUR_FRAG = `
uniform sampler2D src;
uniform vec2 dir;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(src, vUv).rgb * 0.227;
  c += (texture2D(src, vUv + dir * 1.385).rgb + texture2D(src, vUv - dir * 1.385).rgb) * 0.316;
  c += (texture2D(src, vUv + dir * 3.231).rgb + texture2D(src, vUv - dir * 3.231).rgb) * 0.070;
  gl_FragColor = vec4(c, 1.0);
}`;
const FINAL_FRAG = `
uniform sampler2D scene;
uniform sampler2D glow;
uniform float strength;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(scene, vUv).rgb + texture2D(glow, vUv).rgb * strength;
  // a touch more colour and a soft darkening at the corners
  float l = dot(c, vec3(0.3, 0.59, 0.11));
  c = mix(vec3(l), c, 1.08);
  vec2 v = vUv - 0.5;
  c *= 1.0 - dot(v, v) * 0.35;
  gl_FragColor = vec4(c, 1.0);
}`;

// ---------------------------------------------------------------- sky colours over the day
const C = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
const ZENITH_DAY = C(0.27, 0.53, 0.95), ZENITH_NIGHT = C(0.012, 0.018, 0.06);
const HORIZON_DAY = C(0.7, 0.83, 0.97), HORIZON_NIGHT = C(0.035, 0.05, 0.12), HORIZON_DUSK = C(1.0, 0.58, 0.34);
const HAZE_DAY = C(1.0, 0.9, 0.7), HAZE_DUSK = C(1.0, 0.45, 0.18);
const SUN_HIGH = C(1.0, 0.95, 0.85), SUN_LOW = C(1.0, 0.55, 0.28);
const AMB_DAY = C(0.6, 0.64, 0.73), AMB_DUSK = C(0.8, 0.6, 0.6), AMB_NIGHT = C(0.78, 0.88, 1.2);
const UNDER = C(0.07, 0.2, 0.42);
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** A soft round light for the sun or moon: a bright disc in the middle of a fading glow. */
function glowTexture(disc: string, glow: string, discR: number, craters = false) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, glow); grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  g.fillStyle = disc; g.beginPath(); g.arc(64, 64, discR, 0, Math.PI * 2); g.fill();
  if (craters) {
    g.fillStyle = 'rgba(150,160,190,0.55)';
    for (const [x, y, r] of [[58, 58, 3], [70, 66, 2.5], [62, 71, 2], [68, 56, 1.5]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** Additive light that also marks itself as glowing for the glow pass (it lowers the alpha). */
function lightMaterial(map: THREE.Texture) {
  return new THREE.SpriteMaterial({
    map, depthWrite: false, fog: false, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
}

/** Builds the atlas's smaller versions by hand: averaging only the visible pixels, so leaves and
 *  plants don't thin out into nothing in the distance, and tiles never blur into each other. */
function atlasMips(src: HTMLCanvasElement): HTMLCanvasElement[] {
  const out: HTMLCanvasElement[] = [src];
  let w = src.width;
  let prev = src.getContext('2d')!.getImageData(0, 0, w, w).data;
  while (w > 1) {
    const nw = w >> 1;
    const c = document.createElement('canvas');
    c.width = c.height = nw;
    const g = c.getContext('2d')!;
    const img = g.createImageData(nw, nw), d = img.data;
    for (let y = 0; y < nw; y++) for (let x = 0; x < nw; x++) {
      let r = 0, gg = 0, b = 0, a = 0;
      for (let k = 0; k < 4; k++) {
        const i = (((y * 2 + (k >> 1)) * w) + x * 2 + (k & 1)) * 4, al = prev[i + 3];
        r += prev[i] * al; gg += prev[i + 1] * al; b += prev[i + 2] * al; a += al;
      }
      const o = (y * nw + x) * 4;
      if (a > 0) { d[o] = r / a; d[o + 1] = gg / a; d[o + 2] = b / a; }
      d[o + 3] = Math.min(255, (a / 4) * 1.5);
    }
    g.putImageData(img, 0, 0);
    out.push(c);
    prev = d; w = nw;
  }
  return out;
}

export class Renderer {
  three: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  tex: THREE.CanvasTexture;
  solidMat: THREE.ShaderMaterial;
  waterMat: THREE.ShaderMaterial;
  /** Glass, panes and tinted glass: see-through and blended, drawn after the water. */
  glassMat: THREE.ShaderMaterial;
  meshes = new Map<string, { solid?: THREE.Mesh; water?: THREE.Mesh; glass?: THREE.Mesh }>();
  outline: THREE.LineSegments;
  cracks: THREE.Mesh;
  crackTex: THREE.CanvasTexture[] = [];
  sky: THREE.Mesh;
  private sun = new THREE.Sprite(lightMaterial(glowTexture('#fffbe8', 'rgba(255,220,150,0.55)', 9)));
  private moon = new THREE.Sprite(lightMaterial(glowTexture('#e4ebff', 'rgba(170,190,255,0.25)', 9, true)));
  private stars: THREE.Points;
  private skyR = 100;
  skyColor = new THREE.Color();
  scale = 1;
  maxPixelRatio = 2;
  /** Things that follow the camera (the held item). */
  hand = new THREE.Group();
  /** Sun shadows and glow (faster devices). */
  effects = false;
  private onAtlas: () => void;
  /** Leaving a world: stop following atlas rebuilds. */
  detach() { const i = atlasListeners.indexOf(this.onAtlas); if (i >= 0) atlasListeners.splice(i, 1); }

  private u = {
    time: { value: 0 }, daylight: { value: 1 }, sunDir: { value: new THREE.Vector3(0, 1, 0) },
    sunCol: { value: new THREE.Color() }, ambCol: { value: new THREE.Color() },
    fogCol: { value: new THREE.Color(0x87c8ff) }, hazeCol: { value: new THREE.Color() }, zenithCol: { value: new THREE.Color() },
    fogNear: { value: 40 }, fogFar: { value: 60 },
    sunVis: { value: 1 }, moonVis: { value: 0 }, stars: { value: 0 }, under: { value: 0 },
    shadowMap: { value: null as THREE.Texture | null }, shadowMatrix: { value: new THREE.Matrix4() },
    shadowOn: { value: 0 }, shadowTexel: { value: 1 / 1024 },
    /** The darkest anything gets (the Underglow raises it: a warm glow everywhere). */
    minLight: { value: new THREE.Color(0.045, 0.045, 0.045) },
  };
  private clock = 0;
  // shadows
  private shadowRT: THREE.WebGLRenderTarget | null = null;
  private shadowCam = new THREE.OrthographicCamera(-36, 36, 36, -36, 1, 260);
  private depthMat: THREE.ShaderMaterial;
  // glow
  private sceneRT: THREE.WebGLRenderTarget | null = null;
  private glowA: THREE.WebGLRenderTarget | null = null;
  private glowB: THREE.WebGLRenderTarget | null = null;
  private post = new THREE.Scene();
  private postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh;
  private brightMat: THREE.ShaderMaterial; private blurMat: THREE.ShaderMaterial; private finalMat: THREE.ShaderMaterial;

  constructor(public canvas: HTMLCanvasElement) {
    this.three = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false });
    this.three.setClearColor(0x87c8ff);
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.08, 400);
    this.scene.add(this.camera);
    this.camera.add(this.hand);

    const atlas = atlasCanvas();
    this.tex = new THREE.CanvasTexture(atlas);
    this.tex.magFilter = THREE.NearestFilter;
    // smaller copies for far away: no shimmering, and cheaper for the GPU to read
    this.tex.mipmaps = atlasMips(atlas);
    this.tex.minFilter = THREE.NearestMipmapNearestFilter;
    this.tex.generateMipmaps = false;
    this.tex.colorSpace = THREE.NoColorSpace;
    const u = this.u;
    const common = { time: u.time, daylight: u.daylight, sunDir: u.sunDir, sunCol: u.sunCol, ambCol: u.ambCol, fogCol: u.fogCol, hazeCol: u.hazeCol, fogNear: u.fogNear, fogFar: u.fogFar, minLight: u.minLight };
    this.solidMat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { ...common, map: { value: this.tex }, opacity: { value: 1 }, cut: { value: 0.5 }, shadowMap: u.shadowMap, shadowMatrix: u.shadowMatrix, shadowOn: u.shadowOn, shadowTexel: u.shadowTexel },
    });
    this.waterMat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: WATER_FRAG, defines: { WATER: 1 },
      uniforms: { ...common, map: { value: this.tex }, opacity: { value: 0.72 }, zenithCol: u.zenithCol, under: u.under },
      transparent: true, depthWrite: false,
      // keep the glow mark of whatever is under the water
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    this.glassMat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, defines: { GLASS: 1 },
      uniforms: { ...common, map: { value: this.tex }, opacity: { value: 1 }, cut: { value: 0 }, shadowMap: u.shadowMap, shadowMatrix: u.shadowMatrix, shadowOn: u.shadowOn, shadowTexel: u.shadowTexel },
      transparent: true, depthWrite: false,
      // like the water: normal blending for colour, and the glow mark of what's behind is kept
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    this.depthMat = new THREE.ShaderMaterial({ vertexShader: DEPTH_VERT, fragmentShader: DEPTH_FRAG, uniforms: { time: u.time, daylight: u.daylight, sunDir: u.sunDir, map: { value: this.tex } } });

    // sky: a big ball around the camera, drawn after the world so only the pixels where sky really
    // shows get worked out (old tablets are short of pixel power, not of triangles)
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(100, 24, 12), new THREE.ShaderMaterial({
      vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false,
      uniforms: { time: u.time, daylight: u.daylight, sunDir: u.sunDir, fogCol: u.fogCol, zenithCol: u.zenithCol, hazeCol: u.hazeCol, sunVis: u.sunVis, moonVis: u.moonVis, stars: u.stars },
    }));
    this.sky.renderOrder = 10; this.sky.frustumCulled = false;
    this.scene.add(this.sky);
    // sun, moon and stars: a few cheap sprites and dots instead of maths on every sky pixel
    const pts: number[] = [];
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    while (pts.length < 450 * 3) {
      const x = rnd() * 2 - 1, y = rnd(), z = rnd() * 2 - 1, l = Math.hypot(x, y, z);
      if (l > 1 || l < 0.2 || y / l < 0.08) continue;
      pts.push(x / l, y / l, z / l);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, depthWrite: false, fog: false }));
    for (const o of [this.sun, this.moon, this.stars]) { o.frustumCulled = false; this.scene.add(o); }

    // block outline
    const e = 0.004;
    const box = new THREE.BoxGeometry(1 + e * 2, 1 + e * 2, 1 + e * 2);
    this.outline = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.8 }));
    this.outline.visible = false;
    this.scene.add(this.outline);
    // cracks while mining
    for (let s = 0; s < 5; s++) {
      const t = new THREE.CanvasTexture(tileCanvas(`crack_${s}`));
      t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
      this.crackTex.push(t);
    }
    // the block detail changed (textures.ts setAtlasRes): the atlas canvas has a new size, so upload it afresh
    this.onAtlas = () => {
      this.tex.dispose();
      this.tex.image = atlas;
      this.tex.mipmaps = atlasMips(atlas);
      this.tex.needsUpdate = true;
      this.crackTex.forEach((t, s) => { t.dispose(); t.image = tileCanvas(`crack_${s}`); t.needsUpdate = true; });
    };
    atlasListeners.push(this.onAtlas);
    this.cracks = new THREE.Mesh(new THREE.BoxGeometry(1.01, 1.01, 1.01), new THREE.MeshBasicMaterial({ map: this.crackTex[0], transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
    this.cracks.visible = false;
    this.scene.add(this.cracks);

    // the glow pass: one flat square that covers the screen
    const post = (frag: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: POST_VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
    this.brightMat = post(BRIGHT_FRAG, { src: { value: null }, texel: { value: new THREE.Vector2() } });
    this.blurMat = post(BLUR_FRAG, { src: { value: null }, dir: { value: new THREE.Vector2() } });
    this.finalMat = post(FINAL_FRAG, { scene: { value: null }, glow: { value: null }, strength: { value: 0.9 } });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.finalMat);
    this.quad.frustumCulled = false;
    this.post.add(this.quad);
  }

  /** Leaves and plants sway in the wind (Fancy graphics). */
  setWind(on: boolean) {
    for (const m of [this.solidMat, this.glassMat, this.depthMat]) {
      if (on === !!m.defines.WIND) continue;
      if (on) m.defines.WIND = 1; else delete m.defines.WIND;
      m.needsUpdate = true;
    }
  }

  /** Turns sun shadows and glow on or off. */
  setEffects(on: boolean) {
    if (on === this.effects) return;
    this.effects = on;
    if (on) { this.solidMat.defines.SHADOWS = 1; this.glassMat.defines.SHADOWS = 1; this.waterMat.defines.RIPPLES = 1; }
    else { delete this.solidMat.defines.SHADOWS; delete this.glassMat.defines.SHADOWS; delete this.waterMat.defines.RIPPLES; }
    this.solidMat.needsUpdate = true; this.glassMat.needsUpdate = true; this.waterMat.needsUpdate = true;
    if (!on) {
      for (const rt of [this.shadowRT, this.sceneRT, this.glowA, this.glowB]) rt?.dispose();
      this.shadowRT = this.sceneRT = this.glowA = this.glowB = null;
      this.u.shadowMap.value = null; this.u.shadowOn.value = 0;
    }
  }

  resize(w: number, h: number) {
    const pr = Math.min(window.devicePixelRatio || 1, this.maxPixelRatio) * this.scale;
    this.three.setPixelRatio(pr);
    this.three.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setFog(dist: number) {
    this.u.fogNear.value = dist * 0.55; this.u.fogFar.value = dist * 0.95;
    this.camera.far = dist + 40;
    this.skyR = dist + 30;
    this.sky.scale.setScalar(this.skyR / 100);
    this.camera.updateProjectionMatrix();
  }

  /** Sky colour and brightness for the time of day (0 = sunrise, 0.25 noon, 0.5 sunset, 0.75 midnight). */
  setTime(t: number, underwater: boolean) {
    const u = this.u;
    const a = t * Math.PI * 2, sunH = Math.sin(a);
    const day = Math.max(0, Math.min(1, sunH * 2.2 + 0.5));
    const daylight = 0.2 + 0.8 * day;
    // the sun crosses the sky a little to the south, so walls facing north and south get some light too
    u.sunDir.value.set(Math.cos(a), sunH, 0.42).normalize();
    const dusk = Math.max(0, 1 - Math.abs(sunH) * 2.2);
    u.zenithCol.value.copy(ZENITH_NIGHT).lerp(ZENITH_DAY, day);
    u.fogCol.value.copy(HORIZON_NIGHT).lerp(HORIZON_DAY, day).lerp(HORIZON_DUSK, dusk * 0.7 * Math.max(0.25, day));
    u.hazeCol.value.copy(HAZE_DAY).lerp(HAZE_DUSK, dusk).multiplyScalar(day);
    u.sunCol.value.copy(SUN_LOW).lerp(SUN_HIGH, smooth(0.05, 0.45, sunH)).multiplyScalar(0.52 * smooth(-0.04, 0.14, sunH));
    u.ambCol.value.copy(AMB_NIGHT).lerp(AMB_DAY, day).lerp(AMB_DUSK, dusk * 0.7 * day);
    u.sunVis.value = smooth(-0.06, 0.02, sunH);
    u.moonVis.value = smooth(-0.06, 0.02, -sunH);
    u.stars.value = 1 - smooth(0.1, 0.45, day);
    u.under.value = underwater ? 1 : 0;
    if (underwater) {
      const k = 0.4 + 0.6 * day;
      u.fogCol.value.copy(UNDER).multiplyScalar(k); u.zenithCol.value.copy(u.fogCol.value); u.hazeCol.value.setScalar(0);
      u.sunVis.value = 0; u.moonVis.value = 0; u.stars.value = 0;
    }
    this.skyColor.copy(u.fogCol.value);
    this.three.setClearColor(this.skyColor);
    u.daylight.value = daylight;
    this.sky.position.copy(this.camera.position);
    const R = this.skyR * 0.9, cp = this.camera.position, L = u.sunDir.value;
    this.sun.position.copy(cp).addScaledVector(L, R); this.sun.scale.setScalar(R * 0.25);
    this.moon.position.copy(cp).addScaledVector(L, -R); this.moon.scale.setScalar(R * 0.22);
    this.sun.material.opacity = u.sunVis.value; this.moon.material.opacity = u.moonVis.value;
    this.sun.visible = u.sunVis.value > 0.01; this.moon.visible = u.moonVis.value > 0.01;
    this.stars.position.copy(cp); this.stars.scale.setScalar(R * 0.98);
    (this.stars.material as THREE.PointsMaterial).opacity = u.stars.value;
    this.stars.visible = u.stars.value > 0.01;
    return daylight;
  }

  /** The shared light and sky values (weather.ts greys and darkens them after `setTime`). */
  get uniforms() { return this.u; }
  /** Weather: clouds hide the sun, moon and stars (k = 1 shows them as `setTime` left them). */
  fadeLights(k: number) {
    const sun = this.sun.material, moon = this.moon.material;
    sun.opacity *= k; this.sun.visible = this.sun.visible && sun.opacity > 0.01;
    moon.opacity *= k; this.moon.visible = this.moon.visible && moon.opacity > 0.01;
    const sm = this.stars.material as THREE.PointsMaterial;
    sm.opacity *= k; this.stars.visible = this.stars.visible && sm.opacity > 0.01;
  }

  /** The other worlds (realms.ts): their own fixed, slowly drifting colours and no sun or moon.
   *  null goes back to the overworld's light (then setTime runs every frame as usual). */
  setRealmSky(p: RealmSky | null) {
    const u = this.u;
    if (!p) { u.minLight.value.setScalar(0.045); this.stars.rotation.set(0, 0, 0); return; }
    u.zenithCol.value.copy(p.zenith); u.fogCol.value.copy(p.horizon); u.hazeCol.value.setScalar(0);
    u.ambCol.value.copy(p.amb); u.sunCol.value.copy(p.light); u.sunDir.value.copy(p.lightDir);
    u.daylight.value = p.daylight; u.minLight.value.copy(p.minLight);
    u.sunVis.value = 0; u.moonVis.value = 0; u.stars.value = p.stars; u.under.value = 0;
    this.skyColor.copy(p.horizon);
    this.three.setClearColor(this.skyColor);
    this.sky.position.copy(this.camera.position);
    this.sun.visible = false; this.moon.visible = false;
    const R = this.skyR * 0.9;
    this.stars.position.copy(this.camera.position); this.stars.scale.setScalar(R * 0.98); this.stars.rotation.set(0.3, p.spin, 0);
    (this.stars.material as THREE.PointsMaterial).opacity = p.stars;
    this.stars.visible = p.stars > 0.01;
  }

  setChunk(key: string, cx: number, cz: number, m: ChunkMesh) {
    this.dropChunk(key);
    const entry: { solid?: THREE.Mesh; water?: THREE.Mesh; glass?: THREE.Mesh } = {};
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
    if (m.solid) { entry.solid = make(m.solid, this.solidMat); entry.solid.layers.enable(1); }
    if (m.water) { entry.water = make(m.water, this.waterMat); entry.water.renderOrder = 1; }
    // glass is sorted per chunk (three.js orders transparent meshes far to near), not per face
    if (m.glass) { entry.glass = make(m.glass, this.glassMat); entry.glass.renderOrder = 2; }
    this.meshes.set(key, entry);
  }
  dropChunk(key: string) {
    const e = this.meshes.get(key);
    if (!e) return;
    for (const m of [e.solid, e.water, e.glass]) if (m) { this.scene.remove(m); m.geometry.dispose(); }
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

  // ---------------------------------------------------------------- drawing
  private tmpV = new THREE.Vector3(); private tmpC = new THREE.Color();
  private biasM = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

  /** Draws the world's depth as seen from the sun, around the player. */
  private renderShadows() {
    const u = this.u, L = u.sunDir.value;
    if (L.y < 0.06) { u.shadowOn.value = 0; return; }
    const size = 1024;
    if (!this.shadowRT) {
      this.shadowRT = new THREE.WebGLRenderTarget(size, size, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true, generateMipmaps: false });
      u.shadowTexel.value = 1 / size;
    }
    const sc = this.shadowCam, half = sc.right, texel = (half * 2) / size;
    // keep the map steady while you walk: move it only in whole shadow-pixel steps
    const centre = this.tmpV.copy(this.camera.position);
    sc.position.copy(centre).addScaledVector(L, 130);
    sc.up.set(0, 1, 0);
    sc.lookAt(centre);
    sc.updateMatrixWorld();
    const right = new THREE.Vector3().setFromMatrixColumn(sc.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(sc.matrixWorld, 1);
    const rx = centre.dot(right), ry = centre.dot(up);
    centre.addScaledVector(right, Math.round(rx / texel) * texel - rx).addScaledVector(up, Math.round(ry / texel) * texel - ry);
    sc.position.copy(centre).addScaledVector(L, 130);
    sc.updateMatrixWorld();
    sc.layers.set(1);

    const three = this.three;
    three.getClearColor(this.tmpC);
    const alpha = three.getClearAlpha();
    three.setClearColor(0x000000, 1); // depth 1.0 packs to (0,0,0,1)
    three.setRenderTarget(this.shadowRT);
    this.scene.overrideMaterial = this.depthMat;
    three.render(this.scene, sc);
    this.scene.overrideMaterial = null;
    three.setClearColor(this.tmpC, alpha);
    u.shadowMap.value = this.shadowRT.texture;
    u.shadowMatrix.value.copy(this.biasM).multiply(sc.projectionMatrix).multiply(sc.matrixWorldInverse);
    u.shadowOn.value = 1;
  }

  private ensureTargets() {
    const sz = this.three.getDrawingBufferSize(new THREE.Vector2());
    const w = Math.max(1, sz.x), h = Math.max(1, sz.y);
    if (this.sceneRT && this.sceneRT.width === w && this.sceneRT.height === h) return;
    for (const rt of [this.sceneRT, this.glowA, this.glowB]) rt?.dispose();
    this.sceneRT = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, generateMipmaps: false });
    // the scene is stored already converted for the screen, exactly as it would be drawn there
    // (three.js only does that for this kind of target: https://github.com/mrdoob/three.js/issues/23278)
    this.sceneRT.texture.colorSpace = THREE.SRGBColorSpace;
    (this.sceneRT as THREE.WebGLRenderTarget & { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    const gw = Math.max(1, Math.floor(w / 4)), gh = Math.max(1, Math.floor(h / 4));
    const opts = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false };
    this.glowA = new THREE.WebGLRenderTarget(gw, gh, opts);
    this.glowB = new THREE.WebGLRenderTarget(gw, gh, opts);
  }

  private pass(mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.quad.material = mat;
    this.three.setRenderTarget(target);
    this.three.render(this.post, this.postCam);
  }

  render(dt = 1 / 60) {
    this.clock += dt;
    this.u.time.value = this.clock % 3600;
    const three = this.three;
    if (this.effects) {
      this.renderShadows();
      this.ensureTargets();
    }
    three.setRenderTarget(this.effects ? this.sceneRT : null);
    // the world first, then the hand in its own pass so water, glass and fog never show through it
    const hv = this.hand.visible;
    this.hand.visible = false;
    three.render(this.scene, this.camera);
    if (hv) {
      this.hand.visible = true;
      three.autoClear = false;
      three.clearDepth();
      three.render(this.hand, this.camera);
      three.autoClear = true;
    }
    if (!this.effects) return;
    // glow: keep the bright marked parts, blur them small, add them back over the picture
    const A = this.glowA!, B = this.glowB!, S = this.sceneRT!;
    this.brightMat.uniforms.src.value = S.texture;
    this.brightMat.uniforms.texel.value.set(1 / S.width, 1 / S.height);
    this.pass(this.brightMat, A);
    for (let i = 0; i < 2; i++) {
      this.blurMat.uniforms.src.value = A.texture; this.blurMat.uniforms.dir.value.set(1 / A.width, 0);
      this.pass(this.blurMat, B);
      this.blurMat.uniforms.src.value = B.texture; this.blurMat.uniforms.dir.value.set(0, 1 / A.height);
      this.pass(this.blurMat, A);
    }
    this.finalMat.uniforms.scene.value = S.texture;
    this.finalMat.uniforms.glow.value = A.texture;
    this.pass(this.finalMat, null);
  }
}
