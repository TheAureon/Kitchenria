// Automated browser test for Kitchenria (for development only; not part of the game).
// Run:  python3 -m http.server 8123   (in the Kitchenria folder), then
//       NODE_PATH=$(npm root -g) node dev/test-game.cjs
const { chromium } = require('playwright');
const path = require('path');
const { execSync } = require('child_process');
const BASE = process.env.BASE || 'http://localhost:8123/game/';
const SHOTS = __dirname + '/screens/';
let failures = 0;
const check = (ok, msg) => { console.log(`${ok ? '  ✓' : '  ✗'} ${msg}`); if (!ok) failures++; };

async function center(page, sel) {
  const loc = typeof sel === 'string' ? page.locator(sel).first() : sel;
  await loc.scrollIntoViewIfNeeded().catch(() => {});
  const b = await loc.boundingBox();
  if (!b) throw new Error('Not found: ' + sel);
  return [b.x + b.width / 2, b.y + b.height / 2];
}
async function mouseDrag(page, from, to) {
  await page.mouse.move(...from);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(from[0] + ((to[0] - from[0]) * i) / 12, from[1] + ((to[1] - from[1]) * i) / 12);
  await page.mouse.up();
  await page.waitForTimeout(350);
}
const tile = (id) => `.tile[data-id="${id}"]`;
const tool = (id) => `.hand-tool[data-tool="${id}"]`;
const appliance = (id) => `.appliance[data-tool="${id}"] .appliance-drop`;
const chip = (page, name) => page.locator('#table .chip:not(.vanish)', { has: page.locator('.chip-name', { hasText: new RegExp(`^${name}$`) }) });
const chipAt = async (page, name) => center(page, chip(page, name).first());
/** A spot on the counter with no food (or cat) nearby, so dropped food doesn't stack by accident. */
async function clearSpot(page) {
  return page.evaluate(() => {
    const t = document.getElementById('table').getBoundingClientRect();
    const busy = [...document.querySelectorAll('#table .chip, #cat')].map((c) => c.getBoundingClientRect());
    let best = null, bestD = -1;
    for (let y = t.top + 120; y < t.bottom - 110; y += 30) for (let x = t.left + 70; x < t.right - 70; x += 30) {
      const d = Math.min(...busy.map((r) => Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2))), 999);
      if (d > bestD) { bestD = d; best = [x, y]; }
    }
    return best;
  });
}
/** Presses Start on the title screen and waits for it to slide away. */
async function startGame(page, { lesson = false } = {}) {
  await page.waitForSelector('#title .t-start');
  await page.locator('#title .t-start').click({ force: true }); // it gently "breathes", so it's never perfectly still
  await page.waitForSelector('#title', { state: 'hidden' });
  if (!lesson && await page.locator('.tut-skip').count()) await page.click('.tut-skip'); // the first lesson has its own section
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const watch = (p, tag) => {
    p.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
    // (the test computer has no graphics chip; Chrome warns about that when the game checks for WebGPU)
    p.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/WebGPU Context Provider|No available adapters/.test(m.text())) errors.push(`${tag}: ${m.text()}`); });
  };

  // ---------------- desktop ----------------
  console.log('Desktop (mouse):');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  watch(page, 'desktop');
  await page.goto(BASE);
  await page.waitForSelector('body.ready');
  await page.waitForSelector('#title .t-start');
  await page.waitForTimeout(800);
  await page.screenshot({ path: SHOTS + 'title.png' });
  check(await page.getAttribute('#title .t-logo', 'aria-label') === 'Kitchenria', 'the title screen shows the Kitchenria logo');
  check(await page.textContent('#title .t-start') === 'Start cooking', 'a new player sees "Start cooking"');
  check(await page.locator('#title .t-dish').count() >= 3, 'dishes from the game sit on the title counter');
  await page.click('#title [data-a="book"]');
  check(await page.locator('#book[open]').count() === 1, 'the Recipe Book opens from the title screen');
  await page.keyboard.press('Escape');
  await startGame(page);
  check(await page.locator('#title').isHidden(), 'Start slides the title away');
  // background music & the sound menu
  const music = () => page.evaluate(async () => (await import('./js/music.js')).isMusicPlaying());
  check(await music(), 'the background music starts with the first click');
  const levels = await page.evaluate(async () => {
    const m = await import('./js/music.js');
    const out = {};
    for (const id of m.trackIds()) {
      const b = await m.renderMusic(8, 22050, id);
      let peak = 0, sum = 0; const d = b.getChannelData(0);
      for (const x of d) { peak = Math.max(peak, Math.abs(x)); sum += x * x; }
      out[id] = { peak: +peak.toFixed(2), rms: +Math.sqrt(sum / d.length).toFixed(3) };
    }
    return out;
  });
  check(Object.keys(levels).length === 5, `there are 5 songs (${Object.keys(levels).join(', ')})`);
  check(Object.values(levels).every((l) => l.rms > 0.01 && l.peak < 0.9), `every song is audible and doesn't distort (${JSON.stringify(levels)})`);
  await page.click('#btn-sound');
  check(await page.locator('.sound-menu input[type="range"]').count() === 2, 'the sound menu has separate Music and Sound effects sliders');
  await page.locator('.sound-menu [data-k="music"]').fill('0');
  check(!(await music()), 'music volume 0 stops the music');
  await page.locator('.sound-menu [data-k="music"]').fill('60');
  check(await music(), 'turning it up starts the music again');
  await page.click('.sound-menu .sound-mute');
  check(await page.locator('#btn-sound.off').count() === 1, '"Mute everything" mutes (the button shows it)');
  await page.click('.sound-menu .sound-mute');
  const songName = () => page.textContent('.sound-menu .now-playing strong');
  const first = await songName();
  check(['Morning Toast', 'Sunday Market', 'Rainy Window', 'Lavender Tea', 'Night Bakery'].includes(first), `"Now playing" shows the song (${first})`);
  await page.click('.sound-menu [data-k="next"]');
  const second = await songName();
  check(second !== first, `the next button changes the song (${first} → ${second})`);
  await page.waitForTimeout(2200);
  const playingId = await page.evaluate(async () => (await import('./js/music.js')).currentTrack());
  check(await music() && (await page.evaluate((id) => document.querySelector('.sound-menu .now-playing strong').textContent, playingId)) === second, `after the crossfade the new song is playing (${playingId})`);
  await page.click('.sound-menu [data-k="stay"]');
  check(await page.evaluate(() => JSON.parse(localStorage.getItem('kitchenria.save.v3') || '{}').settings?.musicStay === true) || await page.locator('.sound-menu [data-k="stay"]').isChecked(), '"Stay on this song" can be ticked');
  await page.screenshot({ path: SHOTS + 'sound-menu.png' });
  await page.keyboard.press('Escape');
  check(await page.locator('.sound-menu').count() === 0, 'Escape closes the sound menu');
  // the AI helper is offered once; this player says no thanks
  await page.waitForSelector('.ai-offer', { timeout: 5000 });
  await page.screenshot({ path: SHOTS + 'desktop-empty.png' });
  check(/Kitchen Helper AI/.test(await page.textContent('.ai-offer')), 'the optional AI helper is offered once');
  await page.click('.ai-offer [data-a="no"]');
  check(await page.locator('.ai-offer').count() === 0, '"No thanks" closes the offer');
  check(/AI off/.test(await page.textContent('#ai-status')), 'the AI stays off');

  check(await page.locator('.tile').count() === 86, 'all 80 ingredients + 6 seasonal ones are in the pantry from the start (no unlocks)');
  check(await page.locator('.shelf-section').count() === 10, 'the pantry is sorted into 10 sections (one is "in season", one is garnishes)');
  check(await page.locator('.hand-tool').count() === 11, '11 hand tools hang on the wall rail');
  check(await page.locator('.appliance').count() === 12, '12 appliances on the counter (with the plate first)');

  // stacking: food on food makes a stack, nothing is combined yet
  await mouseDrag(page, await center(page, tile('flour')), [320, 560]);
  await mouseDrag(page, await center(page, tile('water')), [322, 560]);
  check(await chip(page, 'Stack of 2').count() === 1, 'water dropped on flour makes a stack (nothing combined yet)');
  await mouseDrag(page, await center(page, tile('salt')), [324, 556]);
  check(await chip(page, 'Stack of 3').count() === 1, 'adding salt makes a stack of 3');
  check((await page.locator('#table .chip.is-stack .stack-list span').allTextContents()).join(',') === 'Flour,Water,Salt', 'the stack remembers what is in it');

  // hand tools
  await mouseDrag(page, await center(page, tool('hands')), await chipAt(page, 'Stack of 3'));
  check(await chip(page, 'Dough').count() === 1, 'hands squish the stack → Dough');
  await mouseDrag(page, await center(page, tool('pin')), await chipAt(page, 'Dough'));
  check(await chip(page, 'Pizza Base').count() === 1, 'rolling pin on dough → Pizza Base');
  await page.screenshot({ path: SHOTS + 'desktop-hands-dough.png' });

  await mouseDrag(page, await center(page, tile('tomato')), [600, 560]);
  await mouseDrag(page, await center(page, tool('knife')), await chipAt(page, 'Tomato'));
  check(await chip(page, 'Chopped Tomato').count() === 1, 'knife on tomato → Chopped Tomato');
  check(await page.locator('#fx-layer .crumb-bit').count() > 0, 'juice: bits of tomato hop out when it is chopped');
  check(/Nice!/.test(await page.locator('#fx-layer .float-text').allTextContents().then((x) => x.join(' '))), 'juice: three good steps in a row cheer "Nice!"');

  // appliances cook straight away
  await mouseDrag(page, await chipAt(page, 'Chopped Tomato'), await center(page, appliance('pot')));
  await page.waitForTimeout(1100);
  check(await chip(page, 'Tomato Sauce').count() === 1, `chopped tomato into the pot → Tomato Sauce (${(await page.locator('#table .chip-name').allTextContents()).join(', ')})`);

  await mouseDrag(page, await center(page, tile('cheese')), [800, 600]);
  await mouseDrag(page, await center(page, tool('grater')), await chipAt(page, 'Cheese'));
  check(await chip(page, 'Grated Cheese').count() === 1, 'grater on cheese → Grated Cheese');

  // pizza: stack base + sauce + cheese, into the oven
  const base = await chipAt(page, 'Pizza Base');
  await mouseDrag(page, await chipAt(page, 'Tomato Sauce'), base);
  await mouseDrag(page, await chipAt(page, 'Grated Cheese'), base);
  check(await chip(page, 'Stack of 3').count() === 1, 'pizza base + sauce + cheese stacked');
  await mouseDrag(page, await chipAt(page, 'Stack of 3'), await center(page, appliance('oven')));
  await page.waitForTimeout(1100);
  check(await chip(page, 'Cheese Pizza').count() === 1, 'the stack into the oven → Cheese Pizza');
  check(await page.locator('.toast-sig').count() >= 1, 'a classic dish is celebrated');
  await page.screenshot({ path: SHOTS + 'desktop-pizza.png' });

  // tapping instead of dragging: tap egg, tap whisk; tap result, tap pan
  await page.click(tile('egg'));
  await page.waitForTimeout(300);
  await chip(page, 'Egg').click();
  check(await page.locator('#table .chip.selected').count() === 1, 'tapping food picks it up');
  await page.click(tool('whisk'));
  await page.waitForTimeout(300);
  check(await chip(page, 'Whisked Eggs').count() === 1, 'tap egg, tap whisk → Whisked Eggs');
  await chip(page, 'Whisked Eggs').click();
  await page.click(appliance('pan'));
  await page.waitForTimeout(1100);
  check(await chip(page, 'Omelette').count() === 1, 'tap whisked eggs, tap pan → Omelette');

  // keyboard: Enter on food, Enter on a hand tool
  await page.click(tile('potato'));
  await page.waitForTimeout(300);
  await chip(page, 'Potato').focus(); await page.keyboard.press('Enter');
  await page.focus(tool('grater')); await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  check(await chip(page, 'Grated Potato').count() === 1, `keyboard: potato + grater → Grated Potato (${(await page.locator('#table .chip-name').allTextContents()).join(', ')} | selected: ${await page.locator('#table .chip.selected').count()})`);
  await chip(page, 'Grated Potato').focus(); await page.keyboard.press('Enter');
  await page.focus(appliance('pan')); await page.keyboard.press('Enter');
  await page.waitForTimeout(1100);
  check(await chip(page, 'Hash Browns').count() === 1, 'keyboard: grated potato into the pan → Hash Browns');
  await page.mouse.click(900, 700);

  // the hands do many things: a menu offers what makes sense
  await mouseDrag(page, await center(page, tile('lemon')), [700, 680]);
  await mouseDrag(page, await center(page, tool('hands')), await chipAt(page, 'Lemon'));
  const menu = await page.locator('.hand-menu button[data-op]:not(.hand-cancel)').allTextContents();
  check(menu.join(',') === 'Squeeze,Peel', `hands on a lemon offer: ${menu.join(', ')}`);
  await page.click('.hand-menu [data-op="squeeze"]');
  check(await chip(page, 'Lemon Juice').count() === 1, 'squeeze → Lemon Juice');
  await mouseDrag(page, await center(page, tile('salt')), await chipAt(page, 'Hash Browns'));
  await mouseDrag(page, await center(page, tool('hands')), await chipAt(page, 'Stack of 2'));
  check(await chip(page, 'Salted Hash Browns').count() === 1, 'hands on hash browns + salt → Salted Hash Browns (only one choice, so no menu)');
  await mouseDrag(page, await center(page, tile('herbs')), [520, 680]);
  await page.click(tile('egg'));
  await page.waitForTimeout(300);
  await chip(page, 'Egg').click();
  await page.click(tool('hands'));
  check(await chip(page, 'Cracked Egg').count() === 1, 'tap egg, tap hands → Cracked Egg');
  await chip(page, 'Herbs').focus(); await page.keyboard.press('Enter');
  await page.focus(tool('hands')); await page.keyboard.press('Enter');
  check(await chip(page, 'Torn Herbs').count() === 1, 'keyboard: herbs + hands → Torn Herbs');
  await mouseDrag(page, await center(page, tile('cheese')), await clearSpot(page)); // (the counter layout is a little random)
  await mouseDrag(page, await center(page, tool('hands')), await chipAt(page, 'Cheese'));
  check(await page.locator('.hand-menu').count() === 1, 'hands on cheese open the menu (tear or crumble)');
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  check(await chip(page, 'Crumbled Cheese').count() === 1, 'keyboard in the menu: down, Enter → Crumbled Cheese');
  await page.screenshot({ path: SHOTS + 'desktop-hands.png' });
  for (const name of ['Lemon Juice', 'Salted Hash Browns', 'Cracked Egg', 'Torn Herbs', 'Crumbled Cheese']) {
    await chip(page, name).focus(); await page.keyboard.press('Delete');
  }
  await page.waitForTimeout(300);

  // double-click a stack to spread it out
  const fruitSpot = await clearSpot(page);
  await mouseDrag(page, await center(page, tile('apple')), fruitSpot);
  await mouseDrag(page, await center(page, tile('banana')), [fruitSpot[0] + 2, fruitSpot[1]]);
  await chip(page, 'Stack of 2').dblclick();
  await page.waitForTimeout(400);
  check(await chip(page, 'Apple').count() === 1 && await chip(page, 'Banana').count() === 1, 'double-clicking a stack spreads it out');

  // stack limit
  const sugarSpot = await clearSpot(page);
  for (let i = 0; i < 7; i++) await mouseDrag(page, await center(page, tile('sugar')), sugarSpot);
  check(await chip(page, 'Stack of 6').count() === 1, 'a stack holds at most 6 things');

  // plate & serve
  await mouseDrag(page, await chipAt(page, 'Cheese Pizza'), await center(page, appliance('plate')));
  await mouseDrag(page, await chipAt(page, 'Banana'), await center(page, appliance('plate')));
  check(await page.locator('.appliance[data-tool="plate"] .slot.full').count() === 2, 'pizza and banana on the plate');
  await page.click('.appliance[data-tool="plate"] .slot.full >> nth=1');
  await page.waitForTimeout(300);
  check(await page.locator('.appliance[data-tool="plate"] .slot.full').count() === 1 && await chip(page, 'Banana').count() === 1, 'tapping the banana on the plate takes it back');
  await page.click('.appliance[data-tool="plate"] .serve-btn');
  await page.waitForSelector('#review[open]', { timeout: 3000 });
  await page.waitForTimeout(1800);
  const dish = (await page.textContent('#review .review-dish')).trim().replace(/\s+/g, ' ');
  const score = await page.textContent('#review .review-score');
  check(/Cheese Pizza/.test(dish), `the critic reviews the dish ("${dish}")`);
  check(/^\d\.\d$/.test(score), `a star score between 0.0 and 5.0 (${score})`);
  check((await page.textContent('#review blockquote')).length > 20, 'a written review');
  await page.screenshot({ path: SHOTS + 'desktop-review.png' });
  await page.click('#review .big-btn');
  await page.waitForTimeout(400);
  check(/1 dish /.test(await page.textContent('#book-summary')), `top bar shows the dish (${await page.textContent('#book-summary')})`);
  check(/^Lv \d+$/.test(await page.textContent('#chef-bar .chef-lv')) && /📖 \d+\/\d+/.test(await page.textContent('#chef-bar')), `the chef badge shows a level and the classics found (${(await page.textContent('#chef-bar')).trim()})`);
  check(await page.evaluate(() => JSON.parse(localStorage.getItem('kitchenria.save.v3') || '{}').chef?.level >= 2 || JSON.parse(localStorage.getItem('kitchenria.save.v3') || '{}').chef?.xp > 0), 'cooking and serving earn chef points');
  await page.click('#btn-daily');
  check(await page.locator('.daily-pop .stamp.on').count() === 1, 'serving a dish puts today\'s stamp on the stamp card');
  check(await page.locator('.daily-pop .mystery .mystery-name').count() === 1, 'today\'s card shows a mystery dish to find');
  await page.keyboard.press('Escape');

  // the recipe book keeps finished dishes only
  await page.click('#btn-book');
  await page.waitForSelector('#book[open]');
  check(await page.locator('#book .dish-card').count() === 1, 'the Recipe Book has the served dish');
  await page.click('#book [data-tab="classics"]');
  check(await page.locator('#book .classic.found').count() >= 1, 'classics collection shows Cheese Pizza');
  await page.screenshot({ path: SHOTS + 'desktop-book.png' });
  await page.keyboard.press('Escape');

  // pantry sections and search
  await page.click('[data-section="fruit"]');
  check(await page.locator('.tile').count() === 11 && await page.locator('.shelf-section').count() === 1, 'the Fruit tab shows only fruit');
  await page.click('[data-section="all"]');
  await page.fill('#shelf-search', 'pep');
  await page.waitForTimeout(100);
  const names = await page.locator('.tile .tile-name').allTextContents();
  check(names.length === 2 && names.every((n) => /pep/i.test(n)), `search "pep" (${names.join(', ')})`);
  await page.fill('#shelf-search', '');

  // saving
  await mouseDrag(page, await chipAt(page, 'Omelette'), await center(page, appliance('plate')));
  const before = await page.locator('#table .chip').count();
  await page.waitForTimeout(600);
  await page.reload();
  await page.waitForSelector('body.ready');
  await page.waitForSelector('#title .t-start');
  check(await page.textContent('#title .t-start') === 'Continue cooking', 'a returning player sees "Continue cooking"');
  await startGame(page);
  check(await page.locator('#table .chip').count() === before, `after reload: the counter is the same (${before} things)`);
  check(await chip(page, 'Stack of 6').count() === 1, 'after reload: the stack is still a stack');
  check(await page.locator('.appliance[data-tool="plate"] .slot.full').count() === 1, 'after reload: the omelette is still on the plate');
  check(/1 dish /.test(await page.textContent('#book-summary')), 'after reload: the Recipe Book is kept');
  await page.screenshot({ path: SHOTS + 'desktop-after.png' });

  // ---------------- friends, hearts & decorating ----------------
  console.log('Friends & decorating:');
  const fctx2 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const vp = await fctx2.newPage();
  watch(vp, 'friends');
  await vp.goto(BASE + '?visitnow=warm');
  await vp.waitForSelector('body.ready'); await startGame(vp);
  await vp.waitForSelector('#visitor:not([hidden])', { timeout: 6000 });
  check(/Hazel the Hedgehog/.test(await vp.textContent('.visitor-bubble')) && /warm/.test(await vp.textContent('.visitor-bubble')), 'a friend knocks at the window and wishes for something warm');
  check(await vp.getAttribute('#hearts-count', 'data-hearts') === '0', 'a new player has 0 hearts');
  await vp.waitForSelector('.ai-offer', { timeout: 5000 }).then(() => vp.click('.ai-offer [data-a="no"]')).catch(() => {}); // the AI offer pops up a moment after starting
  await mouseDrag(vp, await center(vp, tile('egg')), [500, 560]);
  await mouseDrag(vp, await chipAt(vp, 'Egg'), await center(vp, '.visitor-btn'));
  check(/cook it/.test(await vp.textContent('.visitor-bubble')) && await chip(vp, 'Egg').count() === 1, 'a raw egg is politely refused (and stays on the counter)');
  await mouseDrag(vp, await chipAt(vp, 'Egg'), await center(vp, appliance('pan')));
  await vp.waitForTimeout(900);
  await mouseDrag(vp, await chipAt(vp, 'Fried Egg'), await center(vp, '.visitor-btn'));
  await vp.waitForTimeout(400);
  check(/Thank you/.test(await vp.textContent('.visitor-bubble')), 'a fried egg makes the friend happy');
  check(/\+4 ♥/.test(await vp.textContent('#toasts')) && +(await vp.getAttribute('#hearts-count', 'data-hearts')) >= 4, 'they leave 4 hearts');
  check(await chip(vp, 'Fried Egg').count() === 0, 'the dish was given away');
  await vp.waitForTimeout(4200);
  check(await vp.locator('#visitor').isHidden(), 'then they wave goodbye');
  await vp.click('#btn-book'); await vp.click('[data-tab="friends"]');
  check(/Hazel the Hedgehog/.test(await vp.textContent('.friend-grid')) && /Happy visits: 1/.test(await vp.textContent('.friend-grid')), 'the Recipe Book lists Hazel as a friend');
  check(await vp.locator('.friend.unknown').count() === 7, 'friends not met yet are shadows');
  await vp.click('[data-tab="dishes"]');
  check(/Madame Purrline loves: \?\?\?/.test(await vp.textContent('.book-fav')), 'the critic\'s favourite flavour this week is a secret until found');
  await vp.keyboard.press('Escape');
  check(/Today's recipe card/.test(await vp.getAttribute('#btn-daily', 'aria-label')), 'there is a daily recipe card');
  await vp.click('#btn-daily');
  check(await vp.locator('.daily-pop .daily-goal').count() === 1, 'tapping it shows today\'s goal');
  await vp.keyboard.press('Escape');
  // decorating
  // (give the player 30 hearts as the page loads; the game saves itself when a page closes)
  await vp.addInitScript(() => { if (sessionStorage.gotHearts) return; sessionStorage.gotHearts = 1; const s = JSON.parse(localStorage.getItem('kitchenria.save.v3')); s.hearts = 30; localStorage.setItem('kitchenria.save.v3', JSON.stringify(s)); });
  await vp.goto(BASE); await vp.waitForSelector('body.ready'); await startGame(vp);
  await vp.click('#btn-hearts');
  await vp.click('#decorate [data-tab="themes"]');
  await vp.click('#decorate [data-buy="seaside"]');
  check(await vp.getAttribute('#hearts-count', 'data-hearts') === '10', 'buying the Seaside Café theme costs 20 hearts');
  check(await vp.evaluate(() => document.body.classList.contains('th-seaside') && document.body.classList.contains('wp-tiles')), 'the kitchen turns into the Seaside Café');
  check(await vp.locator('#window-slot .waves').count() === 1, 'the window now looks out on the sea');
  await vp.click('#decorate [data-tab="hang"]');
  await vp.click('#decorate [data-buy="lantern"]');
  check(await vp.locator('#decor-hang svg').count() === 1 && await vp.getAttribute('#hearts-count', 'data-hearts') === '2', 'a paper lantern hangs on the wall');
  await vp.click('#decorate [data-tab="sill"]');
  await vp.click('#decorate [data-buy="teapot"]', { force: true }); // greyed out, but tap it anyway
  check(await vp.getAttribute('#hearts-count', 'data-hearts') === '2' && await vp.locator('#decor-sill svg').count() === 0, 'you can\'t buy what you can\'t afford');
  await vp.keyboard.press('Escape');
  await vp.screenshot({ path: SHOTS + 'decorated.png' });
  await vp.waitForTimeout(500);
  await vp.reload(); await vp.waitForSelector('body.ready'); await startGame(vp);
  check(await vp.evaluate(() => document.body.classList.contains('th-seaside')) && await vp.locator('#decor-hang svg').count() === 1, 'decorations are saved');

  // ---------------- kitchen life: seasons, Mochi, weather, cooking animations ----------------
  console.log('Kitchen life:');
  const lctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const lp = await lctx.newPage();
  watch(lp, 'life');
  await lp.goto(BASE + '?season=winter');
  await lp.waitForSelector('body.ready'); await startGame(lp);
  await lp.waitForSelector('.ai-offer', { timeout: 5000 }).then(() => lp.click('.ai-offer [data-a="no"]')).catch(() => {}); // the AI offer pops up a moment after starting
  check(/Winter/.test(await lp.textContent('.shelf-section.in-season')), 'the pantry has a Winter section in winter');
  check(await lp.locator(tile('clementine')).count() === 1 && await lp.locator(tile('pumpkin')).count() === 0, 'clementines are in season; pumpkins wait for autumn');
  check(await lp.locator('#window-slot .faller').count() > 0, 'snow falls past the window');
  // cooking animations
  await lp.click(tile('parsnip')); await lp.locator('#table .chip').last().click({ force: true });
  await lp.click(appliance('oven'));
  await lp.waitForTimeout(300);
  check(await lp.locator('.appliance[data-tool="oven"] .cook-fx.fx-bake').count() === 1, 'the oven glows while it bakes');
  await lp.waitForTimeout(1000);
  check(await chip(lp, 'Roasted Parsnips').count() === 1, 'parsnip in the oven → Roasted Parsnips (a winter classic)');
  check(await lp.locator('#table .chip.is-hot .chip-steam').count() === 1, 'hot food steams');
  await lp.click(tile('carrot')); await lp.locator('#table .chip').last().click({ force: true }); await lp.click(tool('knife'));
  check(await lp.locator('.tool-show.act-chop').count() === 1, 'the knife does a little chop over the food');
  // Mochi
  check(await lp.locator('#cat').count() === 1, 'Mochi the cat lives in the kitchen');
  const h0 = +(await lp.getAttribute('#hearts-count', 'data-hearts'));
  await lp.evaluate(() => document.getElementById('cat').click());
  check(await lp.getAttribute('#cat', 'data-pose') === 'happy' && +(await lp.getAttribute('#hearts-count', 'data-hearts')) === h0 + 1, 'petting Mochi makes her purr (+1 heart, once a day)');
  await lp.evaluate(() => document.getElementById('cat').click());
  check(+(await lp.getAttribute('#hearts-count', 'data-hearts')) === h0 + 1, 'petting again is lovely, but no extra heart today');
  await lp.click(tile('chocolate')); await lp.locator('#table .chip').last().click({ force: true });
  await lp.evaluate(() => document.getElementById('cat').click());
  check(await chip(lp, 'Chocolate').count() === 1 && +(await lp.getAttribute('#hearts-count', 'data-hearts')) === h0 + 1, 'Mochi refuses chocolate (not good for cats)');
  await lp.keyboard.press('Escape');
  await lp.click(tile('milk')); await lp.locator('#table .chip').last().click({ force: true });
  await lp.evaluate(() => document.getElementById('cat').click());
  check(await chip(lp, 'Milk').count() === 0 && +(await lp.getAttribute('#hearts-count', 'data-hearts')) === h0 + 3, 'a saucer of milk: Mochi is thrilled (+2 hearts)');
  // weather & light
  await lp.click('#btn-settings'); await lp.waitForSelector('#settings[open]');
  check(/winter/.test(await lp.textContent('.season-now')), 'Settings → Weather & light says which season it is');
  await lp.click('.switch-row:has([data-set="rain"])');
  check(await lp.evaluate(() => document.body.classList.contains('raining')) && await lp.locator('#window-slot .rainfall').count() === 1, 'rain can be switched on: rain falls past the window');
  check(await lp.locator('#lighting').isVisible(), 'lighting effects are on by default');
  await lp.click('.switch-row:has([data-set="lowPower"])');
  check(await lp.evaluate(() => document.body.classList.contains('low-power')) && !(await lp.locator('#lighting').isVisible()), 'Low Power mode turns the lighting effects off');
  await lp.click('.switch-row:has([data-set="south"])');
  check(/summer/.test(await lp.textContent('.season-now')) && await lp.locator(tile('watermelon')).count() === 1, 'south of the equator, winter becomes summer (watermelon in the pantry)');
  await lp.keyboard.press('Escape');
  await lp.screenshot({ path: SHOTS + 'kitchen-life.png' });
  await lp.waitForTimeout(500);
  await lp.goto(BASE); await lp.waitForSelector('body.ready'); await startGame(lp);
  check(await lp.evaluate(() => document.body.classList.contains('raining') && document.body.classList.contains('low-power')), 'weather and Low Power are remembered');

  // ---------------- the first lesson & settings (Stage 4) ----------------
  console.log('First lesson & settings:');
  const tctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  const tp = await tctx.newPage();
  watch(tp, 'lesson');
  await tp.goto(BASE + '?season=autumn');
  await tp.waitForSelector('body.ready'); await startGame(tp, { lesson: true });
  check(await tp.locator('.tut-bubble').count() === 1 && /Flour/.test(await tp.textContent('.tut-bubble')), 'a brand-new cook gets a first lesson (step 1: the flour)');
  check(await tp.locator('.ai-offer').count() === 0, 'the AI offer waits until the lesson is over');
  await mouseDrag(tp, await center(tp, tile('flour')), [420, 560]);
  await tp.waitForTimeout(600);
  check(/Water/.test(await tp.textContent('.tut-bubble')), 'the lesson moves on by itself when the flour is on the counter');
  await mouseDrag(tp, await center(tp, tile('water')), await chipAt(tp, 'Flour'));
  await tp.waitForTimeout(600);
  check(/Hands/.test(await tp.textContent('.tut-bubble')), 'step 3: the hands');
  await mouseDrag(tp, await center(tp, tool('hands')), await chipAt(tp, 'Stack of 2'));
  await tp.waitForTimeout(600);
  check(/Oven/.test(await tp.textContent('.tut-bubble')), 'step 4: the oven');
  await mouseDrag(tp, await chipAt(tp, 'Dough'), await center(tp, appliance('oven')));
  await tp.waitForTimeout(1700);
  check(/Plate/.test(await tp.textContent('.tut-bubble')), 'step 5: serve it');
  await tp.screenshot({ path: SHOTS + 'lesson.png' });
  await mouseDrag(tp, await chipAt(tp, 'Bread'), await center(tp, appliance('plate')));
  await tp.click('.appliance[data-tool="plate"] .serve-btn');
  await tp.waitForSelector('#review[open]');
  await tp.waitForTimeout(1500);
  const pc = tp.waitForEvent('download');
  await tp.click('#review .postcard-btn');
  const card = await pc;
  const png = require('fs').readFileSync(await card.path());
  require('fs').writeFileSync(SHOTS + 'postcard.png', png);
  check(/^kitchenria-postcard-.*\.png$/.test(card.suggestedFilename()) && png.length > 20000 && png.slice(1, 4).toString() === 'PNG', `the review card makes a postcard picture (${card.suggestedFilename()}, ${Math.round(png.length / 1024)} KB)`);
  await tp.click('#review .big-btn');
  await tp.waitForTimeout(700);
  check(/Recipe Book/.test(await tp.textContent('.tut-bubble')), 'after the review, the last step shows the Recipe Book');
  await tp.click('.tut-done');
  check(await tp.locator('.tut-bubble').count() === 0, '"Let\'s cook!" ends the lesson');
  await tp.waitForTimeout(3000);
  check(await tp.locator('.ai-offer').count() === 1, 'then the AI offer appears');
  await tp.click('.ai-offer [data-a="no"]');
  // settings
  await tp.click('#btn-settings'); await tp.waitForSelector('#settings[open]');
  await tp.click('#settings [data-size="huge"]');
  check(parseFloat(await tp.evaluate(() => getComputedStyle(document.documentElement).fontSize)) > 20, 'Settings → Text size: Extra large makes the text bigger');
  await tp.click('#settings .switch-row:has([data-comfort="reduceMotion"])');
  await tp.click('#settings .switch-row:has([data-comfort="symbols"])');
  check(await tp.evaluate(() => document.documentElement.classList.contains('reduce-motion') && document.body.classList.contains('symbols')), 'Less motion and Extra symbols can be switched on');
  check(await tp.locator('#settings .weather-box [data-set="rain"]').count() === 1, 'Weather & light now lives in Settings');
  const dl = tp.waitForEvent('download');
  await tp.click('#settings [data-act="export"]');
  const file = await dl;
  const backup = require('fs').readFileSync(await file.path(), 'utf8');
  check(/kitchenria-backup-\d{4}-\d\d-\d\d\.json/.test(file.suggestedFilename()) && JSON.parse(backup).save.tutorialDone === true, `a backup downloads (${file.suggestedFilename()})`);
  await tp.keyboard.press('Escape');
  await tp.mouse.click(700, 650);
  await tp.click('#btn-clear');
  await tp.click('#btn-settings'); await tp.waitForSelector('#settings[open]');
  await tp.click('#settings [data-act="reset"]');
  check(await tp.locator('#settings .confirm-box:not([hidden])').count() === 1, 'Start over asks first');
  await tp.click('#settings .confirm-box [data-c="yes"]');
  await tp.waitForSelector('body.ready'); await tp.waitForTimeout(300);
  check(await tp.evaluate(() => !JSON.parse(localStorage.getItem('kitchenria.save.v3') || '{"dishes":{}}').tutorialDone), 'after starting over, the kitchen is brand new');
  check(parseFloat(await tp.evaluate(() => getComputedStyle(document.documentElement).fontSize)) < 17, '…with normal text size again');
  await startGame(tp);
  await tp.click('#btn-settings'); await tp.waitForSelector('#settings[open]');
  await tp.setInputFiles('#settings [data-act="file"]', { name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(backup) });
  await tp.waitForSelector('#settings .confirm-box:not([hidden])');
  check(/1 dishes|1 dish/.test(await tp.textContent('#settings .confirm-box')), 'loading the backup says what is in it');
  await tp.click('#settings .confirm-box [data-c="yes"]');
  await tp.waitForSelector('body.ready'); await startGame(tp);
  check(/1 dish /.test(await tp.textContent('#book-summary')) && await tp.locator('.tut-bubble').count() === 0, 'the backup is back: 1 dish served, no lesson');
  await tp.click('#btn-settings'); await tp.waitForSelector('#settings[open]');
  await tp.setInputFiles('#settings [data-act="file"]', { name: 'oops.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
  await tp.waitForTimeout(300);
  check(/isn.t a Kitchenria backup/.test(await tp.textContent('.toasts')), 'a wrong file is refused kindly');
  await tp.keyboard.press('Escape');

  // ---------------- more food (Stage 3) ----------------
  console.log('More food:');
  const foodCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const mf = await foodCtx.newPage();
  watch(mf, 'food');
  await mf.goto(BASE + '?season=autumn');
  await mf.waitForSelector('body.ready'); await startGame(mf);
  await mf.waitForSelector('.ai-offer', { timeout: 5000 }).then(() => mf.click('.ai-offer [data-a="no"]')).catch(() => {}); // the AI offer pops up a moment after starting
  const useOn = async (name, sel, wait = 300) => { await chip(mf, name).first().click({ force: true }); await mf.click(sel); await mf.waitForTimeout(wait); };
  check(await mf.locator(tile('chives')).count() === 1 && await mf.locator(tile('sprinkles')).count() === 1, 'the pantry has a Garnishes section (chives, sprinkles…)');
  // whisk → piping bag → oven
  await mf.click(tile('egg')); await mf.waitForTimeout(200);
  await mouseDrag(mf, await center(mf, tile('sugar')), await chipAt(mf, 'Egg'));
  await useOn('Stack of 2', tool('whisk'));
  check(await chip(mf, 'Meringue Mix').count() === 1, 'egg + sugar + whisk → Meringue Mix');
  await useOn('Meringue Mix', tool('pipingBag'));
  check(await chip(mf, 'Meringue Swirls').count() === 1 && await mf.locator('.tool-show.act-pipe').count() === 1, 'the piping bag squeezes out Meringue Swirls');
  await useOn('Meringue Swirls', appliance('oven'), 1300);
  check(await chip(mf, 'Meringue Kisses').count() === 1, 'baked swirls → Meringue Kisses (a classic)');
  // waffle iron
  await mf.click(tile('flour')); await mf.waitForTimeout(200);
  await mouseDrag(mf, await center(mf, tile('egg')), await chipAt(mf, 'Flour'));
  await mouseDrag(mf, await center(mf, tile('milk')), await chipAt(mf, 'Stack of 2'));
  await useOn('Stack of 3', tool('whisk'));
  await useOn('Pancake Batter', appliance('waffleIron'), 1300);
  check(await chip(mf, 'Belgian Waffles').count() === 1, 'batter in the waffle iron → Belgian Waffles');
  // peeler
  await mf.click(tile('carrot')); await mf.waitForTimeout(200);
  await useOn('Carrot', tool('peeler'));
  check(await chip(mf, 'Peeled Carrot').count() === 1, 'the peeler peels a carrot');
  await useOn('Peeled Carrot', tool('peeler'));
  check(await chip(mf, 'Carrot Ribbons').count() === 1, 'peel it again → Carrot Ribbons');
  // garnish with the hands
  await mf.click(tile('pumpkin')); await mf.waitForTimeout(200);
  await mouseDrag(mf, await center(mf, tile('onion')), await chipAt(mf, 'Pumpkin'));
  await mouseDrag(mf, await center(mf, tile('water')), await chipAt(mf, 'Stack of 2'));
  await useOn('Stack of 3', appliance('pot'), 1300);
  check(await chip(mf, 'Pumpkin Soup').count() === 1, 'pumpkin, onion and water in the pot → Pumpkin Soup');
  await mouseDrag(mf, await center(mf, tile('chives')), await chipAt(mf, 'Pumpkin Soup'));
  await mouseDrag(mf, await center(mf, tool('hands')), await chipAt(mf, 'Stack of 2'));
  check(await mf.locator('.hand-menu [data-op="garnish"]').count() === 1, 'hands on soup + chives offer Garnish');
  await mf.click('.hand-menu [data-op="garnish"]');
  check(await chip(mf, 'Pumpkin Soup with Chives').count() === 1, 'garnish → Pumpkin Soup with Chives');
  await mf.screenshot({ path: SHOTS + 'more-food.png' });
  // tools say no to nonsense, and the food stays put
  await mf.click(tile('celery')); await mf.waitForTimeout(200);
  await useOn('Celery', tool('whisk'));
  check(await chip(mf, 'Celery').count() === 1 && /whisk/i.test(await mf.textContent('.toasts')), 'the whisk refuses celery (with a friendly reason), and the celery stays');
  await mf.click(tile('water')); await mf.waitForTimeout(200);
  await useOn('Water', appliance('grill'), 1300);
  check(await chip(mf, 'Water').count() === 1 && /liquid/i.test(await mf.textContent('.toasts')), 'water on the grill comes back out: "You can\'t grill a liquid"');
  // recipe sketches & hints
  await mf.click('#btn-book'); await mf.waitForSelector('#book[open]');
  await mf.click('#book [data-tab="classics"]');
  check(await mf.locator('#book .classic').count() >= 300, `the Recipe Book lists 300+ classics (${await mf.locator('#book .classic').count()})`);
  check(await mf.locator('#book .classic-art.sketch').count() > 250, 'undiscovered classics show a pencil sketch');
  await mf.click('#book .classic:not(.found) .hint-btn >> nth=0');
  check(/Finished with/.test(await mf.textContent('#book .classic-tip >> nth=0')), 'a hint says which tool finishes the dish');
  await mf.click('#book .classic:has(.classic-tip) .hint-btn');
  check(/Uses:/.test(await mf.locator('#book .classic-tip').allTextContents().then((x) => x.join(' '))), 'a second hint lists the ingredients');
  await mf.click('#book [data-cfilter="found"]');
  check(await mf.locator('#book .classic').count() === await mf.locator('#book .classic.found').count(), 'the Found filter shows only found classics');
  await mf.screenshot({ path: SHOTS + 'book-sketches.png' });
  await mf.keyboard.press('Escape');

  // ---------------- mobile (real touch events) ----------------
  console.log('Phone (touch):');
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const mp = await m.newPage();
  watch(mp, 'mobile');
  await mp.goto(BASE);
  await mp.waitForSelector('body.ready'); await startGame(mp);
  const cdp = await m.newCDPSession(mp);
  const touchDrag = async (from, to) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from[0], y: from[1] }] });
    for (let i = 1; i <= 14; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from[0] + ((to[0] - from[0]) * i) / 14, y: from[1] + ((to[1] - from[1]) * i) / 14 }] });
      await mp.waitForTimeout(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await mp.waitForTimeout(500);
  };
  check(await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'nothing sticks out sideways on a phone');
  await mp.waitForSelector('.ai-offer');
  await mp.tap('.ai-offer [data-a="no"]');
  await touchDrag(await center(mp, tile('potato')), [195, 420]);
  check(await chip(mp, 'Potato').count() === 1, 'touch: pull a potato up onto the counter');
  await touchDrag(await center(mp, tool('knife')), await chipAt(mp, 'Potato'));
  check(await chip(mp, 'Chopped Potato').count() === 1, 'touch: pull the knife down onto it → Chopped Potato');
  await touchDrag(await chipAt(mp, 'Chopped Potato'), await center(mp, appliance('pan')));
  await mp.waitForTimeout(1100);
  check(await chip(mp, 'Fries').count() === 1, 'touch: into the pan → Fries');
  await mp.screenshot({ path: SHOTS + 'phone.png' });
  const g = await center(mp, '#shelf-grid');
  const sl0 = await mp.evaluate(() => document.getElementById('shelf-grid').scrollLeft);
  await touchDrag([g[0] + 120, g[1]], [g[0] - 140, g[1] + 4]);
  check(await mp.evaluate(() => document.getElementById('shelf-grid').scrollLeft) > sl0, 'touch: sideways swipe scrolls the pantry');
  const r = await center(mp, '#rack');
  const rl0 = await mp.evaluate(() => document.getElementById('rack').scrollLeft);
  await touchDrag([r[0] + 120, r[1] + 10], [r[0] - 120, r[1] + 12]);
  check(await mp.evaluate(() => document.getElementById('rack').scrollLeft) > rl0, 'touch: sideways swipe scrolls the hand tools');
  check(await mp.locator('#table .chip').count() === 1, 'touch: swiping did not drop or use anything');

  // ---------------- other phone and tablet sizes ----------------
  console.log('Phones on their side, small phones and tablets:');
  for (const [label, width, height] of [['small phone', 320, 568], ['phone on its side', 844, 390], ['small phone on its side', 667, 375], ['tablet upright', 768, 1024], ['tablet on its side', 1024, 768]]) {
    const sc = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true });
    const sp = await sc.newPage();
    watch(sp, label);
    await sp.goto(BASE);
    await sp.waitForSelector('body.ready'); await startGame(sp);
    const fits = await sp.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth
      && [...document.querySelectorAll('.topbar > *, .top-actions > *')].filter((e) => e.offsetParent).every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + .5; }));
    check(fits, `${label} (${width}×${height}): nothing sticks out and every top button is on screen`);
    const tb = await sp.locator('#table').boundingBox();
    check(tb.height >= 100, `${label}: the counter has room to cook (${Math.round(tb.height)}px tall)`);
    const tilesOk = await sp.evaluate(() => [...document.querySelectorAll('.tile')].some((t) => { const r = t.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.height >= 50; }));
    check(tilesOk, `${label}: full-size pantry tiles are on screen`);
    await sc.close();
  }

  // ---------------- one-file version, opened straight from disk ----------------
  console.log('One-file index.html (double-clicked, no server):');
  let upToDate = true;
  try { execSync(`node ${__dirname}/build-standalone.mjs --check`); } catch { upToDate = false; }
  check(upToDate, 'index.html matches the game/ folder (rebuilt after the latest changes)');
  const fctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const fp = await fctx.newPage();
  watch(fp, 'file');
  await fp.goto('file://' + path.resolve(__dirname, '..', 'index.html'));
  await fp.waitForSelector('body.ready', { timeout: 5000 }); await startGame(fp);
  check(await fp.locator('.tile').count() === 86, 'opens from disk with all 86 ingredients');
  check(await fp.locator('#boot-error').isHidden(), 'no "didn\'t open" message');
  await mouseDrag(fp, await center(fp, tile('tomato')), [500, 560]);
  await mouseDrag(fp, await center(fp, tool('knife')), await chipAt(fp, 'Tomato'));
  check(await chip(fp, 'Chopped Tomato').count() === 1, 'tomato + knife → Chopped Tomato');
  check(await fp.evaluate(() => document.fonts.check('16px Fredoka')), 'the cosy font is loaded');
  await fp.waitForTimeout(500);
  await fp.reload();
  await fp.waitForSelector('body.ready'); await startGame(fp);
  check(await chip(fp, 'Chopped Tomato').count() === 1, 'the counter is saved between visits');

  // ---------------- the Kitchen Helper AI, with a stand-in model ----------------
  console.log('AI helper (stand-in model, so it can run here without a graphics chip):');
  const actx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const ap = await actx.newPage();
  watch(ap, 'ai');
  await ap.goto(BASE + '?aimock');
  await ap.waitForSelector('body.ready'); await startGame(ap);
  await ap.waitForSelector('.ai-offer');
  await ap.click('.ai-offer [data-a="more"]');
  await ap.waitForSelector('#ai-panel[open] .ai-device');
  await ap.waitForFunction(() => !/Checking/.test(document.querySelector('#ai-panel .ai-device').textContent));
  check(await ap.locator('#ai-panel input[value="qwen4b"]').isChecked(), 'the panel recommends Qwen3.5 4B');
  check(/3 GB/.test(await ap.textContent('#ai-panel')), 'the panel shows the download size');
  await ap.screenshot({ path: SHOTS + 'ai-panel.png' });
  await ap.click('#ai-panel [data-a="on"]');
  await ap.waitForSelector('#ai-panel .progress-track', { timeout: 3000 });
  check(true, 'a progress bar shows while it downloads');
  await ap.waitForSelector('#ai-panel .ai-ok', { timeout: 5000 });
  check(/AI on/.test(await ap.textContent('#ai-status')), 'the top bar says AI on');
  await ap.keyboard.press('Escape');
  await mouseDrag(ap, await center(ap, tile('tomato')), [500, 560]);
  await mouseDrag(ap, await center(ap, tool('knife')), await chipAt(ap, 'Tomato'));
  await ap.waitForTimeout(800);
  check(await chip(ap, 'Cozy Chopped Tomato').count() === 1, 'the AI renames new food (Chopped Tomato → "Cozy Chopped Tomato")');
  check(await ap.locator('#table .chip.ai-thinking').count() === 0, 'the "thinking" shimmer goes away');
  await mouseDrag(ap, await center(ap, tile('water')), await center(ap, appliance('pot')));
  await ap.waitForTimeout(1500);
  check(await chip(ap, 'Boiling Water').count() === 1, 'a nonsense AI answer is rejected and the kitchen\'s own name is kept');
  await mouseDrag(ap, await chipAt(ap, 'Cozy Chopped Tomato'), await center(ap, appliance('plate')));
  await ap.click('.appliance[data-tool="plate"] .serve-btn');
  await ap.waitForSelector('#review[open]');
  await ap.waitForFunction(() => /pretend review/.test(document.querySelector('#review blockquote').textContent), null, { timeout: 5000 });
  check(true, 'Madame Purrline\'s review is written by the AI');
  check(/Pretend Plate/.test(await ap.textContent('#review .review-dish')), 'the AI names the plate');
  await ap.screenshot({ path: SHOTS + 'ai-review.png' });
  await ap.click('#review .big-btn');
  await ap.click('#btn-book');
  check(/pretend review/.test(await ap.textContent('#book')) || (await ap.locator('#book .dish-card').first().click(), /pretend review/.test(await ap.textContent('#book'))), 'the Recipe Book keeps the AI review');
  await ap.keyboard.press('Escape');
  // answers are saved: with the AI off, the same recipe gets the same name instantly
  await ap.click('#btn-ai');
  await ap.click('#ai-panel [data-a="off"]');
  check(/AI off/.test(await ap.textContent('#ai-status')), 'the AI can be turned off');
  await ap.keyboard.press('Escape');
  await mouseDrag(ap, await center(ap, tile('tomato')), [700, 560]);
  await mouseDrag(ap, await center(ap, tool('knife')), await chipAt(ap, 'Tomato'));
  check(await chip(ap, 'Cozy Chopped Tomato').count() === 1, 'a saved AI name comes back even with the AI off');
  const nameChecks = await ap.evaluate(async () => {
    const { cleanName } = await import('./js/ai.js');
    return [cleanName('golden apple tart'), cleanName('As an AI I cannot'), cleanName('A Very Long Name That Has Far Too Many Words In It'), cleanName('🍕 Pizza "Party"'), cleanName('Pasta With Pesto')];
  });
  check(JSON.stringify(nameChecks) === JSON.stringify(['Golden Apple Tart', null, null, 'Pizza Party', 'Pasta with Pesto']), `AI names are checked and tidied (${JSON.stringify(nameChecks)})`);

  // ---------------- the real WebLLM library, in software WebGPU ----------------
  console.log('Real AI library (software WebGPU; the model itself can\'t be downloaded here):');
  const gb = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const [label, url] of [['website', BASE], ['one-file', 'file://' + path.resolve(__dirname, '..', 'index.html')]]) {
    const rctx = await gb.newContext({ viewport: { width: 1280, height: 800 } });
    const rp = await rctx.newPage();
    const requested = [];
    rctx.on('request', (r) => requested.push(r.url()));
    const pageErrors = [];
    rp.on('pageerror', (e) => pageErrors.push(e.message));
    await rp.goto(url);
    await rp.waitForSelector('body.ready'); await startGame(rp);
    await rp.click('#btn-ai');
    await rp.waitForFunction(() => !/Checking/.test(document.querySelector('#ai-panel .ai-device').textContent));
    check(/can run the AI/.test(await rp.textContent('#ai-panel .ai-device')), `${label}: WebGPU is detected`);
    await rp.click('#ai-panel [data-a="on"]');
    await rp.waitForSelector('#ai-panel .ai-err, #ai-panel .ai-ok', { timeout: 60000 });
    const msg = await rp.textContent('#ai-panel .ai-err, #ai-panel .ai-ok');
    const libLoaded = requested.some((u) => /huggingface\.co\/mlc-ai\/Qwen3\.5-4B|binary-mlc-llm-libs/.test(u));
    if (!libLoaded) console.log('    (requests seen:', requested.filter((u) => !/^data:|^blob:/.test(u)).slice(-6).join(' '), ')');
    check(libLoaded, `${label}: the library loads and the background worker starts fetching the model`);
    check(/download didn|couldn/.test(msg), `${label}: with no internet for the model, a friendly message appears ("${msg.trim().slice(0, 60)}…")`);
    check(pageErrors.length === 0, `${label}: the game keeps working (no page errors)`);
    if (label === 'website') await rp.screenshot({ path: SHOTS + 'ai-error.png' });
  }
  await gb.close();

  // ---------------- art gallery ----------------
  const gp = await ctx.newPage();
  watch(gp, 'gallery');
  await gp.goto(BASE.replace('/game/', '/dev/gallery.html'));
  await gp.waitForSelector('figure');
  await gp.screenshot({ path: SHOTS + 'gallery.png', fullPage: true });

  check(errors.length === 0, `no errors or warnings in the console${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed!');
  process.exit(failures ? 1 : 0);
})();
