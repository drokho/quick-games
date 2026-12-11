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
  showRemote(onPower: () => void): void;
  readonly solved: boolean;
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
  onDrag?(part: string, dx: number, dy: number, tx: number, ty: number): void;
  onDragEnd?(part: string, tx: number, ty: number): void;
  onSwipe?(speed: number, overBox: boolean, dx: number, dy: number): void;
  onHold?(part: string, secs: number): void;
  onHoldEnd?(part: string, secs: number): void;
  /** Called while the box is being turned; `up` is the box's up direction in the world. */
  onSpin?(up: THREE.Vector3): void;
  /** Any touch at all (for boxes that don't want to be touched). */
  onTouch?(): void;
  update?(dt: number, t: number): void;
}

export interface LevelDef {
  id: string;
  name: string;
  icon: string;
  intro: string;
  hints: [string, string, string];
  winText: string;
  sky: [string, string];
  build(g: Game): LevelRun;
}
