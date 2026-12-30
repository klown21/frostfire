// main.js - DOM, input, game loop and effects for Frostfire.
// The rules live in rules.js / minigames.js / session.js / camp.js / expedition.js / monetize.js;
// this file only drives them and draws the screens.

import { CFG, clamp } from './rules.js';
import { FIELD } from './minigames.js';
import { PHASE, createSession, returnToTitle, reviveRun, skipRound, startRun, tap, update } from './session.js';
import { createStore } from './storage.js';
import { createSound } from './audio.js';
import { render } from './render.js';
import { APP_VERSION } from './version.js';
import { initPwa, versionLabel } from './pwa.js';
import * as Camp from './camp.js';
import * as Trip from './expedition.js';
import * as Money from './monetize.js';
import { renderTrip } from './trip-render.js';

const $ = (id) => document.getElementById(id);

const ui = {
  app: $('app'),
  night: $('hud-night'),
  best: $('hud-best'),
  crew: $('hud-crew'),
  soundBtn: $('sound-btn'),
  fireMeter: $('fire-meter'),
  fireFill: $('fire-fill'),
  fireVal: $('fire-val'),
  warmthMeter: $('warmth-meter'),
  warmthFill: $('warmth-fill'),
  warmthVal: $('warmth-val'),
  timerFill: $('timer-fill'),
  stage: $('stage'),
  canvas: $('game'),
  banner: $('banner'),
  bannerTitle: $('banner-title'),
  bannerHint: $('banner-hint'),
  overlay: $('overlay'),
  panelTitle: $('panel-title'),
  panelDawn: $('panel-dawn'),
  panelOver: $('panel-over'),
  startBtn: $('start-btn'),
  tripBtn: $('trip-btn'),
  storeBtn: $('store-btn'),
  bonusAdBtn: $('bonus-ad-btn'),
  resRow: $('res-row'),
  upgrades: $('upgrades'),
  titleBest: $('title-best'),
  titleBestLabel: $('title-best-label'),
  dawnTitle: $('dawn-title'),
  dawnSub: $('dawn-sub'),
  overIcon: $('over-icon'),
  overTitle: $('over-title'),
  overScore: $('over-score'),
  overScoreLabel: $('over-score-label'),
  overReward: $('over-reward'),
  overPurchases: $('over-purchases'),
  retryAdBtn: $('retry-ad-btn'),
  adSlotOver: $('ad-slot-over'),
  overBest: $('over-best'),
  againBtn: $('again-btn'),
  overHint: $('over-hint'),
  toHubBtn: $('to-hub-btn'),
  swapBtn: $('swap-btn'),
  swapCount: $('swap-count'),
  taskLabel: $('task-label'),
  version: $('version-label'),

  // snow road trip
  tripScreen: $('trip-screen'),
  tripStage: document.querySelector('.trip-stage'),
  road: $('road'),
  tripExit: $('trip-exit'),
  tripDist: $('trip-dist'),
  tripTimer: $('trip-timer'),
  tripSpeed: $('trip-speed'),
  tripFreezeMeter: $('trip-freeze-meter'),
  tripFreezeFill: $('trip-freeze-fill'),
  tripFreezeVal: $('trip-freeze-val'),
  tripCargoMeter: $('trip-cargo-meter'),
  tripCargoFill: $('trip-cargo-fill'),
  tripCargoVal: $('trip-cargo-val'),
  tripHint: $('trip-hint'),
  tripBrake: $('trip-brake'),
  tripBoost: $('trip-boost'),
  tripResult: $('trip-result'),
  tripResultIcon: $('trip-result-icon'),
  tripResultTitle: $('trip-result-title'),
  tripResultScore: $('trip-result-score'),
  tripResultDetail: $('trip-result-detail'),
  tripResultReward: $('trip-result-reward'),
  tripResultPurchases: $('trip-result-purchases'),
  tripAdBtn: $('trip-ad-btn'),
  tripAgainBtn: $('trip-again-btn'),
  adSlotTrip: $('ad-slot-trip'),
  tripHubBtn: $('trip-hub-btn'),

  // store (mock)
  storeScreen: $('store-screen'),
  storeList: $('store-list'),
  storeState: $('store-state'),
  storeClose: $('store-close'),

  // mock ad panel
  adPanel: $('ad-panel'),
  adReward: $('ad-reward'),
  adClose: $('ad-close'),
};

const TASK_INFO = {
  chop: { icon: '🪓', name: 'Chop wood', hint: 'Tap the falling logs to feed the fire' },
  fish: { icon: '🎣', name: 'Ice fish', hint: 'Tap when the fish swims through the glowing gate' },
  rescue: { icon: '🛟', name: 'Rescue', hint: 'Tap buried friends twice before they freeze' },
};

const ctx = ui.canvas.getContext('2d');
const roadCtx = ui.road.getContext('2d');

function safeStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const store = createStore(safeStorage());
const sound = createSound();
sound.setEnabled(store.sound());

// Home Screen hint, service worker and the version label ("v1.2.0 · App" or "v1.2.0 · Browser").
const pwa = initPwa({ store });
ui.version.textContent = versionLabel(APP_VERSION, pwa.mode);

// Camp progress (hauled resources and upgrades) and the mock store state. Both are local only.
let progress = Camp.normalizeProgress(store.campProgress());
let money = Money.normalizeMonetize(store.monetizeState());
const saveProgress = () => store.setCampProgress(progress);
const saveMoney = () => store.setMonetizeState(money);

