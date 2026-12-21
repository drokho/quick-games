// Small DOM helpers for the screens outside a mission. They build their own markup, so index.html
// has nothing of theirs in it.
export function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const k in attrs || {}) {
    if (k === 'class') n.className = attrs[k];
    else if (k === 'text') n.textContent = attrs[k];
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), attrs[k]);
    else if (attrs[k] !== null && attrs[k] !== undefined && attrs[k] !== false) n.setAttribute(k, attrs[k]);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}
export const clear = n => { while (n.firstChild) n.firstChild.remove(); };
// one of the full-screen screens: <section class="meta" id=...>, hidden until shown
export function screen(id, label) {
  const s = el('section', { class: 'meta', id, 'aria-label': label });
  document.body.append(s);
  return s;
}
// what you're carrying, in words (save().stock)
export const carrying = st => `${st.boosts} speed boost${st.boosts === 1 ? '' : 's'}, ${st.lures} noisemaker${st.lures === 1 ? '' : 's'}` + (st.sticks ? `, ${st.sticks} stick${st.sticks === 1 ? '' : 's'}` : '');
export const names = list => (list.length < 2 ? list.join('') : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1]);
export const clockText = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
