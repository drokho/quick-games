// Writes a world's songs. Every song in a world shares its theme (key, scale, lead sound, drum feel,
// tempo range); each one gets its own chord progression, melody, arpeggio, bass line and tempo.
// Seeded, so a level always plays the same song.

export const ARPS = [[0, 1, 2, 3, 2, 1, 0, 1], [0, 2, 1, 3, 0, 2, 1, 3], [0, 1, 2, 1, 0, 1, 2, 3], [3, 2, 1, 0, 1, 2, 3, 2], [0, 2, 3, 2, 1, 2, 3, 1]];
const BASSES = ['oct', 'walk', 'pulse', 'oct', 'walk'];
const TEMPO_SHIFT = [0, -6, 6, -3, 9];
// one bar is 8 eighth notes; each rhythm lists the eighths a note starts on
const RHYTHMS = [[0, 2, 3, 5, 6], [0, 3, 4, 6], [0, 1, 2, 4, 6], [0, 2, 4, 5, 6], [0, 3, 6], [0, 2, 3, 4, 6], [0, 1, 3, 4, 6, 7], [0, 2, 5, 6]];
const ENDS = [[0, 2, 4], [0, 4], [0, 2, 3, 4]];

const rng = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const fold = (n, lo, hi) => { while (n < lo) n += 12; while (n > hi) n -= 12; return n; };

// song i (0..4) of a world, using chord progression p from its theme. The first four worlds keep their
// original, hand-written song 0 and compose 1..4 from progressions 0..3; newer worlds compose all five.
export function compose(theme, i, seed, p = i - 1) {
  const r = rng(seed), pick = a => a[Math.floor(r() * a.length)];
  const { key, scale } = theme, prog = theme.progs[p % theme.progs.length];

  // triads built on the scale, voiced in the pad's range; majorV turns the fifth chord major
  const triad = d => [0, 2, 4].map(k => { const j = d + k; return key + scale[j % 7] + 12 * Math.floor(j / 7); });
  const ch = prog.map(d => {
    const t = triad(d); if (theme.majorV && d === 4) t[1] += 1;
    return t.map(n => fold(n + 12, 53, 69)).sort((a, b) => a - b);
  });
  const root = prog.map(d => fold(key + scale[d], 38, 50));

  // the melody walks the scale between D4 and D6, landing on chord tones at the start of each bar
  const notes = [];
  for (let o = 0; o < 4; o++) for (const s of scale) { const n = key + 12 * (o + 1) + s; if (n >= 62 && n <= 86) notes.push(n); }
  notes.sort((a, b) => a - b);
  const pcs = ch.map(c => c.map(n => n % 12)), rootPc = root.map(n => n % 12);
  const nearest = (from, set) => {
    for (let d = 0; d < notes.length; d++) for (const k of [from - d, from + d])
      if (k >= 1 && k < notes.length - 1 && set.includes(notes[k] % 12)) return k;
    return from;
  };
  const keepIn = k => k < 2 ? 2 + (2 - k) : k > notes.length - 3 ? notes.length - 3 - (k - (notes.length - 3)) : k;

  // a motif (A), the motif answered upside down, a contrasting B, and cadences that settle on the chord's root
  const rA = pick(RHYTHMS), rB = pick(RHYTHMS.filter(x => x !== rA)), rEnd = pick(ENDS);
  const contour = n => Array.from({ length: n }, () => pick([-2, -1, -1, 1, 1, 2, 0]));
  const cA = contour(rA.length), cB = contour(rB.length);
  const plan = [[rA, cA], [rA, cA.map(x => -x)], [rA, cA], [rEnd, null], [rB, cB], [rB, cB], [rA, cA], [rEnd, null]];
  const mel = new Array(64).fill(null);
  let idx = Math.floor(notes.length / 2);
  plan.forEach(([rh, ct], bar) => {
    const set = pcs[bar % 4];
    rh.forEach((on, k) => {
      const last = k === rh.length - 1, cadence = !ct && last;
      if (k === 0) idx = nearest(idx, set);
      else if (ct) idx = keepIn(idx + ct[k]);
      else idx = nearest(idx + (r() < .5 ? 1 : -1), set);
      if (cadence) idx = nearest(idx, [rootPc[bar % 4]]);
      const len = (last ? 8 : rh[k + 1]) - on;
      mel[bar * 8 + on] = { n: notes[idx], len, stac: !cadence && len === 1 && r() < theme.stac };
    });
  });

  return {
    tempo: theme.tempo + TEMPO_SHIFT[i], ch, root, mel,
    drums: theme.drums[i % theme.drums.length], lead: theme.leads[i % theme.leads.length],
    arp: ARPS[i % ARPS.length], bass: BASSES[i]
  };
}
