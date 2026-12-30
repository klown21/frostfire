import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  AD_SECONDS,
  DEMO_LABEL,
  REWARDS,
  SCREENS,
  STORE_ITEMS,
  adSlotAllowed,
  buildRunSummary,
  buyItem,
  canCloseAd,
  closeMockAd,
  cosmetics,
  createMockAd,
  createMonetizeState,
  equipItem,
  normalizeMonetize,
  owns,
  purchaseSummary,
  rewardedAdAllowed,
  screenForCamp,
  screenForSession,
  screenForTrip,
  tickMockAd,
} from '../public/src/monetize.js';
import { CFG, createCamp } from '../public/src/rules.js';
import { PHASE, createSession, returnToTitle, reviveRun, startRun, update } from '../public/src/session.js';
import { createTrip } from '../public/src/expedition.js';
import { RESCUE, createRescue, updateRescue } from '../public/src/rescue.js';
import { DT, botTick, fixed, runBot } from './helpers.js';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');

// ---------------------------------------------------------------- hard ad placement rules

const SCREEN_VIEWS = [
  { screen: 'hub', runActive: false, emergencyActive: false, tripActive: false },
  { screen: 'emergency', runActive: true, emergencyActive: true, tripActive: false },
  { screen: 'emergency', runActive: true, emergencyActive: true, tripActive: false, detail: 'intro' },
  { screen: 'run-summary', runActive: false, emergencyActive: false, tripActive: false },
  { screen: 'trip', runActive: false, emergencyActive: false, tripActive: true },
  { screen: 'trip-result', runActive: false, emergencyActive: false, tripActive: false },
  { screen: 'rescue', runActive: false, emergencyActive: false, tripActive: false, rescueActive: true },
  { screen: 'rescue-result', runActive: false, emergencyActive: false, tripActive: false },
  { screen: 'camp', runActive: false, emergencyActive: false, tripActive: false, rescueActive: false, campActive: true },
  { screen: 'camp-result', runActive: false, emergencyActive: false, tripActive: false, campActive: false },
  { screen: 'store', runActive: false, emergencyActive: false, tripActive: false },
];

test('HARD RULE: the ad slot shows only between completed runs, never during play or an emergency', () => {
  for (const view of SCREEN_VIEWS) {
    const allowed = adSlotAllowed(view);
    const expect = view.screen === 'run-summary' || view.screen === 'trip-result' || view.screen === 'rescue-result' || view.screen === 'camp-result';
    assert.equal(allowed, expect, `ad slot on ${view.screen} is ${expect}`);
  }
  assert.equal(adSlotAllowed({}), false, 'no screen, no ad');
  // any active state blocks the slot even if a caller passes a summary screen by mistake
  for (const active of [{ runActive: true }, { emergencyActive: true }, { tripActive: true }, { rescueActive: true }, { campActive: true }]) {
    assert.equal(adSlotAllowed({ screen: 'run-summary', ...active }), false);
    assert.equal(adSlotAllowed({ screen: 'trip-result', ...active }), false);
    assert.equal(adSlotAllowed({ screen: 'rescue-result', ...active }), false);
    assert.equal(adSlotAllowed({ screen: 'camp-result', ...active }), false);
  }
});

