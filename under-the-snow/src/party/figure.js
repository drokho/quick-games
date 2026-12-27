// How the people are drawn: one jointed figure, posed and dressed from a few options, painted once
// into a small picture per (who, facing, walk frame, pose) and copied onto the game canvas after
// that. Everybody (you, the people behind you, the people waiting in buildings, the portraits at
// camp) comes through here, so a change to the figure changes all of them.
//
// A kind of person is an entry in LOOKS (keyed by its `PEOPLE` id; a kind with no entry gets a
// plain parka in its `color`). See "How the people are drawn" in CLAUDE.md for the options.
import { G } from '../core/state.js';
import { S, Y, ctx, dpr } from '../core/view.js';
import { litPicture } from './light.js';

// ---- who wears what -------------------------------------------------------------------------
// coat, trousers, boots, gloves, scarf, skin, hair: colours.  hat: [type, colour, second colour]
// (knit | beanie | hood | ushanka | aviator | hardhat | earmuffs | headscarf | bandage).
// long: the coat reaches the knee.  build / tall: wider / taller than average (1 = average).
// pack: backpack | satchel | medbag.  extras: belt, stripes, cross, furCollar, glasses, beard,
// moustache, longHair, stoop, child (a child's proportions), crutch (set by the pose, not here).
export const LOOKS = {
  soldier:  { coat: '#55603f', trousers: '#3d4431', boots: '#1c1a14', gloves: '#23271c', scarf: '#3d4431', skin: '#d9b08c', hair: '#2a1a12', hat: ['hardhat', '#4c563a', '#6d7853'], belt: true, pack: 'backpack', packColor: '#3e4630', build: 1.06 },      // (the base's guards: meta/camp/scene.js)
  player:   { coat: '#1d2a3a', trousers: '#566273', boots: '#2a1d14', gloves: '#101820', scarf: '#d83a2e', skin: '#e9c3a0', hair: '#4a3323', hat: ['knit', '#d83a2e', '#ffffff'], pack: 'backpack', packColor: '#8a6a3a', quilt: true },
  sci:      { coat: '#8e5bd0', trousers: '#39324a', boots: '#3a2a22', gloves: '#2c2440', scarf: '#f0e4c8', skin: '#c68a5e', hair: '#2a1a12', hat: ['beanie', '#f0e4c8', '#cdbf9c'], long: true, glasses: true, longHair: true, pack: 'satchel', packColor: '#5a4630', build: 0.92, tall: 0.97 },
  mech:     { coat: '#e08a1e', trousers: '#2f3a48', boots: '#221a14', gloves: '#3a3a3a', scarf: '#2f3a48', skin: '#f0cfae', hair: '#5b3a22', hat: ['hardhat', '#f6d21f', '#fff3a0'], stripes: true, belt: true, beard: true, build: 1.14 },
  pilot:    { coat: '#2f7fd6', trousers: '#7a6a4a', boots: '#2a1d14', gloves: '#3a2416', scarf: '#f4f6f8', skin: '#8d5a3b', hair: '#1a120c', hat: ['aviator', '#5a3a20', '#bfe6ff'], furCollar: '#e6d2a8', quilt: true, tall: 1.04 },
  mate:     { coat: '#27405f', trousers: '#4a4f58', boots: '#2a1d14', gloves: '#3a2416', scarf: '#e0a52a', skin: '#e2b48c', hair: '#17130f', hat: ['aviator', '#2c2622', '#d8dee6'], furCollar: '#d9c9a6', quilt: true },      // the sixth of you in the raid: Captain Ito, or whoever goes instead (raid/sleds.js)
  medic:    { coat: '#f4f6f8', trousers: '#3d4c5e', boots: '#2a2a30', gloves: '#3d4c5e', scarf: '#b9c6d6', skin: '#e2b48c', hair: '#3a2416', hat: ['knit', '#d2262b', '#ffffff'], long: true, cross: true, longHair: true, pack: 'medbag', packColor: '#d2262b', build: 0.94, tall: 0.98 },
  driver:   { coat: '#9a5b1e', trousers: '#3b5578', boots: '#1f1712', gloves: '#2a1d14', scarf: '#b3261e', skin: '#d9a67c', hair: '#3a2a1c', hat: ['ushanka', '#3a2e26', '#8a7868'], moustache: true, build: 1.18, furCollar: '#6b4a2a' },
  lock:     { coat: '#5f8f1f', trousers: '#4b4032', boots: '#2a1d14', gloves: '#2c3a14', scarf: '#e8dcc0', skin: '#f0cfae', hair: '#8a5a2a', hat: ['hood', '#5f8f1f', '#e8dcc0'], pack: 'satchel', packColor: '#3a3024', keys: true, build: 0.95 },
  neighbor: { coat: '#7d7f96', trousers: '#4a4458', boots: '#3a2a22', gloves: '#5a3048', scarf: '#b0435a', skin: '#e8c4a8', hair: '#d8d8de', hat: ['headscarf', '#b0435a', '#e6b0bc'], long: true, stoop: 1.1, build: 1.02, tall: 0.92 },
  child:    { coat: '#f0b429', trousers: '#3b5578', boots: '#c4372f', gloves: '#c4372f', scarf: '#2f7f86', skin: '#f2cfae', hair: '#7a5230', hat: ['knit', '#2f7f86', '#ffffff'], child: true, quilt: true, pack: 'backpack', packColor: '#3f6fd0', tall: 0.64 },
  panicker: { coat: '#e2552f', trousers: '#3b4a5c', boots: '#2a1d14', gloves: '#f2efe6', scarf: '#3b4a5c', skin: '#f0cfae', hair: '#c8923a', hat: ['earmuffs', '#3b4a5c', '#3b4a5c'], quilt: true, build: 0.9, tall: 1.01 },
  injured:  { coat: '#6c7f93', trousers: '#4a4f58', boots: '#2a1d14', gloves: '#3a3f48', scarf: '#8a6a3a', skin: '#8d5a3b', hair: '#b8b8be', hat: ['bandage', '#f4f6f8', '#b9c6d6'], stoop: 0.8, legBandage: true, build: 1.04 }
};
const plain = {};
// the look of a kind of person: its entry above, or a plain parka in the kind's colour
export function lookOf(role) {
  const id = typeof role === 'string' ? role : role.id;
  if (LOOKS[id]) return LOOKS[id];
  const color = (role && role.color) || '#7d8896';
  return plain[id + color] || (plain[id + color] = { coat: color, trousers: '#3d4654', boots: '#2a1d14', gloves: '#1d2a3a', scarf: '#e8dcc0', skin: '#e9c3a0', hair: '#4a3323', hat: ['knit', '#1d2a3a', '#ffffff'] });
}

// ---- the figure, in its own units (feet at 0, up is negative; about 34 tall to the crown) -----
export const FIG_SCALE = 1.15;       // figure units to drawing units (the old pegs used the same)
const ADULT = { knee: -9, hip: -17, sh: -27.3, head: -31.4, hr: 3.0, shW: 5.0, shD: 3.1, hipW: 4.2, hemW: 5.0, hemD: 3.7, footW: 1.9, legW: 3.1, armW: 2.7, boot: 2.5, hand: 1.45 };
const CHILD = { knee: -6.6, hip: -12.6, sh: -21.6, head: -26.4, hr: 3.5, shW: 4.6, shD: 3.0, hipW: 4.0, hemW: 4.9, hemD: 3.7, footW: 1.8, legW: 3.1, armW: 2.7, boot: 2.6, hand: 1.6 };
// How much shorter everyone's BODY is than first drawn (legs, torso, arms, coat). The head, face and headwear keep
// their size, widths are unchanged and the feet stay on the ground. 0 = as first drawn.
export const BODY_SHORTEN = 0.20;
// How big the whole person is drawn (head included), about the feet. 1 = as first drawn.
export const PERSON_SCALE = 0.7;
export const PS = PERSON_SCALE;
const HH = 1 - BODY_SHORTEN;
const sized = D => ({ ...D, knee: D.knee * HH, hip: D.hip * HH, sh: D.sh * HH, head: D.sh * HH + (D.head - D.sh) });
const ADULT_S = sized(ADULT), CHILD_S = sized(CHILD);
// For anything placed by a person's height (bars, labels, the parachute), in drawing units above the feet:
export const TOP = (-ADULT_S.head + ADULT.hr + 1.6) * FIG_SCALE * PS;   // the crown of an adult's hat (about 25)
export const SHOULDER = -ADULT_S.sh * FIG_SCALE * PS;                   // an adult's shoulders (about 18)
export const PORTRAIT_FIT = (-ADULT.head + ADULT.hr) / (-ADULT_S.head + ADULT.hr);   // portraits keep the height they had before bodies got shorter
const TILT = 0.3;                    // how far "towards the camera" moves a point down the screen
const BOX = { l: 13, r: 13, up: 45, down: 4 };   // room around the feet in a picture, in figure units
const FACINGS = 8;                   // pictures are made for this many directions
const STEPS = 4;                     // steps of the job's bob each way
export const PHASES = 12;            // pictures in a walk cycle

const lerp = (a, b, t) => a + (b - a) * t;
function shade(hex, k) {             // k < 0 darker, > 0 lighter
  const n = parseInt(hex.slice(1), 16), f = k < 0 ? 0 : 255, t = Math.abs(k);
  const c = v => Math.round(v + (f - v) * t);
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
}

