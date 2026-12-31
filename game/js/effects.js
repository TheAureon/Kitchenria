// effects.js — little celebrations: sparkle bursts, toast messages and bounces.
import { t } from './i18n.js';

const prefersReducedMotion = () =>
  document.documentElement.classList.contains('reduce-motion') ||
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Extra flourishes (crumbs, flying hearts, shakes) rest when motion is calmed or Low Power is on. */
export const calm = () => prefersReducedMotion() || document.body.classList.contains('low-power');
/** Where the next hearts you earn fly from (set just before they're added). */
export const heartFx = { from: null };
/** The effects layer. While a modal card is open, effects go inside it so they show on top. */
function fxLayer() {
  let dlg = null;
  try { dlg = document.querySelector('dialog:modal'); } catch (e) { /* older browser */ }
  if (!dlg) return document.getElementById('fx-layer');
  let layer = dlg.querySelector(':scope > .fx-layer');
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'fx-layer';
    layer.setAttribute('aria-hidden', 'true');
    dlg.appendChild(layer);
  }
  return layer;
}
/** The middle of an element on screen. */
export const centerOf = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };

/** A burst of tiny stars at a screen position (clientX/clientY). */
export function sparkleBurst(x, y, count = 14) {
  const layer = fxLayer();
  if (!layer) return;
  const n = prefersReducedMotion() ? 0 : count;
  const colors = ['#ffd45e', '#ff9fb2', '#9fd9ff', '#b8f0a0', '#ffffff'];
  for (let i = 0; i < n; i++) {
    const s = document.createElement('span');
    s.className = 'spark';
    const ang = (i / n) * Math.PI * 2 + Math.random() * 0.5;
    const dist = 40 + Math.random() * 50;
    s.style.left = `${x}px`;
    s.style.top = `${y}px`;
    s.style.setProperty('--dx', `${Math.cos(ang) * dist}px`);
    s.style.setProperty('--dy', `${Math.sin(ang) * dist}px`);
    s.style.setProperty('--c', colors[i % colors.length]);
    s.style.setProperty('--s', `${0.6 + Math.random() * 0.8}`);
    s.addEventListener('animationend', () => s.remove());
    layer.appendChild(s);
  }
  // a soft ring of light behind the stars
  const ring = document.createElement('span');
  ring.className = 'spark-ring';
  ring.style.left = `${x}px`;
  ring.style.top = `${y}px`;
  ring.addEventListener('animationend', () => ring.remove());
  layer.appendChild(ring);
  if (n === 0) setTimeout(() => ring.remove(), 900);
}

/**
 * Shows a small message card. kind: 'new' (big celebration), 'info' or 'soft'.
 * html is trusted text built by the game itself.
 */
export function toast({ title = '', body = '', art = '', kind = 'info', ms = 3200 }) {
  const box = document.getElementById('toasts');
  if (!box) return;
  // keep at most 3 on screen
  while (box.children.length >= 3) box.firstElementChild.remove();
  const el = document.createElement('div');
  el.className = `toast toast-${kind}`;
  el.innerHTML = `${art ? `<div class="toast-art">${art}</div>` : ''}<div class="toast-text">${title ? `<strong>${title}</strong>` : ''}${body ? `<span>${body}</span>` : ''}</div>`;
  box.appendChild(el);
  setTimeout(() => {
    el.classList.add('leaving');
    setTimeout(() => el.remove(), 400);
  }, ms);
}

/** Restart a CSS animation class on an element (e.g. 'squash', 'wiggle'). */
export function bounce(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth; // forces the browser to notice the class was removed
  el.classList.add(cls);
  el.addEventListener('animationend', () => el.classList.remove(cls), { once: true });
}

/** Escape text before putting it inside HTML. */
export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** True when the game runs as a Claude artifact (a page on claude.ai). */
export const inArtifact = () => typeof window !== 'undefined' && typeof window.claude?.use === 'function';

/**
 * Saves a file to the player's Downloads folder (works offline too).
 * Inside a Claude artifact the page may not download by itself, so it asks the
 * artifact's "downloads" helper, which shows the player a confirmation first.
 * Resolves true when the file was saved, false when it wasn't.
 */