let best = store.best();
let newBest = false;
let runGranted = { wood: 0, food: 0, medicine: 0 };

const session = createSession();

// Screens outside the camp emergency: the trip (null when not driving), the store, the mock ad.
const viewState = { trip: null, storeOpen: false };
let ad = null; // the open mock ad, or null

// Visual-only state (particles, popups, snow). Game state is never stored here.
const view = {
  s: session,
  time: 0,
  snow: makeSnow(46),
  fx: { particles: [], popups: [], rings: [], shake: 0, flash: 0, flashColor: '255,90,60' },
};

const cache = {};

// ---------------------------------------------------------------- canvas fit

function fitCanvas() {
  const stage = ui.stage;
  const cs = getComputedStyle(stage);
  const availW = stage.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
  const availH = stage.clientHeight - parseFloat(cs.paddingTop || 0) - parseFloat(cs.paddingBottom || 0);
  if (availW <= 0 || availH <= 0) return;

  const ratio = FIELD.h / FIELD.w;
  const cssW = Math.max(140, Math.floor(Math.min(availW, availH / ratio)));
  const cssH = Math.floor(cssW * ratio);
  const dpr = Math.min(window.devicePixelRatio || 1, 3);

  ui.canvas.style.width = `${cssW}px`;
  ui.canvas.style.height = `${cssH}px`;
  ui.canvas.width = Math.round(cssW * dpr);
  ui.canvas.height = Math.round(cssH * dpr);

  ctx.setTransform(ui.canvas.width / FIELD.w, 0, 0, ui.canvas.height / FIELD.h, 0, 0);
  ctx.imageSmoothingEnabled = true;
}

function fitRoad() {
  const stage = ui.tripStage;
  if (!stage) return;
  const availW = stage.clientWidth;
  const availH = stage.clientHeight;
  if (availW <= 0 || availH <= 0) return;

  const ratio = FIELD.h / FIELD.w;
  const cssW = Math.max(140, Math.floor(Math.min(availW, availH / ratio)));
  const cssH = Math.floor(cssW * ratio);
  const dpr = Math.min(window.devicePixelRatio || 1, 3);

  ui.road.style.width = `${cssW}px`;
  ui.road.style.height = `${cssH}px`;
  ui.road.width = Math.round(cssW * dpr);
  ui.road.height = Math.round(cssH * dpr);
  roadCtx.setTransform(ui.road.width / FIELD.w, 0, 0, ui.road.height / FIELD.h, 0, 0);
  roadCtx.imageSmoothingEnabled = true;
}

if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(fitCanvas).observe(ui.stage);
  new ResizeObserver(() => {
    if (viewState.trip) fitRoad();
  }).observe(ui.tripScreen);
}
window.addEventListener('resize', () => {
  fitCanvas();
  fitRoad();
});
window.addEventListener('orientationchange', () =>
  setTimeout(() => {
    fitCanvas();
    fitRoad();
  }, 120),
);
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', () => {
    fitCanvas();
    fitRoad();
  });
}

// ---------------------------------------------------------------- effects

function makeSnow(n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push({
      x: Math.random() * FIELD.w,
      y: Math.random() * FIELD.h,
      r: 0.25 + Math.random() * 0.75,
      sp: 6 + Math.random() * 12,
      drift: (Math.random() - 0.5) * 6,
      ph: Math.random() * 6.283,
      a: Math.random(),
    });
  }
  return out;
}

function updateSnow(dt, t) {
  for (const f of view.snow) {
    f.y += f.sp * dt;
    f.x += (f.drift + Math.sin(t * 0.8 + f.ph) * 3) * dt;
    if (f.y > FIELD.h + 1) {
      f.y = -1;
      f.x = Math.random() * FIELD.w;
    }
    if (f.x < -1) f.x += FIELD.w + 2;
    if (f.x > FIELD.w + 1) f.x -= FIELD.w + 2;
  }
}

function burst(x, y, n, colors, { speed = 30, size = 1.4, life = 0.45, gravity = 0, shape = 'dot' } = {}) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.35 + Math.random() * 0.85);
    view.fx.particles.push({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - speed * 0.25,
      gravity,
      size: size * (0.7 + Math.random() * 0.6),
      color: colors[i % colors.length],
      life: life * (0.7 + Math.random() * 0.6),
      t: 0,
      rot: Math.random() * 6.28,
      vr: (Math.random() - 0.5) * 14,
      shape,
    });
  }
}

function ring(x, y, r0, r1, color, life) {
  view.fx.rings.push({ x, y, r0, r1, color, life, t: 0 });
}

function popup(x, y, text, color, size = 6.2) {
  view.fx.popups.push({
    x: clamp(x, 22, FIELD.w - 22),
    y: clamp(y, 14, FIELD.h - 14),
    text,
    color,
    size,
    life: 0.95,
    t: 0,
  });
}

function shake(amount, time) {
  view.fx.shake = Math.max(view.fx.shake, amount);
  view.fx.shakeLeft = Math.max(view.fx.shakeLeft || 0, time);
}