// Paint one figure on `c` (origin at the feet). `a` is the way it faces: 0 towards the camera,
// PI/2 to the right, PI away. `st` is the walk, -1..1. `po` is the pose (see poseKey).
function paint(c, sp, a, fr, po) {
  // the frame: a number is a point in the walk cycle (0..PHASES), 's' is standing, 'k<n>' the job's bob
  const walking = typeof fr === 'number', ph = walking ? fr / PHASES * Math.PI * 2 : 0, st = walking ? Math.sin(ph) : 0;
  const wk = typeof fr === 'string' && fr[0] === 'k' ? +fr.slice(1) / STEPS : 0;
  const sn = i => walking ? Math.sin(ph + (i > 0 ? 0 : Math.PI)) : 0, cs = i => walking ? Math.cos(ph + (i > 0 ? 0 : Math.PI)) : 0;
  const s = Math.sin(a), co = Math.cos(a), ac = Math.abs(co), D = sp.child ? CHILD_S : ADULT_S, hh = HH;
  const bw = sp.build || 1, k = sp.tall || 1;
  const P = (l, f, y) => ({ x: f * s + l * co, y: y + (f * co - l * s) * TILT, d: f * co - l * s });
  c.save(); c.scale(k, k); c.lineCap = 'round'; c.lineJoin = 'round';

  // ---- pose numbers
  let stride = 4.3, lean = 0.3 + (sp.stoop || 0), drop = 0, kneeF = 0.7, swing = 2.9, bend = 0.9, handY = D.hip + 1.6, liftH = 1.7, kneeS = 1.5, bobH = 0.75;
  if (po.gait === 'run') { stride = 5.8; lean += 2.8; drop = 0.7; kneeF = 1.6; swing = 3.8; bend = 2.8; handY = D.hip - 3; liftH = 3.6; kneeS = 2.6; bobH = 1.2; }
  else if (po.gait === 'creep') { stride = 2.7; lean += 1.9; drop = 2.3; kneeF = 2.3; swing = 1.0; bend = 1.6; handY = D.hip - 0.5; liftH = 1.9; kneeS = 2.2; bobH = 0.3; }
  // a real run (its own cycle, below); the injured one can only hurry, and a child takes short quick steps
  const hurry = po.gait === 'run' && po.limp, run = po.gait === 'run' && walking && !hurry && !po.up;
  if (hurry) { stride = 4.7; lean = 0.3 + (sp.stoop || 0) + 1.6; drop = 0.3; kneeF = 0.9; swing = 3.3; bend = 1.6; handY = D.hip + 0.6; liftH = 2; kneeS = 1.7; bobH = 1.1; }
  if (run) { stride = 6.5; lean += 0.5; bobH = 1.9; }
  if (sp.child) { stride *= run ? 0.66 : 0.8; liftH *= 1.15; }
  // At the size people are drawn (about 21 px tall on a phone) a true-to-life walk is a pixel or two of leg: the
  // steps are drawn bigger than life so they read (the owner: "their feet and legs basically don't move"). Seen
  // from the front or the back the stride points at the camera and all but vanishes, so there the foot comes up
  // higher still and the body rocks more.
  if (walking && !po.gait && !po.duck && !po.up) { stride *= 1.14; liftH = 2.5 + 1.5 * ac; kneeS += 0.5 + 0.9 * ac; bobH = 1.0 + 0.45 * ac; swing *= 1.15; }
  else if (walking && po.gait === 'creep') { liftH = 2.4 + 1.1 * ac; bobH = 0.5 + 0.3 * ac; }
  const cph = Math.abs(Math.cos(ph));                                         // 1 with a foot planted under you, 0 in mid-air
  if (po.duck) { stride = 0; lean += 3; drop = 7.5; kneeF = 5; }
  if (po.cold) { lean += 1.1; drop += 0.4; }
  if (po.limp) { lean += 0.8; }
  if (po.up) { lean -= 0.3; }
  const bob = run ? -(1 - cph) * bobH + cph * 0.8 : walking ? -(0.5 + 0.5 * Math.cos(2 * ph)) * bobH : 0;   // walking: highest as one leg passes the other; running: in the air between steps
  const sway = walking ? st * (run ? 0.7 : 0.35) : 0;                                       // the hem and the pack follow the stride
  const shY = D.sh + drop + bob + (po.cold ? 0.7 : 0), hipY = D.hip + drop * 0.85 + bob * 0.5;
  const limb = (pts, w, col) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(pts[0].x, pts[0].y); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y); c.stroke(); };
  const dot = (p, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(p.x, p.y, r, 0, 7); c.fill(); };
  const coatDk = shade(sp.coat, -0.22), coatLt = shade(sp.coat, 0.16);

  // ---- legs (far one first)
  const legs = [-1, 1].map(i => {
    const bad = po.limp && i === 1;
    const hip = P(i * D.hipW * bw * 0.5, lean * 0.2, hipY);
    if (run) {
      // running: a short push off the ground (cs < -0.4), the heel kicked up behind, the knee driven forward and
      // high, then reaching for the ground; between the two pushes both feet are in the air
      const c_ = cs(i), s_ = sn(i), u = Math.max(0, (c_ + 0.4) / 1.4), air = Math.pow(u, 0.7);
      const lift = liftH * air * (s_ < 0 ? 1 - 0.55 * s_ : 0.5 + 0.2 * (1 - s_)), f = s_ * stride * (s_ > 0 ? 1 - 0.22 * air : 1);
      const foot = P(i * D.footW, f, -lift);
      const knee = P(i * (D.hipW * bw * 0.5 + D.footW) / 2, f * 0.5 + 1.1 + (s_ > 0 ? air * 3.6 : air * 1.3), hipY / 2 - (s_ > 0 ? air * 2.6 : 0) - lift * 0.22);
      const toe = P(i * D.footW * 1.15, f + 2.5 - (s_ < 0 ? air * 1.8 : 0), -lift + (s_ < 0 ? air * 2.1 : -Math.max(0, s_ - 0.6) * 1.6));   // toes down behind, up in front
      return { i, hip, knee, foot, toe, bad: false, d: foot.d, kick: s_ < 0 && u > 0.02 && u < 0.5 ? u : 0, f };
    }
    // a foot swings forward through the air (cs > 0) and is planted while it goes back
    const sw = Math.max(0, cs(i)), f = sn(i) * stride * (bad ? 0.35 : 1), lift = po.duck ? 0 : sw * (0.25 + 0.75 * Math.max(0, -sn(i) * 0.5 + 0.5)) * liftH * (bad ? 0.3 : 1);
    const foot = P(i * D.footW, f, -lift);
    const knee = P(i * (D.hipW * bw * 0.5 + D.footW) / 2, f * 0.5 + (bad ? 0.2 : kneeF + sw * kneeS), (hipY - lift) / 2 + (po.duck ? 1.5 : 0));
    const toe = P(i * D.footW * 1.15, f + 2.5, -lift * 0.45 - (walking && !bad ? Math.max(0, sn(i) - 0.55) * 1.6 : 0));    // toes up as the heel comes down
    return { i, hip, knee, foot, toe, bad, d: foot.d };
  }).sort((p, q) => p.d - q.d);
  for (const g of legs) {
    if (g.kick) for (let j = 0; j < 4; j++) dot(P(g.i * D.footW + (j % 2 ? 0.9 : -0.7), g.f - 1.6 - g.kick * 7 - j * 1.5, -g.kick * (2.2 + j * 1.1) * (1 - g.kick)), 0.85 - j * 0.14, j % 2 ? '#f6f9fd' : '#dbe5f0');   // snow kicked up behind
    limb([g.hip, g.knee, g.foot], D.legW, g.d < legs[1].d ? shade(sp.trousers, -0.18) : sp.trousers);
    if (g.bad && sp.legBandage) limb([{ x: lerp(g.knee.x, g.foot.x, 0.25), y: lerp(g.knee.y, g.foot.y, 0.25) }, { x: lerp(g.knee.x, g.foot.x, 0.7), y: lerp(g.knee.y, g.foot.y, 0.7) }], D.legW + 0.3, '#f4f6f8');
    const at = (p, q, t) => ({ x: lerp(p.x, q.x, t), y: lerp(p.y, q.y, t) });
    limb([g.hip, at(g.hip, g.knee, 0.55)], D.legW, 'rgba(10,16,30,.22)');                           // in the coat's shadow
    limb([at(g.hip, g.knee, 0.93), at(g.knee, g.foot, 0.08)], D.legW * 0.55, 'rgba(10,16,30,.16)');   // the crease at the knee
    limb([{ x: g.knee.x - D.legW * 0.28, y: g.knee.y + 0.4 }, { x: g.foot.x - D.legW * 0.28, y: g.foot.y - 2.6 }], 0.5, shade(sp.trousers, 0.14));   // the lit edge
    limb([at(g.foot, g.knee, 0.3), g.foot], D.legW + 0.2, sp.boots);      // the boot's shaft
    limb([g.foot, g.toe], D.boot, sp.boots);
    limb([{ x: g.foot.x, y: g.foot.y + D.boot * 0.42 }, { x: g.toe.x, y: g.toe.y + D.boot * 0.42 }], 0.55, shade(sp.boots, -0.45));        // the sole
    limb([at(g.foot, g.knee, 0.31), at(g.foot, g.knee, 0.36)], D.legW + 0.35, shade(sp.boots, 0.14));                                         // the boot's cuff
    if (co > -0.2) for (const t of [0.08, 0.17, 0.26]) { const q = at(g.foot, g.knee, t); limb([{ x: q.x + s * 0.9 - 0.55, y: q.y }, { x: q.x + s * 0.9 + 0.55, y: q.y - 0.25 }], 0.28, shade(sp.boots, 0.55)); }   // laces
  }

  // ---- where the top half is
  const T = P(0, lean, shY), H = P(0, lean * 0.2, hipY);
  const hemY = (sp.long ? D.knee + 0.8 : D.hip + 4.6 * hh) + drop * (po.duck ? 0.75 : 0.6);
  const Hm = P(0, lean * 0.1 - sway * 1.2, Math.min(hemY, -3.5));
  const hwS = lerp(D.shD, D.shW, ac) * bw, hwH = lerp(D.hemD, D.hemW, ac) * bw * (sp.long ? 1.06 : 1), hwW = (hwS + hwH) / 2 * 0.9;
  const head = P(0, lean * 1.25 + 0.5, D.head + drop + bob + (po.cold ? 1.5 : 0) + (po.duck ? 1 : 0)), hr = D.hr;

  // ---- arms: shoulder, elbow, hand for each side
  const arms = [-1, 1].map(i => {
    const S = P(i * D.shW * bw * 0.93, lean, shY + 1.1);
    let E, Hn;
    if (po.up) {                                   // thrown up: panic, being dragged, under the parachute
      const w = po.wave ? i * 1.2 : 0;
      E = P(i * (D.shW * bw + 2.6), lean, shY - 0.5 - w * 0.5); Hn = P(i * (D.shW * bw + 3.2 - Math.abs(w)), lean + 0.5, D.head - hr - 2.5 + drop - w);
    } else if (po.duck) {                          // crouched, hands over the head
      E = P(i * (D.shW * bw + 1.6), lean + 1.5, shY - 0.3); Hn = P(i * 1.9, lean + 2, D.head + drop - hr - 0.2);
    } else if (po.work) {                          // working on something in front of them
      E = P(i * D.shW * bw, lean + 2.2, shY + 6.3 * hh); Hn = P(i * 1.6, lean + 5, shY + 5.2 * hh + i * wk * 2.6);
    } else if (po.cold) {                          // hugging themselves
      E = P(i * (D.shW * bw + 0.4), lean + 1, shY + 6.2 * hh); Hn = P(-i * 1.5, lean + D.shD + 0.9, shY + 5.2 * hh + i * 0.6);
    } else if (po.limp && i === -1) {              // on the crutch
      E = P(i * (D.shW * bw + 1.3), lean, shY + 6 * hh); Hn = P(i * (D.shW * bw + 1.7), lean + 0.9, hipY + 1.5);
    } else {
      if (run) {                                   // elbows bent, pumping: the fist up to the chest in front, back past the hip behind
        const a = -sn(i);
        E = P(i * (D.shW * bw + 0.7), lean * 0.7 - a * 1.9 - 0.4, shY + 6.3 * hh - Math.max(0, -a) * 0.9);
        Hn = P(i * (D.shW * bw + 0.2 - Math.max(0, a) * 1.2), lean * 0.7 + a * 3.5 + 1.4, shY + 7.3 * hh - Math.max(0, a) * 3.6 + Math.max(0, -a) * 0.6);
        return { i, S, E, Hn, d: (E.d + Hn.d) / 2 };
      }
      const f = -sn(i) * swing, up = Math.max(0, f) * (po.gait === 'run' ? 0.55 : 0.3);    // against the legs; the hand rises as it comes forward
      E = P(i * (D.shW * bw + 0.5), lean * 0.6 + f * 0.45 - bend * 0.5, (shY + handY) / 2 + 0.6); Hn = P(i * (D.shW * bw + 0.5), lean * 0.4 + f + bend * 0.6, handY + drop * 0.4 - up);
    }
    return { i, S, E, Hn, d: (E.d + Hn.d) / 2 };
  });
  const drawArm = g => {
    if (po.limp && g.i === -1) {                    // the crutch, under the arm
      const top = P(-(D.shW * bw + 1.1), lean + 0.3, shY + 3), tip = P(-(D.shW * bw + 2.7), st * stride * 0.5 + 1.2, 0);
      limb([top, tip], 1.25, '#6b5235'); limb([P(-(D.shW * bw + 0.1), lean - 0.8, shY + 3), P(-(D.shW * bw + 2), lean + 1.2, shY + 3)], 1.5, '#6b5235');
    }
    const far = g.d < -1.5;
    limb([g.S, g.E, g.Hn], D.armW * Math.sqrt(bw), far ? coatDk : sp.coat);
    if (sp.cross && g.i === 1) { const m = { x: lerp(g.S.x, g.E.x, 0.5), y: lerp(g.S.y, g.E.y, 0.5) }, n = { x: lerp(g.S.x, g.E.x, 0.68), y: lerp(g.S.y, g.E.y, 0.68) }; c.lineCap = 'butt'; limb([m, n], D.armW * Math.sqrt(bw), '#d2262b'); c.lineCap = 'round'; }
    const aw = D.armW * Math.sqrt(bw), cu = { x: lerp(g.E.x, g.Hn.x, 0.72), y: lerp(g.E.y, g.Hn.y, 0.72) }, cv = { x: lerp(g.E.x, g.Hn.x, 0.84), y: lerp(g.E.y, g.Hn.y, 0.84) };
    limb([{ x: g.E.x - aw * 0.3, y: g.E.y - 0.5 }, { x: g.E.x + aw * 0.3, y: g.E.y + 0.2 }], 0.4, 'rgba(10,16,30,.3)');            // the fold at the elbow
    limb([{ x: g.S.x - aw * 0.3, y: g.S.y + 0.6 }, { x: g.E.x - aw * 0.3, y: g.E.y - 0.4 }], 0.45, far ? sp.coat : coatLt);          // the lit edge of the sleeve
    c.lineCap = 'butt'; limb([cu, cv], aw + 0.25, shade(sp.coat, -0.32)); c.lineCap = 'round';                                   // the cuff
    dot(g.Hn, D.hand, sp.gloves);
    dot({ x: g.Hn.x + s * D.hand * 0.75 + co * g.i * -0.6, y: g.Hn.y - D.hand * 0.25 }, D.hand * 0.52, sp.gloves);               // the thumb
    dot({ x: g.Hn.x - D.hand * 0.3, y: g.Hn.y - D.hand * 0.3 }, D.hand * 0.32, shade(sp.gloves, 0.25));
  };
  const behind = g => g.d < -1.2;
  for (const g of arms) if (behind(g)) drawArm(g);

  // ---- things worn on the back, seen past the body when facing the camera
  const pack = () => {
    if (sp.pack !== 'backpack') return;
    const w = 3.3 + 4.3 * ac * (co < 0 ? 1 : 0.85), cx = (T.x + H.x) / 2 - s * (D.shD * bw + 1.3), top = shY + 1.6 + (walking ? Math.cos(2 * ph - 0.9) * (run ? 0.9 : 0.35) : 0), h = (hipY - shY) * 0.86;
    c.fillStyle = sp.packColor; c.beginPath(); c.roundRect(cx - w / 2, top, w, h, 1.5); c.fill();
    c.fillStyle = shade(sp.packColor, -0.25); c.beginPath(); c.roundRect(cx - w / 2, top + h * 0.56, w, h * 0.44, 1.3); c.fill();
    c.fillStyle = shade(sp.packColor, 0.3); c.fillRect(cx - w / 2, top + h * 0.5, w, 0.7);
    if (!sp.child) { c.fillStyle = '#d9d2c2'; c.beginPath(); c.roundRect(cx - w * 0.42, top - 1.5, w * 0.84, 2, 1); c.fill(); }   // a rolled blanket on top
  };
  if (co > 0) pack();
  const longHair = () => { c.fillStyle = sp.hair; c.beginPath(); c.ellipse(head.x - s * 1.1, head.y + 2.6, hr * (0.8 + 0.3 * ac), hr * 1.3, 0, 0, 7); c.fill(); };
  if (sp.longHair && co > 0.3) longHair();

  // ---- the coat
  c.fillStyle = sp.coat; c.beginPath();
  c.moveTo(T.x - hwS, T.y + 1.6);
  c.quadraticCurveTo(T.x - hwS * 0.9, T.y - 0.7, T.x, T.y - 0.9); c.quadraticCurveTo(T.x + hwS * 0.9, T.y - 0.7, T.x + hwS, T.y + 1.6);
  c.quadraticCurveTo(H.x + hwW + 0.2, H.y - 4, Hm.x + hwH, Hm.y);
  c.quadraticCurveTo(Hm.x, Hm.y + 1.5, Hm.x - hwH, Hm.y);
  c.quadraticCurveTo(H.x - hwW - 0.2, H.y - 4, T.x - hwS, T.y + 1.6);
  c.closePath(); c.fill();
  c.save(); c.clip();
  c.fillStyle = coatDk; c.fillRect(Hm.x - 9, Hm.y - 1.3, 18, 4);                                   // the hem, in shadow
  c.fillStyle = 'rgba(10,16,30,.2)'; c.beginPath(); c.ellipse(head.x + 0.5, T.y + 0.4, hwS * 0.8, 1.9, 0, 0, 7); c.fill();   // the head's shadow on the shoulders
  if (sp.quilt) { c.strokeStyle = 'rgba(10,16,30,.2)'; c.lineWidth = 0.32; for (let y = T.y + 3.4; y < Hm.y - 1.6; y += 2.7) { c.beginPath(); c.moveTo(-9, y); c.quadraticCurveTo(T.x, y + 1.1, 9, y); c.stroke(); } c.strokeStyle = 'rgba(255,255,255,.13)'; for (let y = T.y + 3.9; y < Hm.y - 1.6; y += 2.7) { c.beginPath(); c.moveTo(-9, y); c.quadraticCurveTo(T.x, y + 1.1, 9, y); c.stroke(); } }
  else { c.strokeStyle = 'rgba(10,16,30,.13)'; c.lineWidth = 0.5; for (const j of [-1, 1]) { c.beginPath(); c.moveTo(H.x + j * hwW * 0.75, H.y - 5); c.quadraticCurveTo(H.x + j * hwW * 0.35, H.y - 2.6, H.x + j * hwW * 0.6, H.y + 1); c.stroke(); } }   // folds at the waist
  for (const j of [-1, 1]) {                         // side seams and pockets
    const q = P(j * D.hipW * bw * 0.62, co > 0 ? D.shD * 0.9 : -D.shD * 0.9, hipY - 1.6);
    if (ac > 0.3) { c.strokeStyle = 'rgba(10,16,30,.3)'; c.lineWidth = 0.34; c.beginPath(); c.roundRect(q.x - 1.3, q.y, 2.6, 2.3, 0.5); c.stroke(); c.fillStyle = 'rgba(10,16,30,.14)'; c.fillRect(q.x - 1.3, q.y, 2.6, 0.8); }
  }
  if (sp.pack === 'backpack' && co > 0.2) for (const j of [-1, 1]) { const a0 = P(j * D.shW * bw * 0.6, D.shD * 0.8, shY - 0.4), a1 = P(j * D.shW * bw * 0.78, D.shD * 0.7, shY + 6.5 * hh); limb([a0, a1], 0.95, shade(sp.packColor, -0.1)); c.fillStyle = '#c9ccd2'; c.fillRect(a1.x - 0.55, a1.y - 1.9, 1.1, 0.8); }
  if (sp.stripes) { c.fillStyle = '#f2f4f0'; c.fillRect(-9, H.y - 2.2, 18, 1.1); c.fillRect(-9, T.y + 4.2, 18, 1.1); }
  if (sp.belt) {
    c.fillStyle = '#4a3320'; c.fillRect(-9, H.y - 0.3, 18, 1.5);
    c.fillStyle = '#9aa3ad'; for (const l of [-3.4, 3.4]) { const q = P(l * bw, l * 0.0 + 0.1, 0); if (Math.abs(q.d) < 9) c.fillRect(H.x + q.x - 0.55 + s * 2.4 * Math.sign(l) * 0, H.y + 0.6, 1.1, 2.6); }
  }
  if (co > 0.25) {                                  // the front: a zip, and whatever is on the chest
    const zx = T.x + s * hwS * 0.6;
    const zb = Hm.x + s * hwH * 0.6;
    c.strokeStyle = coatDk; c.lineWidth = 0.6; c.beginPath(); c.moveTo(zx, T.y); c.lineTo(zb, Hm.y + 1); c.stroke();
    c.strokeStyle = coatLt; c.lineWidth = 0.25; c.beginPath(); c.moveTo(zx - 0.45, T.y); c.lineTo(zb - 0.45, Hm.y + 1); c.stroke();
    if (sp.long) { c.fillStyle = shade(sp.coat, -0.4); for (const t of [0.25, 0.45, 0.65]) { c.beginPath(); c.arc(lerp(zx, zb, t) + 0.9, lerp(T.y, Hm.y, t), 0.38, 0, 7); c.fill(); } }
    else { c.fillStyle = '#c9ccd2'; c.fillRect(zx - 0.3, T.y + 1.6, 0.6, 1.1); }
    if (sp.cross) { const cx = zx - co * hwS * 0.48, cy = T.y + 4.6; c.fillStyle = '#d2262b'; c.fillRect(cx - 0.6, cy - 1.7, 1.2, 3.4); c.fillRect(cx - 1.7, cy - 0.6, 3.4, 1.2); }
  } else if (co < -0.25 && sp.cross && sp.pack !== 'backpack') {
    const cx = T.x - s * hwS * 0.5, cy = T.y + 6; c.fillStyle = '#d2262b'; c.fillRect(cx - 0.9, cy - 2.6, 1.8, 5.2); c.fillRect(cx - 2.6, cy - 0.9, 5.2, 1.8);
  }
  c.restore();
  if (co <= 0) pack();
  if (sp.pack === 'satchel' || sp.pack === 'medbag') {         // a bag on the right hip, its strap across the body
    const B = P(-(D.hipW * bw * 0.5 + 2.2), -0.4, hipY + 0.6), from = P(D.shW * bw * 0.55, lean, shY + 0.6);
    c.strokeStyle = shade(sp.packColor, -0.2); c.lineWidth = 0.8; c.beginPath(); c.moveTo(from.x, from.y); c.lineTo(B.x, B.y - 1.6); c.stroke();
    if (B.d > -3.4 || ac < 0.5) {
      c.fillStyle = sp.packColor; c.beginPath(); c.roundRect(B.x - 2.2, B.y - 1.8, 4.4, 4, 0.9); c.fill();
      c.fillStyle = shade(sp.packColor, -0.25); c.fillRect(B.x - 2.2, B.y - 1.8, 4.4, 1.1);
      if (sp.pack === 'medbag') { c.fillStyle = '#ffffff'; c.fillRect(B.x - 0.4, B.y - 0.4, 0.8, 2.2); c.fillRect(B.x - 1.1, B.y + 0.3, 2.2, 0.8); }
    }
  }
  if (sp.keys && co > -0.3) { const q = P(D.hipW * bw * 0.45, D.shD, hipY + 1.4); dot(q, 0.75, '#f6d21f'); }

  // ---- collar and scarf
  const nk = { x: lerp(T.x, head.x, 0.5), y: T.y - 0.5 }, nw = lerp(2.2, 3.1, ac);
  if (sp.furCollar) {
    limb([{ x: nk.x - nw - 0.7, y: nk.y + 0.5 }, { x: nk.x + nw + 0.7, y: nk.y + 0.5 }], 2.3, sp.furCollar);
    for (let i = 0; i < 9; i++) dot({ x: nk.x + (i / 8 - 0.5) * 2 * (nw + 0.9), y: nk.y + 0.5 + ((i * 7) % 5 - 2) * 0.36 }, 0.36, shade(sp.furCollar, i % 2 ? 0.3 : -0.2));
  }
  else {
    limb([{ x: nk.x - nw, y: nk.y }, { x: nk.x + nw, y: nk.y }], 2.1, sp.scarf);
    c.strokeStyle = 'rgba(10,16,30,.2)'; c.lineWidth = 0.3; c.beginPath(); c.moveTo(nk.x - nw, nk.y + 0.25); c.quadraticCurveTo(nk.x, nk.y + 0.9, nk.x + nw, nk.y + 0.25); c.stroke();
    // its end: down the chest when standing, streaming back on the move
    const moving = walking, e0 = P(1.4, moving ? -D.shD * 0.6 : D.shD * 0.7, shY + 0.4), e1 = moving ? P(1.9, -D.shD - (run ? 3.6 : 1.3), shY + (run ? 1.8 : 3.6) + Math.cos(2 * ph - 0.6) * (run ? 1.1 : 0.7)) : P(1.7, D.shD + 0.3, shY + 5.4 * hh);
    if (!po.cold && (moving || co > -0.2)) limb([e0, e1], 1.7, shade(sp.scarf, -0.08));
  }

  // ---- the head
  const ht = sp.hat[0], hc = sp.hat[1], h2 = sp.hat[2], hx = head.x, hy = head.y, ry = hr * 1.1;
  const coverOf = { hood: sp.coat, headscarf: hc, aviator: hc };
  const cover = coverOf[ht] || sp.hair;
  if (sp.longHair && co <= 0.3) longHair();
  if (ht === 'hood') { c.fillStyle = sp.coat; c.beginPath(); c.ellipse(hx - s * 0.6, hy - 0.2, hr * 1.24, ry * 1.2, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(hx - s * 0.6 - hr, hy - ry * 0.7); c.lineTo(hx - s * 1.4, hy - ry * 1.5); c.lineTo(hx - s * 0.6 + hr, hy - ry * 0.7); c.fill(); }
  if (ht === 'headscarf') { c.fillStyle = hc; c.beginPath(); c.ellipse(hx - s * 0.3, hy, hr * 1.12, ry * 1.1, 0, 0, 7); c.fill(); if (co < 0.2) { c.beginPath(); c.moveTo(hx - s * 0.5 - hr * 0.9, hy + 1); c.lineTo(hx - s * 2.4, hy + ry + 3.2); c.lineTo(hx - s * 0.5 + hr * 0.9, hy + 1); c.fill(); } }
  c.fillStyle = cover; c.beginPath(); c.ellipse(hx, hy, hr, ry, 0, 0, 7); c.fill();
  const faceOn = co > -0.45;
  const fcx = hx + s * hr * 0.62, frx = hr * (0.3 + 0.6 * Math.max(0, co)), fcy = hy + hr * 0.22, fry = ry * 0.86;
  if (faceOn) {
    c.save(); c.beginPath(); c.ellipse(hx, hy, hr, ry, 0, 0, 7); c.clip();
    c.fillStyle = sp.skin; c.beginPath(); c.ellipse(fcx, fcy, frx, fry, 0, 0, 7); c.fill();
    c.fillStyle = shade(sp.skin, -0.2); c.beginPath(); c.ellipse(fcx + frx * 0.55, fcy + 0.2, frx * 0.6, fry, 0, 0, 7); c.fill();     // the cheek away from the light
    c.fillStyle = sp.skin; c.beginPath(); c.ellipse(fcx - frx * 0.12, fcy, frx * 0.82, fry, 0, 0, 7); c.fill();
    const ey = hy + hr * 0.12, eyes = co > 0.85 ? [-1, 1] : co > 0.15 ? [-1, 1] : [0];
    c.fillStyle = 'rgba(40,24,16,.22)'; c.fillRect(fcx - frx, ey - hr * 0.5, frx * 2, hr * 0.3);                                     // the shadow of the brow / hat
    if (sp.beard) { c.fillStyle = sp.hair; c.beginPath(); c.ellipse(fcx, fcy + fry * 0.78, frx * 1.05, fry * 0.52, 0, 0, 7); c.fill(); }
    if (co > 0.2) { c.fillStyle = 'rgba(214,96,84,.22)'; for (const j of [-1, 1]) { c.beginPath(); c.ellipse(hx + s * hr * 0.6 + j * co * hr * 0.52, ey + hr * 0.36, hr * 0.2, hr * 0.14, 0, 0, 7); c.fill(); } }   // cheeks, pink with cold
    c.fillStyle = shade(sp.skin, -0.24); c.beginPath(); c.ellipse(hx + s * hr * 0.86 + co * hr * 0.07, ey + hr * 0.3, hr * 0.085, hr * 0.17, 0, 0, 7); c.fill();                                                 // the shadow beside the nose
    for (const j of eyes) {
      const ex = hx + s * hr * 0.72 + j * co * hr * 0.4;
      c.fillStyle = '#fbf7f0'; c.beginPath(); c.ellipse(ex, ey, hr * (po.wide ? 0.27 : 0.2), hr * (po.wide ? 0.27 : 0.13), 0, 0, 7); c.fill();
      c.fillStyle = '#1c1410'; c.beginPath(); c.arc(ex + s * hr * 0.04, ey, hr * (po.wide ? 0.13 : 0.125), 0, 7); c.fill();
      c.strokeStyle = shade(sp.hair, -0.25); c.lineWidth = hr * 0.09; c.beginPath(); c.moveTo(ex - hr * 0.21, ey - hr * (po.wide ? 0.42 : 0.27) + (po.cold ? j * -0.05 : 0)); c.lineTo(ex + hr * 0.21, ey - hr * (po.wide ? 0.46 : 0.3)); c.stroke();   // the brow
      if (sp.glasses) { c.strokeStyle = '#1c1410'; c.lineWidth = 0.3; c.beginPath(); c.arc(ex, ey, hr * 0.3, 0, 7); c.stroke(); }
    }
    if (sp.glasses && eyes.length > 1) { c.strokeStyle = '#1c1410'; c.lineWidth = 0.3; c.beginPath(); c.moveTo(hx + s * hr * 0.72 - co * hr * 0.1, ey); c.lineTo(hx + s * hr * 0.72 + co * hr * 0.1, ey); c.stroke(); }
    if (sp.moustache) { c.fillStyle = sp.hair; c.fillRect(hx + s * hr * 0.75 - co * hr * 0.42, ey + hr * 0.36, co * hr * 0.84 + Math.abs(s) * 0.9, hr * 0.2); }
    if (po.wide) { c.fillStyle = '#4a1c18'; c.beginPath(); c.ellipse(hx + s * hr * 0.78, ey + hr * 0.52, hr * 0.2, hr * 0.26, 0, 0, 7); c.fill(); }
    else if (co > 0.3) { c.fillStyle = 'rgba(90,40,30,.38)'; c.fillRect(hx + s * hr * 0.75 - hr * 0.17, ey + hr * 0.46, hr * 0.34, hr * 0.1); }   // a plain, closed mouth
    c.restore();
    if (ac < 0.75) dot({ x: hx + s * hr * 1.0, y: hy + hr * 0.32 }, hr * 0.2, sp.skin);                                            // the nose, in profile
  }
  // what's on the head
  const y0 = hy - hr * 0.3, dx = hx - s * 0.35, back = Math.max(0, -co);
  const dome = (rx, rr, col, low) => {
    c.fillStyle = col; c.beginPath(); c.ellipse(dx, y0, rx, rr, 0, Math.PI, Math.PI * 2);
    c.lineTo(dx + rx, y0 + low); c.quadraticCurveTo(dx, y0 + low + (low ? 1.2 : 0), dx - rx, y0 + low); c.closePath(); c.fill();
  };
  if (ht === 'knit' || ht === 'beanie') {
    dome(hr * 1.12, ry * 0.98, hc, back * hr * 0.75);
    c.fillStyle = shade(hc, ht === 'knit' ? -0.2 : -0.12); c.fillRect(dx - hr * 1.14, y0 - 0.95, hr * 2.28, 1.15);
    c.strokeStyle = 'rgba(10,16,30,.2)'; c.lineWidth = 0.22; for (let x = -hr * 1.05; x <= hr * 1.06; x += 0.55) { c.beginPath(); c.moveTo(dx + x, y0 - 0.9); c.lineTo(dx + x, y0 + 0.15); c.stroke(); }
    c.strokeStyle = 'rgba(255,255,255,.14)'; c.lineWidth = 0.3; for (const q of [-0.55, 0, 0.55]) { c.beginPath(); c.moveTo(dx + q * hr * 1.1, y0 - 1.1); c.quadraticCurveTo(dx + q * hr * 0.8, y0 - ry * 0.7, dx + q * hr * 0.25, y0 - ry * 0.96); c.stroke(); }
    if (ht === 'knit') { dot({ x: dx, y: y0 - ry * 1.0 - 0.6 }, 1.45, h2); dot({ x: dx + 0.45, y: y0 - ry * 1.0 - 0.3 }, 0.9, shade(h2, -0.12)); dot({ x: dx - 0.4, y: y0 - ry * 1.0 - 1 }, 0.5, shade(h2, 0.4)); }
  } else if (ht === 'hood') {
    if (faceOn) { c.strokeStyle = h2; c.lineWidth = 1.05; c.beginPath(); c.ellipse(fcx, fcy - 0.1, Math.min(frx + 0.25, hr * 0.98), fry + 0.2, 0, 0, 7); c.stroke(); }
  } else if (ht === 'ushanka') {
    dome(hr * 1.15, ry * 0.95, hc, back * hr * 0.8);
    for (const j of ac > 0.4 ? [-1, 1] : [0]) { c.fillStyle = hc; c.beginPath(); c.roundRect(dx + j * co * hr * 1.12 - (0.6 + Math.abs(s) * 0.7), y0 - 0.3, 1.2 + Math.abs(s) * 1.4, hr * 1.25, 0.6); c.fill(); }
    if (co > -0.3) { c.fillStyle = h2; c.beginPath(); c.roundRect(hx + s * hr * 0.3 - hr * 0.8, y0 - 1.9, hr * 1.6, 1.6, 0.7); c.fill(); }
  } else if (ht === 'aviator') {
    dome(hr * 1.06, ry * 0.9, hc, back * hr * 0.9 + 0.2);
    for (const j of ac > 0.4 ? [-1, 1] : [0]) { c.fillStyle = shade(hc, -0.15); c.beginPath(); c.roundRect(dx + j * co * hr * 0.98 - 0.7, y0, 1.4, hr * 1.05, 0.6); c.fill(); }
    c.strokeStyle = '#2a1d14'; c.lineWidth = 0.75; c.beginPath(); c.moveTo(dx - hr * 1.05, y0 - 0.9); c.lineTo(dx + hr * 1.05, y0 - 0.9); c.stroke();
    if (co > -0.15) for (const j of co > 0.15 ? [-1, 1] : [0]) { const gx = hx + s * hr * 0.66 + j * co * hr * 0.44; c.fillStyle = h2; c.strokeStyle = '#2a1d14'; c.lineWidth = 0.45; c.beginPath(); c.arc(gx, y0 - 0.9, 0.95, 0, 7); c.fill(); c.stroke(); }
  } else if (ht === 'hardhat') {
    dome(hr * 1.14, ry * 1.02, hc, 0);
    c.fillStyle = h2; c.fillRect(dx - 0.45, y0 - ry * 1.02, 0.9, ry * 0.9);
    c.fillStyle = shade(hc, -0.14); c.beginPath(); c.ellipse(dx + s * 0.8, y0 + 0.1, hr * 1.42, 0.75, 0, 0, 7); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 0.4; c.beginPath(); c.ellipse(dx - hr * 0.2, y0 - 0.2, hr * 0.72, ry * 0.74, 0, Math.PI * 1.08, Math.PI * 1.4); c.stroke();
  } else if (ht === 'earmuffs') {
    dome(hr * 1.08, ry * 0.92, sp.hair, back * hr * 0.9);
    dot({ x: dx + s * hr * 0.5, y: y0 - ry * 0.2 }, hr * 0.5, sp.hair);   // a fringe
    c.strokeStyle = hc; c.lineWidth = 0.8; c.beginPath(); c.ellipse(dx, y0 + 0.4, hr * 1.1 * Math.max(0.25, ac), ry * 1.02, 0, Math.PI, Math.PI * 2); c.stroke();
    for (const j of ac > 0.4 ? [-1, 1] : [0]) dot({ x: dx + j * co * hr * 1.06, y: hy + 0.3 }, 1.05, hc);
  } else if (ht === 'headscarf') {
    if (faceOn) { c.strokeStyle = sp.hair; c.lineWidth = 0.7; c.beginPath(); c.ellipse(fcx, fcy, frx * 0.8, fry * 0.9, 0, Math.PI * 1.15, Math.PI * 1.85); c.stroke(); }
    dome(hr * 1.1, ry * 1.0, hc, back * hr * 1.2 - 0.6);
    c.fillStyle = h2; for (const q of [[-0.5, -0.6], [0.4, -0.3], [0, -0.95]]) c.fillRect(dx + q[0] * hr, y0 + q[1] * ry, 0.6, 0.6);
    if (co > 0) dot({ x: hx + s * hr * 0.6, y: hy + ry + 0.2 }, 0.9, hc);
  } else if (ht === 'bandage') {
    dome(hr * 1.04, ry * 0.88, sp.hair, back * hr * 0.9);
    c.fillStyle = hc; c.fillRect(hx - hr * 1.04, y0 - 1.5, hr * 2.08, 1.7);
    if (co > -0.5) c.fillStyle = h2, c.fillRect(hx + s * hr * 0.5 + co * hr * 0.35 - 0.5, y0 - 1.15, 1, 1);
  }

  for (const g of arms) if (!behind(g)) drawArm(g);
  c.restore();
}

