// progress.js — the gentle reasons to come back tomorrow: chef levels, the classics
// collection milestones, personal bests, the stamp card for cooking days and the
// mystery dish of the day. Nothing here draws anything; chef.js and daily.js show it.
// Nothing here ever takes anything away: no streak can break, no timer runs out.

import { db } from './data.js';
import { state, save } from './state.js';
import { addHearts } from './cozy.js';
import { currentSeason } from './season.js';

const cfg = () => db.cozy.progress || {};
const todayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

// ---------- chef levels ----------
export const chef = () => (state.chef ||= { xp: 0, level: 1 });
/** Chef points needed to go from this level to the next one. */
export const xpToNext = (level) => (cfg().xpBase ?? 20) + level * (cfg().xpStep ?? 15);
/** The heart present for reaching a level. */
export const levelGift = (level) => Math.min(cfg().levelGiftMax ?? 10, 2 + level);

/**
 * Adds chef points. Returns the levels reached (usually none), each with its heart present.
 * The hearts are added here; the caller shows the celebration.
 */
export function addXp(n) {
  const c = chef();
  if (!(n > 0)) return [];
  c.xp += Math.round(n);
  const ups = [];
  while (c.xp >= xpToNext(c.level)) {
    c.xp -= xpToNext(c.level);
    c.level++;
    ups.push({ level: c.level, hearts: levelGift(c.level) });
  }
  const gift = ups.reduce((s, u) => s + u.hearts, 0);
  if (gift) addHearts(gift); else save();
  return ups;
}

/** How many chef points a moment is worth. */
export function xpFor(ev) {
  const x = cfg().xp || {};
  switch (ev.type) {
    case 'cook': return ev.isNewSig ? (x.classic ?? 10) : ev.isNew ? (x.newFood ?? 2) : (x.cook ?? 1);
    case 'serve': return Math.round(ev.stars * (x.perStar ?? 3)) + (ev.firstTime ? (x.firstServe ?? 3) : 0) + (ev.newBest ? (x.newBest ?? 5) : 0);
    case 'visitor': return x.visitor ?? 6;
    case 'daily': return x.daily ?? 10;
    default: return 0;
  }
}

// ---------- the classics collection ----------
const MILESTONES = () => cfg().classicMilestones || [5, 10, 25, 50, 75, 100, 150, 200, 250, 300, 350, 400, 450];
export function classicsCount() { return { found: state.signatures.length, total: db.signatures.length }; }
/** The next collection milestone (or null once all are reached). */
export function nextMilestone() {
  const found = state.signatures.length;
  const all = [...MILESTONES(), db.signatures.length];
  return all.find((m) => m > found) ?? null;
}
/** Call after a classic is found. Returns { at, hearts } if a milestone was just reached. */
export function checkMilestone() {
  const found = state.signatures.length;
  const reached = [...MILESTONES(), db.signatures.length].filter((m) => m <= found);
  const top = reached.length ? Math.max(...reached) : 0;
  const prev = state.classicMilestone || 0;
  if (top <= prev) return null;
  state.classicMilestone = top;
  const hearts = top >= db.signatures.length ? (cfg().allClassicsGift ?? 50) : (cfg().milestoneGift ?? 10) + Math.floor(top / 50) * 5;
  addHearts(hearts);
  return { at: top, hearts };
}

// ---------- personal bests ----------
/** The best stars a dish got before (call before serving). */
export const bestFor = (dishId) => { const r = state.dishes[dishId]; return r ? (r.best ?? r.stars) : null; };

// ---------- the stamp card: one stamp for each day you serve a dish ----------
export const STAMPS = () => cfg().stampsPerCard ?? 7;
export const stamps = () => (state.stamps ||= { n: 0, last: null, cards: 0 });
export const stampedToday = () => stamps().last === todayKey();
/**
 * Gives today's stamp (once a day; days don't have to be in a row).
 * Returns null if today already has one, else { n, full, hearts }.
 */
export function stampToday() {
  const s = stamps();
  if (s.last === todayKey()) return null;
  s.last = todayKey();
  s.n++;
  let hearts = 0;
  const full = s.n >= STAMPS();
  if (full) { s.n = 0; s.cards++; hearts = cfg().stampCardGift ?? 15; addHearts(hearts); } else save();
  return { n: full ? STAMPS() : s.n, full, hearts };
}

// ---------- the mystery dish of the day ----------
/** Today's mystery classic: one you haven't found yet, that can be made this season. */
export function mysteryDish() {
  const key = todayKey();
  if (state.mystery?.date === key) return state.mystery.id ? { ...state.mystery, sig: db.signatures.find((s) => s.id === state.mystery.id) } : null;
  const season = currentSeason();
  const pool = db.signatures.filter((s) => s.how && !state.signatures.includes(s.id) && (!s.season || s.season === season));
  const pick = pool.length ? pool[hash(key) % pool.length] : null;
  state.mystery = { date: key, id: pick?.id || null, found: false };
  save();
  return pick ? { ...state.mystery, sig: pick } : null;
}
/** Call when a classic is found. Returns the heart present if it was today's mystery dish. */
export function checkMystery(sigId) {
  const m = mysteryDish();
  if (!m || m.found || m.id !== sigId) return 0;
  state.mystery.found = true;
  const hearts = cfg().mysteryGift ?? 8;
  addHearts(hearts);
  return hearts;
}

// ---------- welcome back ----------
/** True the first time the game is opened on a new day (not on the very first day). */
export function newDay() {
  const key = todayKey();
  const prev = state.lastDay;
  if (prev === key) return false;
  state.lastDay = key;
  save();
  return !!prev;
}