test('HARD RULE: a rescue run in progress blocks every ad; ads appear only on the rescue result', () => {
  const state = createMonetizeState();
  const run = createRescue();
  const view = () => {
    const done = run.phase === 'won' || run.phase === 'lost';
    return { screen: done ? 'rescue-result' : 'rescue', runActive: false, emergencyActive: false, tripActive: false, rescueActive: !done };
  };
  // before the first input (ready) and while running: no ad of any kind
  assert.equal(run.phase, 'ready');
  assert.equal(view().screen, 'rescue');
  assert.equal(adSlotAllowed(view(), state), false);
  assert.equal(rewardedAdAllowed(view(), state), false);
  for (let i = 0; i < 120; i++) updateRescue(run, 1 / 60, { active: true, target: { x: RESCUE.campX, y: 100 } });
  assert.equal(run.phase, 'running');
  assert.equal(adSlotAllowed(view(), state), false, 'no ad slot while the plow drives');
  assert.equal(rewardedAdAllowed(view(), state), false, 'no rewarded ad while the plow drives');
  // run the timer out: only now may the slot and the rewarded retry show
  for (let i = 0; i < 60 * 160 && run.phase === 'running'; i++) updateRescue(run, 1 / 60, { active: false });
  assert.equal(run.phase, 'lost');
  assert.equal(view().screen, 'rescue-result');
  assert.equal(adSlotAllowed(view(), state), true);
  assert.equal(rewardedAdAllowed(view(), state), true);
  // after the demo ad removal item is owned, neither shows
  buyItem(state, 'remove_ads');
  assert.equal(adSlotAllowed(view(), state), false);
  assert.equal(rewardedAdAllowed(view(), state), false);
});

test('HARD RULE: every core session phase maps to a screen where no ad can show during the emergency', () => {
  // walk a real session through its phases and check the ad rules at each step
  const s = createSession({ rng: fixed(0.2) });
  const seen = new Set();
  const check = (label) => {
    const screen = screenForSession(s.phase);
    seen.add(s.phase);
    const view = {
      screen,
      runActive: s.phase !== PHASE.TITLE && s.phase !== PHASE.OVER,
      emergencyActive: s.phase === PHASE.INTRO || s.phase === PHASE.PLAY || s.phase === PHASE.DAWN,
      tripActive: false,
    };
    if (s.phase === PHASE.INTRO || s.phase === PHASE.PLAY || s.phase === PHASE.DAWN) {
      assert.equal(screen, 'emergency', `${label}: ${s.phase} is the emergency screen`);
      assert.equal(adSlotAllowed(view), false, `${label}: no ad slot during ${s.phase}`);
      assert.equal(rewardedAdAllowed(view, createMonetizeState()), false, `${label}: no rewarded ad during ${s.phase}`);
    }
    if (s.phase === PHASE.OVER) {
      assert.equal(screen, 'run-summary');
      assert.equal(adSlotAllowed(view), true, `${label}: the slot may show after the run`);
    }
    if (s.phase === PHASE.TITLE) {
      assert.equal(screen, 'hub');
      assert.equal(adSlotAllowed(view), false, 'the slot is not on the hub');
    }
  };
  check('start');
  startRun(s);
  let guard = 0;
  while (s.phase !== PHASE.OVER && guard++ < 40000) {
    check('tick');
    botTick(s, { fishSkill: 0.6 });
    if (s.phase === PHASE.DAWN) check('dawn');
  }
  assert.equal(s.phase, PHASE.OVER);
  check('over');
  for (const phase of [PHASE.TITLE, PHASE.INTRO, PHASE.PLAY, PHASE.DAWN, PHASE.OVER]) {
    assert.ok(seen.has(phase), `the walk visited ${phase}`);
  }
});

test('HARD RULE: a 3D camp in progress blocks every ad; the slot and the double-haul reward show only on the camp result', () => {
  const state = createMonetizeState();
  const running = { screen: screenForCamp({ phase: 'running' }), runActive: false, emergencyActive: false, tripActive: false, rescueActive: false, campActive: true };
  assert.equal(running.screen, 'camp');
  assert.equal(adSlotAllowed(running, state), false);
  assert.equal(rewardedAdAllowed(running, state), false);
  const done = { screen: screenForCamp({ phase: 'over' }), runActive: false, emergencyActive: false, tripActive: false, rescueActive: false, campActive: false };
  assert.equal(done.screen, 'camp-result');
  assert.equal(adSlotAllowed(done, state), true);
  assert.equal(rewardedAdAllowed(done, state), true);
  assert.equal(REWARDS.double.id, 'double');
  assert.match(REWARDS.double.text, /double/i);
  buyItem(state, 'remove_ads');
  assert.equal(adSlotAllowed(done, state), false);
  assert.equal(rewardedAdAllowed(done, state), false);
  const summary = buildRunSummary({ kind: 'camp', score: 120, logs: 9, fish: 4, reward: { wood: 3, food: 2 }, state: createMonetizeState() });
  assert.equal(summary.scoreText, '120 camp points');
  assert.equal(summary.detail, '9 logs stacked · 4 fish caught');
});

