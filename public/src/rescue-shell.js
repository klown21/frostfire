// rescue-shell.js - browser shell for the rescue screen: canvas fit, tap or drag input,
// HUD text and the result panel. The rules live in rescue.js and the drawing lives in
// rescue-render.js; this file only connects them to the page. No game numbers live here.

import { RESCUE, createRescue, retryRescue, updateRescue } from './rescue.js';
import { createRescueRenderer } from './rescue-render.js';

export function createRescueShell({ ui, keysDown, pwa, sound, onResult, onNewRun, onOpenHub, onOpenAd }) {
  const ctx = ui.rescueCanvas.getContext('2d');
  const renderer = createRescueRenderer();
  const cache = {};
  const pointers = new Map();
  let run = createRescue();
  let shown = false;

  function fit() {
    const el = ui.rescueScreen;
    if (!el || el.hidden) return;
    const cssW = el.clientWidth;
    const cssH = el.clientHeight;
    if (cssW <= 0 || cssH <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(cssW * dpr);
    const h = Math.round(cssH * dpr);
    if (ui.rescueCanvas.width !== w || ui.rescueCanvas.height !== h) {
      ui.rescueCanvas.width = w;
      ui.rescueCanvas.height = h;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  const point = (ev) => {
    const rect = ui.rescueCanvas.getBoundingClientRect();
    return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
  };

  ui.rescueCanvas.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    if (ui.rescueScreen.hidden || run.phase === 'won' || run.phase === 'lost') return;
    pwa.hideInstallHint();
    try {
      ui.rescueCanvas.setPointerCapture(ev.pointerId);
    } catch {
      /* pointer capture is optional */
    }
    pointers.set(ev.pointerId, point(ev));
  });
  ui.rescueCanvas.addEventListener('pointermove', (ev) => {
    if (!pointers.has(ev.pointerId)) return;
    pointers.set(ev.pointerId, point(ev));
  });
  const up = (ev) => pointers.delete(ev.pointerId);
  ui.rescueCanvas.addEventListener('pointerup', up);
  ui.rescueCanvas.addEventListener('pointercancel', up);
  ui.rescueCanvas.addEventListener('contextmenu', (ev) => ev.preventDefault());

  /** One input object for the rescue rules: pointer target (world point) or keyboard axes. */
  function input() {
    const has = (k) => keysDown.has(k);
    let ax = 0;
    let ay = 0;
    if (has('ArrowLeft') || has('a') || has('A')) ax -= 1;
    if (has('ArrowRight') || has('d') || has('D')) ax += 1;
    if (has('ArrowUp') || has('w') || has('W')) ay -= 1;
    if (has('ArrowDown') || has('s') || has('S')) ay += 1;
    if (ax !== 0 || ay !== 0) return { active: true, target: null, ax, ay };
    if (pointers.size) {
      const last = [...pointers.values()][pointers.size - 1];
      return { active: true, target: renderer.toWorld(last.x, last.y), ax: 0, ay: 0 };
    }
    return { active: false, target: null, ax: 0, ay: 0 };
  }

  function drain() {
    const list = run.fx;
    if (!list.length) return;
    for (const e of list) {
      switch (e.type) {
        case 'go':
          sound.start();
          break;
        case 'pickup':
          sound.hit(e.kind === 'crate');
          break;
        case 'unloadPerson':
          sound.rescue();
          break;
        case 'deliverCrate':
          sound.catch();
          break;
        case 'heater':
          sound.hit(true);
          break;
        case 'freeze':
          sound.lost();
          break;
        case 'won':
          sound.night();
          break;
        case 'lost':
          sound.over();
          break;
        case 'retry':
          sound.start();
          break;
        default:
          break;
      }
    }
    list.length = 0;
  }

  function hudText(el, value, key) {
    if (cache[key] === value) return;
    cache[key] = value;
    if (el.textContent !== value) el.textContent = value;
  }

  function syncHud() {
    hudText(ui.rescueTimer, String(Math.max(0, Math.ceil(run.timer))), 'timer');
    hudText(ui.rescueSafe, `${run.rescued}/${RESCUE.peopleTotal}`, 'safe');
    hudText(ui.rescueCrates, `${Math.min(run.cratesDelivered, RESCUE.heaterCrates)}/${RESCUE.heaterCrates}`, 'crates');
    const heaterText = run.heater
      ? '🔥 Heater built: rescued friends warm up faster'
      : `🔥 Heater: ${Math.min(run.cratesDelivered, RESCUE.heaterCrates)}/${RESCUE.heaterCrates} crates delivered`;
    const heaterBuilt = run.heater;
    if (cache.heater !== heaterText) {
      cache.heater = heaterText;
      ui.rescueHeater.textContent = heaterText;
      ui.rescueHeater.classList.toggle('built', heaterBuilt);
    }
    const hint =
      run.phase === 'ready'
        ? 'Timer waiting · Tap or drag to drive'
        : run.phase === 'won' || run.phase === 'lost'
          ? ''
          : 'Pick up people and crates · Unload at camp';
    if (cache.hint !== hint) {
      cache.hint = hint;
      ui.rescueHint.textContent = hint;
      ui.rescueHint.hidden = !hint;
    }
  }

  /** Starts a fresh rescue run on the same screen. */
  function newRun() {
    run = createRescue();
    renderer.reset();
    shown = false;
    cache.timer = null;
    cache.safe = null;
    cache.crates = null;
    cache.heater = null;
    cache.hint = null;
    pointers.clear();
    keysDown.clear();
    ui.rescueResult.hidden = true;
    syncHud();
    if (onNewRun) onNewRun();
  }

  /** One frame of the rescue screen. `paused` holds the world (for example while a demo ad is open). */
  function frame(dt, time, cosmetics, paused) {
    fit();
    if (!paused) {
      updateRescue(run, dt, input());
      drain();
    }
    if (!shown && (run.phase === 'won' || run.phase === 'lost')) {
      shown = true;
      if (onResult) onResult(run.result);
      ui.rescueResult.hidden = false;
    }
    renderer.render(ctx, run, time, cosmetics);
    syncHud();
  }

  /** One extra attempt after a lost run (from the optional demo ad). Returns true when it worked. */
  function retryLost() {
    if (run.phase !== 'lost' || !retryRescue(run)) return false;
    shown = false;
    ui.rescueResult.hidden = true;
    sound.start();
    return true;
  }

  /** True when the hub menu should offer "Resume rescue". */
  function canResume() {
    return run.phase !== 'won' && run.phase !== 'lost';
  }

  function clearInput() {
    pointers.clear();
  }

  ui.rescueMenu.addEventListener('click', (ev) => {
    ev.currentTarget.blur();
    onOpenHub();
  });
  ui.rescueMenuBtn.addEventListener('click', (ev) => {
    ev.currentTarget.blur();
    onOpenHub();
  });
  ui.rescueAgainBtn.addEventListener('click', (ev) => {
    ev.currentTarget.blur();
    newRun();
  });
  ui.rescueAdBtn.addEventListener('click', (ev) => {
    ev.currentTarget.blur();
    pwa.hideInstallHint();
    onOpenAd('retry');
  });
  ui.adSlotRescue.addEventListener('click', () => onOpenAd('slot'));

  return {
    fit,
    frame,
    newRun,
    retryLost,
    canResume,
    clearInput,
    get run() {
      return run;
    },
    renderer,
  };
}