function updateFx(dt) {
  const fx = view.fx;
  if (fx.shakeLeft > 0) {
    fx.shakeLeft -= dt;
    if (fx.shakeLeft <= 0) fx.shake = 0;
  }
  fx.flash = Math.max(0, fx.flash - dt * 0.9);

  for (const p of fx.particles) {
    p.t += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += p.gravity * dt;
    p.rot += p.vr * dt;
  }
  fx.particles = fx.particles.filter((p) => p.t < p.life);

  for (const r of fx.rings) r.t += dt;
  fx.rings = fx.rings.filter((r) => r.t < r.life);

  for (const p of fx.popups) p.t += dt;
  fx.popups = fx.popups.filter((p) => p.t < p.life);
}

// ---------------------------------------------------------------- fx events from the session

function trackBest() {
  const score = session.camp.score;
  if (score > best) {
    best = store.setBest(score);
    newBest = true;
  }
}

/** Adds the run reward to the camp. Only the difference is added after an extra attempt. */
function grantRunReward() {
  const target = Camp.rewardForRun(session.camp.score);
  const add = {};
  for (const k of Camp.RESOURCE_KEYS) add[k] = Math.max(0, target[k] - (runGranted[k] || 0));
  runGranted = { ...target };
  Camp.addResources(progress, add);
  saveProgress();
  updateHub();
}

function drainFx() {
  const list = session.fx;
  if (!list.length) return;

  for (const e of list) {
    switch (e.type) {
      case 'stoke': {
        const full = e.gained <= 0;
        popup(e.x, e.y, full ? 'FULL' : `+${Math.round(e.gained)} 🔥`, full ? '#c9d8ea' : e.gold ? '#ffd84a' : '#ffb347', e.gold ? 7.4 : 6.2);
        burst(
          e.x,
          e.y,
          e.gold ? 16 : 10,
          e.gold ? ['#ffd84a', '#fff2a8', '#f3a81e'] : ['#e2b072', '#a06a34', '#f0c48a'],
          { shape: 'rect', speed: e.gold ? 46 : 36, size: 1.5, life: 0.5, gravity: 40 },
        );
        ring(e.x, e.y, 4, 16, e.gold ? 'rgba(255,220,90,0.9)' : 'rgba(255,190,110,0.8)', 0.3);
        shake(e.gold ? 0.9 : 0.5, 0.16);
        sound.hit(e.gold);
        break;
      }
      case 'warm': {
        const full = e.gained <= 0;
        popup(e.x, e.y - 4, full ? 'TOASTY' : `+${Math.round(e.gained)} ♨️`, full ? '#c9d8ea' : '#8fe6ff', 6.4);
        burst(e.x, e.y, 12, ['#bfeaff', '#ffffff', '#7fd4ff'], { speed: 34, size: 1.4, life: 0.5, gravity: -20 });
        ring(e.x, e.y, 5, 20, 'rgba(150,230,255,0.9)', 0.35);
        sound.catch();
        break;
      }
      case 'spook': {
        popup(50, 96, 'Too early!', '#a9c4e0', 4.8);
        sound.spook();
        break;
      }
      case 'dig': {
        burst(e.x, e.y + 2, 8, ['#ffffff', '#dcecff', '#b9d6f0'], { speed: 26, size: 1.6, life: 0.35, gravity: 60 });
        sound.dig();
        break;
      }
      case 'rescued': {
        popup(e.x, e.y - 12, e.auto ? 'Safe! 💛' : 'Safe! ❤️', '#ffd0c4', 5.6);
        burst(e.x, e.y - 5, 10, ['#ff8f7a', '#ffd0c4', '#ffe08a'], { speed: 30, size: 1.5, life: 0.6, gravity: -30 });
        ring(e.x, e.y - 3, 8, 22, 'rgba(255,170,150,0.9)', 0.4);
        if (!e.auto) sound.rescue();
        break;
      }
      case 'lost': {
        popup(e.x, e.y - 12, 'Lost…', '#9fb6d0', 5.6);
        burst(e.x, e.y, 12, ['#bfeaff', '#ffffff', '#6f93b8'], { speed: 22, size: 1.5, life: 0.6, gravity: 50 });
        shake(1.8, 0.34);
        view.fx.flash = 0.24;
        sound.lost();
        break;
      }
      case 'spawn': {
        burst(e.x, e.y + 4, 5, ['#ffffff', '#dcecff'], { speed: 18, size: 1.2, life: 0.3, gravity: 30 });
        break;
      }
      case 'round': {
        view.fx.popups.length = 0;
        break;
      }
      case 'night': {
        trackBest();
        sound.night();
        break;
      }
      case 'over': {
        trackBest();
        sound.over();
        grantRunReward();
        break;
      }
      case 'skip': {
        sound.spook();
        break;
      }
      default:
        break;
    }
  }
  list.length = 0;
}

// ---------------------------------------------------------------- trip events

function drainTripFx(trip) {
  const list = trip.fx;
  if (!list.length) return;
  for (const e of list) {
    switch (e.type) {
      case 'bump':
        sound.spook();
        break;
      case 'warm':
        if (!cache.warmAt || view.time - cache.warmAt > 0.5) {
          cache.warmAt = view.time;
          sound.catch();
        }
        break;
      case 'cargoLost':
        sound.lost();
        break;
      case 'loaded':
      case 'site':
        sound.start();
        break;
      case 'rescued':
        sound.rescue();
        break;
      case 'failed':
        sound.over();
        break;
      default:
        break;
    }
  }
  list.length = 0;
}

// ---------------------------------------------------------------- DOM sync