test('HARD RULE: a trip in progress blocks every ad; the slot appears only on the trip result', () => {
  const trip = createTrip({ rng: fixed(0.4) });
  const driving = { screen: screenForTrip(trip), runActive: false, emergencyActive: false, tripActive: trip.phase !== 'done' };
  assert.equal(driving.screen, 'trip');
  assert.equal(adSlotAllowed(driving), false);
  assert.equal(rewardedAdAllowed(driving, createMonetizeState()), false);
  trip.phase = 'site';
  assert.equal(screenForTrip(trip), 'trip', 'the site stop is still the trip screen');
  trip.phase = 'done';
  const result = { screen: screenForTrip(trip), runActive: false, emergencyActive: false, tripActive: false };
  assert.equal(result.screen, 'trip-result');
  assert.equal(adSlotAllowed(result), true);
  assert.equal(rewardedAdAllowed(result, createMonetizeState()), true);
});

test('rewarded ads are offered only on idle screens, and never after the ad removal item is owned', () => {
  const state = createMonetizeState();
  assert.equal(rewardedAdAllowed({ screen: 'hub' }, state), true);
  assert.equal(rewardedAdAllowed({ screen: 'run-summary' }, state), true);
  assert.equal(rewardedAdAllowed({ screen: 'trip-result' }, state), true);
  assert.equal(rewardedAdAllowed({ screen: 'store' }, state), false);
  assert.equal(rewardedAdAllowed({ screen: 'hub', emergencyActive: true }, state), false);
  assert.equal(rewardedAdAllowed({ screen: 'hub', tripActive: true }, state), false);
  assert.equal(rewardedAdAllowed({ screen: 'hub', rescueActive: true }, state), false, 'no rewarded ad while the rescue plow drives');
  assert.equal(rewardedAdAllowed({ screen: 'hub', campActive: true }, state), false, 'no rewarded ad while the camp runs');
  assert.equal(rewardedAdAllowed({ screen: 'rescue-result' }, state), true);
  assert.equal(rewardedAdAllowed({ screen: 'camp-result' }, state), true);
  buyItem(state, 'remove_ads');
  assert.equal(state.removeAds, true);
  for (const screen of ['hub', 'run-summary', 'trip-result', 'rescue-result', 'camp-result']) {
    assert.equal(rewardedAdAllowed({ screen }, state), false, `${screen} has no rewarded button after ad removal`);
  }
  assert.equal(adSlotAllowed({ screen: 'run-summary' }, state), false, 'the ad slot stays off after ad removal');
});

test('all shell screens are known names', () => {
  for (const name of ['hub', 'emergency', 'run-summary', 'trip', 'trip-result', 'rescue', 'rescue-result', 'camp', 'camp-result', 'store']) assert.ok(SCREENS.includes(name));
  assert.equal(screenForSession(PHASE.TITLE), 'hub');
  assert.equal(screenForSession(PHASE.OVER), 'run-summary');
  for (const p of [PHASE.INTRO, PHASE.PLAY, PHASE.DAWN]) assert.equal(screenForSession(p), 'emergency');
});

// ---------------------------------------------------------------- mock ad panel

