// WORD OF THE NEXT CHAPTER (the owner, 2026-12-28: "add something so that people can get a push notification when I make
// the next phase of the game"). RUN only. RUN tells the players who LIKE a game when a public deploy is made with
// `--announce`: always a message in its inbox, and sometimes a push. So signing up is liking the game and, if the phone
// can, allowing notifications. The words here say what RUN *can* do and never promise a push.
// - One card, once, at the end of the story: when the arrival report and the Chapter 2 card have been closed at the base.
// - A small "Next chapter" button at the base opens it again, for as long as there is something left to do.
// - RUN draws the Like prompt and the phone draws the permission dialog. Nothing is given for either.
// - On F12 (a kids' portal, no accounts, no pushes) and in the demo build none of this exists: `ON` is false, nothing is asked.
import { track } from '../core/analytics.js';
import { fans, onResume } from '../run.js';
import { baseOpen, basePanelOpen } from './base.js';
import { cardsOpen, showCards } from './cards.js';
import { metaMenuOpen } from './metamenu.js';
import { raidDone } from './raid/state.js';
import { persist, save } from './save.js';
import { clear, el } from './ui.js';

const ON = import.meta.env.MODE !== 'pwa' && import.meta.env.MODE !== 'demo';
const TITLE = 'The story isn\u2019t over.', CAN = 'RUN can tell you when the next chapter is ready.', INBOX = 'RUN can still leave a message in its inbox when the next chapter is ready.';
const OFF_IN_SETTINGS = 'Notifications for RUN are turned off in your phone\u2019s settings. Turn them on there if you want them.';
let btn = null, st = { can: false, liked: false, notify: 'unknown' }, asked = 0;

const canAsk = () => st.notify === 'askable' || st.notify === 'quiet';
// is there anything left to do? (without a like RUN tells nobody anything, so notifications alone are not offered)
const left = () => (st.liked ? canAsk() || st.notify === 'blocked' : st.can);
async function look() { const n = ++asked, s = await fans.state(); if (n === asked) { st = s; draw(); } }
function draw() { if (btn) btn.hidden = !(raidDone() && left()); }

function fill(from) {
  return (box, close) => {
    let open = true;
    const done = () => { open = false; close(); draw(); look(); };
    const page = (title, text, yes, no) => {
      clear(box);
      box.append(el('p', { class: 'mKicker', text: 'Next chapter' }), el('h2', { id: 'mCardTitle', text: title }), el('p', { class: 'mLead mCardText', id: 'mCardText', 'aria-live': 'polite', text }), yes);
      if (no) box.append(el('button', { class: 'mBtn ghost', id: 'mNextNo', type: 'button', text: 'Not now', onclick: done }));
      yes.focus({ preventScroll: true });
    };
    const last = (title, text) => page(title, text, el('button', { class: 'mBtn', id: 'mCardOk', type: 'button', text: 'OK', onclick: done }));
    // the button goes quiet while RUN's prompt is up; Not now still works, in case no answer ever comes
    const act = (id, text, f) => el('button', { class: 'mBtn', id, type: 'button', text, async onclick(e) { if (e.currentTarget.disabled) return; e.currentTarget.disabled = true; await f(); } });

    const notify = act('mNextNotify', 'Turn on notifications', async () => {
      const r = await fans.notify(); track('next_chapter_notify', { result: r });
      if (!open) { look(); return; }
      if (r === 'granted') { st.notify = 'granted'; last('Notifications are on', CAN); }
      else if (r === 'blocked') { st.notify = 'blocked'; last('Turned off on this phone', `${OFF_IN_SETTINGS} ${INBOX}`); }
      else last('Notifications stay off', INBOX);
    });
    const like = act('mNextYes', 'Tell me', async () => {
      track('next_chapter_tap', { from });
      const r = await fans.like(); track('next_chapter_like', { result: r });
      if (r === 'liked') st.liked = true;
      if (!open) { look(); return; }
      if (r === 'dismissed') { done(); return; }
      if (r === 'unavailable') { last('Not right now', 'RUN isn\u2019t showing its Like prompt at the moment. You can also like the game from its page on RUN.'); return; }
      // (the phone's own dialog needs a tap of its own, and the last tap was in RUN's prompt)
      if (canAsk()) page('Thanks for the like', `${CAN} Allow notifications and it may reach your phone too.`, notify, true);
      else last('Thanks for the like', st.notify === 'blocked' ? `${CAN} ${OFF_IN_SETTINGS}` : CAN);
    });
    if (!st.liked) page(TITLE, `Like the game and ${CAN}`, like, true);
    else if (canAsk()) page(TITLE, `You like the game, so ${CAN} Allow notifications and it may reach your phone too.`, notify, true);
    else last(TITLE, st.notify === 'blocked' ? `You like the game, so ${CAN} ${OFF_IN_SETTINGS}` : CAN);
    track('next_chapter_card', { from });
  };
}

// the end of the story: once, and never over anything else
export async function offerNext() {
  if (!ON || save().seen.nextChapter) return;
  await look();
  if (!(st.liked ? canAsk() : st.can) || !baseOpen() || basePanelOpen() || cardsOpen() || metaMenuOpen()) return;
  save().seen.nextChapter = 1; persist();
  showCards([{ fill: fill('end') }]);
}
// the base has come up (meta/flow.js openBase)
export function nextEntry() { if (ON && raidDone()) { draw(); look(); } }
export function initNext() {
  if (!ON) return;
  btn = el('button', { class: 'nextBtn', id: 'mNextChapter', type: 'button', text: 'Next chapter', hidden: true, onclick: () => { if (!cardsOpen()) showCards([{ fill: fill('base') }]); } });
  document.getElementById('mBase').append(btn);
  onResume(() => { if (baseOpen() && raidDone()) look(); });      // (back from the phone's settings, perhaps)
}