function setText(el, value) {
  if (el && el.textContent !== value) el.textContent = value;
}

function setWidth(el, pct) {
  if (!el) return;
  const w = `${clamp(pct, 0, 100).toFixed(1)}%`;
  if (el.style.width !== w) el.style.width = w;
}

function setClass(el, name, on) {
  if (el && el.classList.contains(name) !== on) el.classList.toggle(name, on);
}

const nights = (n) => `${n} ${n === 1 ? 'night' : 'nights'}`;

function syncCrew() {
  const crew = session.camp.crew;
  if (cache.crew === crew) return;
  cache.crew = crew;
  const parts = [];
  for (let i = 0; i < CFG.crewStart; i++) {
    parts.push(i < crew ? '<span aria-hidden="true">🧑</span>' : '<span class="lost" aria-hidden="true">🥶</span>');
  }
  ui.crew.innerHTML = parts.join('');
  ui.crew.setAttribute('aria-label', `Crew: ${crew} of ${CFG.crewStart}`);
}

function syncOverlay() {
  const s = session;
  const showTitle = s.phase === PHASE.TITLE;
  const showDawn = s.phase === PHASE.DAWN;
  const showOver = s.phase === PHASE.OVER;
  const any = showTitle || showDawn || showOver;

  if (cache.pTitle !== showTitle) {
    ui.panelTitle.hidden = !showTitle;
    cache.pTitle = showTitle;
  }
  if (cache.pDawn !== showDawn) {
    ui.panelDawn.hidden = !showDawn;
    cache.pDawn = showDawn;
  }
  if (cache.pOver !== showOver) {
    ui.panelOver.hidden = !showOver;
    cache.pOver = showOver;
  }
  if (cache.overlay !== any) {
    ui.overlay.hidden = !any;
    cache.overlay = any;
  }
  const mode = showDawn ? 'dawn' : 'full';
  if (cache.mode !== mode) {
    ui.overlay.dataset.mode = mode;
    cache.mode = mode;
  }

  if (showTitle) {
    setText(ui.titleBest, String(best));
    setText(ui.titleBestLabel, best === 1 ? 'night' : 'nights');
  }

  if (showDawn) {
    setText(ui.dawnTitle, `🌅 Night ${s.camp.score} survived`);
    setText(ui.dawnSub, `Night ${s.camp.night} is coming…`);
  }

  if (showOver) {
    const byFire = s.camp.over === 'fire';
    setText(ui.overIcon, byFire ? '🕯️' : '🥶');
    setText(ui.overTitle, byFire ? 'The fire went out' : 'Everyone froze');
    setText(ui.overScore, String(s.camp.score));
    setText(ui.overScoreLabel, s.camp.score === 1 ? 'night survived' : 'nights survived');
    setText(ui.overBest, newBest ? `New best: ${nights(best)}!` : `Best: ${nights(best)}`);
    setText(ui.overHint, byFire ? 'Tip: tap every log in the chop task.' : 'Tip: keep the fire high, and fish for warmth.');
    const reward = Camp.rewardForRun(s.camp.score);
    setText(ui.overReward, `🎁 Run reward: ${Camp.rewardText(reward)}`);
    setText(ui.overPurchases, Money.purchaseSummary(money));
  }

  const showBanner = s.phase === PHASE.INTRO && s.round;
  if (cache.banner !== showBanner) {
    ui.banner.hidden = !showBanner;
    cache.banner = showBanner;
    if (showBanner) {
      // restart the slide-in animation for each task
      ui.banner.style.animation = 'none';
      void ui.banner.offsetWidth;
      ui.banner.style.animation = '';
    }
  }
  if (showBanner) {
    const info = TASK_INFO[s.round.kind];
    setText(ui.bannerTitle, `${info.icon} ${info.name}`);
    setText(ui.bannerHint, info.hint);
  }
}

/** The live screen context for the ad rules: where the player is and what is running now. */
function currentAdView() {
  const trip = viewState.trip;
  if (trip) {
    if (trip.phase === 'done') return { screen: 'trip-result', runActive: false, emergencyActive: false, tripActive: false };
    return { screen: 'trip', runActive: false, emergencyActive: false, tripActive: true };
  }
  if (viewState.storeOpen) return { screen: 'store', runActive: false, emergencyActive: false, tripActive: false };
  const phase = session.phase;
  return {
    screen: Money.screenForSession(phase),
    runActive: phase !== PHASE.TITLE && phase !== PHASE.OVER,
    emergencyActive: phase === PHASE.INTRO || phase === PHASE.PLAY || phase === PHASE.DAWN,
    tripActive: false,
  };
}

/** Shows the ad slot and the rewarded ad buttons only where the ad rules allow them. */
function syncAdUi() {
  const v = currentAdView();
  const slot = Money.adSlotAllowed(v, money);
  ui.adSlotOver.hidden = !(slot && v.screen === 'run-summary');
  ui.adSlotTrip.hidden = !(slot && v.screen === 'trip-result');
  ui.retryAdBtn.hidden = !(v.screen === 'run-summary' && Money.rewardedAdAllowed(v, money));
  ui.bonusAdBtn.hidden = !(v.screen === 'hub' && Money.rewardedAdAllowed(v, money));
  ui.tripAdBtn.hidden = !(v.screen === 'trip-result' && Money.rewardedAdAllowed(v, money));
}