test('the mock ad shows a countdown, then the close button works and the reward can be granted', () => {
  const ad = createMockAd();
  assert.equal(ad.total, AD_SECONDS);
  assert.equal(ad.state, 'countdown');
  assert.equal(canCloseAd(ad), false);
  assert.equal(closeMockAd(ad), false, 'cannot close before the countdown ends');

  tickMockAd(ad, 2);
  assert.ok(Math.abs(ad.remaining - (AD_SECONDS - 2)) < 1e-9);
  assert.equal(canCloseAd(ad), false);

  tickMockAd(ad, AD_SECONDS);
  assert.equal(ad.remaining, 0);
  assert.equal(ad.state, 'ready');
  assert.equal(canCloseAd(ad), true);
  assert.equal(closeMockAd(ad), true);
  assert.equal(ad.state, 'closed');
  assert.equal(ad.closed, true);
  assert.equal(closeMockAd(ad), false, 'closing twice is ignored');
});

test('the rewarded ad offers two bonus rewards with demo-only text', () => {
  assert.deepEqual(REWARDS.bonus.grant, { wood: 3, food: 2, medicine: 1 });
  assert.equal(REWARDS.retry.id, 'retry');
  assert.match(REWARDS.retry.title, /extra rescue attempt/i);
  assert.match(DEMO_LABEL, /DEMO/);
});

// ---------------------------------------------------------------- store and mock purchase state

test('the store has camp skins, alternate vehicles and a one-time ad removal, all marked demo', () => {
  const kinds = new Set(STORE_ITEMS.map((i) => i.kind));
  assert.deepEqual([...kinds].sort(), ['noads', 'skin', 'vehicle'], 'only cosmetics and the ad switch');
  assert.ok(STORE_ITEMS.filter((i) => i.kind === 'skin').length >= 2);
  assert.ok(STORE_ITEMS.filter((i) => i.kind === 'vehicle').length >= 2);
  assert.equal(STORE_ITEMS.filter((i) => i.kind === 'noads').length, 1);
  for (const item of STORE_ITEMS) {
    assert.ok(item.id && item.name && item.icon);
    assert.equal(typeof item.price, 'number', 'mock price is a plain number');
    assert.ok(item.price >= 0);
  }
  assert.match(DEMO_LABEL, /no real money/i);
});

test('a mock purchase changes local state only: it is owned, equippable and saved as plain text', () => {
  const state = createMonetizeState();
  assert.equal(owns(state, 'skin_ember'), true, 'the default skin is owned');
  assert.equal(owns(state, 'skin_aurora'), false);
  assert.deepEqual(buyItem(state, 'skin_aurora'), { ok: true, item: STORE_ITEMS.find((i) => i.id === 'skin_aurora') });
  assert.equal(owns(state, 'skin_aurora'), true);
  assert.deepEqual(buyItem(state, 'skin_aurora'), { ok: false, reason: 'owned' });
  assert.deepEqual(buyItem(state, 'not_real'), { ok: false, reason: 'unknown' });
  assert.equal(equipItem(state, 'skin_aurora').ok, true);
  assert.equal(state.skin, 'skin_aurora');
  assert.deepEqual(equipItem(state, 'vehicle_husky').ok, false, 'cannot equip what is not owned');

  buyItem(state, 'remove_ads');
  assert.equal(state.removeAds, true);
  assert.deepEqual(equipItem(state, 'remove_ads').ok, false, 'the ad removal item is not a cosmetic to equip');
  assert.equal(buyItem(createMonetizeState(), 'remove_ads').ok, true);
  assert.equal(buyItem(createMonetizeState(), 'remove_ads').ok, true, 'each state is independent');

  // saved data round-trips through JSON, and broken data is repaired
  const back = normalizeMonetize(JSON.parse(JSON.stringify(state)));
  assert.equal(back.skin, 'skin_aurora');
  assert.equal(back.removeAds, true);
  assert.ok(back.owned.includes('skin_aurora'));
  const broken = normalizeMonetize({ owned: ['skin_polar', 'hack', 7], skin: 'vehicle_husky', vehicle: 'skin_polar', removeAds: 'yes' });
  assert.equal(broken.skin, 'skin_ember', 'a vehicle is not a valid skin, so the default stays');
  assert.equal(broken.vehicle, 'vehicle_snowcat');
  assert.equal(broken.removeAds, false);
  assert.ok(broken.owned.includes('skin_polar'));
  assert.equal(normalizeMonetize('junk').removeAds, false);
});

