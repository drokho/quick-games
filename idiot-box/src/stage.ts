// The 3D stage: renderer, toon lighting, the table, a camera that orbits the table, label textures.
import * as THREE from 'three';

export const TOON = (() => {
  const data = new Uint8Array([90, 170, 255]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RedFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
})();

export const mat = (color: THREE.ColorRepresentation, extra: THREE.MeshToonMaterialParameters = {}) =>
  new THREE.MeshToonMaterial({ color, gradientMap: TOON, ...extra });

/** A canvas texture with centred lines of text, for box labels and signs. */
export function labelTexture(lines: string[], o: { bg?: string; fg?: string; w?: number; h?: number; border?: string; size?: number } = {}) {
  const w = o.w ?? 512, h = o.h ?? 256;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d')!;
  if (o.bg) { x.fillStyle = o.bg; x.fillRect(0, 0, w, h); }
  if (o.border) { x.strokeStyle = o.border; x.lineWidth = 14; x.strokeRect(16, 16, w - 32, h - 32); }
  x.fillStyle = o.fg ?? '#241a3a';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  const size = o.size ?? Math.min(110, (h * 0.78) / lines.length);
  x.font = `700 ${size}px Fredoka, system-ui, sans-serif`;
  lines.forEach((ln, i) => {
    let s = size;
    while (x.measureText(ln).width > w * 0.86 && s > 20) { s -= 4; x.font = `700 ${s}px Fredoka, system-ui, sans-serif`; }
    x.fillText(ln, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.05);
    x.font = `700 ${size}px Fredoka, system-ui, sans-serif`;
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A flat label plane (transparent background allowed). */
export function labelPlane(lines: string[], w: number, h: number, o: Parameters<typeof labelTexture>[1] = {}) {
  const tex = labelTexture(lines, { w: 512, h: Math.round(512 * (h / w)), ...o });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: !o.bg, toneMapped: false }));
  return m;
}

export interface Stage {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  world: THREE.Group; // level content goes here (cleared between levels)
  orbit: { yaw: number; pitch: number; dist: number; target: THREE.Vector3 };
  resize(): void;
  setBackground(top: string, bottom: string): void;
  render(): void;
}

export function createStage(parent: HTMLElement): Stage {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  parent.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x6a5a8a, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(3, 7, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 20 });
  sun.shadow.radius = 4;
  scene.add(sun);

  // the table: a round top on a pedestal
  const table = new THREE.Group();
  const top = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 0.22, 64), mat(0x8a5a3b));
  top.position.y = -0.11; top.receiveShadow = true;
  const cloth = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.3, 0.02, 64), mat(0xf4ecdf));
  cloth.position.y = 0.01; cloth.receiveShadow = true;
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.6, 4, 24), mat(0x6e4626));
  leg.position.y = -2.2;
  table.add(top, cloth, leg);
  scene.add(table);

  const world = new THREE.Group();
  scene.add(world);

  const orbit = { yaw: 0, pitch: 0.42, dist: 7, target: new THREE.Vector3(0, 0.75, 0) };

  let bg: [string, string] = ['#3b2a63', '#ff9ec4'];
  const paintBg = () => {
    const c = document.createElement('canvas'); c.width = 2; c.height = 256;
    const x = c.getContext('2d')!; const g = x.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, bg[0]); g.addColorStop(1, bg[1]); x.fillStyle = g; x.fillRect(0, 0, 2, 256);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    scene.background = t;
  };
  paintBg();

  const stage: Stage = {
    renderer, scene, camera, world, orbit,
    resize() {
      const w = parent.clientWidth || window.innerWidth, h = parent.clientHeight || window.innerHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // keep a ~3.6-unit-wide scene in view on narrow (portrait) screens
      orbit.dist = 6.4 / Math.min(1, camera.aspect * 1.45);
      camera.updateProjectionMatrix();
    },
    setBackground(a, b) { bg = [a, b]; paintBg(); },
    render() {
      const { yaw, pitch, dist, target } = orbit;
      camera.position.set(target.x + Math.sin(yaw) * Math.cos(pitch) * dist, target.y + Math.sin(pitch) * dist, target.z + Math.cos(yaw) * Math.cos(pitch) * dist);
      camera.lookAt(target);
      renderer.render(scene, camera);
    },
  };
  stage.resize();
  return stage;
}
