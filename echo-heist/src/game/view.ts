/**
 * Responsive sizing. The canvas is always the full size of the window in *device* pixels
 * (so text and art stay sharp on high-DPI phones like the Galaxy Z Fold), and every scene
 * lays itself out from the current width/height. `u(n)` converts a design size (CSS px on a
 * ~390px-wide phone) into game pixels for the current screen.
 */
export const VIEW = { k: 1, f: 1, cssW: 390, cssH: 844 };

export function measure() {
  const el = document.getElementById('app');
  const vv = window.visualViewport;
  const cssW = Math.max(240, Math.round(el?.clientWidth || vv?.width || window.innerWidth));
  const cssH = Math.max(240, Math.round(el?.clientHeight || vv?.height || window.innerHeight));
  let k = Math.min(window.devicePixelRatio || 1, 3);
  const maxPx = 6_000_000; // keep fill-rate sane on huge tablets / desktops
  if (cssW * cssH * k * k > maxPx) k = Math.sqrt(maxPx / (cssW * cssH));
  VIEW.k = k;
  VIEW.cssW = cssW;
  VIEW.cssH = cssH;
  // UI grows a little on big screens, shrinks a little on tiny ones.
  VIEW.f = Math.min(1.12, Math.max(0.82, Math.min(cssW, cssH) / 390));
  return { w: Math.round(cssW * k), h: Math.round(cssH * k) };
}

export const u = (n: number) => n * VIEW.k * VIEW.f;
export const px = (n: number) => `${Math.round(u(n))}px`;
