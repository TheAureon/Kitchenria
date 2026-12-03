// settings.js — the ⚙ Settings screen: comfort options (text size, less motion, extra symbols
// for colour-blind players), Weather & light, language, the tutorial, and your save
// (download a backup, load one, or start over).

import { state, save, saveNow, replaceSave } from './state.js';
import { t } from './i18n.js';
import { play } from './audio.js';
import { esc, toast } from './effects.js';
import { renderWeather } from './atmosphere.js';
import { exportTexts, importTexts, clearTexts } from './ai.js';

// Languages the game can show. To add one, translate lang/en.json into lang/<code>.json and list it here.
export const LANGUAGES = [{ code: 'en', name: 'English' }];
const SIZES = [['small', 0.9], ['normal', 1], ['large', 1.15], ['huge', 1.3]];
const S = () => state.settings;
let hooks = {};

/** Applies the comfort settings to the page (called at start and whenever one changes). */
export function applyComfort() {
  const scale = SIZES.find(([k]) => k === (S().textSize || 'normal'))?.[1] || 1;
  document.documentElement.style.setProperty('--text-scale', scale);
  document.documentElement.classList.toggle('reduce-motion', !!S().reduceMotion);
  document.body.classList.toggle('symbols', !!S().symbols);
}

/**
 * @param {object} h  hooks: startTutorial()
 */
export function initSettings(h = {}) {
  hooks = h;
  applyComfort();
  document.getElementById('btn-settings').addEventListener('click', () => { play('click'); openSettings(); });
}

const sw = (key, on, title, hint = '') => `<label class="switch-row">
    <span><strong>${esc(title)}</strong>${hint ? `<small>${esc(hint)}</small>` : ''}</span>
    <input type="checkbox" role="switch" data-comfort="${key}" ${on ? 'checked' : ''}><span class="switch" aria-hidden="true"></span></label>`;