function syncUi() {
  const s = session;
  const camp = s.camp;
  const playing = s.phase === PHASE.PLAY;

  setText(ui.night, String(camp.night));
  setText(ui.best, String(Math.max(best, camp.score)));

  setText(ui.fireVal, String(Math.ceil(camp.fire)));
  setWidth(ui.fireFill, camp.fire);
  setClass(ui.fireMeter, 'low', playing && camp.fire < CFG.coldFire);

  setText(ui.warmthVal, String(Math.ceil(camp.warmth)));
  setWidth(ui.warmthFill, camp.warmth);
  setClass(ui.warmthMeter, 'low', playing && camp.warmth < 30);

  syncCrew();

  let ratio = 0;
  if (playing) ratio = (s.timeLeft / CFG.roundSeconds) * 100;
  else if (s.phase === PHASE.INTRO) ratio = 100;
  setWidth(ui.timerFill, ratio);
  setClass(ui.timerFill, 'low', playing && s.timeLeft <= 4);
  setClass(ui.timerFill, 'intro', s.phase === PHASE.INTRO);

  const showSwap = playing;
  if (cache.showSwap !== showSwap) {
    ui.swapBtn.hidden = !showSwap;
    cache.showSwap = showSwap;
  }
  if (showSwap) {
    setText(ui.swapCount, String(s.skipLeft));
    if (ui.swapBtn.disabled !== (s.skipLeft <= 0)) ui.swapBtn.disabled = s.skipLeft <= 0;
  }

  const task = s.round && (s.phase === PHASE.PLAY || s.phase === PHASE.INTRO) ? TASK_INFO[s.round.kind] : null;
  setText(ui.taskLabel, task ? `${task.icon} ${task.name}` : '');

  syncOverlay();
  syncAdUi();
}

function syncTripHud() {
  const t = viewState.trip;
  if (!t) return;
  const round = (n) => Math.round(n);
  const legLabel = t.leg === 'out' ? 'To site' : 'Home';
  if (cache.tripLeg !== legLabel + round(t.dist)) {
    cache.tripLeg = legLabel + round(t.dist);
    setText(ui.tripDist, `${legLabel} ${round(t.dist)}`);
  }
  setText(ui.tripTimer, String(Math.max(0, Math.ceil(t.timer))));
  setText(ui.tripSpeed, String(round(t.vehicle.speed)));
  const freeze = t.survivors.length ? Math.min(...t.survivors.map((s) => s.freeze)) : -1;
  if (freeze < 0) {
    setText(ui.tripFreezeVal, '–');
    setWidth(ui.tripFreezeFill, 0);
    setClass(ui.tripFreezeMeter, 'low', false);
  } else {
    setText(ui.tripFreezeVal, String(Math.ceil(freeze)));
    setWidth(ui.tripFreezeFill, freeze);
    setClass(ui.tripFreezeMeter, 'low', freeze < 30);
  }
  const cargo = Trip.totalCargo(t.cargo);
  setText(ui.tripCargoVal, String(cargo));
  setWidth(ui.tripCargoFill, t.leg === 'back' ? t.cargoChill : 100);
  setClass(ui.tripCargoMeter, 'low', t.leg === 'back' && t.cargoChill < 30);
  setText(
    ui.tripHint,
    t.phase === 'site'
      ? 'Loading at the site…'
      : t.leg === 'out'
        ? 'Hold left / right to steer'
        : 'Reach a 🔥 warming tent before the freeze bar empties',
  );
}

function updateSoundBtn() {
  const on = sound.isEnabled();
  ui.soundBtn.textContent = on ? '🔊' : '🔇';
  ui.soundBtn.setAttribute('aria-pressed', String(on));
  ui.soundBtn.setAttribute('aria-label', on ? 'Turn sound off' : 'Turn sound on');
}

// ---------------------------------------------------------------- camp hub, store and cosmetics

function applyCosmetics() {
  const c = Money.cosmetics(money);
  for (const skin of ['ember', 'aurora', 'polar']) ui.app.classList.remove(`skin-${skin}`);
  ui.app.classList.add(`skin-${c.skin.replace('skin_', '')}`);
}

function updateHub() {
  // supplies
  ui.resRow.textContent = '';
  for (const key of Camp.RESOURCE_KEYS) {
    const chip = document.createElement('span');
    chip.className = 'res-chip';
    chip.textContent = `${Camp.RESOURCE_ICON[key]} ${progress[key]}`;
    chip.setAttribute('aria-label', `${progress[key]} ${key}`);
    ui.resRow.append(chip);
  }
  if (progress.rescued > 0) {
    const chip = document.createElement('span');
    chip.className = 'res-chip';
    chip.textContent = `🧑 ${progress.rescued} rescued`;
    ui.resRow.append(chip);
  }

  // three upgrades only
  ui.upgrades.textContent = '';
  for (const key of Camp.UPGRADE_KEYS) {
    const def = Camp.UPGRADES[key];
    const level = progress.upgrades[key];
    const cost = Camp.upgradeCost(progress, key);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'upgrade-btn';
    btn.dataset.upgrade = key;
    btn.disabled = !cost || !Camp.canAfford(progress, cost);
    const costText = cost
      ? Camp.RESOURCE_KEYS.filter((k) => cost[k] > 0)
          .map((k) => `${Camp.RESOURCE_ICON[k]}${cost[k]}`)
          .join(' ')
      : 'MAX';
    btn.textContent = `${def.icon} ${def.name} ${level}/${def.max} · ${costText}`;
    btn.setAttribute('aria-label', `${def.name} level ${level} of ${def.max}. ${def.perk(level)}. ${cost ? `Next level costs ${costText}` : 'Maxed out'}`);
    btn.addEventListener('click', () => {
      const res = Camp.buyUpgrade(progress, key);
      if (!res.ok) return;
      saveProgress();
      updateHub();
      sound.hit(true);
    });
    ui.upgrades.append(btn);
  }
}