test('HARD RULE: mock purchase state does not unlock any survival advantage', () => {
  const allOwned = createMonetizeState();
  for (const item of STORE_ITEMS) {
    if (!owns(allOwned, item.id)) buyItem(allOwned, item.id);
  }
  const none = createMonetizeState();
  assert.equal(allOwned.removeAds, true);

  // the cosmetics the shell is allowed to read contain no game numbers
  for (const state of [none, allOwned]) {
    assert.deepEqual(Object.keys(cosmetics(state)).sort(), ['adsRemoved', 'skin', 'vehicle']);
  }

  // same seed, same taps: the run plays out exactly the same with all items owned or none
  const play = (state) => {
    cosmetics(state); // the shell may read this; it must not change anything
    const s = createSession({ rng: fixed(0.3) });
    const camp = createCamp();
    assert.deepEqual(s.camp, camp, 'a new run always starts from the same camp');
    startRun(s);
    let guard = 0;
    while (s.phase !== PHASE.OVER && guard++ < 40000) botTick(s, { fishSkill: 0.55 });
    return { over: s.camp.over, score: s.camp.score, night: s.camp.night, fire: Math.round(s.camp.fire), warmth: Math.round(s.camp.warmth) };
  };
  assert.deepEqual(play(allOwned), play(none), 'purchases change nothing in the survival run');

  // and the survival numbers themselves are the same constants the rules module has always had
  assert.equal(CFG.fireStart, 70);
  assert.equal(CFG.fireMax, 100);
  assert.equal(CFG.warmthStart, 100);
  assert.equal(CFG.warmthMax, 100);
  assert.equal(CFG.crewStart, 3);
  assert.equal(CFG.roundSeconds, 15);
  assert.equal(CFG.roundsPerNight, 3);
  assert.equal(CFG.firePerLog, 5);
  assert.equal(CFG.warmthPerFish, 7);
  assert.equal(CFG.fireDecayBase, 1.0);
  assert.equal(CFG.fireDecayStep, 0.42);
  assert.equal(CFG.warmthDecayBase, 0.9);
  assert.equal(CFG.warmthDecayStep, 0.25);
  assert.equal(CFG.warmthRegen, 1.2);
  assert.equal(CFG.coldFire, 30);
  assert.equal(CFG.warmFire, 60);
  assert.equal(CFG.coldPenalty, 1.8);

  // the pure logic never imports the monetization module
  for (const file of ['rules.js', 'minigames.js', 'session.js', 'camp.js', 'expedition.js', 'rescue.js', 'isocamp.js']) {
    const src = read(`public/src/${file}`);
    assert.equal(/monetize/.test(src), false, `${file} does not depend on the store or ads`);
  }
});

test('core survival stays fully playable with all purchases off', () => {
  const state = createMonetizeState();
  assert.deepEqual(state.owned, ['skin_ember', 'vehicle_snowcat'], 'nothing is bought');
  assert.equal(state.removeAds, false);
  const s = createSession({ rng: fixed(0.25) });
  startRun(s);
  runBot(s, (x) => x.phase === PHASE.DAWN, 90, { fishSkill: 1 });
  assert.equal(s.phase, PHASE.DAWN, 'a full night is survived without any purchase');
  assert.equal(s.camp.score, 1);
});

// ---------------------------------------------------------------- rewarded extra rescue attempt

