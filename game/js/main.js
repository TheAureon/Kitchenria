// main.js — starts the game: loads text, ingredients and tools, restores the save,
// then wires the pantry, the counter, the hand tools, the appliances, the critic
// and the top bar together.

import { loadLanguage, applyToPage, t } from './i18n.js';
import { loadData, toolById, db, getItem } from './data.js';
import { state, loadSave, saveNow } from './state.js';
import { cook as cookItems, serve as serveItems, renameFood, updateReview } from './kitchen.js';
import { ai, loadSavedTexts, nameFood, reviewDish } from './ai.js';
import { initAiUi, scheduleOffer, openAiPanel } from './ai-ui.js';
import { showTitle } from './title.js';
import { initShelf } from './shelf.js';
import { initTable, beginShelfDrag, beginToolDrag, useOnSelected, placeFromShelf, placeBelow, clearTable, takeSelected, peekSelected, refreshFood, markThinking } from './table.js';
import { initRack } from './rack.js';
import { initAppliances, drop as dropInAppliance, applianceAt, highlight, applianceRect } from './appliances.js';
import { showReview } from './review.js';
import { openBook, bookSummary } from './book.js';
import { renderArt } from './doodle.js';
import { play } from './audio.js';
import { initSound } from './sound-ui.js';
import { sparkleBurst, toast, bounce, esc, impact, crumbs, floatText, shake, centerOf } from './effects.js';
import { dailyEvent, weeklyFavourite } from './cozy.js';
import { initVisitors, visitorAt, give as giveToVisitor } from './visitors.js';
import { initDecor } from './decorate.js';
import { initDaily, dailyDone } from './daily.js';
import { initCat, catAt, catNotice, give as giveToCat } from './cat.js';
import { initAtmosphere } from './atmosphere.js';
import { initSettings } from './settings.js';
import { startTutorial, wantsTutorial } from './tutorial.js';
import { savePostcard } from './postcard.js';
import { initChef, gain, classicFound, served, welcomeBack } from './chef.js';

async function boot() {
  loadSave(); // first, so we know which language to load
  await Promise.all([loadLanguage(state.settings.lang || 'en'), loadData()]);
  applyToPage();
  await loadSavedTexts(); // names and reviews the AI wrote before (works offline)

  initShelf({
    onTileDragStart: (id, e) => beginShelfDrag(id, e),
    onTileActivate: (id) => placeFromShelf(id),
  });
  initTable({
    useTool: (toolId, ids, op) => {
      play(HAND_SOUND[op] || TOOL_SOUND[toolId] || 'stir');
      const res = cookItems(op || toolById(toolId).op, ids);
      if (res && !res.refused && dailyEvent({ type: 'cook', item: res.item, tool: toolId })) setTimeout(onDaily, 600);
      return res;
    },
    visitorAt: (x, y) => visitorAt(x, y) || catAt(x, y),
    giveToVisitor: (ids, x, y) => (visitorAt(x, y) ? giveToVisitor(ids) : giveToCat(ids)),
    handActions: (ids) => db.engine.handActions(ids.map(getItem).filter(Boolean)),
    celebrate,
    applianceAt,
    dropInAppliance,
    highlightAppliance: highlight,
  });
  initRack({ beginToolDrag, useOnSelected });
  initAppliances({
    takeSelected,
    returnToCounter: (applianceId, id) => placeBelow(applianceRect(applianceId), [id], 'squash'),
    cook: (applianceId, op, items) => {
      const res = cookItems(op, items);
      if (!res) return;
      if (res.refused) { // it can't cook that: the food comes straight back out, with a friendly note
        for (const it of items) if (it.kind !== 'ingredient') state.creations[it.id] = it;
        placeBelow(applianceRect(applianceId), items.map((i) => i.id), 'squash');
        play('nope');
        toast({ kind: 'soft', body: esc(res.reason), ms: 3200 });
        return;
      }
      if (dailyEvent({ type: 'cook', item: res.item, tool: applianceId })) setTimeout(onDaily, 600);
      const el = placeBelow(applianceRect(applianceId), [res.item.id], 'drop-in');
      celebrate(res, el);
    },
    serve: async (ids) => {
      const r = serveItems(ids);
      if (!r) return;
      // with the AI on, Madame Purrline writes her own review (the stars are already decided)
      const pending = !r.aiDone && ai.status === 'ready'
        ? reviewDish(r.dish, r.score).then((v) => { if (v) updateReview(r.dish.id, v); return v; })
        : null;
      await showReview(r, pending, { onPostcard: savePostcard });
      updateTop();
      gain({ type: 'serve', stars: r.score.stars, firstTime: r.firstTime, newBest: r.newBest });
      if (r.isNewSig) classicFound(r.dish.sig || r.dish.mainSig);
      served();
      if (r.favFirst) {
        play('discover');
        toast({ kind: 'sig', title: '♥', body: esc(t('review.favFound', { flavour: t(`flavour.${weeklyFavourite()}`), n: db.cozy.hearts.favouriteBonus })), ms: 5000 });
      }
      if (dailyEvent({ type: 'serve', dish: r.dish, stars: r.score.stars })) onDaily();
    },
  });

  // --- top bar ---
  document.getElementById('btn-clear').addEventListener('click', () => clearTable());
  document.getElementById('btn-book').addEventListener('click', () => { play('click'); openBook(); });
  initSound();
  initDecor();
  initAtmosphere();
  initSettings({ startTutorial: () => startTutorial() });
  initDaily();
  initChef();
  initVisitors({
    selectedIds: peekSelected,
    removeSelected: takeSelected,
    isPaused: () => !document.getElementById('title').hidden,
    onDaily,
    onArrive: catNotice,
    onHappy: () => gain({ type: 'visitor' }),
  });
  initCat({ selectedIds: peekSelected, removeSelected: takeSelected });

  // On phones the pantry can be folded away to make room for the counter.
  document.getElementById('shelf-toggle').addEventListener('click', () => {
    const shelf = document.getElementById('shelf');
    const open = shelf.classList.toggle('folded') === false;
    document.getElementById('shelf-toggle').setAttribute('aria-expanded', String(open));
  });

  initAiUi();
  updateTop();
  window.addEventListener('pagehide', saveNow);
  document.body.classList.add('ready');

  // the title screen, then into the kitchen
  await showTitle({ openBook, openAi: openAiPanel });
  // brand-new cooks get a little lesson first; the AI offer waits until it's over
  if (wantsTutorial()) startTutorial(scheduleOffer); else scheduleOffer();
  welcomeBack();
}