// ---- pictures -------------------------------------------------------------------------------
// Every figure is drawn big (a "master", MASTER pixels to a figure unit, about 290 pixels tall) with
// all its detail, and reduced with smoothing to the size the game needs. The game keeps only the
// reduced pictures; a master is made again when a different size of it is wanted.
export const MASTER = 7;             // pixels per figure unit in a master
export const PLAY_GAP = 110;         // ms between background pictures made while a mission is running (ways nobody faces yet)...
export const HOT_GAP = 16;           // ...and between ones that are wanted on screen right now
export const HOT_MS = 2.5;           // making pictures inside one drawn frame stops after this much work (always at least one)
export const SLOW_FRAME = 21;        // ms: with frames slower than this (under about 48 a second) nothing is made between frames
export const KEEP_MS = 20000;        // a way nobody has faced for this long may be dropped when the store is full
export const CACHE_BYTES = 90e6;     // reduced pictures kept, in bytes, before the least recently used are dropped
const GAITS = ['', 'run', 'creep', 'c', 'l'];   // pose keys a walk picture may be borrowed from (plain, run, creep, cold, limp)
export const stats = { made: 0, cleared: 0, ms: 0, worst: 0, queued: 0, at: {} };    // `at`: where each was last drawn, in canvas pixels (tests)
if (typeof window !== 'undefined') window.__fig = stats;
const poseKey = po => (po.gait || '') + (po.cold ? 'c' : '') + (po.duck ? 'd' : '') + (po.up ? 'u' : '') + (po.wave ? 'w' : '') + (po.work ? 'k' : '') + (po.limp ? 'l' : '') + (po.wide ? 'e' : '') + (po.ice ? 'i' + po.ice : '');

