// postcard.js — turns a served dish into a picture postcard you can keep or send:
// the painted dish on the left, and on the right its name, the stars, Madame Purrline's
// words, the date and a little stamp. Drawn on a canvas and saved as a PNG picture.

import { renderArt } from './doodle.js';
import { criticFace } from './review.js';
import { t } from './i18n.js';
import { downloadBlob, toast, esc } from './effects.js';
import { play } from './audio.js';

const W = 1500, H = 1000;
const INK = '#4a3426';
const FONT = "'Fredoka', ui-rounded, 'Segoe UI', system-ui, sans-serif";

/** An inline <svg> as a picture the canvas can draw. */
function svgImage(svg, size) {
  const src = svg.replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" `);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(src)}`;
  });
}

/** Breaks text into lines that fit a width. */
function wrap(ctx, text, width) {
  const lines = []; let line = '';
  for (const word of String(text).split(/\s+/)) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > width && line) { lines.push(line); line = word; } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

function star(ctx, cx, cy, r, fill) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = INK; ctx.stroke();
}

/** Draws the postcard and returns it as a PNG file (Blob). */
export async function makePostcard({ dish, stars, review }) {
  try { await document.fonts.load(`600 40px Fredoka`); } catch { /* the font is optional */ }
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  // paper, a scalloped border and a little airmail stripe
  ctx.fillStyle = '#fff8ec'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(201, 146, 96, .07)';
  for (let y = 0; y < H; y += 6) ctx.fillRect(0, y, W, 2);
  ctx.lineWidth = 10; ctx.strokeStyle = INK; ctx.strokeRect(24, 24, W - 48, H - 48);
  for (let x = 40; x < W - 100; x += 60) {
    ctx.fillStyle = (x / 60) % 2 < 1 ? '#e8584c' : '#7fb6d6';
    ctx.fillRect(x, 36, 30, 12); ctx.fillRect(x + 30, H - 48, 30, 12);
  }
  // left: the painted dish on a soft round backdrop
  ctx.fillStyle = '#f6ead6'; ctx.beginPath(); ctx.ellipse(380, 500, 320, 330, 0, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(74, 52, 38, .25)'; ctx.stroke();
  try { ctx.drawImage(await svgImage(renderArt(dish), 560), 100, 220, 560, 560); } catch { /* a custom picture we can't draw */ }
  ctx.fillStyle = INK; ctx.textAlign = 'center';
  ctx.font = `600 34px ${FONT}`;
  ctx.fillText(t('postcard.greetings'), 380, 150);
  // the dividing line of a real postcard
  ctx.strokeStyle = 'rgba(74, 52, 38, .35)'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(760, 110); ctx.lineTo(760, H - 110); ctx.stroke();
  // the stamp and its postmark
  ctx.save(); ctx.translate(1290, 120); ctx.rotate(0.05);
  ctx.fillStyle = '#ffd45e'; ctx.fillRect(0, 0, 130, 150); ctx.setLineDash([8, 6]); ctx.lineWidth = 4; ctx.strokeStyle = INK; ctx.strokeRect(0, 0, 130, 150); ctx.setLineDash([]);
  ctx.fillStyle = '#e8584c'; ctx.font = `700 70px ${FONT}`; ctx.fillText('♥', 65, 90);
  ctx.fillStyle = INK; ctx.font = `600 20px ${FONT}`; ctx.fillText('Kitchenria', 65, 130);
  ctx.restore();
  const date = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  ctx.save(); ctx.translate(1215, 255); ctx.strokeStyle = 'rgba(74, 52, 38, .55)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 0, 66, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 54, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = 'rgba(74, 52, 38, .75)'; ctx.font = `600 15px ${FONT}`; ctx.fillText(date, 0, 6); ctx.restore();
  // right: name, stars, review, signature
  ctx.textAlign = 'left'; ctx.fillStyle = INK;
  let y = 400;
  ctx.font = `650 58px ${FONT}`;
  for (const line of wrap(ctx, dish.name, 640).slice(0, 2)) { ctx.fillText(line, 820, y); y += 66; }
  y += 4;
  for (let i = 0; i < 5; i++) star(ctx, 846 + i * 62, y, 26, stars - i >= 0.5 ? '#f2b33a' : '#efe3cf');
  ctx.fillStyle = INK; ctx.font = `600 34px ${FONT}`; ctx.fillText(stars.toFixed(1), 846 + 5 * 62 - 10, y + 12);
  y += 76;
  ctx.font = `italic 400 30px ${FONT}`;
  for (const line of wrap(ctx, `“${review}”`, 600).slice(0, 7)) { ctx.fillText(line, 820, y); y += 40; }
  try { ctx.drawImage(await svgImage(criticFace(stars), 110), 1300, 790, 110, 110); } catch { /* fine */ }
  ctx.font = `600 26px ${FONT}`; ctx.fillStyle = 'rgba(74, 52, 38, .8)';
  let sy = Math.max(y + 24, 830);
  for (const line of wrap(ctx, `— ${t('review.critic')}, ${t('review.criticRole')}`, 460)) { ctx.fillText(line, 820, sy); sy += 34; }
  return new Promise((resolve) => c.toBlob(resolve, 'image/png'));
}

/** Makes the postcard and saves it to Downloads. */
export async function savePostcard(rec) {
  const blob = await makePostcard(rec);
  if (!blob) return;
  const slug = rec.dish.name.toLowerCase().normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '') || 'dish';
  if (!(await downloadBlob(blob, `kitchenria-postcard-${slug}.png`))) return;
  play('coin');
  toast({ kind: 'soft', body: esc(t('postcard.saved')), ms: 3000 });
}