/** Today's recipe card was just finished. */
function onDaily() {
  dailyDone();
  gain({ type: 'daily' });
}

const HAND_SOUND = { squeeze: 'stir', peel: 'pick', crack: 'chop', tear: 'poof', shape: 'grind', toss: 'stir', season: 'freeze', crumble: 'grind', garnish: 'freeze' };
const TOOL_SOUND = { hands: 'grind', knife: 'chop', whisk: 'whirr', spoon: 'stir', pin: 'grind', masher: 'grind', grater: 'chop', mortar: 'grind', peeler: 'chop', pipingBag: 'stir', sushiMat: 'grind' };

/** With the AI on, new food gets a creative name a moment after it appears. */
function askAIName(res) {
  const it = res.item;
  if (!it || it.aiNamed || it.sig || it.kind !== 'creation' || ai.status !== 'ready') return false;
  markThinking(it.id, true);
  nameFood(it, res.inputs || [], db.engine.ING).then((named) => {
    markThinking(it.id, false);
    if (!named) return;
    renameFood(it.id, named);
    refreshFood(it.id, 'pop');
    play('discover');
    toast({ kind: 'soft', body: `✨ <b>${esc(named.name)}</b> · ${esc(named.desc)}`, ms: 3200 });
  });
  return true;
}

// A run of good cooking steps close together climbs up the scale, and now and then
// the kitchen cheers you on. There is no timer: the run just quietly starts again.
let flowN = 0, flowAt = 0;
const FLOW_WORDS = { 3: 'juice.flow3', 5: 'juice.flow5', 8: 'juice.flow8', 12: 'juice.flow12' };
const FLOW_GAP = 9000; // ms between steps that still counts as "in the flow"

/** Every finished step lands with a flash, a hop of crumbs in the food's own colours and a rising pop. */
function juice(res, el) {
  const it = res.item;
  const [cx, cy] = centerOf(el);
  impact(el);
  const colors = [it.color, ...(res.inputs || []).map((i) => i.color)].filter(Boolean);
  if (it.burnt) {
    flowN = 0;
    crumbs(cx, cy - 8, ['#5b4a42', '#3c3330', '#8a7d74'], 7, { spread: 0.6 });
    return;
  }
  crumbs(cx, cy - 8, colors.length ? colors : ['#e8c28a'], 10);
  const now = performance.now();
  flowN = now - flowAt < FLOW_GAP ? flowN + 1 : 1;
  flowAt = now;
  const step = Math.min(flowN - 1, 9);
  setTimeout(() => play('pop', { pitch: Math.pow(2, (step * 2) / 12) }), 80); // up a whole tone each time
  if (FLOW_WORDS[flowN]) setTimeout(() => floatText(cx, cy - 46, t(FLOW_WORDS[flowN]), 'flow'), 140);
}

/** A little sparkle the first time you make something this visit; a big one for classic dishes. */
function celebrate(res, el) {
  if (!res || !el) return;
  juice(res, el);
  gain({ type: 'cook', isNew: res.isNew, isNewSig: res.isNewSig });
  if (res.isNewSig) classicFound(res.item.sig);
  const aiNaming = askAIName(res);
  if (res.isNewSig) {
    setTimeout(() => {
      const r = el.getBoundingClientRect();
      sparkleBurst(r.left + r.width / 2, r.top + r.height / 2.6, 24);
      crumbs(r.left + r.width / 2, r.top + r.height / 3, ['#ffd45e', '#ff9fb2', '#fff3c4'], 16, { up: 1.4 });
      shake(document.getElementById('table'), 3);
      play('discover');
    }, 160);
    toast({ kind: 'sig', art: renderArt(res.item), title: `${t('toast.newSig')} ${esc(res.item.name)}`, body: esc(res.item.desc), ms: 4200 });
  } else if (res.isNew) {
    setTimeout(() => {
      const r = el.getBoundingClientRect();
      sparkleBurst(r.left + r.width / 2, r.top + r.height / 2.6, 8);
    }, 160);
    if (!aiNaming) toast({ kind: 'soft', body: `<b>${esc(res.item.name)}</b> · ${esc(res.item.desc)}`, ms: 2600 });
  } else {
    bounce(el, 'squash');
  }
}

function updateTop() {
  const { count, avg } = bookSummary();
  document.getElementById('book-summary').textContent = count ? t(count === 1 ? 'top.summaryOne' : 'top.summary', { n: count, avg: avg.toFixed(1) }) : t('top.noDishes');
}

boot().catch((err) => {
  console.error(err);
  document.getElementById('boot-error').hidden = false;
});