export function openSettings() {
  const dlg = document.getElementById('settings');
  dlg.innerHTML = `
    <div class="book settings">
      <header class="book-head">
        <h2 id="settings-title">${esc(t('settings.title'))}</h2>
        <form method="dialog"><button class="icon-btn" value="close" aria-label="${esc(t('settings.close'))}">✕</button></form>
      </header>
      <div class="book-body settings-body">
        <section aria-labelledby="set-comfort">
          <h3 id="set-comfort">${esc(t('settings.comfort'))}</h3>
          <div class="setting-row" role="group" aria-labelledby="set-size">
            <strong id="set-size">${esc(t('settings.textSize'))}</strong>
            <span class="seg">${SIZES.map(([k]) => `<button type="button" data-size="${k}" aria-pressed="${(S().textSize || 'normal') === k}">${esc(t(`settings.size.${k}`))}</button>`).join('')}</span>
          </div>
          ${sw('reduceMotion', S().reduceMotion, t('settings.motion'), t('settings.motionHint'))}
          ${sw('symbols', S().symbols, t('settings.symbols'), t('settings.symbolsHint'))}
        </section>
        <section aria-labelledby="set-weather">
          <h3 id="set-weather">${esc(t('decorate.weather'))}</h3>
          <div class="weather-box"></div>
        </section>
        <section aria-labelledby="set-sound">
          <h3 id="set-sound">${esc(t('sound.title'))}</h3>
          <button type="button" class="plain-btn" data-act="sound">🔊 ${esc(t('settings.soundOpen'))}</button>
        </section>
        <section aria-labelledby="set-lang">
          <h3 id="set-lang">${esc(t('settings.language'))}</h3>
          <select data-act="lang" aria-labelledby="set-lang">${LANGUAGES.map((l) => `<option value="${l.code}" ${(S().lang || 'en') === l.code ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select>
        </section>
        <section aria-labelledby="set-help">
          <h3 id="set-help">${esc(t('settings.help'))}</h3>
          <button type="button" class="plain-btn" data-act="tutorial">🎓 ${esc(t('settings.tutorial'))}</button>
        </section>
        <section aria-labelledby="set-save">
          <h3 id="set-save">${esc(t('settings.save'))}</h3>
          <p class="setting-note">${esc(t('settings.saveNote'))}</p>
          <div class="save-btns">
            <button type="button" class="plain-btn" data-act="export">💾 ${esc(t('settings.export'))}</button>
            <button type="button" class="plain-btn" data-act="import">📂 ${esc(t('settings.import'))}</button>
            <input type="file" accept=".json,application/json" data-act="file" hidden>
            <button type="button" class="plain-btn danger" data-act="reset">🧹 ${esc(t('settings.reset'))}</button>
          </div>
          <div class="confirm-box" hidden></div>
        </section>
        <p class="setting-note about">${esc(t('settings.about'))}</p>
      </div>
    </div>`;
  dlg.setAttribute('aria-labelledby', 'settings-title');
  renderWeather(dlg.querySelector('.weather-box'), openSettings);

  dlg.querySelectorAll('[data-size]').forEach((b) => b.addEventListener('click', () => {
    S().textSize = b.dataset.size; save(); applyComfort(); play('click');
    dlg.querySelectorAll('[data-size]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  }));
  dlg.querySelectorAll('[data-comfort]').forEach((input) => input.addEventListener('change', () => {
    S()[input.dataset.comfort] = input.checked; save(); applyComfort(); play('click');
  }));
  dlg.querySelector('[data-act="sound"]').addEventListener('click', () => {
    dlg.close();
    setTimeout(() => document.getElementById('btn-sound').click(), 60);
  });
  dlg.querySelector('[data-act="lang"]').addEventListener('change', (e) => {
    S().lang = e.target.value; saveNow(); location.reload();
  });
  dlg.querySelector('[data-act="tutorial"]').addEventListener('click', () => { dlg.close(); hooks.startTutorial?.(); });
  dlg.querySelector('[data-act="export"]').addEventListener('click', exportSave);
  const file = dlg.querySelector('[data-act="file"]');
  dlg.querySelector('[data-act="import"]').addEventListener('click', () => file.click());
  file.addEventListener('change', () => { if (file.files[0]) readBackup(file.files[0], dlg); });
  dlg.querySelector('[data-act="reset"]').addEventListener('click', () => confirmBox(dlg, t('settings.resetSure'), t('settings.resetYes'), async () => {
    await clearTexts();
    replaceSave(null);
    location.reload();
  }));
  if (!dlg.open) dlg.showModal();
}

/** A little "Are you sure?" inside the settings, instead of a browser pop-up. */
function confirmBox(dlg, text, yes, onYes) {
  const box = dlg.querySelector('.confirm-box');
  box.hidden = false;
  box.innerHTML = `<p>${esc(text)}</p><span><button type="button" class="plain-btn danger" data-c="yes">${esc(yes)}</button>
    <button type="button" class="plain-btn" data-c="no">${esc(t('settings.cancel'))}</button></span>`;
  box.querySelector('[data-c="no"]').addEventListener('click', () => { box.hidden = true; play('click'); });
  box.querySelector('[data-c="yes"]').addEventListener('click', onYes);
  box.querySelector('[data-c="no"]').focus();
}

/** Downloads a small file with the whole kitchen in it. */
function exportSave() {
  saveNow();
  const data = { kitchenria: 1, saved: new Date().toISOString(), save: state, aiTexts: exportTexts() };
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const day = new Date().toISOString().slice(0, 10);
  downloadBlob(blob, `kitchenria-backup-${day}.json`);
  play('coin');
  toast({ kind: 'soft', body: esc(t('settings.exported')), ms: 3200 });
}

/** Saves a file to the player's Downloads folder (works offline too). */
export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function readBackup(file, dlg) {
  const reader = new FileReader();
  reader.onload = () => {
    let data = null;
    try { data = JSON.parse(reader.result); } catch { /* not a backup */ }
    const ok = data && data.kitchenria === 1 && data.save && typeof data.save === 'object' && data.save.settings && data.save.dishes;
    if (!ok) { play('nope'); toast({ kind: 'soft', body: esc(t('settings.importBad')), ms: 3600 }); return; }
    const n = Object.keys(data.save.dishes).length;
    confirmBox(dlg, t('settings.importSure', { n, date: (data.saved || '').slice(0, 10) }), t('settings.importYes'), async () => {
      await importTexts(data.aiTexts);
      replaceSave(data.save);
      location.reload();
    });
  };
  reader.readAsText(file);
}
