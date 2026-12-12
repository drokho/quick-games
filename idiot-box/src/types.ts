import type * as THREE from 'three';
import type { Sfx } from './audio';
import type { Stage } from './stage';

/** What a level can ask the game to do. */
export interface Game {
  stage: Stage;
  say(text: string): void;
  /** Buzz, wobble the box and say a quip. */
  nope(text?: string): void;
  sfx(k: Sfx): void;
  /** Run fn(t) for t in 0..1 over `dur` seconds, then done(). */
  tween(dur: number, fn: (t: number) => void, done?: () => void): void;
  /** The box is open: the prize rises from `from` (world position) and the level is won. */
  win(from: THREE.Vector3): void;
  /** Lock or unlock drag-rotating (and the spring that returns the box upright). */
  holdSpin(lock: boolean): void;
  /** Show the TV remote. onPower: the power button; onKey: digit/OK keys ('0'-'9', 'OK'). */
  showRemote(onPower: () => void, onKey?: (k: string) => void): void;
  hideRemote(): void;
  /** Screen position (CSS px) of a world point. */
  toScreen(p: THREE.Vector3): { x: number; y: number };
  /** The world point under screen position (x, y) on the horizontal plane at height y = planeY. */
  toPlane(x: number, y: number, planeY: number): THREE.Vector3 | null;
  readonly solved: boolean;
  readonly muted: boolean;
}

/** One running box. `spin` is what dragging the box rotates (it pivots around its centre). */
export interface LevelRun {
  root: THREE.Object3D;
  spin?: THREE.Object3D;
  /** Parts whose drags go to onDrag instead of rotating the box. */
  dragParts?: string[];
  /** Parts that report press-and-hold through onHold. */
  holdParts?: string[];
  onTap?(part: string | null): boolean | void;
  /** dx/dy: this move; tx/ty: since the finger went down; x/y: finger position (CSS px). */
  onDrag?(part: string, dx: number, dy: number, tx: number, ty: number, x: number, y: number): void;
  onDragEnd?(part: string, tx: number, ty: number, ms: number): void;
  onSwipe?(speed: number, overBox: boolean, dx: number, dy: number): void;
  onHold?(part: string, secs: number): void;
  onHoldEnd?(part: string, secs: number): void;
  /** Called while the box is being turned; `up` is the box's up direction in the world. */
  onSpin?(up: THREE.Vector3): void;
  /** Raw drag movement while turning the box (for shaking). */
  onSpinDrag?(dx: number, dy: number): void;
  /** The camera walked around the table; yaw in radians (0 = looking at the front). */
  onOrbit?(yaw: number): void;
  /** Any touch at all (for boxes that don't want to be touched). */
  onTouch?(): void;
  /** The hint button. Return true if this press is the trick (it then costs no star). */
  onHint?(n: number): boolean | void;
  /** Taps on Telly, on the level title, or the mute button. Return true if handled. */
  onTelly?(): boolean | void;
  onTitle?(): boolean | void;
  onMute?(muted: boolean): boolean | void;
  update?(dt: number, t: number): void;
}

/** A solution recipe the test robot plays (dev only). Parts are named as in the level. */
export type Step =
  | { tap: string | null; at?: [number, number] }
  | { taps: string; n: number; gap?: number }
  | { drag: string; dx: number; dy: number; ms?: number }
  | { dragTo: string; to: string }
  | { circle: string; turns: number; dir?: 1 | -1; around?: boolean }
  | { hold: string; ms: number }
  | { spin: [number, number]; ms?: number }
  | { orbit: number }
  | { wait: number }
  | { swipe: [number, number]; from?: string }
  | { hud: 'hint' | 'telly' | 'title' | 'mute' }
  | { remote: string[] }
  | { rub: string; n?: number }
  | { shake: number };

export interface LevelDef {
  id: string;
  name: string;
  icon: string;
  intro: string;
  hints: [string, string, string];
  winText: string;
  sky: [string, string];
  build(g: Game): LevelRun;
  /** How the test robot solves it. */
  test: Step[];
}

export interface Channel { name: string; levels: LevelDef[] }
