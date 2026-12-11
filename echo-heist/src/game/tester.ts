import RundotGameAPI from '@series-inc/rundot-game-sdk/api';

/**
 * Hidden tester unlock (device-local). Tap the ECHO HEIST title on the menu 7 times, enter the
 * tester code: the prequel plays as if owned on this device. Enter it again to turn it off.
 * Only a SHA-256 of the code ships in the bundle.
 */
const KEY = 'echo-heist-tester';
const CODE_SHA256 = 'a3aa53036b50d08f1e3c0c26ac0ee75a4fbec2137d95d01b3a2885db1c4f00fb';
let on = false;

export const testerOn = () => on;

export async function loadTester() {
  try {
    on = (await RundotGameAPI.appStorage.getItem(KEY)) === '1';
  } catch {
    on = false;
  }
}

async function sha256(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Returns the new state, or null if the code was wrong. */
export async function tryTesterCode(code: string): Promise<boolean | null> {
  const clean = code.trim().toUpperCase();
  if (!clean || (await sha256(clean)) !== CODE_SHA256) return null;
  on = !on;
  RundotGameAPI.appStorage.setItem(KEY, on ? '1' : '0').catch(() => {});
  return on;
}

/** A small DOM prompt (window.prompt is blocked in some hosts). Resolves with the text or null. */
export function askCode(): Promise<string | null> {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.style.cssText =
      'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.6);font-family:sans-serif';
    wrap.innerHTML =
      '<form style="background:#1b1a17;border:1px solid #b08d4a;border-radius:12px;padding:18px;display:flex;flex-direction:column;gap:10px;min-width:240px">' +
      '<label style="color:#e8c97a;font-weight:bold;letter-spacing:2px;font-size:13px">TESTER CODE</label>' +
      '<input autocomplete="off" autocapitalize="characters" style="font-size:18px;padding:8px;border-radius:8px;border:1px solid #555;background:#0e0d0b;color:#eee" />' +
      '<div style="display:flex;gap:8px"><button type="button" data-x style="flex:1;padding:10px">Cancel</button><button style="flex:1;padding:10px">OK</button></div></form>';
    const form = wrap.querySelector('form')!;
    const input = wrap.querySelector('input')!;
    const done = (v: string | null) => {
      wrap.remove();
      resolve(v);
    };
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      done(input.value);
    });
    wrap.querySelector('[data-x]')!.addEventListener('click', () => done(null));
    // typing here (Enter to submit, Space) must not reach the game's key handlers behind it
    for (const t of ['keydown', 'keyup'] as const) wrap.addEventListener(t, (e) => e.stopPropagation());
    document.body.appendChild(wrap);
    setTimeout(() => input.focus(), 50);
  });
}
