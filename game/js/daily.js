// daily.js — the little recipe card pinned to the top bar: one gentle goal a day
// ("Cook something with apple", "Use the whisk"…). Finishing it gives hearts ♥.

import { db } from './data.js';
import { dailyCard } from './cozy.js';
import { t } from './i18n.js';
import { play } from './audio.js';
import { esc, toast, sparkleBurst } from './effects.js';
import { mysteryDish, stamps, STAMPS, stampedToday } from './progress.js';
import { sketchOf, toolFor } from './book.js';
import { howSummary } from './recipes.js';
import { renderArt } from './doodle.js';

let pop = null;

export function dailyText() {
  const c = dailyCard();
  if (c.id === 'with') return t('daily.with', { x: db.engine.ING.get(c.param)?.name.toLowerCase() || c.param });
  if (c.id === 'tool') return t('daily.tool', { tool: t(`tool.${c.param}`) });
  if (c.id === 'wish') return t('daily.wish', { x: t(`dailyWish.${c.param}`) });
  return t(`daily.${c.id}`);
}

export function initDaily() {
  const btn = document.getElementById('btn-daily');
  btn.addEventListener('click', (e) => { e.stopPropagation(); play('click'); pop ? close() : open(); });
  refresh();
}

export function refresh() {
  const btn = document.getElementById('btn-daily');
  const m = mysteryDish();
  const done = dailyCard().done && (!m || m.found); // the red dot stays while something is waiting today
  btn.classList.toggle('done', done);
  btn.title = `${t('daily.title')}: ${dailyText()}`;
  btn.setAttribute('aria-label', `${t('daily.title')}: ${dailyText()}${done ? ` — ${t('daily.done')}` : ''}`);
}

function open() {
  const btn = document.getElementById('btn-daily');
  const c = dailyCard();
  pop = document.createElement('div');
  pop.className = 'daily-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', t('daily.title'));
  pop.innerHTML = `<p class="daily-title">${esc(t('daily.title'))}</p><p class="daily-goal">${esc(dailyText())}</p>
    <p class="daily-reward">${esc(c.done ? t('daily.done') : t('daily.reward', { n: db.cozy.hearts.daily }))}</p>
    ${mysteryHtml()}${stampsHtml()}`;
  const r = btn.getBoundingClientRect();
  pop.style.top = `${r.bottom + 8}px`;
  pop.style.right = `${Math.max(8, innerWidth - r.right)}px`;
  document.body.appendChild(pop);
  setTimeout(() => window.addEventListener('pointerdown', outside, true), 0);
  window.addEventListener('keydown', esc_);
}
/** Today's mystery dish: a pencil sketch, its first letters and which tool finishes it. */
function mysteryHtml() {
  const m = mysteryDish();
  if (!m) return '';
  const dish = sketchOf(m.sig);
  const name = m.found ? m.sig.name : m.sig.name.replace(/\p{L}+/gu, (w) => w[0] + '_'.repeat(w.length - 1));
  const tip = m.found ? t('mystery.found') : t('mystery.tip', { tool: toolFor(howSummary(m.sig.how).op), n: db.cozy.progress?.mysteryGift ?? 8 });
  return `<div class="mystery${m.found ? ' found' : ''}"><p class="daily-title">${esc(t('mystery.title'))}</p>
    <div class="mystery-row">${dish ? `<span class="mystery-art${m.found ? '' : ' sketch'}" aria-hidden="true">${renderArt(dish)}</span>` : ''}
    <span><strong class="mystery-name">${esc(name)}</strong><span class="mystery-tip">${esc(tip)}</span></span></div></div>`;
}

/** The stamp card: one stamp for each day you serve a dish. */
function stampsHtml() {
  const s = stamps(), n = STAMPS();
  const cells = Array.from({ length: n }, (_, i) => `<span class="stamp${i < s.n ? ' on' : ''}${i === n - 1 ? ' gift' : ''}">${i < s.n ? '✿' : i === n - 1 ? '🎁' : ''}</span>`).join('');
  return `<div class="stamp-card"><p class="daily-title">${esc(t('stamps.title'))}</p><div class="stamps" role="img" aria-label="${esc(t('stamps.label', { n: s.n, total: n }))}">${cells}</div>
    <p class="stamp-tip">${esc(stampedToday() ? t('stamps.doneToday') : t('stamps.tip', { n: db.cozy.progress?.stampCardGift ?? 15 }))}</p></div>`;
}

function outside(e) { if (pop && !pop.contains(e.target) && !e.target.closest('#btn-daily')) close(); }
function esc_(e) { if (e.key === 'Escape') close(); }
function close() {
  pop?.remove(); pop = null;
  window.removeEventListener('pointerdown', outside, true);
  window.removeEventListener('keydown', esc_);
}

/** Called when the card was just finished. */
export function dailyDone() {
  refresh();
  const r = document.getElementById('btn-daily').getBoundingClientRect();
  sparkleBurst(r.left + r.width / 2, r.top + r.height / 2, 16);
  play('rankup');
  toast({ kind: 'sig', title: t('daily.finished'), body: esc(t('daily.finishedBody', { n: db.cozy.hearts.daily })), ms: 4200 });
}
