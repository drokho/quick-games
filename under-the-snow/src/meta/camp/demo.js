// A stand-alone look at the camp scene and the desk panels with made-up data, for judging the look
// and for screenshots. It only runs when the address has ?campdemo (main.js loads it then), so it
// is never seen in play. Extras: &stage=0..3 picks how far the camp has grown, &panel=lab|workshop|
// board|belt|briefing opens a panel, &bare hides the stage switcher. Tests use window.__camp.
import { beltPicker, deskButton, journal, panel, paper, partsTrays, photoBoard, section, workshopList } from './desk.js';
import { createCamp } from './scene.js';
import { el } from '../ui.js';

const CAST = [
  { id: 'ansel', kind: 'sci', name: 'Ansel' }, { id: 'rosa', kind: 'mech', name: 'Rosa' }, { id: 'mara', kind: 'pilot', name: 'Mara' },
  { id: 'tomas', kind: 'driver', name: 'Tomas' }, { id: 'milo', kind: 'child', name: 'Milo', with: 'tomas' }, { id: 'ines', kind: 'medic', name: 'Ines' },
  { id: 'hank', kind: 'lock', name: 'Hank' }, { id: 'vera', kind: 'neighbor', name: 'Vera' }, { id: 'kai', kind: 'panicker', name: 'Kai' },
  { id: 'otto', kind: 'injured', name: 'Otto' }, { id: 'lena', kind: 'sci', name: 'Lena' }, { id: 'pia', kind: 'child', name: 'Pia', with: 'vera' }
];
const SAVED = [0, 3, 6, 11], DEVICES = [
  { id: 'noise', name: 'Noisemaker', count: 6, color: '#3fd0c0', desc: 'Thrown. Pulls a listening monster to where it lands.' },
  { id: 'cover', name: 'Track cover', count: 2, color: '#e58a3a', desc: 'Hides your footprints for 20 seconds.', isNew: true },
  { id: 'sounder', name: 'Ice sounder', count: 1, color: '#b48ae8', desc: 'Shows thin ice around you for a minute.' }
];
export function fake(stage) {
  const n = SAVED[stage], people = CAST.map((p, i) => ({ ...p, state: i < n ? 'saved' : stage && (i === n + 1 || (stage === 3 && i === 10)) ? 'taken' : 'waiting' }));
  if (stage === 1) people[4].state = 'waiting';                    // Tomas is here, his son is not
  return {
    people,
    buildings: { lab: { built: stage > 0, hasNew: stage === 2 }, workshop: { built: stage > 0, hasNew: stage === 3 }, board: { hasNew: stage === 1 }, helipad: {} },
    upgrades: stage === 3 ? ['medtent', 'generator', 'rack'] : stage === 2 ? ['medtent'] : [],
    parts: { electronics: [0, 3, 12, 26][stage], engine: [0, 1, 7, 15][stage], scrap: [2, 9, 23, 41][stage] },
    belt: stage ? [DEVICES[0], stage > 1 ? DEVICES[1] : null] : [null, null], boosts: 10, health: 3, canFly: true, flyLabel: 'Fly out'
  };
}
const note = p => p.state === 'saved' ? `${p.name} is safe at camp.` : p.state === 'taken' ? `${p.name} was dragged away on Pine Hollow. They are in a cocoon there: go back and break them out.` : 'Not found yet. Look on Pine Hollow.';
const PAGES = [
  { id: 'p1', title: 'Field notes, day 3', from: 'Found at Pine Hollow', found: true, text: 'It does not see. I am sure of that now. It came up under the generator shed twice in one night and never once under the bunkhouse, where nine of us lay awake and silent.\nWhatever makes a noise, it goes to. Whatever goes quiet, it forgets.' },
  { id: 'p2', title: 'The second kind', from: 'Found at Hollow Lake', found: true, isNew: true, text: 'There is another one. Narrower, rust-coloured, and it does not care about noise at all. It was nosing along my own boot prints from the morning, a full hour old.\nIf the prints stop, it stops. Wind does the job in time. We do not have time.' },
  { id: 'p3', found: false, hint: 'Ridge Road' }, { id: 'p4', found: false, hint: 'The Narrows' }
];
const ITEMS = [
  { id: 'noise', name: 'Noisemaker', count: 6, color: '#3fd0c0', desc: 'Thrown. Pulls a listening monster to where it lands.', cost: { electronics: 1, scrap: 2 }, can: true },
  { id: 'cover', name: 'Track cover', count: 2, color: '#e58a3a', desc: 'Hides your footprints for 20 seconds.', cost: { engine: 2, scrap: 3 }, can: true },
  { id: 'sounder', name: 'Ice sounder', count: 1, color: '#b48ae8', desc: 'Shows thin ice around you for a minute.', cost: { electronics: 30, engine: 1 }, can: false, why: 'Not enough electronics' },
  { id: 'belt3', name: 'A third belt slot', color: '#f2c531', desc: 'Carry three kinds of device.', cost: { electronics: 20, engine: 20, scrap: 30 }, can: false, why: 'Not enough parts', button: 'Add' }
];

