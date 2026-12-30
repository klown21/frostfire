// main.js - DOM, input, game loop and effects for Frostfire.
// The game rules live in rules.js / minigames.js / session.js; this file only drives them.

import { CFG, clamp } from './rules.js';
import { FIELD } from './minigames.js';
import { PHASE, createSession, skipRound, startRun, tap, update } from './session.js';
import { createStore } from './storage.js';
import { createSound } from './audio.js';
import { render } from './render.js';
import { APP_VERSION } from './version.js';
import { initPwa, versionLabel } from './pwa.js';

const $ = (id) => document.getElementById(id);

const ui = {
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
  titleBest: $('title-best'),
  titleBestLabel: $('title-best-label'),
  dawnTitle: $('dawn-title'),
  dawnSub: $('dawn-sub'),
  overIcon: $('over-icon'),
  overTitle: $('over-title'),
  overScore: $('over-score'),
  overScoreLabel: $('over-score-label'),
  overBest: $('over-best'),
  againBtn: $('again-btn'),
  overHint: $('over-hint'),
  swapBtn: $('swap-btn'),
  swapCount: $('swap-count'),
  taskLabel: $('task-label'),
  version: $('version-label'),
};

const TASK_INFO = {
  chop: { icon: '🪓', name: 'Chop wood', hint: 'Tap the falling logs to feed the fire' },
  fish: { icon: '🎣', name: 'Ice fish', hint: 'Tap when the fish swims through the glowing gate' },
  rescue: { icon: '🛟', name: 'Rescue', hint: 'Tap buried friends twice before they freeze' },
};

const ctx = ui.canvas.getContext('2d');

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

// Home Screen hint, service worker and the version label ("v1.1.0 · App" or "v1.1.0 · Browser").
const pwa = initPwa({ store });
ui.version.textContent = versionLabel(APP_VERSION, pwa.mode);

let best = store.best();
let newBest = false;

const session = createSession();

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

if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(fitCanvas).observe(ui.stage);
}
window.addEventListener('resize', fitCanvas);
window.addEventListener('orientationchange', () => setTimeout(fitCanvas, 120));
if (window.visualViewport) window.visualViewport.addEventListener('resize', fitCanvas);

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

// ---------------------------------------------------------------- DOM sync

function setText(el, value) {
  if (el.textContent !== value) el.textContent = value;
}

function setWidth(el, pct) {
  const w = `${clamp(pct, 0, 100).toFixed(1)}%`;
  if (el.style.width !== w) el.style.width = w;
}

function setClass(el, name, on) {
  if (el.classList.contains(name) !== on) el.classList.toggle(name, on);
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
}

function updateSoundBtn() {
  const on = sound.isEnabled();
  ui.soundBtn.textContent = on ? '🔊' : '🔇';
  ui.soundBtn.setAttribute('aria-pressed', String(on));
  ui.soundBtn.setAttribute('aria-label', on ? 'Turn sound off' : 'Turn sound on');
}

// ---------------------------------------------------------------- input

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
  if (session.phase !== PHASE.PLAY) return;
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

window.addEventListener('keydown', (ev) => {
  if (ev.repeat) return;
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

  render(ctx, view);
  syncUi();

  requestAnimationFrame(frame);
}

document.addEventListener('visibilitychange', () => {
  last = performance.now();
  pressing = false;
});

// Small handle for debugging and automated checks in the browser console.
window.__frostfire = { session, view, store };

updateSoundBtn();
fitCanvas();
syncUi();
requestAnimationFrame(frame);
