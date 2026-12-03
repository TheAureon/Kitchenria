// tutorial.js — a friendly first lesson: make bread and serve it to the critic.
// A speech bubble points at the right spot, and each step finishes by itself as soon as
// the player has done it (or they can press "Next" or "Skip"). Shown once on the first
// visit; Settings → "Show me how to play again" starts it again.

import { state, save } from './state.js';
import { getItem } from './data.js';
import { t } from './i18n.js';
import { play } from './audio.js';
import { esc, sparkleBurst } from './effects.js';
import { render as renderShelf } from './shelf.js';

const onCounter = () => state.table.map((c) => c.ids.map(getItem).filter(Boolean));
const anyOnCounter = (pred) => onCounter().some((stack) => stack.length === 1 && pred(stack[0]));
const reviewOpen = () => document.getElementById('review')?.open;

const STEPS = [
  { id: 'flour', target: '.tile[data-id="flour"]', done: () => onCounter().some((s) => s.some((i) => i.id === 'flour')) },
  { id: 'stack', target: '.tile[data-id="water"]', done: () => onCounter().some((s) => s.length >= 2 && s.some((i) => i.id === 'water')) },
  { id: 'hands', target: '.hand-tool[data-tool="hands"]', done: () => anyOnCounter((i) => i.form === 'dough') },
  { id: 'oven', target: '.appliance[data-tool="oven"]', done: () => anyOnCounter((i) => i.form === 'loaf' || i.form === 'bun') },
  { id: 'serve', target: '.appliance[data-tool="plate"]', done: () => reviewOpen() || Object.keys(state.dishes).length > startDishes },
  { id: 'book', target: '#btn-book', wait: () => !reviewOpen(), last: true },
];

let step = -1, bubble = null, ring = null, timer = null, startDishes = 0, onEnd = null;

/** Should the lesson start by itself? Only for brand-new cooks. */
export function wantsTutorial() {
  return !state.tutorialDone && !Object.keys(state.dishes).length;
}

export function startTutorial(whenDone) {
  stopTutorial(false);
  onEnd = whenDone || null;
  if (state.settings.section && state.settings.section !== 'all') { state.settings.section = 'all'; renderShelf(); } // so the flour is easy to find
  startDishes = Object.keys(state.dishes).length;
  document.body.classList.add('tutorial');
  ring = document.createElement('div');
  ring.className = 'tut-ring';
  ring.setAttribute('aria-hidden', 'true');
  bubble = document.createElement('div');
  bubble.className = 'tut-bubble';
  bubble.setAttribute('role', 'dialog');
  bubble.setAttribute('aria-live', 'polite');
  bubble.setAttribute('aria-label', t('tut.title'));
  document.body.append(ring, bubble);
  show(0);
  timer = setInterval(tick, 400);
  window.addEventListener('resize', place);
}

function show(n) {
  step = n;
  const s = STEPS[n];
  bubble.innerHTML = `<p class="tut-step">${esc(t('tut.stepOf', { n: n + 1, total: STEPS.length }))}</p>
    <p class="tut-text">${esc(t(`tut.${s.id}`))}</p>
    <div class="tut-btns">
      ${s.last ? `<button type="button" class="big-btn tut-done">${esc(t('tut.finish'))}</button>`
        : `<button type="button" class="plain-btn tut-skip">${esc(t('tut.skip'))}</button><button type="button" class="plain-btn tut-next">${esc(t('tut.next'))}</button>`}
    </div>`;
  bubble.querySelector('.tut-skip')?.addEventListener('click', () => { play('click'); stopTutorial(true); });
  bubble.querySelector('.tut-next')?.addEventListener('click', () => { play('click'); show(step + 1); });
  bubble.querySelector('.tut-done')?.addEventListener('click', () => { play('rankup'); stopTutorial(true); });
  place(true);
}

function tick() {
  const s = STEPS[step];
  if (!s) return;
  if (s.wait && !s.wait()) { bubble.hidden = ring.hidden = true; return; }
  bubble.hidden = ring.hidden = false;
  if (s.done?.()) {
    play('star');
    const r = ring.getBoundingClientRect();
    sparkleBurst(r.left + r.width / 2, r.top + r.height / 2, 10);
    show(step + 1);
    return;
  }
  place();
}

/** Puts the glowing ring round the target and the bubble next to it, inside the screen. */
function place(scroll = false) {
  if (!bubble || typeof scroll !== 'boolean') scroll = false;
  if (!bubble) return;
  const el = document.querySelector(STEPS[step].target);
  let r = el?.getBoundingClientRect();
  if (!r || !r.width) { ring.hidden = true; bubble.style.left = '50%'; bubble.style.top = '40%'; bubble.style.translate = '-50% 0'; return; }
  if (scroll) {
    el.scrollIntoView?.({ block: 'center', inline: 'center' });
    r = el.getBoundingClientRect();
  }
  ring.hidden = false;
  Object.assign(ring.style, { left: `${r.left - 6}px`, top: `${r.top - 6}px`, width: `${r.width + 12}px`, height: `${r.height + 12}px` });
  const bw = Math.min(300, innerWidth - 24), bh = bubble.offsetHeight || 140;
  let x = r.left + r.width / 2 - bw / 2, y = r.bottom + 14;
  const shelf = document.getElementById('shelf')?.getBoundingClientRect();
  if (shelf && el.closest('#shelf') && shelf.left > bw + 40) { x = shelf.left - bw - 18; y = r.top + r.height / 2 - bh / 2; } // pantry: say it from the side, never over the food
  else if (y + bh > innerHeight - 8) y = r.top - bh - 14;                  // no room below: go above
  if (y < 8) { y = Math.max(8, r.top); x = r.left - bw - 14; if (x < 8) x = r.right + 14; } // no room above either: go beside
  x = Math.max(12, Math.min(innerWidth - bw - 12, x));
  y = Math.max(8, Math.min(innerHeight - bh - 8, y));
  Object.assign(bubble.style, { left: `${x}px`, top: `${y}px`, width: `${bw}px`, translate: '0 0' });
}

export function stopTutorial(finished) {
  clearInterval(timer); timer = null;
  window.removeEventListener('resize', place);
  bubble?.remove(); ring?.remove(); bubble = ring = null; step = -1;
  document.body.classList.remove('tutorial');
  if (finished) { state.tutorialDone = true; save(); }
  const done = onEnd; onEnd = null;
  if (finished) done?.();
}
