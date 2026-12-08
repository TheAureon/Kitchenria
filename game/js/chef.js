// chef.js — the little chef badge in the top bar (your level, and a bar that fills with
// every dish) and the celebrations for levels, classics milestones, stamps and the mystery dish.

import { t } from './i18n.js';
import { play } from './audio.js';
import { esc, toast, bounce, sparkleBurst, centerOf, heartFx, floatText } from './effects.js';
import { chef, xpToNext, addXp, xpFor, classicsCount, nextMilestone, checkMilestone, checkMystery, stampToday, STAMPS, newDay, mysteryDish } from './progress.js';
import { refresh as refreshDaily } from './daily.js';

let el = null;

export function initChef() {
  el = document.createElement('button');
  el.type = 'button';
  el.id = 'chef-bar';
  el.className = 'chef-bar';
  el.innerHTML = '<span class="chef-lv"></span><span class="chef-xp" aria-hidden="true"><i></i></span><span class="chef-classics"></span>';
  // the badge opens today's card, where the mystery dish and the stamp card are
  el.addEventListener('click', (e) => { e.stopPropagation(); document.getElementById('btn-daily')?.click(); });
  document.getElementById('book-summary').after(el);
  render();
}

export function render() {
  if (!el) return;
  const c = chef(), need = xpToNext(c.level);
  const { found, total } = classicsCount();
  const next = nextMilestone();
  el.querySelector('.chef-lv').textContent = t('chef.level', { n: c.level });
  el.querySelector('.chef-xp i').style.width = `${Math.round((c.xp / need) * 100)}%`;
  el.querySelector('.chef-classics').textContent = t('chef.classics', { n: found, total });
  const label = `${t('chef.levelLong', { n: c.level, xp: c.xp, need })}. ${t('chef.classicsLong', { n: found, total })}${next ? ` ${t('chef.nextMilestone', { n: next })}` : ''}`;
  el.title = label;
  el.setAttribute('aria-label', label);
}

/** Chef points for something that just happened (see progress.xpFor), with any level-ups. */
export function gain(ev) {
  const before = chef().level;
  if (el) heartFx.from = centerOf(el);
  const ups = addXp(xpFor(ev));
  if (!ups.length) heartFx.from = null;
  render();
  if (!el) return;
  bounce(el, 'chef-gulp');
  for (const u of ups) {
    const [x, y] = centerOf(el);
    sparkleBurst(x, y, 18);
    play('rankup');
    floatText(x, y + 30, t('chef.levelUpShort', { n: u.level }), 'flow');
    toast({ kind: 'sig', title: t('chef.levelUp', { n: u.level }), body: esc(t('chef.levelUpBody', { n: u.hearts })), ms: 4200 });
  }
  return chef().level > before;
}

/** After a classic is found: today's mystery dish and the collection milestones. */
export function classicFound(sigId) {
  render();
  if (el) heartFx.from = centerOf(el);
  const mystery = checkMystery(sigId);
  if (mystery) {
    play('fanfare');
    toast({ kind: 'sig', title: t('mystery.solved'), body: esc(t('mystery.solvedBody', { n: mystery })), ms: 4800 });
    refreshDaily();
  }
  if (el) heartFx.from = centerOf(el);
  const m = checkMilestone();
  heartFx.from = null;
  if (m) {
    setTimeout(() => {
      play('rankup');
      if (el) { const [x, y] = centerOf(el); sparkleBurst(x, y, 22); }
      toast({ kind: 'sig', title: t('chef.milestone', { n: m.at }), body: esc(t('chef.milestoneBody', { n: m.hearts })), ms: 5000 });
    }, mystery ? 1200 : 300);
  }
}

/** After serving: today's stamp. */
export function served() {
  const btn = document.getElementById('btn-daily');
  if (btn) heartFx.from = centerOf(btn);
  const s = stampToday();
  heartFx.from = null;
  if (!s) return;
  refreshDaily();
  if (btn) bounce(btn, 'chef-gulp');
  play(s.full ? 'fanfare' : 'coin');
  toast(s.full
    ? { kind: 'sig', title: t('stamps.full'), body: esc(t('stamps.fullBody', { n: s.hearts })), ms: 4800 }
    : { kind: 'soft', body: esc(t('stamps.got', { n: s.n, total: STAMPS() })), ms: 3000 });
}

/** On a new day: a warm hello and a nudge towards today's card. */
export function welcomeBack() {
  if (!newDay()) return;
  const m = mysteryDish();
  setTimeout(() => toast({ kind: 'sig', title: t('chef.welcome'), body: esc(m ? t('chef.welcomeMystery') : t('chef.welcomeCard')), ms: 5200 }), 900);
}
