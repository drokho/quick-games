// Small helpers used everywhere. No imports.

export const lerp = (a, b, k) => a + (b - a) * clamp(k, 0, 1);
export const $ = id => document.getElementById(id);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const rand = (a, b) => a + Math.random() * (b - a);
export const angDiff = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export const show = (id, on) => $(id).classList.toggle('on', on);
export const clock = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
