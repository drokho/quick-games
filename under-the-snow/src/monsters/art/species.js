// The two kinds of monster as measurements and colours (see model.js for what each number shapes).
// The leviathan is the animal on the game card (art/card-key-art.png): a huge slate-blue thing
// between a whale and a shark, a deep wedge of a head with a pale lower jaw and rows of pale
// teeth, snow lying on its back, tall swept-back fins with frosted edges. The tracker is a
// different animal in the same world: slim and rust-coloured, with a long thin snout for sniffing.
// The lurker is a third: short, broad and flat, ash-pale with a charcoal back, nearly all mouth
// (its jaws open far wider than the others'), needle teeth, and rows of short thorns for fins.

export const LEVIATHAN = {
  id: 'leviathan',
  head: { x0: -12, x1: 27, hinge: -9, w: 16, wTip: 0.42, wPow: 1.5, hu: 14, huTip: 0.42, huPow: 1.3, hl: 8.5, hlTip: 0.42, box: 0.62, lowerLen: 0.93, lowerW: 0.9, eye: 0.3 },
  neck: { x0: -25, x1: -8, w0: 15, w1: 16.2, top0: 12.5, top1: 14.2, bot0: -7.5, bot1: -8.6 },
  jaw: { up: 0.62, down: 0.34 },
  teeth: { n: 8, from: 0.3, len: 4.2, lowerLen: 2.6, r: 1.15, rake: -0.8 },
  seg: { len: 1.9, top: 0.92, belly: 0.72 },
  fin: { H: 30, thick: 2.6, front: s => 11 - 22 * s ** 1.08, back: s => -9 - 2.5 * s + 4 * Math.sin(Math.PI * s) },
  body: { len: 150, sway: 9, r: [14.6, 16.5, 16.5, 14.5, 11.5, 8, 4.5], fins: [[0.14, 1], [0.32, 0.92], [0.5, 0.74], [0.67, 0.52]] },
  pal: {
    back: [26, 36, 52], flank: [52, 70, 94], belly: [176, 192, 190], bellyDark: [118, 138, 142],
    scar: 0.022, scarCol: [128, 150, 172], snowFrom: 1.12, snowPatch: 1.3, snowCol: [238, 244, 250], snowShade: [176, 198, 222], frost: 0.14, frostCol: [140, 172, 206],
    gum: [74, 76, 100], mouth: [30, 16, 26], tongue: [88, 46, 60], tooth: [240, 242, 228], eye: [226, 236, 190],
    amb: 0.5, dif: 0.75, sheen: 0.55, moon: [120, 160, 210]
  }
};

export const TRACKER = {
  id: 'tracker',
  head: { x0: -8, x1: 30, hinge: -6, w: 8.5, wTip: 0.3, wPow: 0.8, hu: 7.5, huTip: 0.36, huPow: 0.7, hl: 4.2, hlTip: 0.4, box: 0.7, lowerLen: 0.95, lowerW: 0.88, eye: 0.2 },
  neck: { x0: -17, x1: -5, w0: 8, w1: 8.8, top0: 7, top1: 7.8, bot0: -3.8, bot1: -4.3 },
  jaw: { up: 0.5, down: 0.3 },
  teeth: { n: 11, from: 0.25, len: 2.2, lowerLen: 1.7, r: 0.55, rake: -0.3 },
  seg: { len: 2, top: 0.9, belly: 0.7 },
  fin: { H: 9, thick: 1, front: s => 6 - 9 * s ** 1.2, back: s => -6 + 2.2 * s + 1.2 * Math.sin(Math.PI * s) },
  body: { len: 120, sway: 8, r: [8.2, 8.6, 8.2, 7.6, 6.8, 5.6, 4, 2.4], fins: [[0.12, 1, -1], [0.12, 1, 1], [0.3, 0.9, -1], [0.3, 0.9, 1], [0.48, 0.75, -1], [0.48, 0.75, 1], [0.66, 0.55, -1], [0.66, 0.55, 1]] },
  pal: {
    back: [66, 34, 22], flank: [142, 66, 30], belly: [226, 190, 150], bellyDark: [176, 130, 96],
    scar: 0.02, scarCol: [206, 140, 90], snowFrom: 1.2, snowPatch: 1.1, snowCol: [238, 243, 249], snowShade: [200, 196, 200], frost: 0.1, frostCol: [214, 170, 130], detail: 1.8,
    gum: [120, 56, 60], mouth: [40, 14, 16], tongue: [110, 48, 52], tooth: [244, 240, 224], eye: [250, 226, 120],
    amb: 0.55, dif: 0.7, sheen: 0.4, moon: [160, 150, 150]
  }
};

export const LURKER = {
  id: 'lurker',
  head: { x0: -9, x1: 18, hinge: -7, w: 15.5, wTip: 0.74, wPow: 2.4, hu: 7.6, huTip: 0.6, huPow: 1.8, hl: 6.8, hlTip: 0.62, box: 0.5, lowerLen: 1, lowerW: 0.98, eye: 0.42 },
  neck: { x0: -20, x1: -6, w0: 13, w1: 15, top0: 6.6, top1: 7.4, bot0: -5.6, bot1: -6.4 },
  jaw: { up: 1.0, down: 0.5 },
  teeth: { n: 13, from: 0.12, len: 3.6, lowerLen: 3.1, r: 0.62, rake: -0.15 },
  seg: { len: 1.5, top: 0.72, belly: 0.6 },
  fin: { H: 11, thick: 1.1, front: s => 2.6 - 4.2 * s, back: s => -2.6 - 1.2 * s },
  body: { len: 66, sway: 5, r: [13.5, 14, 12.5, 10, 7, 3.6], fins: [[0.1, 1, -1], [0.1, 1, 1], [0.1, 0.8, 0], [0.3, 0.9, -1], [0.3, 0.9, 1], [0.3, 0.7, 0], [0.5, 0.75, -1], [0.5, 0.75, 1], [0.7, 0.55, 0]] },
  pal: {
    back: [52, 54, 66], flank: [158, 164, 174], belly: [238, 234, 224], bellyDark: [196, 190, 184],
    scar: 0.05, scarCol: [70, 72, 86], snowFrom: 1.02, snowPatch: 1.5, snowCol: [240, 245, 250], snowShade: [190, 204, 222], frost: 0.2, frostCol: [206, 214, 226], detail: 1.5,
    gum: [150, 64, 86], mouth: [58, 10, 30], tongue: [168, 72, 92], tooth: [250, 248, 236], eye: [210, 236, 120],
    amb: 0.56, dif: 0.7, sheen: 0.35, moon: [150, 170, 200]
  }
};
