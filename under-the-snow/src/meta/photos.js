// PHOTOGRAPHS of the people you rescue: one generated picture per person (by person id, e.g.
// 'l1-sci'), in src/art/gen/people/<id>.webp (256 px, the board) and <id>@2.webp (512 px, a card).
// How they were made, and how to make more, is in under-the-snow/CLAUDE.md, "Generated art".
// Only the screens outside a mission use them. On the mountain everyone is still the drawn figure
// (party/figure.js), and so is anyone with no photograph here (a new person, a test).
const files = import.meta.glob('../art/gen/people/*.webp', { eager: true, query: '?url', import: 'default' });
const URLS = {};
for (const [path, url] of Object.entries(files)) { const m = /\/([^/@]+)(@2)?\.webp$/.exec(path); if (m) (URLS[m[1]] || (URLS[m[1]] = {}))[m[2] ? 'big' : 'small'] = url; }

export const hasPhoto = id => !!(id && URLS[id]);
// an <img> of that person (`big`: the card's size), or null when there is no photograph of them
export function photoImg(id, big, cls) {
  const u = id && URLS[id]; if (!u) return null;
  const im = document.createElement('img');
  im.src = (big && u.big) || u.small || u.big; im.alt = ''; im.decoding = 'async'; im.draggable = false;
  im.className = cls || ''; im.setAttribute('aria-hidden', 'true');
  return im;
}