function canvasOf(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
// The finished drawing at `px` pixels per unit (MASTER for a master; the old direct way draws
// straight at the game's size): the figure, its light and shade, its dark edge.
function render(sp, facing, stq, po, px) {
  const w = Math.ceil((BOX.l + BOX.r) * px), h = Math.ceil((BOX.up + BOX.down) * px), ox = Math.round(BOX.l * px), oy = Math.round(BOX.up * px);
  const raw = canvasOf(w, h), c = raw.getContext('2d');
  c.setTransform(px, 0, 0, px, ox, oy);
  paint(c, sp, facing * Math.PI * 2 / FACINGS, stq, po);
  // light from the top left: the left edge a little brighter, the right side and the lower half in shade
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-atop';
  const half = 7.5 * px * (sp.tall || 1), g = c.createLinearGradient(ox - half, 0, ox + half, 0);
  g.addColorStop(0, 'rgba(255,255,255,.2)'); g.addColorStop(0.42, 'rgba(255,255,255,0)'); g.addColorStop(0.58, 'rgba(10,20,45,0)'); g.addColorStop(1, 'rgba(10,20,45,.34)');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  const v = c.createLinearGradient(0, oy - 36 * px, 0, oy);
  v.addColorStop(0, 'rgba(255,255,255,.07)'); v.addColorStop(0.5, 'rgba(10,20,45,0)'); v.addColorStop(1, 'rgba(10,20,45,.16)');
  c.fillStyle = v; c.fillRect(0, 0, w, h);
  if (po.ice) { c.fillStyle = `rgba(176,208,236,${0.17 * po.ice})`; c.fillRect(0, 0, w, h); }       // freezing: frosted over
  return { cv: raw, ox, oy, px };
}
// a thin dark edge, so a white coat shows on snow and limbs separate from the coat
function edge(m, ice) {
  const w = m.cv.width, h = m.cv.height, out = canvasOf(w, h), o = out.getContext('2d'), t = Math.max(1, Math.round(m.px * 0.3));
  for (const [ax, ay] of [[-t, 0], [t, 0], [0, -t], [0, t], [-t, -t], [t, -t], [-t, t], [t, t]]) o.drawImage(m.cv, ax, ay);
  o.globalCompositeOperation = 'source-in'; o.fillStyle = ice ? 'rgba(60,92,130,.6)' : 'rgba(22,30,44,.62)'; o.fillRect(0, 0, w, h);
  o.globalCompositeOperation = 'source-over'; o.drawImage(m.cv, 0, 0);
  return { cv: out, ox: m.ox, oy: m.oy, px: m.px };
}
function halve(m) {
  const n = canvasOf(Math.ceil(m.cv.width / 2), Math.ceil(m.cv.height / 2)), c = n.getContext('2d');
  c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(m.cv, 0, 0, m.cv.width / 2, m.cv.height / 2);
  return { cv: n, ox: m.ox / 2, oy: m.oy / 2, px: m.px / 2 };
}
// a master: the figure at full size, for anything that wants it (portraits, a map figure, key art)
// (frame: 's' standing, or 0..PHASES-1 through the walk)
export function masterOf(sp, facing = 0, frame = 's', pose = {}) { return edge(render(sp, facing, frame, pose, MASTER), pose.ice); }
// reduce a picture to `px` pixels per unit: by halves while that helps, then the last bit, smoothed
function reduce(m, px) {
  while (m.px / 2 >= px * 1.02) m = halve(m);
  const cur = m.cv, cpx = m.px, cox = m.ox, coy = m.oy;
  const f = px / cpx, ox = Math.round(BOX.l * px), oy = Math.round(BOX.up * px);
  const out = canvasOf(Math.ceil((BOX.l + BOX.r) * px), Math.ceil((BOX.up + BOX.down) * px)), c = out.getContext('2d');
  c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
  c.setTransform(f, 0, 0, f, ox - cox * f, oy - coy * f); c.drawImage(cur, 0, 0);
  return { cv: out, ox, oy, px };
}
// one picture at the game's size. `direct` draws it at that size instead (the way it was first
// built; kept to compare the two).
function make(sp, facing, stq, po, px, direct) {
  const t0 = performance.now();
  // (the edge goes on after the first halving when the picture will be small: a quarter of the work, and it looks the same)
  // (a picture that will be small is painted at half the master's size, still well over the size shown: a third of the work)
  // (painted at 1.6 times the size shown or half the master's, whichever is bigger, then reduced: a third of the work of a full master)
  const R = Math.min(MASTER, Math.max(MASTER / 2, Math.ceil(px * 1.6 * 2) / 2));
  const pic = direct || px >= MASTER ? edge(render(sp, facing, stq, po, px), po.ice) : R >= MASTER ? reduce(edge(render(sp, facing, stq, po, MASTER), po.ice), px) : reduce(edge(render(sp, facing, stq, po, R), po.ice), px);
  const ms = performance.now() - t0; stats.made++; stats.ms += ms; if (ms > stats.worst) stats.worst = ms;
  return pic;
}

// The pictures the game has, by who | facing | pose | step. One that is the wrong size (the canvas
// changed) is still used, stretched, until its replacement has been made.
//
// A walking person must never be left on one picture (that reads as "their legs don't move"; it was
// the fault the owner saw on a phone, 2026-12-22: pictures were made one every 180 to 400 ms in a
// mission, a party of five wants 60 for each way it faces, and whoever was last in the queue stood
// on a stand-in for minutes). So:
// - a picture that is wanted on screen NOW and missing is made on the spot, up to HOT_MS of work in
//   any one drawn frame (always at least one), and the rest of that walk (the same person, facing
//   and pose) goes to the front of the line (`hot`), made one every HOT_GAP ms;
// - until it is there, the stand-in is another WALK picture: the nearest step facing the same way,
//   then the same step in another pose, then the same step facing nearly the same way. A standing
//   picture is never shown for someone walking unless there is nothing else at all;
// - everything else (`queue`: ways they are not facing yet) is made from the moment a mission is
//   chosen (`prewarmMission`), quickly while no mission is running, one every PLAY_GAP ms while one is.
const pics = new Map(), byFace = new Map(), hot = [], queue = [], waiting = new Map(), used = new Map();
let bytes = 0, timer = 0, wantPx = 0, winAt = 0, winMs = 0, winN = 0;
function store(id, face, pic) {
  const old = pics.get(id); if (old) bytes -= old.cv.width * old.cv.height * 4;
  bytes += pic.cv.width * pic.cv.height * 4;
  if (bytes > CACHE_BYTES) trim(face);
  pic.id = id; pics.set(id, pic); byFace.set(face, pic);
  // a browser draws from a fixed picture faster than from another canvas: swap it in when it's ready
  if (typeof createImageBitmap === 'function') createImageBitmap(pic.cv).then(bm => { if (pics.get(id) === pic) pic.cv = bm; else bm.close(); }, () => {});
}
// Too many kept: drop the ones for ways nobody has faced lately (never the ones on screen now).
function trim(keep) {
  const now = performance.now(), old = [...used].filter(([f, t]) => f !== keep && now - t > KEEP_MS).sort((x, y) => x[1] - y[1]);
  const gone = new Set();
  for (const [f] of old) { if (bytes < CACHE_BYTES * 0.7) break; gone.add(f); used.delete(f); byFace.delete(f); for (const [id, pc] of pics) if (id.startsWith(f + '|')) { bytes -= pc.cv.width * pc.cv.height * 4; pics.delete(id); } }
  for (const [f] of byFace) if (!used.has(f) && f !== keep && bytes > CACHE_BYTES * 0.7) { byFace.delete(f); for (const [id, pc] of pics) if (id.startsWith(f + '|')) { bytes -= pc.cv.width * pc.cv.height * 4; pics.delete(id); } }
  stats.cleared++;
}
const busy = () => G.mode === 'play' || G.mode === 'ending' || G.mode === 'dying';
// How long the game's frames are taking (a moving average, measured where figures are drawn). On a
// device with no time to spare, pictures are only made inside a drawn frame (one a frame), never
// between frames as well, and nothing is made ahead while a mission runs.
let frameMs = 16, frameAt0 = 0, madeAt = -1e9;
const strained = () => busy() && frameMs > SLOW_FRAME;
// (behind the warning and the main menu nothing is moving: most of the time goes on pictures there)
const idle = () => G.mode === 'title';
const gap = () => !busy() ? (idle() ? 4 : 12) : hot.length ? (strained() ? 250 : HOT_GAP) : PLAY_GAP;
function build(j) {
  waiting.delete(j.id);
  const have = pics.get(j.id);
  if (!have || have.px < (wantPx || j.px) * 0.84 || have.px > (wantPx || j.px) * 1.9) store(j.id, j.face, make(j.sp, j.facing, j.stq, j.po, wantPx || j.px));
}
function pump() {
  timer = 0;
  const t0 = performance.now(), slow = busy();
  if (slow && strained()) { timer = setTimeout(pump, 250); return; }      // no time to spare: the drawn frames make what is on screen
  while (hot.length || queue.length) {
    build(hot.length ? hot.shift() : queue.shift());
    if (slow) { madeAt = t0; costMs += performance.now() - t0; }
    if (slow || performance.now() - t0 > (idle() ? 12 : 7)) break;
  }
  stats.queued = hot.length + queue.length;
  if (stats.queued) timer = setTimeout(pump, gap());
}
function ask(id, face, sp, facing, stq, po, px, first) {
  const was = waiting.get(id);
  if (was) {                                       // already in line: wanted on screen now? move it to the front
    if (first && !was.first) { const i = queue.indexOf(was); if (i >= 0) queue.splice(i, 1); was.first = true; hot.push(was); if (timer) { clearTimeout(timer); timer = setTimeout(pump, HOT_GAP); } }
    return;
  }
  const j = { id, face, sp, facing, stq, po, px, first };
  waiting.set(id, j); (first ? hot : queue).push(j);
  stats.queued = hot.length + queue.length;
  if (!timer) timer = setTimeout(pump, gap());
}
// may one more picture be made inside this drawn frame? (HOT_MS of making a frame, and always one)
// core/render.js says when a new frame is being drawn (a slow frame takes longer than any fixed window)
let frameNo = 0, winFrame = -1, costMs = 0;
export function figuresFrame() { frameNo++; }
function newFrame() {
  const now = performance.now();
  if (winFrame !== frameNo || now - winAt > 400) {
    if (frameAt0 && now - frameAt0 < 250) frameMs += (now - frameAt0 - winMs - frameMs) * 0.1;      // (less what making pictures cost)
    frameAt0 = now; winAt = now; winMs = 0; winN = 0; winFrame = frameNo;
  }
}
// ms spent making pictures since this was last asked (core/loop.js takes it off the frame time it judges the device by)
export function figureCost() { const c = costMs; costMs = 0; return c; }
function room() {
  return winN === 0 || (winMs < HOT_MS && !strained());      // (a device with no time to spare: one a frame)
}
function makeNow(id, face, sp, facing, stq, po, px) {
  const j = waiting.get(id);
  if (j) { waiting.delete(id); const q = j.first ? hot : queue, i = q.indexOf(j); if (i >= 0) q.splice(i, 1); }
  const t0 = performance.now(), pic = make(sp, facing, stq, po, px);
  const cost = performance.now() - t0; winMs += cost; costMs += cost; winN++; madeAt = t0; stats.now = (stats.now || 0) + 1;
  store(id, face, pic); return pic;
}
const NEAR = [1, FACINGS - 1, 2, FACINGS - 2];     // the facings either side, nearest first
function picture(key, sp, facing, stq, po, px) {
  const got = pictureOf(key, sp, facing, stq, po, px);
  if (stats.rec) stats.rec.push([G.t, key, facing, poseKey(po), stq, got.id, got.px === px ? 1 : 0]);
  return got;
}
function pictureOf(key, sp, facing, stq, po, px) {
  const pk = poseKey(po), face = key + '|' + facing + '|' + pk, id = face + '|' + stq;
  wantPx = px; newFrame(); used.set(face, winAt);
  let pic = pics.get(id);
  if (pic) { if (pic.px < px * 0.84 || pic.px > px * 1.9) ask(id, face, sp, facing, stq, po, px); return pic; }      // (the wrong size still walks: its replacement can wait its turn. A little out is left alone: a change of sharpness or a closer shot would otherwise have everybody painted again, all at once)
  const walking = typeof stq === 'number';
  // wanted now: the rest of this walk goes to the front of the line, this step is made on the spot if there is room
  if (walking) for (let d = 1; d < PHASES; d++) { const q = (stq + d) % PHASES; if (!pics.has(face + '|' + q)) ask(face + '|' + q, face, sp, facing, q, po, px, true); }
  if (room()) return makeNow(id, face, sp, facing, stq, po, px);
  ask(id, face, sp, facing, stq, po, px, true);
  if (walking) {
    // another step of the same walk (the nearest), the same step in another pose, the same step facing nearly this way
    for (let d = 1; d <= PHASES / 2; d++) { pic = pics.get(face + '|' + (stq + d) % PHASES) || pics.get(face + '|' + (stq - d + PHASES) % PHASES); if (pic) return pic; }
    for (const g of GAITS) if (g !== pk && (pic = pics.get(key + '|' + facing + '|' + g + '|' + stq))) return pic;
    for (const n of NEAR) for (const g of [pk, ...GAITS]) if ((pic = pics.get(key + '|' + (facing + n) % FACINGS + '|' + g + '|' + stq))) return pic;
    return makeNow(id, face, sp, facing, stq, po, px);          // nothing that walks: make it, whatever it costs
  }
  for (const [k, v] of byFace) if (k.startsWith(key + '|' + facing + '|')) return v;      // the same way in another pose
  return makeNow(id, face, sp, facing, stq, po, px);
}
export function clearFigures() { pics.clear(); byFace.clear(); used.clear(); bytes = 0; hot.length = 0; queue.length = 0; waiting.clear(); }
// Get a kind of person's walk ready (all eight ways) before they are needed: standing and walking
// first, then running and creeping. `prewarmMission` (level.js, when a mission is chosen) does it for
// you and that level's people, walks first for everyone; the portraits outside a mission do it too.
stats.prewarm = (type, role) => prewarm(type, role);
const guessPx = () => wantPx || Math.max(0.5, Math.round(S * dpr * FIG_SCALE * PS * 8) / 8);
function warm(type, role, pose, stand) {
  const sp = type === 'player' ? LOOKS.player : lookOf(role || type), px = guessPx(), pk = poseKey(pose);
  for (let f = 0; f < FACINGS; f++) for (const q of stand ? ['s', ...Array(PHASES).keys()] : [...Array(PHASES).keys()]) { const face = type + '|' + f + '|' + pk, id = face + '|' + q; if (!pics.has(id)) ask(id, face, sp, f, q, pose, px); }
}
// (raid/sleds.js dressMate: the pictures of someone whose clothes have changed)
export function forgetLook(id) { for (const k of pics.keys()) if (k.startsWith(id + '|')) pics.delete(k); }
export function prewarm(type, role) {
  warm(type, role, type === 'injured' ? { limp: 1 } : {}, true);
  if (type !== 'injured') warm(type, role, { gait: 'run' });
  if (type !== 'injured') warm(type, role, { gait: 'creep' });
}
export function prewarmMission(types) {
  const all = ['player', ...types.filter(t => t !== 'player')];
  for (const t of all) warm(t, null, t === 'injured' ? { limp: 1 } : {}, true);
  for (const t of all) if (t !== 'injured') warm(t, null, { gait: 'run' });
  for (const t of all) if (t !== 'injured') warm(t, null, { gait: 'creep' });
}

// the nearest of the eight facings to a direction on the ground (dx right, dy down the screen)
const facingOf = (dx, dy) => ((Math.round(Math.atan2(dx, dy) / (Math.PI * 2 / FACINGS)) % FACINGS) + FACINGS) % FACINGS;
// ...but hold the one we had unless the direction has clearly left it (no flicker on a boundary)
function steady(prev, dx, dy) {
  if (prev == null) return facingOf(dx, dy);
  const a = Math.atan2(dx, dy), b = prev * Math.PI * 2 / FACINGS;
  let d = Math.abs(a - b) % (Math.PI * 2); if (d > Math.PI) d = Math.PI * 2 - d;
  return d > Math.PI / FACINGS * 1.35 ? facingOf(dx, dy) : prev;
}

// Draw a figure with its feet at (x, y) on the ground.
// o: { key, facing (0..7; 0 towards the camera, 2 right, 4 away, 6 left), frame ('s', 0..PHASES-1, 'k<n>'), sc, pose,
//      tilt (radians, about the feet), shake (drawing units), breathe }
export function drawPerson(sp, x, y, o) {
  const t = ctx.getTransform(), px = Math.max(0.5, Math.round(t.a * FIG_SCALE * PS * 8) / 8);
  // (in the camp's own scene they stand in its light: raid/camp.js campLight, party/light.js)
  const L = G.raid && G.raid.cine && G.raid.lightAt ? G.raid.lightAt(x, y) : null, lit = pc => (L ? litPicture(pc, L, typeof o.frame === 'number', typeof o.frame === 'number' ? (o.key || sp.coat) + '|' + (o.facing || 0) : null) : pc);
  const pic = lit(picture(o.key || sp.coat, sp, o.facing || 0, o.frame == null ? 's' : o.frame, o.pose || {}, px));
  const under = o.under ? lit(picture(o.key || sp.coat, sp, o.facing || 0, o.under.frame, o.under.pose, px)) : null;
  // Scaled from the size each picture was MADE at (`pic.px`), never from the size asked for: the store hands out a
  // picture left from another size (a camera zoom, a turned phone, a lower `setQuality`) until its replacement is
  // made, and half a walk of each, drawn as they come, is a person flickering between big and small.
  const life = (o.sc == null ? 1 : o.sc) * t.a * FIG_SCALE * PS, moved = o.tilt || o.breathe;
  const dx = t.a * (x + (o.shake || 0)) + t.e, dy = t.d * Y(y) + t.f;
  const alpha = ctx.globalAlpha;
  if (o.key) { const q = stats.at[o.key] || (stats.at[o.key] = [0, 0, 0]); q[0] = dx; q[1] = dy; q[2] = G.t; }      // canvas pixels
  const put = (pc, al) => {
    const sc = life / pc.px; ctx.globalAlpha = al;
    if (moved || Math.abs(sc - 1) > 0.02) { ctx.setTransform(sc, 0, 0, sc * (1 + (o.breathe || 0)), dx, dy); if (o.tilt) ctx.rotate(o.tilt); ctx.drawImage(pc.cv, -pc.ox, -pc.oy); }
    else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(pc.cv, Math.round(dx) - pc.ox, Math.round(dy) - pc.oy); }      // the right size already: copied pixel for pixel
  };
  ctx.save();
  const fade = under && under !== pic && !moved;                    // one gait fading into the next
  if (fade) put(under, alpha);
  put(pic, fade ? alpha * Math.min(1, o.mix * 1.25) : alpha);
  ctx.restore();
}