export async function downloadBlob(blob, name) {
  if (inArtifact()) {
    const dl = await window.claude.use('downloads').catch(() => null);
    if (!dl) { toast({ kind: 'soft', body: esc(t('download.failed')), ms: 3600 }); return false; }
    try { await dl.save({ filename: name, data: blob }); return true; } catch (e) {
      if (e?.code !== 'declined') toast({ kind: 'soft', body: esc(t('download.failed')), ms: 3600 });
      return false;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}

// ---------- juice: small physical touches that make the kitchen feel alive ----------

/**
 * Little bits of food that hop out and tumble down with gravity (chopping, grating, stacking).
 * colors: a list of CSS colours, usually the food's own.
 */
export function crumbs(x, y, colors = ['#e8c28a'], count = 10, { spread = 1, up = 1 } = {}) {
  const layer = fxLayer();
  if (!layer || calm() || !count) return;
  for (let i = 0; i < count; i++) {
    const b = document.createElement('span');
    b.className = 'crumb-bit';
    const size = 4 + Math.random() * 6;
    b.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${size * (0.7 + Math.random() * 0.6)}px;background:${colors[i % colors.length] || '#e8c28a'}`;
    layer.appendChild(b);
    const vx = (Math.random() - 0.5) * 220 * spread;
    const vy = -(120 + Math.random() * 160) * up;
    const g = 620, dur = 0.55 + Math.random() * 0.25, spin = (Math.random() - 0.5) * 720;
    const frames = [];
    for (let k = 0; k <= 6; k++) {
      const tt = (k / 6) * dur;
      frames.push({ transform: `translate(${vx * tt}px, ${vy * tt + 0.5 * g * tt * tt}px) rotate(${spin * (k / 6)}deg) scale(${1 - k / 9})`, opacity: k === 6 ? 0 : 1 });
    }
    const a = b.animate(frames, { duration: dur * 1000, easing: 'linear', fill: 'forwards' });
    a.onfinish = () => b.remove();
  }
}

/** Soft dust puffs that roll out sideways where something lands. */
export function landPuff(x, y, count = 5) {
  const layer = fxLayer();
  if (!layer || calm()) return;
  for (let i = 0; i < count; i++) {
    const p = document.createElement('span');
    p.className = 'puff-bit';
    p.style.left = `${x}px`; p.style.top = `${y}px`;
    layer.appendChild(p);
    const dir = i % 2 ? 1 : -1, dist = 18 + Math.random() * 26;
    const a = p.animate([
      { transform: 'translate(-50%, -50%) scale(.4)', opacity: 0.85 },
      { transform: `translate(calc(-50% + ${dir * dist}px), calc(-50% - ${6 + Math.random() * 8}px)) scale(${1 + Math.random() * 0.6})`, opacity: 0 },
    ], { duration: 420 + Math.random() * 160, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' });
    a.onfinish = () => p.remove();
  }
}

/** A gentle shake of an element (a big moment, never a punishment). */
export function shake(el, px = 4, ms = 320) {
  if (!el || calm() || !el.animate) return;
  const f = [];
  for (let i = 0; i <= 6; i++) {
    const k = 1 - i / 6;
    f.push({ translate: i === 6 ? '0 0' : `${(Math.random() - 0.5) * 2 * px * k}px ${(Math.random() - 0.5) * 2 * px * k}px` });
  }
  el.animate(f, { duration: ms, easing: 'ease-out' });
}

/**
 * An impact moment: the food flashes bright and holds still for a split second ("hit-stop"),
 * then springs into its pop. Makes every finished step feel like it landed.
 */
export function impact(el, hold = 70) {
  const art = el?.querySelector?.('.chip-art, .appliance-art') || el;
  if (!art?.animate) return;
  art.animate([
    { filter: 'brightness(1.9) saturate(1.3)', scale: '1.18' },
    { filter: 'brightness(1.9) saturate(1.3)', scale: '1.18', offset: Math.min(0.6, hold / 260) },
    { filter: 'none', scale: '1' },
  ], { duration: 260, easing: 'ease-out' });
}

/** A short line of text that floats up and fades ("+3 ♥", "Lovely!"). */
export function floatText(x, y, text, cls = '') {
  const layer = fxLayer();
  if (!layer) return;
  const s = document.createElement('span');
  s.className = `float-text ${cls}`;
  s.textContent = text;
  s.style.left = `${x}px`; s.style.top = `${y}px`;
  layer.appendChild(s);
  const a = s.animate([
    { transform: 'translate(-50%, -20%) scale(.5)', opacity: 0 },
    { transform: 'translate(-50%, -80%) scale(1.15)', opacity: 1, offset: 0.2 },
    { transform: 'translate(-50%, -110%) scale(1)', opacity: 1, offset: 0.7 },
    { transform: 'translate(-50%, -160%) scale(.95)', opacity: 0 },
  ], { duration: calm() ? 900 : 1200, easing: 'ease-out', fill: 'forwards' });
  a.onfinish = () => s.remove();
}

/**
 * Hearts that fly in a curve from (x, y) to the ♥ counter in the top bar.
 * onEach(i) runs as each one arrives (for a tick sound and a squeeze of the counter).
 */
export function flyHearts(x, y, n, onEach) {
  const target = document.getElementById('btn-hearts');
  const layer = fxLayer();
  if (!target || !layer || n <= 0) return;
  const [tx, ty] = centerOf(target);
  const shown = Math.min(n, 8);
  for (let i = 0; i < shown; i++) {
    const delay = i * 90;
    if (calm()) { setTimeout(() => onEach?.(i), 200 + delay); continue; }
    const h = document.createElement('span');
    h.className = 'fly-heart';
    h.textContent = '♥';
    h.style.left = `${x}px`; h.style.top = `${y}px`;
    layer.appendChild(h);
    const sx = (Math.random() - 0.5) * 120, sy = -60 - Math.random() * 60; // first a little hop outwards
    const dx = tx - x, dy = ty - y;
    const a = h.animate([
      { transform: 'translate(-50%, -50%) scale(.3)', opacity: 0 },
      { transform: `translate(calc(-50% + ${sx}px), calc(-50% + ${sy}px)) scale(1.3)`, opacity: 1, offset: 0.3 },
      { transform: `translate(calc(-50% + ${sx * 0.5 + dx * 0.5}px), calc(-50% + ${Math.min(sy, dy) - 40}px)) scale(1)`, opacity: 1, offset: 0.62 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.6)`, opacity: 1 },
    ], { duration: 820, delay, easing: 'cubic-bezier(.45,.05,.55,.95)', fill: 'both' });
    a.onfinish = () => { h.remove(); onEach?.(i); };
  }
}