function renderStore() {
  ui.storeList.textContent = '';
  const c = Money.cosmetics(money);
  for (const item of Money.STORE_ITEMS) {
    const owned = Money.owns(money, item.id);
    const row = document.createElement('div');
    row.className = `store-item${owned ? ' owned' : ''}`;
    row.dataset.item = item.id;

    const icon = document.createElement('span');
    icon.className = 'store-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = item.icon;

    const info = document.createElement('div');
    info.className = 'store-info';
    const name = document.createElement('b');
    name.textContent = item.name;
    const note = document.createElement('span');
    note.className = 'store-note';
    note.textContent = item.note;
    const price = document.createElement('span');
    price.className = 'store-price';
    price.textContent = item.price === 0 ? 'Free · demo' : `${item.price.toFixed(2)} demo coins · mock price`;
    info.append(name, note, price);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-soft store-btn';
    if (!owned) {
      btn.textContent = 'Buy (demo)';
      btn.addEventListener('click', () => {
        const res = Money.buyItem(money, item.id);
        if (!res.ok) return;
        saveMoney();
        applyCosmetics();
        renderStore();
        updateHub();
        sound.hit(true);
      });
    } else if (item.kind === 'skin') {
      const on = c.skin === item.id;
      btn.textContent = on ? 'Equipped' : 'Use';
      btn.disabled = on;
      btn.addEventListener('click', () => {
        if (Money.equipItem(money, item.id).ok) {
          saveMoney();
          applyCosmetics();
          renderStore();
        }
      });
    } else if (item.kind === 'vehicle') {
      const on = c.vehicle === item.id;
      btn.textContent = on ? 'Equipped' : 'Use';
      btn.disabled = on;
      btn.addEventListener('click', () => {
        if (Money.equipItem(money, item.id).ok) {
          saveMoney();
          renderStore();
        }
      });
    } else {
      btn.textContent = 'Owned';
      btn.disabled = true;
    }

    row.append(icon, info, btn);
    ui.storeList.append(row);
  }
  setText(ui.storeState, Money.purchaseSummary(money));
}

function openStore() {
  viewState.storeOpen = true;
  ui.storeScreen.hidden = false;
  renderStore();
  syncAdUi();
}

function closeStore() {
  viewState.storeOpen = false;
  ui.storeScreen.hidden = true;
  updateHub();
  syncAdUi();
}

// ---------------------------------------------------------------- mock ad panel

/** Opens the demo ad panel. Refuses when the ad rules do not allow it on this screen. */
function openMockAd(rewardId) {
  if (ad) return false;
  const v = currentAdView();
  if (rewardId === 'slot') {
    if (!Money.adSlotAllowed(v, money)) return false;
  } else {
    if (!Money.rewardedAdAllowed({ ...v, screen: v.screen }, money)) return false;
    if (!Object.values(Money.REWARDS).some((r) => r.id === rewardId)) return false;
  }
  ad = Money.createMockAd(Money.AD_SECONDS);
  ad.rewardId = rewardId;
  ui.adReward.textContent =
    rewardId === 'slot' ? 'Ad slot · demo banner (no reward)' : `Reward: ${Money.REWARDS[rewardId].title} — ${Money.REWARDS[rewardId].text}`;
  ui.adPanel.hidden = false;
  updateAdPanel();
  return true;
}

function updateAdPanel() {
  if (!ad) return;
  const ready = Money.canCloseAd(ad);
  ui.adClose.disabled = !ready;
  setText(ui.adClose, ready ? 'Close and claim' : `Close in ${Math.ceil(ad.remaining)}…`);
}

function closeAdPanel() {
  if (!ad) return;
  if (!Money.closeMockAd(ad)) return;
  const id = ad.rewardId;
  ad = null;
  ui.adPanel.hidden = true;
  if (id === 'bonus') {
    Camp.addResources(progress, Money.REWARDS.bonus.grant);
    saveProgress();
    updateHub();
  } else if (id === 'retry') {
    if (reviveRun(session)) {
      newBest = false;
      pressing = false;
      sound.start();
    }
  }
  syncUi();
}

// ---------------------------------------------------------------- core input

let pressing = false;

function toField(ev) {
  const rect = ui.canvas.getBoundingClientRect();
  return {
    x: ((ev.clientX - rect.left) / rect.width) * FIELD.w,
    y: ((ev.clientY - rect.top) / rect.height) * FIELD.h,
  };
}

function tapAt(x, y) {
  tap(session, x, y);
}

ui.canvas.addEventListener('pointerdown', (ev) => {
  ev.preventDefault();
  if (session.phase !== PHASE.PLAY || viewState.trip || viewState.storeOpen || ad) return;
  pressing = true;
  try {
    ui.canvas.setPointerCapture(ev.pointerId);
  } catch {
    /* pointer capture is optional */
  }
  const p = toField(ev);
  tapAt(p.x, p.y);
});

