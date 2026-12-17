// One picture per resource, drawn from the same shapes in the HUD (SVG) and on the canvas (Path2D)
// S starlight, G glow, E ember, B sunbeam, F rooster feather
export const ICON = {
  S: {fill: '#9fd8ff', hi: '#ffffff', d: 'M12 1.5 14.7 9.3 22.5 12 14.7 14.7 12 22.5 9.3 14.7 1.5 12 9.3 9.3Z', d2: 'M12 7.5 13.2 10.8 16.5 12 13.2 13.2 12 16.5 10.8 13.2 7.5 12 10.8 10.8Z'},
  G: {fill: '#c7a6ff', hi: '#f3eaff', d: 'M12 3.5a8.5 8.5 0 1 0 .01 0Z', d2: 'M9.5 7.6a4 4 0 0 0-2.6 3.2 1 1 0 0 0 2 .3 2.2 2.2 0 0 1 1.4-1.7 1 1 0 1 0-.8-1.8Z'},
  E: {fill: '#ff9a4d', hi: '#ffe07a', d: 'M12.5 1.5c.6 4.5 6.5 6.6 6.5 13a7 7 0 0 1-14 0c0-3.3 2-5.4 3.4-6.6.1 2.3 1.2 3.6 2.5 3.8-.6-3.6.4-7.3 1.6-10.2Z', d2: 'M12.3 12.5c.4 2 3.2 2.8 3.2 5.2a3.5 3.5 0 0 1-7 0c0-1.6 1-2.6 1.7-3.1 0 1 .6 1.6 1.2 1.7-.2-1.4.3-2.8.9-3.8Z'},
  B: {fill: '#ffd84d', hi: '#fff6c2', d: 'M12 6a6 6 0 1 0 .01 0ZM11 .8h2v3.4h-2ZM11 19.8h2v3.4h-2ZM.8 11h3.4v2H.8ZM19.8 11h3.4v2h-3.4ZM3.6 5l1.4-1.4 2.4 2.4L6 7.4ZM16.6 18l1.4-1.4 2.4 2.4L19 20.4ZM3.6 19l2.4-2.4 1.4 1.4L5 20.4ZM16.6 6 19 3.6 20.4 5 18 7.4Z', d2: 'M10 9.6a3 3 0 0 0-1.6 2.2 1 1 0 0 0 2 .2 1 1 0 0 1 .5-.6 1 1 0 0 0-.9-1.8Z'},
  F: {fill: '#ff6f61', hi: '#ffd1c9', d: 'M21 2.5C12.5 3 5.8 8.6 4.2 19.3l-1.7 2.2 1.4.9 1.4-2c2.2-.4 4.2-1.3 5.9-2.6l-2.4-.3 4-1.6c1.3-1.4 2.3-3 3-4.8l-2.6.2 3.6-2.1C18.2 6.9 19.7 4.9 21 2.5Z', d2: 'M18.5 5 6 19.5'},
};
export function svg(k, size = 18, cls = '') {
  const i = ICON[k];
  const inner = k === 'F' ? `<path d="${i.d}" fill="${i.fill}"/><path d="${i.d2}" stroke="${i.hi}" stroke-width="1.2" fill="none" stroke-linecap="round"/>` : `<path d="${i.d}" fill="${i.fill}"/><path d="${i.d2}" fill="${i.hi}" opacity=".9"/>`;
  return `<svg class="ico ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
}
const paths = {};
export function drawIcon(cx, k, x, y, size) {
  const i = ICON[k]; const p = paths[k] || (paths[k] = [new Path2D(i.d), new Path2D(i.d2)]);
  cx.save(); cx.translate(x - size / 2, y - size / 2); cx.scale(size / 24, size / 24);
  cx.fillStyle = i.fill; cx.fill(p[0]);
  if (k === 'F') { cx.strokeStyle = i.hi; cx.lineWidth = 1.2; cx.stroke(p[1]); } else { cx.globalAlpha *= .9; cx.fillStyle = i.hi; cx.fill(p[1]); }
  cx.restore();
}