/** Counts a number up (or down) smoothly inside an element. */
export function countTo(el, to, ms = 600, fmt = (v) => String(Math.round(v))) {
  if (!el) return;
  const from = Number(el.dataset.shown ?? el.textContent) || 0;
  el.dataset.shown = to;
  if (calm() || from === to) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - t0) / ms);
    const e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(from + (to - from) * e);
    if (k < 1 && el.dataset.shown === String(to)) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Paper confetti that drifts down over the whole screen (5-star dishes). */
export function confetti(count = 60) {
  const layer = fxLayer();
  if (!layer || calm()) return;
  const colors = ['#ffd45e', '#ff9fb2', '#9fd9ff', '#b8f0a0', '#f6a35b', '#c9a7ff'];
  const w = window.innerWidth, h = window.innerHeight;
  for (let i = 0; i < count; i++) {
    const c = document.createElement('span');
    c.className = 'confetti-bit';
    c.style.background = colors[i % colors.length];
    const x = Math.random() * w;
    c.style.left = `${x}px`; c.style.top = '-20px';
    layer.appendChild(c);
    const drift = (Math.random() - 0.5) * 200, dur = 2200 + Math.random() * 1600;
    const a = c.animate([
      { transform: 'translate(0, 0) rotate(0deg) rotateY(0deg)', opacity: 1 },
      { transform: `translate(${drift * 0.5}px, ${h * 0.5}px) rotate(${360 + Math.random() * 360}deg) rotateY(540deg)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${drift}px, ${h + 40}px) rotate(${720 + Math.random() * 360}deg) rotateY(1080deg)`, opacity: 0.8 },
    ], { duration: dur, delay: Math.random() * 500, easing: 'cubic-bezier(.3,.1,.6,1)', fill: 'both' });
    a.onfinish = () => c.remove();
  }
}