ui.canvas.addEventListener('pointermove', (ev) => {
  if (!pressing || session.phase !== PHASE.PLAY || !session.round) return;
  // Dragging digs: only the rescue task reads moves; chop and fish use taps only.
  if (session.round.kind !== 'rescue') return;
  const p = toField(ev);
  tapAt(p.x, p.y);
});

const release = () => {
  pressing = false;
};
window.addEventListener('pointerup', release);
window.addEventListener('pointercancel', release);
window.addEventListener('blur', release);
ui.canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());

function beginRun() {
  startRun(session);
  newBest = false;
  pressing = false;
  runGranted = { wood: 0, food: 0, medicine: 0 };
  pwa.hideInstallHint(); // the hint shows once; starting a run counts as seen
  sound.start();
}

ui.startBtn.addEventListener('click', (ev) => {
  ev.currentTarget.blur();
  beginRun();
});

ui.againBtn.addEventListener('click', (ev) => {
  ev.currentTarget.blur();
  beginRun();
});

ui.toHubBtn.addEventListener('click', (ev) => {
  ev.currentTarget.blur();
  returnToTitle(session);
  updateHub();
});

ui.swapBtn.addEventListener('click', (ev) => {
  ev.currentTarget.blur();
  if (skipRound(session)) pressing = false;
});

ui.soundBtn.addEventListener('click', (ev) => {
  ev.currentTarget.blur();
  const on = sound.setEnabled(!sound.isEnabled());
  store.setSound(on);
  updateSoundBtn();
  if (on) sound.start();
});

// hub, store and ad buttons
ui.tripBtn.addEventListener('click', (ev) => {
  ev.currentTarget.blur();
  startTrip();
});
ui.storeBtn.addEventListener('click', (ev) => {
  ev.currentTarget.blur();
  openStore();
});
ui.bonusAdBtn.addEventListener('click', (ev) => {
  ev.currentTarget.blur();
  openMockAd('bonus');
});
ui.retryAdBtn.addEventListener('click', (ev) => {
  ev.currentTarget.blur();
  openMockAd('retry');
});
ui.adSlotOver.addEventListener('click', () => openMockAd('slot'));
ui.adSlotTrip.addEventListener('click', () => openMockAd('slot'));
ui.tripAdBtn.addEventListener('click', (ev) => {
  ev.currentTarget.blur();
  openMockAd('bonus');
});
ui.storeClose.addEventListener('click', (ev) => {
  ev.currentTarget.blur();
  closeStore();
});
ui.adClose.addEventListener('click', (ev) => {
  ev.currentTarget.blur();
  closeAdPanel();
});

// ---------------------------------------------------------------- snow road trip

const pad = { left: 0, right: 0, steer: 0, boost: false, brake: false };
const keysDown = new Set();
const pointers = new Map();

function updatePadSteer() {
  pad.steer = clamp(pad.left + pad.right, -1, 1);
}

function startTrip() {
  pwa.hideInstallHint();
  cache.tripShown = false;
  cache.warmAt = 0;
  pointers.clear();
  pad.left = 0;
  pad.right = 0;
  pad.steer = 0;
  pad.boost = false;
  pad.brake = false;
  keysDown.clear();
  viewState.storeOpen = false;
  ui.storeScreen.hidden = true;
  viewState.trip = Trip.createTrip({
    cargoSlots: Camp.cargoSlots(progress),
    survivorSlots: Camp.survivorSlots(progress),
    warmFactor: Camp.warmFactor(progress),
  });
  ui.tripResult.hidden = true;
  ui.tripScreen.hidden = false;
  fitRoad();
  syncTripHud();
  syncAdUi();
  sound.start();
}

function leaveTrip() {
  viewState.trip = null;
  ui.tripResult.hidden = true;
  ui.tripScreen.hidden = true;
  keysDown.clear();
  pointers.clear();
  pad.steer = 0;
  pad.boost = false;
  pad.brake = false;
  updateHub();
  syncAdUi();
}

function finishTrip(trip) {
  cache.tripShown = true;
  const r = trip.result;
  const rescued = r.outcome === 'rescue';
  if (rescued) {
    Camp.addResources(progress, r.reward);
    Camp.awardRescue(progress, r.survivorsRescued);
    saveProgress();
    updateHub();
  }
  const summary = Money.buildRunSummary({ kind: 'trip', score: r.score, rescued: r.survivorsRescued, reward: r.reward, state: money });
  setText(ui.tripResultIcon, rescued ? '🏕️' : '🥶');
  setText(ui.tripResultTitle, Trip.resultTitle(r));
  setText(ui.tripResultScore, String(r.score));
  const crates = Trip.totalCargo(r.cargo);
  setText(
    ui.tripResultDetail,
    `${r.survivorsRescued}/${r.survivorsTotal} rescued · ${crates} crates delivered · ${r.elapsed} s` +
      (r.survivorsFrozen ? ` · ${r.survivorsFrozen} froze` : '') +
      (r.hits ? ` · ${r.hits} bumps` : ''),
  );
  setText(ui.tripResultReward, rescued ? `🎁 Hauled: ${Camp.rewardText(r.reward)}` : '🎁 No supplies this time');
  setText(ui.tripResultPurchases, summary.purchaseText);
  ui.tripResult.hidden = false;
  syncAdUi();
}

