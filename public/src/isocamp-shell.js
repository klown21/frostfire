// isocamp-shell.js - browser shell for the 3D snow camp: canvas fit, tap / drag / pinch
// input, pad labels, HUD text and the result panel. Rules live in isocamp.js, the models
// and drawing live in iso-scene.js; this file only connects them to the page.

import { ISO, PAD_IDS, PAD_INFO, TREES, buyPad, commandHero, createIsoCamp, doubleHaul, drainIsoEvents, finishIsoCamp, markerTile, padCost, updateIsoCamp } from './isocamp.js';
import { createIsoGL } from './iso-gl.js';
import { createIsoScene } from './iso-scene.js';

const HOME = { tx: 2.0, tz: 0.6, zoom: 0.7 };

export function createIsoCampShell({ ui, keysDown, pwa, sound, onResult, onNewRun, onOpenHub, onOpenAd }) {
  const gl = createIsoGL(ui.campCanvas);
  const scene = gl ? createIsoScene(gl) : null;
  const snowCtx = ui.campSnow ? ui.campSnow.getContext('2d') : null;
  const cache = {};
  const pointers = new Map();
  let camp = createIsoCamp();
  let shown = false;
  let alertTimer = 0;
  let snow = [];
  let cssW = 1;
  let cssH = 1;
  let pinch = 0;

  // one label per pad: icon + cost, moved to the pad every frame
  const labels = {};
  if (ui.campLabels) {
    for (const id of [...PAD_IDS, 'mark']) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'pad-label';
      el.dataset.pad = id;
      el.tabIndex = -1;
      ui.campLabels.append(el);
      labels[id] = el;
    }
  }

  function fit() {
    const el = ui.campScreen;
    if (!el || el.hidden) return;
    cssW = el.clientWidth;
    cssH = el.clientHeight;
    if (cssW <= 0 || cssH <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (gl) gl.resize(cssW, cssH, dpr);
    if (ui.campSnow && snowCtx) {
      const w = Math.round(cssW * dpr);
      const h = Math.round(cssH * dpr);
      if (ui.campSnow.width !== w || ui.campSnow.height !== h) {
        ui.campSnow.width = w;
        ui.campSnow.height = h;
      }
      snowCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    if (snow.length !== 44) snow = Array.from({ length: 44 }, (_, i) => ({ x: (i * 97) % 100, y: (i * 53) % 100, r: 0.8 + (i % 5) * 0.45, sp: 3 + (i % 7), ph: i * 1.3 }));
  }

  const point = (ev) => {
    const rect = ui.campCanvas.getBoundingClientRect();
    return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
  };

  function tryTap(px, py) {
    if (!scene || camp.phase !== 'running') return false;
    const g = scene.ground(px, py);
    if (!g) return false;
    pwa.hideInstallHint();
    // 1) ground pads buy at once
    let pad = null;
    let pd = ISO.padR * ISO.padR * 1.35;
    for (const id of PAD_IDS) {
      if (padCost(camp, id) == null) continue; // sold out: the pad is free ground again
      const p = ISO.pads[id];
      const d = (p.x - g.x) ** 2 + (p.z - g.z) ** 2;
      if (d < pd) {
        pd = d;
        pad = id;
      }
    }
    if (pad) {
      if (pad === 'wall' && camp.wallOrder != null) {
        sound.spook();
        return true;
      }
      const res = buyPad(camp, pad);
      if (!res.ok) sound.spook();
      return true;
    }
    // 2) wall tiles: the hero builds, rebuilds or repairs the nearest one
    let tile = null;
    let td = 2.6 * 2.6;
    const st = ISO.wallRadius - 1.35;
    for (const t of camp.tiles) {
      const dx = t.x - g.x;
      const dz = t.z - g.z;
      let d = dx * dx + dz * dz;
      const sx = Math.cos(t.angle) * st - g.x;
      const sz = Math.sin(t.angle) * st - g.z;
      const ds = sx * sx + sz * sz;
      if (ds < d) d = ds;
      if (d < td) {
        td = d;
        tile = t;
      }
    }
    let cmd = null;
    if (tile) {
      cmd = { type: 'tile', index: tile.i };
    } else {
      // 3) trees, furnace, log stack, fish rack and the river; anything else is a walk
      let tree = null;
      let bd = 1e9;
      for (const t of TREES) {
        const rr = 1.05 + 0.6 * t.s;
        const d = (t.x - g.x) ** 2 + (t.z - g.z) ** 2;
        if (d < rr * rr && d < bd) {
          bd = d;
          tree = t;
        }
      }
      if (tree) cmd = { type: 'chop', tree: tree.i };
      else if ((g.x - ISO.furnacePos.x) ** 2 + (g.z - ISO.furnacePos.z) ** 2 < 3.0 * 3.0) cmd = { type: 'furnace' };
      else if ((g.x - ISO.stackPos.x) ** 2 + (g.z - ISO.stackPos.z) ** 2 < 2.7 * 2.7) cmd = { type: 'stack' };
      else if ((g.x - ISO.rackPos.x) ** 2 + (g.z - ISO.rackPos.z) ** 2 < 2.7 * 2.7) cmd = { type: 'stack' };
      else if (g.x > ISO.bankX - 0.9 && Math.abs(g.z) < ISO.riverZ) cmd = { type: 'fish', z: g.z };
      else cmd = { type: 'move', x: g.x, z: g.z };
    }
    const res = commandHero(camp, cmd);
    if (!res.ok) sound.spook();
    return true;
  }

  ui.campCanvas.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    if (ui.campScreen.hidden || camp.phase !== 'running' || !scene) return;
    pwa.hideInstallHint();
    try {
      ui.campCanvas.setPointerCapture(ev.pointerId);
    } catch {
      /* pointer capture is optional */
    }
    const p = point(ev);
    pointers.set(ev.pointerId, { ...p, sx: p.x, sy: p.y, moved: 0, pan: true });
    pinch = 0;
  });
  ui.campCanvas.addEventListener('pointermove', (ev) => {
    const p0 = pointers.get(ev.pointerId);
    if (!p0 || !scene || !gl) return;
    const p = point(ev);
    if (pointers.size >= 2) {
      // pinch zoom around the two fingers
      const all = [...pointers.values()];
      const other = all.find((q) => q !== p0);
      const d = Math.hypot(p.x - other.x, p.y - other.y);
      if (pinch > 0) gl.setView(gl.cam.tx, gl.cam.tz, gl.cam.zoom * (d / pinch));
      pinch = d;
      p0.moved = 99;
      return;
    }
    const dx = p.x - p0.x;
    const dy = p.y - p0.y;
    p0.x = p.x;
    p0.y = p.y;
    p0.moved += Math.hypot(dx, dy);
    if (p0.pan && p0.moved > 9) p0.pan = false;
    if (!p0.pan && p0.moved > 9) {
      gl.setView(gl.cam.tx - dx * 0.024 / gl.cam.zoom, gl.cam.tz - dy * 0.02 / gl.cam.zoom, gl.cam.zoom);
    }
  });
  const up = (ev) => {
    const p = pointers.get(ev.pointerId);
    if (!p) return;
    pointers.delete(ev.pointerId);
    pinch = 0;
    if (p.pan && p.moved < 9) tryTap(p.sx, p.sy);
  };
  ui.campCanvas.addEventListener('pointerup', up);
  ui.campCanvas.addEventListener('pointercancel', up);
  ui.campCanvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
  ui.campCanvas.addEventListener('wheel', (ev) => {
    if (!gl || ui.campScreen.hidden) return;
    ev.preventDefault();
    gl.setView(gl.cam.tx, gl.cam.tz, gl.cam.zoom * (ev.deltaY < 0 ? 1.1 : 0.9));
  }, { passive: false });

  function hud(el, value, key) {
    if (cache[key] === value) return;
    cache[key] = value;
    if (el && el.textContent !== value) el.textContent = value;
  }

  function syncHud() {
    hud(ui.campMoney, String(Math.floor(camp.money)), 'money');
    hud(ui.campHeatVal, String(Math.ceil(camp.heat)), 'heat');
    const fill = `${Math.max(0, Math.min(100, camp.heat)).toFixed(0)}%`;
    if (ui.campHeatFill && cache.heatFill !== fill) {
      cache.heatFill = fill;
      ui.campHeatFill.style.width = fill;
    }
    hud(ui.campLogs, `${camp.stack.logs}/${camp.logsDelivered}`, 'logs');
    hud(ui.campFish, `${camp.rack.fish}/${camp.food}`, 'fish');
    hud(ui.campWorkers, String(camp.workers.length), 'workers');
    const built = camp.tiles.filter((t) => t.built).length;
    hud(ui.campWall, `${built}/${ISO.wallCount}`, 'wall');
    hud(ui.campChill, camp.chill > 1 ? `🥶 ${Math.ceil(camp.chill)}` : '', 'chill');
    if (ui.campChill) ui.campChill.hidden = camp.chill <= 1;
    if (ui.campHeatMeter) ui.campHeatMeter.classList.toggle('low', camp.heat < 20);
    const hint =
      camp.phase !== 'running'
        ? ''
        : 'Tap to walk or work · Tap a pad to buy · Drag to pan';
    hud(ui.campHint, hint, 'hint');
    if (ui.campHint) ui.campHint.hidden = !hint;
    if (ui.campAlert) {
      if (alertTimer > 0) alertTimer -= 1 / 60;
      ui.campAlert.hidden = alertTimer <= 0;
    }
  }

  function syncLabels() {
    if (!scene || !ui.campLabels) return;
    for (const id of PAD_IDS) {
      const el = labels[id];
      const cost = padCost(camp, id);
      if (cost == null || ui.campScreen.hidden || id === 'wall') {
        el.hidden = true;
        continue;
      }
      const p = ISO.pads[id];
      const s = scene.project(p.x, 0.75, p.z);
      const ok = camp.money >= cost;
      const text = `${PAD_INFO[id].icon} ${cost}`;
      if (el.textContent !== text) el.textContent = text;
      el.hidden = false;
      el.className = `pad-label ${ok ? 'ok' : 'no'}`;
      el.dataset.pad = id;
      el.style.transform = `translate(-50%,-50%) translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px)`;
    }
    const el = labels.mark;
    const mi = markerTile(camp);
    if (mi == null || ui.campScreen.hidden) {
      el.hidden = true;
    } else {
      const t = camp.tiles[mi];
      const r = ISO.wallRadius - 1.35;
      const s = scene.project(Math.cos(t.angle) * r, 1.3, Math.sin(t.angle) * r);
      const text = camp.wallOrder != null ? '🧱 …' : `🧱 ${ISO.wallCost}`;
      if (el.textContent !== text) el.textContent = text;
      el.hidden = false;
      el.className = `pad-label wall ${camp.wallOrder != null ? 'no' : camp.money >= ISO.wallCost ? 'ok' : 'no'}`;
      el.dataset.pad = 'wall';
      el.style.transform = `translate(-50%,-50%) translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px)`;
    }
  }

  function drainEvents() {
    for (const e of drainIsoEvents(camp)) {
      switch (e.type) {
        case 'log':
          sound.hit(false);
          break;
        case 'fish':
        case 'stew':
          sound.catch();
          break;
        case 'pad':
        case 'feed':
          sound.hit(e.id === 'wall' || e.id === 'furnace' || e.id === 'worker');
          break;
        case 'wall':
        case 'repair':
        case 'work':
        case 'chop':
        case 'cast':
          sound.dig();
          break;
        case 'chopDone':
        case 'catch':
          sound.hit(false);
          break;
        case 'empty':
        case 'poor':
          sound.spook();
          break;
        case 'bear':
          sound.spook();
          alertTimer = 3;
          break;
        case 'hit':
        case 'break':
          sound.lost();
          alertTimer = 3;
          break;
        case 'over':
          sound.over();
          break;
        default:
          break;
      }
    }
  }

  function drawSnow(time) {
    if (!snowCtx || !ui.campSnow) return;
    snowCtx.clearRect(0, 0, cssW, cssH);
    snowCtx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const f of snow) {
      const y = (f.y + time * f.sp) % 100;
      const x = (f.x + Math.sin(time * 0.6 + f.ph) * 4 + time * 1.5) % 100;
      snowCtx.beginPath();
      snowCtx.arc((x / 100) * cssW, (y / 100) * cssH, f.r, 0, Math.PI * 2);
      snowCtx.fill();
    }
  }

  /** One frame of the camp screen. `paused` holds the world while an overlay is open. */
  function frame(dt, time, cosmetics, paused) {
    fit();
    if (!paused && camp.phase === 'running') {
      updateIsoCamp(camp, dt);
      // soft camera follow: when the hero walks far to the side, the view drifts with it
      if (gl) {
        const c = gl.cam;
        const h = camp.hero;
        const k = Math.min(1, dt * 1.8);
        let tx = c.tx;
        let tz = c.tz;
        if (h.x - tx > 6.5) tx += (h.x - tx - 6.5) * k;
        else if (tx - h.x > 6.5) tx -= (tx - h.x - 6.5) * k;
        if (h.z - tz > 5.0) tz += (h.z - tz - 5.0) * k;
        else if (tz - h.z > 5.0) tz -= (tz - h.z - 5.0) * k;
        if (tx !== c.tx || tz !== c.tz) gl.setView(tx, tz, c.zoom);
      }
    }
    drainEvents();
    if (!shown && camp.phase === 'over') {
      shown = true;
      if (onResult) onResult(camp.result);
      ui.campResult.hidden = false;
    }
    if (camp.phase === 'running') ui.campResult.hidden = true;
    if (scene) scene.render(camp, time, cosmetics && cosmetics.skin);
    syncHud();
    syncLabels();
    drawSnow(time);
  }

  function newCamp() {
    camp = createIsoCamp();
    shown = false;
    alertTimer = 0;
    cache.money = cache.heat = cache.logs = cache.fish = cache.workers = cache.wall = cache.chill = null;
    pointers.clear();
    keysDown.clear();
    ui.campResult.hidden = true;
    if (gl) gl.setView(HOME.tx, HOME.tz, HOME.zoom);
    if (onNewRun) onNewRun();
    sound.start();
  }

  function finishCamp() {
    finishIsoCamp(camp);
  }

  /** Result-screen reward: one demo ad doubles the haul. */
  function applyDoubleHaul() {
    if (!doubleHaul(camp)) return false;
    if (onResult) onResult(camp.result);
    return true;
  }

  function resetCamera() {
    if (gl) gl.setView(HOME.tx, HOME.tz, HOME.zoom);
  }

  function clearInput() {
    pointers.clear();
  }

  function canResume() {
    return camp.phase === 'running';
  }

  ui.campMenu.addEventListener('click', (ev) => {
    ev.currentTarget.blur();
    onOpenHub();
  });
  if (ui.campFinish) ui.campFinish.addEventListener('click', (ev) => { ev.currentTarget.blur(); finishCamp(); });
  ui.campAgainBtn.addEventListener('click', (ev) => { ev.currentTarget.blur(); newCamp(); });
  ui.campHubBtn.addEventListener('click', (ev) => { ev.currentTarget.blur(); onOpenHub(); });
  ui.campAdBtn.addEventListener('click', (ev) => { ev.currentTarget.blur(); pwa.hideInstallHint(); onOpenAd('double'); });
  if (ui.adSlotCamp) ui.adSlotCamp.addEventListener('click', () => onOpenAd('slot'));

  return {
    fit,
    frame,
    newCamp,
    finishCamp,
    applyDoubleHaul,
    resetCamera,
    clearInput,
    canResume,
    get run() {
      return camp;
    },
    scene,
    gl,
    get ok() {
      return Boolean(gl);
    },
  };
}