// ---- who is doing what ----------------------------------------------------------------------
const QUIET = 0.34;                  // at or under this pace someone is creeping (PACE.quiet is 0.32)
const COLD_AT = 32;                  // warmth at which everyone hugs themselves
const seen = new Map();              // per person: where they last were and which way they face
export const TURN_TIME = 0.055;      // seconds a figure takes to turn one facing (45 degrees), so nobody snaps round
// turn the facing shown one step at a time towards the one wanted
function turned(m, want) {
  if (m.s == null || G.t < (m.ts || 0) || G.t - (m.ts || 0) > 1) { m.s = want; m.ts = G.t; }
  else if (m.s !== want && G.t - m.ts >= TURN_TIME) { const d = (want - m.s + FACINGS) % FACINGS; m.s = (m.s + (d <= FACINGS / 2 ? 1 : FACINGS - 1)) % FACINGS; m.ts = G.t; }
  else if (m.s === want) m.ts = G.t;
  return m.s;
}
// how far someone has gone, for a cadence that follows the ground (running)
function travelled(m, x, y) {
  if (m.lx != null) { const d = Math.hypot(x - m.lx, y - m.ly); if (d < 40) m.dist = (m.dist || 0) + d; }
  m.lx = x; m.ly = y; return m.dist || 0;
}
export const RUN_CYCLE = 47;         // world units covered in one full running cycle (two steps), so the feet nearly keep up with the ground
export const BLEND = 0.16;           // seconds over which one gait fades into the next
// the frame for a gait, and a note of the one before it for a moment so the change can be faded
function gaited(m, o, po, walkFrame, child) {
  const run = po.gait === 'run' && !po.limp;
  if (run) o.frame = frameAt((m.dist || 0) / (RUN_CYCLE * (child ? 0.6 : 1)) * Math.PI * 2);
  else if (walkFrame != null) o.frame = walkFrame;
  const g = po.gait || '';
  if (m.g !== g) { if (m.g != null && G.t - (m.t0 || 0) < 1) { m.from = { pose: { ...po, gait: m.g }, frame: m.lastFrame }; m.gt = G.t; } m.g = g; }
  m.t0 = G.t;
  if (m.from && G.t - m.gt < BLEND && G.t >= m.gt && typeof o.frame === 'number') { o.under = { pose: m.from.pose, frame: typeof m.from.frame === 'number' ? o.frame : 's' }; o.mix = (G.t - m.gt) / BLEND; } else m.from = null;
  m.lastFrame = o.frame;
}
function facingFor(key, x, y, fx) {
  let m = seen.get(key);
  if (!m) seen.set(key, m = { x, y, f: null, t: -9 });
  travelled(m, x, y);
  const dx = x - m.x, dy = y - m.y, d2 = dx * dx + dy * dy;
  if (d2 > 70 * 70 || G.t < m.t) { m.x = x; m.y = y; m.f = null; m.s = null; }  // put somewhere else: forget
  else if (d2 > 9) { m.f = steady(m.f, dx, dy); m.x = x; m.y = y; }
  m.t = G.t;
  return turned(m, m.f == null ? (fx < 0 ? 7 : 1) : m.f);                     // never moved: three-quarters, the way fx says
}
// The game hands over the walk as a sine (`step`); whether it is rising or falling says which half
// of the cycle it is in, which is what puts the right foot in the air.
const cycles = new Map();
const frameAt = ph => ((Math.round(ph / (Math.PI * 2) * PHASES) % PHASES) + PHASES) % PHASES;
function frameOf(key, step) {
  let m = cycles.get(key); if (!m) cycles.set(key, m = { prev: 0, up: true });
  const v = Math.max(-1, Math.min(1, step));
  if (v > m.prev + 1e-4) m.up = true; else if (v < m.prev - 1e-4) m.up = false;
  m.prev = v;
  return frameAt(m.up ? Math.asin(v) : Math.PI - Math.asin(v));
}
// The game's own call: someone of this kind at (x, y), as `look(x, y, fx, step, sc)` gets them.
// extra: { limp, shake } from the kind's own `look`.
export function drawRole(role, x, y, fx, step, sc, extra) {
  const sp = lookOf(role), id = role.id, play = G.mode === 'play';
  const f = G.party && G.mode !== 'meta' && G.mode !== 'title' ? G.party.find(q => q.role.id === id) : null;
  const here = f && Math.abs(f.x - x) < 1 && Math.abs(f.y - y) < 1;        // (not a portrait or someone waiting)
  const po = {}, o = { key: id, frame: 's', pose: po, sc: 1 };
  if (sc > 0.5 && sc < 0.8) po.duck = 1; else o.sc = sc;
  const moving = here && f.moving;
  if (extra && extra.limp) po.limp = 1;
  if (here && f.seized) { po.up = 1; po.wave = Math.floor(G.t * 6) % 2; po.wide = 1; o.tilt = Math.sin(G.t * 9) * 0.3 + Math.sin(G.t * 23) * 0.08; o.frame = frameAt(G.t * 15); o.shake = Math.sin(G.t * 31) * 0.6; }
  else if (here && f.panic) { po.up = 1; po.wave = Math.floor(G.t * 8) % 2; po.wide = 1; o.shake = Math.sin(G.t * 40) * 1.2; }
  else if (po.duck) { /* crouched */ }
  else if (here && f.atJob && !f.moving) { po.work = 1; o.frame = 'k' + Math.round(Math.max(-1, Math.min(1, (step || 0) * 2.6)) * STEPS); }
  else if (here && play) {
    if (moving && G.boost > 0) po.gait = 'run';
    else if (G.player.moving && G.pace <= QUIET && !po.limp) po.gait = 'creep';     // everyone creeps when you do, even between steps
    if (G.warm <= COLD_AT && !G.inside && po.gait !== 'run') po.cold = 1;
  }
  // (a follower in the train has their own walk phase, `f.walk` (party/train.js): read the step straight from it;
  // working it back out of the sine loses a step at each end of the stride when frames are slow)
  const wf = moving && !po.up && !po.duck ? (f.walk != null && Math.abs(G.t - (f.walkAt == null ? -9 : f.walkAt)) < 0.1 ? frameAt(f.walk) : frameOf(id, step || 0)) : null;
  if (!moving && !po.work && !po.up) o.breathe = Math.sin(G.t * 2.2 + x) * 0.012;
  if (po.cold && !moving) o.shake = Math.sin(G.t * 34) * 0.28;
  o.facing = here ? (po.work || po.duck ? (fx < 0 ? 7 : 1) : facingFor(id, x, y, fx)) : (fx < 0 ? 7 : 1);
  if (here && !po.up && !po.duck && !po.work) gaited(seen.get(id) || {}, o, po, wf, sp.child); else if (wf != null) o.frame = wf;
  drawPerson(sp, x, y, o);
}
// You. `p` is G.player; o: { sc, frozen (0..1), hang (under the parachute) }
export function drawYou(p, o) {
  const sp = LOOKS.player, po = {}, q = { key: 'player', pose: po, sc: o.sc, frame: p.moving ? frameAt(p.walk) : 's' };
  const play = G.mode === 'play';
  if (o.hang) { po.up = 1; q.facing = 0; q.frame = 's'; }
  else {
    const m = seen.get('player') || {};
    if (p.moving || m.f == null) m.f = steady(G.t < (m.t || 0) ? null : m.f, p.fx, p.fy || 0);
    seen.set('player', m); q.facing = turned(m, m.f); m.t = G.t; travelled(m, p.x, p.y);
    if (play && p.moving && G.boost > 0) po.gait = 'run';
    else if (play && p.moving && G.pace <= QUIET) po.gait = 'creep';
    if (play && G.warm <= COLD_AT && !G.inside && po.gait !== 'run') po.cold = 1;
    if (G.mode === 'dying' && G.cause === 'caught') { po.up = 1; po.wide = 1; po.wave = Math.floor(G.t * 8) % 2; q.frame = frameAt(G.t * 15); }
  }
  if (!o.hang && !po.up && !o.frozen) gaited(seen.get('player'), q, po, p.moving ? frameAt(p.walk) : null, false);
  if (o.frozen) { po.ice = Math.max(1, Math.round(o.frozen * 4)); po.cold = 1; po.gait = ''; q.frame = 's'; }
  else if (!p.moving && !po.up) { q.breathe = Math.sin(G.t * 2.2) * 0.012; if (po.cold) q.shake = Math.sin(G.t * 34) * 0.28; }
  drawPerson(sp, p.x, p.y, q);
}
// The old call (a coat and a hat colour), kept for anything that still uses it.
export function drawPlain(x, y, fx, step, coat, hat, sc) {
  const id = 'plain' + coat + hat;
  const sp = plain[id] || (plain[id] = { coat, trousers: '#3d4654', boots: '#2a1d14', gloves: hat, scarf: hat, skin: '#e9c3a0', hair: '#4a3323', hat: ['knit', hat, '#ffffff'] });
  drawPerson(sp, x, y, { key: id, facing: fx < 0 ? 7 : 1, frame: step ? frameOf(id, step) : 's', sc });
}
// A picture for the screens outside a mission: a canvas w x h drawing units at `scale` pixels a
// unit, the figure standing on the bottom edge (less `foot`), turned a little towards the light.
export function figureCanvas(type, role, w, h, scale, foot = 4) {
  const sp = type === 'player' ? LOOKS.player : lookOf(role || type);
  const out = document.createElement('canvas'); out.width = Math.ceil(w * scale); out.height = Math.ceil(h * scale);
  const pic = make(sp, 0, 's', {}, scale * FIG_SCALE * PORTRAIT_FIT);
  prewarm(type, role); if (type !== 'player') prewarm('player');
  out.getContext('2d').drawImage(pic.cv, Math.round(w * scale / 2) - pic.ox, Math.round((h - foot) * scale) - pic.oy);
  return out;
}
// (for sheets and tests) one picture: a look, a facing, a frame ('s', 0..PHASES-1, 'k<n>'), a pose; `direct` draws at that size
export function figureCanvasPose(sp, facing, frame, pose, px, direct) { return make(sp, facing, frame, pose, px, direct); }