export function runCampDemo() {
  const q = new URLSearchParams(location.search);
  let stage = Math.max(0, Math.min(3, +q.get('stage') || 0)), open = null, log = [];
  const host = el('section', { id: 'campDemo', style: 'position:fixed;inset:0;z-index:99999;background:#0a1322' });
  document.body.append(host);
  const close = () => { if (open) open.remove(); open = null; };
  const show = id => {
    close(); const d = fake(stage);
    if (id === 'lab' || id === 'journal') open = panel('The lab', [section('Pages found', journal(PAGES)), section('What the lab has made', beltPicker(DEVICES.slice(0, stage > 1 ? 3 : 1), ['noise', 'cover'], () => {}, { fixed: [{ name: 'Boost', count: 10, color: '#f2c531' }, { name: 'Health', count: 3, color: '#e2544a' }] }))], close, { lead: 'Every page you bring back tells the lab what is out there. It builds something to match.' });
    if (id === 'workshop' || id === 'parts') open = panel('The workshop', [section('Parts', partsTrays(d.parts)), section('Build', workshopList(ITEMS, it => log.push('build:' + it.id), d.parts))], close);
    if (id === 'board' || id === 'person') open = panel('Everyone', photoBoard(d.people.map(p => ({ ...p, note: note(p) }))), close, { lead: 'Tap a photo to see who they are.' });
    if (id === 'belt') open = panel('Your belt', beltPicker(DEVICES, d.belt.filter(Boolean).map(b => b.id), ids => log.push('belt:' + ids.join(',')), { fixed: [{ name: 'Boost', count: 10, color: '#f2c531' }, { name: 'Health', count: 3, color: '#e2544a' }] }), close, { foot: [deskButton('Done', close)] });
    if (id === 'briefing' || id === 'fly' || id === 'helipad') open = panel('Hollow Lake', [paper('The job', ['Four people are sheltering in the fishing huts on the ice. The truck that brought them is buried by the north shore.', 'Something new has been following tracks out here. Keep off your own trail.'], { tilt: true }), section('Out there', photoBoard(d.people.slice(6, 10).map(p => ({ ...p, known: true, note: note(p) })))), section('Your belt', beltPicker(DEVICES, ['noise', 'cover'], () => {}, { fixed: [{ name: 'Boost', count: 10, color: '#f2c531' }, { name: 'Health', count: 3, color: '#e2544a' }] })), section('Parts', partsTrays(d.parts))], close, { foot: [deskButton('Back', close, { ghost: true }), deskButton('Head out', close)] });
    if (open) { open.dataset.panel = id; host.append(open); const f = open.querySelector('.deskClose, .deskBtn'); if (f) f.focus(); }
  };
  const camp = createCamp({ onTap: (id, detail) => { log.push(id + (detail && detail.id ? ':' + detail.id : detail != null && typeof detail !== 'object' ? ':' + detail : '')); show(id); } });
  host.append(camp.el);
  const pick = el('div', { style: 'position:absolute;right:8px;top:44px;z-index:2;display:flex;gap:4px;font:700 12px system-ui' }, [0, 1, 2, 3].map(s => el('button', { type: 'button', text: 'Stage ' + s, style: 'min-height:36px;padding:0 8px;border-radius:8px;border:1px solid #6f89ad;background:#0b1422;color:#eef3fa', onclick: () => api.setStage(s) })));
  if (!q.has('bare')) host.append(pick);
  const api = { camp, log, fake, setStage(s) { stage = s; close(); camp.set(fake(s)); }, open: show, close, stage: () => stage, panel: () => (open ? open.dataset.panel : null) };
  window.__camp = api;
  camp.set(fake(stage)); camp.start();
  if (q.get('panel')) show(q.get('panel'));
  return api;
}
runCampDemo();
