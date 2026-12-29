// Settings, shared by the title screen and the pause menu. Big controls that are easy to hit on a tablet.

import { Settings } from '../save';
import { el } from './hud';

type Opt<T> = [T, string];

export function settingsPanel(box: HTMLElement, s: Settings, changed: () => void) {
  const seg = <T>(label: string, help: string, opts: Opt<T>[], get: () => T, set: (v: T) => void) => {
    const row = el('div', 'setrow', box);
    el('div', 'setlabel', row, `${label}${help ? `<small>${help}</small>` : ''}`);
    const g = el('div', 'seg', row);
    const draw = () => {
      g.innerHTML = '';
      for (const [v, name] of opts) {
        const b = el('button', 'segb' + (get() === v ? ' on' : ''), g, name);
        b.onclick = () => { set(v); draw(); changed(); };
      }
    };
    draw();
  };
  const slider = (label: string, help: string, min: number, max: number, step: number, get: () => number, set: (v: number) => void, fmt: (v: number) => string) => {
    const row = el('div', 'setrow', box);
    const lab = el('div', 'setlabel', row);
    const show = () => { lab.innerHTML = `${label}: <b>${fmt(get())}</b>${help ? `<small>${help}</small>` : ''}`; };
    show();
    const wrap = el('div', 'stepper', row);
    const minus = el('button', 'segb', wrap, '−');
    const input = el('input', 'range', wrap) as HTMLInputElement;
    input.type = 'range'; input.min = String(min); input.max = String(max); input.step = String(step); input.value = String(get());
    const plus = el('button', 'segb', wrap, '+');
    const apply = (v: number) => { v = Math.max(min, Math.min(max, Math.round(v / step) * step)); set(v); input.value = String(v); show(); changed(); };
    input.oninput = () => apply(Number(input.value));
    minus.onclick = () => apply(get() - step);
    plus.onclick = () => apply(get() + step);
  };

  el('h3', 'sethead', box, 'Picture');
  slider('How far you can see', 'Lower is smoother on older tablets', 2, 10, 1, () => s.renderDist, v => { s.renderDist = v; }, v => `${v} chunks`);
  seg('Graphics', 'Fast turns off see-through leaves and swaying plants', [[false, 'Fast'], [true, 'Fancy']], () => s.fancy, v => { s.fancy = v; });
  seg('Block detail', 'High draws blocks with twice the detail. Auto picks High with Fancy graphics, Normal on older tablets', [['auto', 'Auto'], ['normal', 'Normal'], ['high', 'High']], () => s.texDetail ?? 'auto', v => { s.texDetail = v as Settings['texDetail']; });
  seg('Shadows & glow', 'Sun shadows and glowing lights. Turn off if the game feels slow', [[false, 'Off'], [true, 'On']], () => s.effects, v => { s.effects = v; });
  slider('Sharpness', 'Lower draws fewer pixels: much faster', 0.5, 1, 0.05, () => s.scale, v => { s.scale = v; }, v => `${Math.round(v * 100)}%`);
  seg('Auto-smooth', 'Lowers sharpness by itself if the game gets slow', [[true, 'On'], [false, 'Off']], () => s.autoScale, v => { s.autoScale = v; });
  slider('Field of view', '', 55, 95, 5, () => s.fov, v => { s.fov = v; }, v => `${v}°`);
  seg('Weather', 'Rain, snow and storms. Off keeps the sky clear', [[true, 'On'], [false, 'Off']], () => s.weather, v => { s.weather = v; });
  seg('Show speed (FPS)', '', [[false, 'Off'], [true, 'On']], () => s.showFps, v => { s.showFps = v; });
  el('h3', 'sethead', box, 'Controls');
  slider('Look speed', '', 0.3, 2.5, 0.1, () => s.sensitivity, v => { s.sensitivity = v; }, v => `${v.toFixed(1)}×`);
  seg('Turn the look upside down', '', [[false, 'Normal'], [true, 'Inverted']], () => s.invertY, v => { s.invertY = v; });
  seg('Auto-jump', 'Hop up steps by walking into them', [[true, 'On'], [false, 'Off']], () => s.autoJump, v => { s.autoJump = v; });
  seg('Coaster camera', 'Riding carts round loops. Roll turns the picture upside down with the cart; Level keeps it upright', [['roll', 'Roll'], ['level', 'Level']], () => s.coasterCam ?? 'roll', v => { s.coasterCam = v as Settings['coasterCam']; });
  seg('Button size', 'Touch screens', [[0.8, 'Small'], [1, 'Medium'], [1.25, 'Big']], () => s.controlSize, v => { s.controlSize = v; });
  el('h3', 'sethead', box, 'Sound');
  slider('Volume', '', 0, 1, 0.1, () => s.volume, v => { s.volume = v; }, v => `${Math.round(v * 100)}%`);
}