// ---- the call for other code ------------------------------------------------------------------
// drawFigure(kind, { x, y, facing, pose, t, scale, fx, tilt, key }): one person, feet at the ground
// point (x, y). `kind` is a PEOPLE id ('medic'), 'player', a role object, or a look (an entry like
// those in LOOKS). `facing` is 0..7 (0 towards the camera, 2 right, 4 away, 6 left); without it
// `fx` (< 0 left, else right) picks a three-quarter view. `pose` is one of 'stand', 'walk', 'run',
// 'creep', 'cold', 'coldwalk', 'seized', 'panic', 'work', 'duck', 'up', 'frozen', 'limp', or a
// pose object. `t` is the time in seconds that drives the motion (the mission clock if left out).
// `scale` 1 is life size. `key` names this figure when two of a kind are on screen.
// `coatOf(kind)` is the colour of their coat (for anything that shows who is inside something).
export const coatOf = kind => (kind === 'player' ? LOOKS.player : lookOf(kind)).coat;
export function drawFigure(kind, o = {}) {
  const sp = kind === 'player' ? LOOKS.player : typeof kind === 'object' && kind.coat ? kind : lookOf(kind);
  const id = o.key || (typeof kind === 'string' ? kind : kind.id || sp.coat), t = o.t == null ? G.t : o.t;
  const name = typeof o.pose === 'string' ? o.pose : '', po = o.pose && typeof o.pose === 'object' ? { ...o.pose } : {};
  const q = { key: id, pose: po, sc: o.scale == null ? 1 : o.scale, tilt: o.tilt || 0, frame: 's', facing: o.facing == null ? (o.fx < 0 ? 7 : 1) : ((o.facing % FACINGS) + FACINGS) % FACINGS };
  if (name === 'walk' || name === 'coldwalk' || name === 'limp') q.frame = frameAt(t * 12);
  if (name === 'run') { po.gait = 'run'; q.frame = frameAt(t * 19); }
  if (name === 'creep') { po.gait = 'creep'; q.frame = frameAt(t * 12); }
  if (name === 'cold' || name === 'coldwalk') { po.cold = 1; if (name === 'cold') q.shake = Math.sin(t * 34) * 0.28; }
  if (name === 'limp') po.limp = 1;
  if (name === 'seized') { po.up = 1; po.wide = 1; po.wave = Math.floor(t * 6) % 2; q.tilt += Math.sin(t * 9) * 0.3 + Math.sin(t * 23) * 0.08; q.frame = frameAt(t * 15); q.shake = Math.sin(t * 31) * 0.6; }
  if (name === 'panic') { po.up = 1; po.wide = 1; po.wave = Math.floor(t * 8) % 2; q.shake = Math.sin(t * 40) * 1.2; }
  if (name === 'up') po.up = 1;
  if (name === 'work') { po.work = 1; q.frame = 'k' + Math.round(Math.sin(t * 16) * 0.9 * STEPS); }
  if (name === 'duck') po.duck = 1;
  if (name === 'frozen') { po.ice = 4; po.cold = 1; }
  if (q.frame === 's' && !po.up && !po.ice) q.breathe = Math.sin(t * 2.2 + (o.x || 0)) * 0.012;
  drawPerson(sp, o.x || 0, o.y || 0, q);
}