function tripInput() {
  const keys = Trip.inputFromKeys(keysDown);
  return {
    steer: clamp(pad.steer + keys.steer, -1, 1),
    boost: pad.boost || keys.boost,
    brake: pad.brake || keys.brake,
  };
}

ui.tripExit.addEventListener('click', (ev) => {
  ev.currentTarget.blur();
  leaveTrip();
});
ui.tripAgainBtn.addEventListener('click', (ev) => {
  ev.currentTarget.blur();
  startTrip();
});
ui.tripHubBtn.addEventListener('click', (ev) => {
  ev.currentTarget.blur();
  leaveTrip();
});

// one-thumb steering: hold the left or right half of the road canvas
function roadSteer(ev) {
  const rect = ui.road.getBoundingClientRect();
  return ev.clientX < rect.left + rect.width / 2 ? -1 : 1;
}

ui.road.addEventListener('pointerdown', (ev) => {
  ev.preventDefault();
  if (!viewState.trip || viewState.trip.phase === 'done') return;
  try {
    ui.road.setPointerCapture(ev.pointerId);
  } catch {
    /* pointer capture is optional */
  }
  pointers.set(ev.pointerId, roadSteer(ev));
  pad.left = [...pointers.values()].includes(-1) ? -1 : 0;
  pad.right = [...pointers.values()].includes(1) ? 1 : 0;
  updatePadSteer();
});
ui.road.addEventListener('pointermove', (ev) => {
  if (!pointers.has(ev.pointerId)) return;
  pointers.set(ev.pointerId, roadSteer(ev));
  pad.left = [...pointers.values()].includes(-1) ? -1 : 0;
  pad.right = [...pointers.values()].includes(1) ? 1 : 0;
  updatePadSteer();
});
const endPointer = (ev) => {
  if (!pointers.delete(ev.pointerId)) return;
  pad.left = [...pointers.values()].includes(-1) ? -1 : 0;
  pad.right = [...pointers.values()].includes(1) ? 1 : 0;
  updatePadSteer();
};
ui.road.addEventListener('pointerup', endPointer);
ui.road.addEventListener('pointercancel', endPointer);
ui.road.addEventListener('contextmenu', (ev) => ev.preventDefault());

// boost and brake pedals: hold them
function holdPedal(el, key) {
  const down = (ev) => {
    ev.preventDefault();
    pad[key] = true;
  };
  const up = () => {
    pad[key] = false;
  };
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('pointerleave', up);
  el.addEventListener('contextmenu', (ev) => ev.preventDefault());
}
holdPedal(ui.tripBoost, 'boost');
holdPedal(ui.tripBrake, 'brake');

// ---------------------------------------------------------------- keyboard

const TRIP_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'a', 'd', 'w', 's', 'A', 'D', 'W', 'S']);

window.addEventListener('keydown', (ev) => {
  if (viewState.trip && viewState.trip.phase !== 'done') {
    if (TRIP_KEYS.has(ev.key)) {
      ev.preventDefault();
      keysDown.add(ev.key);
    }
    return;
  }
  if (ev.repeat) return;
  if (viewState.storeOpen || ad) return; // the overlays handle their own buttons
  if (ev.target instanceof HTMLButtonElement) return; // let focused buttons handle Enter/Space
  const s = session;
  if (ev.key === 'Enter' || ev.key === ' ') {
    if (s.phase === PHASE.TITLE || s.phase === PHASE.OVER) {
      ev.preventDefault();
      beginRun();
    } else if (ev.key === ' ' && s.phase === PHASE.PLAY) {
      ev.preventDefault();
      skipRound(s);
    }
  }
});

window.addEventListener('keyup', (ev) => {
  keysDown.delete(ev.key);
});

window.addEventListener('blur', () => {
  keysDown.clear();
  pad.boost = false;
  pad.brake = false;
  pointers.clear();
  pad.steer = 0;
});

// ---------------------------------------------------------------- main loop

let last = performance.now();

function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  view.time += dt;

  update(session, dt);
  drainFx();
  updateSnow(dt, view.time);
  updateFx(dt);

  if (!viewState.trip) {
    render(ctx, view);
  } else {
    const trip = viewState.trip;
    if (trip.phase !== 'done') {
      Trip.updateTrip(trip, dt, tripInput());
      drainTripFx(trip);
    } else if (!cache.tripShown) {
      finishTrip(trip);
    }
    renderTrip(roadCtx, trip, view.time, Money.cosmetics(money).vehicle);
    syncTripHud();
  }

  if (ad) {
    Money.tickMockAd(ad, dt);
    updateAdPanel();
  }

  syncUi();

  requestAnimationFrame(frame);
}

document.addEventListener('visibilitychange', () => {
  last = performance.now();
  pressing = false;
  if (document.hidden) {
    keysDown.clear();
    pad.boost = false;
    pad.brake = false;
    pointers.clear();
    pad.steer = 0;
  }
});

// Small handle for debugging and automated checks in the browser console.
window.__frostfire = {
  session,
  view,
  store,
  state: viewState,
  money,
  progress,
  api: { startTrip, leaveTrip, openStore, closeStore, openMockAd, closeAdPanel, updateHub, currentAdView },
};

applyCosmetics();
updateSoundBtn();
updateHub();
fitCanvas();
fitRoad();
syncUi();
requestAnimationFrame(frame);
