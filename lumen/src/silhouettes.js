// The extra shapes that set each world's signature shadow apart, drawn over the shared dark body.
// Shape carries the identity as much as eye color does, so shadows read at a glance on a small screen.
const TAU = Math.PI * 2;

// c: canvas context, (x, y, r): where and how big, ph: the shadow's own phase, t: clock, rim/eye: its colors, a: opacity
export function drawSilhouette(c, kind, x, y, r, ph, t, rim, eye, a = 1) {
  c.save();
  if (kind === 'drifter') {
    // three wavy tentacles trailing under a jellyfish dome
    c.strokeStyle = `rgba(${rim},${.55 * a})`; c.lineWidth = Math.max(1.5, r * .12); c.lineCap = 'round';
    for (let k = -1; k <= 1; k++) {
      const x0 = x + k * r * .45, y0 = y + r * .55;
      c.beginPath(); c.moveTo(x0, y0);
      for (let j = 1; j <= 4; j++) c.lineTo(x0 + Math.sin(t * 4 + ph + k * 1.7 + j) * r * .22, y0 + j * r * .28);
      c.stroke();
    }
  } else if (kind === 'cinder') {
    // glowing cracks across the body, pulsing like coals
    c.strokeStyle = `rgba(255,140,60,${(.55 + .35 * Math.sin(t * 5 + ph)) * a})`; c.lineWidth = Math.max(1.2, r * .09);
    for (let k = 0; k < 3; k++) {
      const q = ph + k * 2.1;
      c.beginPath(); c.moveTo(x + Math.cos(q) * r * .15, y + Math.sin(q) * r * .15);
      c.lineTo(x + Math.cos(q + .5) * r * .55, y + Math.sin(q + .5) * r * .55);
      c.lineTo(x + Math.cos(q + .1) * r * .9, y + Math.sin(q + .1) * r * .9); c.stroke();
    }
  } else if (kind === 'thorn') {
    // a ring of spikes
    c.fillStyle = `rgba(1,1,8,${.9 * a})`; c.strokeStyle = `rgba(${rim},${.6 * a})`; c.lineWidth = 1.2;
    for (let k = 0; k < 9; k++) {
      const q = ph + k / 9 * TAU;
      c.beginPath(); c.moveTo(x + Math.cos(q - .16) * r * .8, y + Math.sin(q - .16) * r * .8);
      c.lineTo(x + Math.cos(q) * r * 1.55, y + Math.sin(q) * r * 1.55);
      c.lineTo(x + Math.cos(q + .16) * r * .8, y + Math.sin(q + .16) * r * .8); c.closePath(); c.fill(); c.stroke();
    }
  } else if (kind === 'frostbite') {
    // six frost points with little crossbars
    c.strokeStyle = `rgba(${rim},${.7 * a})`; c.lineWidth = Math.max(1.2, r * .08); c.lineCap = 'round';
    for (let k = 0; k < 6; k++) {
      const q = ph * .2 + t * .3 + k / 6 * TAU, cx = Math.cos(q), cy = Math.sin(q);
      c.beginPath(); c.moveTo(x + cx * r * 1.02, y + cy * r * 1.02); c.lineTo(x + cx * r * 1.5, y + cy * r * 1.5); c.stroke();
      const mx = x + cx * r * 1.28, my = y + cy * r * 1.28;
      c.beginPath(); c.moveTo(mx - cy * r * .15, my + cx * r * .15); c.lineTo(mx + cy * r * .15, my - cx * r * .15); c.stroke();
    }
  } else if (kind === 'mimic') {
    // a jagged grin under its eyes once it has shown itself
    c.strokeStyle = `rgba(${eye},${.85 * a})`; c.lineWidth = Math.max(1.2, r * .09);
    c.beginPath();
    for (let k = 0; k <= 6; k++) c.lineTo(x - r * .45 + k * r * .15, y + r * .3 + (k % 2 ? r * .14 : 0));
    c.stroke();
  } else if (kind === 'flicker') {
    // a broken, spinning outline that never quite holds still
    c.strokeStyle = `rgba(${rim},${.7 * a})`; c.lineWidth = Math.max(1.5, r * .1);
    c.setLineDash([r * .35, r * .3]); c.lineDashOffset = -t * r * 2;
    c.beginPath(); c.arc(x, y, r * 1.3 + Math.sin(t * 20 + ph) * r * .05, 0, TAU); c.stroke();
  } else if (kind === 'shroud') {
    // a wide, soft veil around it
    const g = c.createRadialGradient(x, y, r * .8, x, y, r * 2.4);
    g.addColorStop(0, `rgba(30,28,48,${.45 * a})`); g.addColorStop(1, 'rgba(30,28,48,0)');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 2.4, 0, TAU); c.fill();
    c.strokeStyle = `rgba(${rim},${.25 * a})`; c.lineWidth = 1;
    c.beginPath(); c.arc(x, y, r * 1.7 + Math.sin(t * 2 + ph) * r * .1, 0, TAU); c.stroke();
  } else if (kind === 'twin') {
    // a small bright core, half of a pair
    c.fillStyle = `rgba(${eye},${.35 * a})`; c.beginPath(); c.arc(x, y + r * .35, r * .22, 0, TAU); c.fill();
  } else if (kind === 'hollow') {
    // a slow swirl inside, like a drain
    c.strokeStyle = `rgba(${eye},${.45 * a})`; c.lineWidth = Math.max(1.5, r * .07);
    for (let k = 0; k < 3; k++) {
      const q = -t * 1.4 + ph + k / 3 * TAU;
      c.beginPath(); c.arc(x, y + r * .1, r * (.35 + k * .12), q, q + 1.6); c.stroke();
    }
  }
  c.restore();
}