test('the rewarded "extra rescue attempt" continues the same night after a loss', () => {
  const s = createSession({ rng: fixed(0.2) });
  startRun(s);
  let guard = 0;
  while (s.phase !== PHASE.OVER && guard++ < 40000) update(s, 0.05); // idle player: the camp freezes
  assert.equal(s.phase, PHASE.OVER);
  const lost = { night: s.camp.night, score: s.camp.score };
  assert.equal(reviveRun(s), true);
  assert.equal(s.phase, PHASE.INTRO, 'a new task starts at once');
  assert.equal(s.camp.over, null);
  assert.equal(s.camp.fire, CFG.fireStart);
  assert.equal(s.camp.warmth, CFG.warmthStart);
  assert.equal(s.camp.crew, CFG.crewStart);
  assert.equal(s.camp.night, lost.night, 'the same night');
  assert.equal(s.camp.score, lost.score, 'the score is kept');
  assert.equal(reviveRun(s), false, 'only one revive can happen while the run is over');
  guard = 0;
  while (s.phase !== PHASE.OVER && guard++ < 40000) botTick(s, { fishSkill: 1 });
  assert.ok(s.camp.score >= lost.score, 'the run can go on after the extra attempt');
});

// ---------------------------------------------------------------- run summary

test('the run summary shows the score, the reward and the mock purchase state', () => {
  const none = createMonetizeState();
  const s1 = buildRunSummary({ kind: 'emergency', score: 3, nights: 3, reward: { wood: 3, food: 2, medicine: 1 }, state: none });
  assert.equal(s1.scoreText, '3 nights survived');
  assert.equal(s1.rewardText, '+3 wood  +2 food  +1 medicine');
  assert.equal(s1.purchaseText, 'Demo purchases: none');
  assert.equal(s1.adsRemoved, false);

  const bought = createMonetizeState();
  buyItem(bought, 'skin_aurora');
  buyItem(bought, 'remove_ads');
  const s2 = buildRunSummary({ kind: 'trip', score: 210, rescued: 2, reward: { wood: 1, food: 2, medicine: 1 }, state: bought });
  assert.equal(s2.scoreText, '210 trip points');
  assert.equal(s2.detail, '2 rescued');
  assert.equal(s2.purchaseText, 'Demo purchases: Aurora camp, Remove ads (and bonus ad buttons)');
  assert.equal(s2.adsRemoved, true);
  assert.equal(purchaseSummary(none), 'Demo purchases: none');
  assert.match(s2.purchaseText, /^Demo purchases: /);
});

test('"Back to camp" leaves the run and returns to the camp hub', () => {
  const s = createSession({ rng: fixed(0.2) });
  startRun(s);
  for (let i = 0; i < 60 * 80 && s.phase !== PHASE.OVER; i++) update(s, DT);
  assert.equal(s.phase, PHASE.OVER);
  returnToTitle(s);
  assert.equal(s.phase, PHASE.TITLE);
  assert.equal(s.camp.score, 0);
  assert.equal(s.camp.night, 1);
  assert.equal(s.round, null);
  startRun(s);
  assert.equal(s.phase, PHASE.INTRO, 'a new run starts cleanly after returning to the hub');
});

// ---------------------------------------------------------------- no network, no real services

test('the mock layer makes no network calls and names no real ad or payment service', () => {
  for (const file of ['monetize.js', 'camp.js', 'expedition.js', 'rescue.js', 'isocamp.js']) {
    const src = read(`public/src/${file}`);
    const bad = src.match(/\b(fetch|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|indexedDB)\b/);
    assert.equal(bad, null, `${file} must not use ${bad && bad[0]}`);
  }
  const main = read('public/src/main.js');
  assert.equal(/\b(fetch|XMLHttpRequest|WebSocket|sendBeacon)\b/.test(main), false, 'main.js makes no network calls');
  for (const file of ['index.html', 'styles.css']) {
    const src = read(`public/${file}`);
    assert.equal(/(admob|googlesyndication|doubleclick|adsbygoogle|stripe|paypal|storekit|revenuecat)/i.test(src), false, `${file} names no real ad or payment service`);
    assert.equal(/(src|href)="https?:\/\//i.test(src), false, `${file} loads nothing from another site`);
  }
});
