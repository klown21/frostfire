// session.js - ties the camp rules and the mini-games into one playable run.
// Phases: title -> intro -> play -> (intro -> play)* -> dawn -> ... -> over.
// The UI only renders this state and sends taps, skips and time steps into it.

import {
  CFG,
  addWarmth,
  completeNight,
  createCamp,
  loseCrew,
  makeNightPlan,
  stepCamp,
  stokeFire,
} from './rules.js';
import {
  FISH,
  MINI,
  createChop,
  createFish,
  createRescue,
  tapChop,
  tapFish,
  tapRescue,
  updateChop,
  updateFish,
  updateRescue,
} from './minigames.js';

export const PHASE = Object.freeze({
  TITLE: 'title',
  INTRO: 'intro',
  PLAY: 'play',
  DAWN: 'dawn',
  OVER: 'over',
});

export const TIMING = Object.freeze({
  introSeconds: 1.15, // short task banner before a round starts
  dawnSeconds: 2.0, // breather between nights
  swapsPerNight: 1, // "swap task" button uses
});

function beginRound(s) {
  const kind = s.plan[s.roundIndex];
  const night = s.camp.night;
  if (kind === 'chop') s.round = createChop();
  else if (kind === 'fish') s.round = createFish(night);
  else s.round = createRescue();
  s.phase = PHASE.INTRO;
  s.timer = TIMING.introSeconds;
  s.timeLeft = CFG.roundSeconds;
  s.fx.push({ type: 'round', kind, night });
}

function nextNight(s) {
  s.plan = makeNightPlan(s.rng);
  s.roundIndex = 0;
  s.skipLeft = TIMING.swapsPerNight;
  beginRound(s);
}

function endRun(s) {
  s.phase = PHASE.OVER;
  s.round = null;
  s.fx.push({ type: 'over', cause: s.camp.over, score: s.camp.score });
}

export function createSession(opts = {}) {
  return {
    rng: opts.rng || Math.random,
    phase: PHASE.TITLE,
    camp: createCamp(),
    plan: [],
    roundIndex: 0,
    round: null,
    timer: 0,
    timeLeft: 0,
    skipLeft: 0,
    fx: [], // events for the UI (popups, particles, sounds); the UI drains this
  };
}

/** Starts a fresh run from the title screen or the game-over screen. */
export function startRun(s) {
  s.camp = createCamp();
  s.plan = makeNightPlan(s.rng);
  s.roundIndex = 0;
  s.skipLeft = TIMING.swapsPerNight;
  s.round = null;
  s.fx.length = 0;
  beginRound(s);
  return s;
}

/** Leaves the run and goes back to the camp hub (title screen). */
export function returnToTitle(s) {
  s.camp = createCamp();
  s.plan = [];
  s.roundIndex = 0;
  s.round = null;
  s.timer = 0;
  s.timeLeft = 0;
  s.skipLeft = 0;
  s.fx.length = 0;
  s.phase = PHASE.TITLE;
  return s;
}

/**
 * One extra rescue attempt (rewarded by an optional demo ad on the game-over screen).
 * Only works when the run is over. The night and the score stay; fire, warmth and crew
 * are refilled to their normal starting values and the current night starts again.
 * Returns false when the run is not over.
 */
export function reviveRun(s) {
  if (s.phase !== PHASE.OVER) return false;
  s.camp.fire = CFG.fireStart;
  s.camp.warmth = CFG.warmthStart;
  s.camp.crew = CFG.crewStart;
  s.camp.over = null;
  s.plan = makeNightPlan(s.rng);
  s.roundIndex = 0;
  s.skipLeft = TIMING.swapsPerNight;
  s.round = null;
  s.fx.length = 0;
  beginRound(s);
  return true;
}

/**
 * Ends the current task early (on demand swap). Returns false when the swap
 * is not allowed (not in play, or already used this night).
 */
export function skipRound(s) {
  if (s.phase !== PHASE.PLAY || s.skipLeft <= 0) return false;
  s.skipLeft -= 1;
  s.fx.push({ type: 'skip' });
  finishRound(s);
  return true;
}

function finishRound(s) {
  // Anyone still buried when the storm passes is pulled out by the others: no loss.
  if (s.round && s.round.kind === 'rescue') {
    for (const b of s.round.buried) s.fx.push({ type: 'rescued', x: b.x, y: b.y, auto: true });
    s.round.buried = [];
  }
  s.roundIndex += 1;
  if (s.roundIndex >= s.plan.length) {
    if (completeNight(s.camp)) {
      s.phase = PHASE.DAWN;
      s.timer = TIMING.dawnSeconds;
      s.round = null;
      s.fx.push({ type: 'night', score: s.camp.score, night: s.camp.night });
      return;
    }
  }
  beginRound(s);
}

function applyRound(s, dt, night) {
  const r = s.round;

  if (r.kind === 'chop') {
    updateChop(r, dt, night, s.rng);
    return;
  }

  if (r.kind === 'fish') {
    updateFish(r, dt, night);
    return;
  }

  const maxBuried = Math.min(MINI.rescue.maxBuried, s.camp.crew);
  const { spawned, lost } = updateRescue(r, dt, night, maxBuried, s.rng);
  for (const b of spawned) s.fx.push({ type: 'spawn', x: b.x, y: b.y });
  for (const b of lost) {
    s.fx.push({ type: 'lost', x: b.x, y: b.y });
    loseCrew(s.camp, 1);
    if (s.camp.over) return;
  }
}

/** Advances the whole run by dt seconds. */
export function update(s, dt) {
  if (!(dt > 0)) return;

  if (s.phase === PHASE.INTRO) {
    s.timer -= dt;
    if (s.timer <= 0) {
      s.timer = 0;
      s.phase = PHASE.PLAY;
    }
    return;
  }

  if (s.phase === PHASE.DAWN) {
    s.timer -= dt;
    if (s.timer <= 0) {
      s.timer = 0;
      nextNight(s);
    }
    return;
  }

  if (s.phase !== PHASE.PLAY) return;

  // The camp only burns while a task is being played, never during banners or dawn.
  const remaining = Math.max(0, s.timeLeft);
  const step = Math.min(dt, remaining);
  s.timeLeft = remaining - dt;

  stepCamp(s.camp, step);
  if (s.camp.over) {
    endRun(s);
    return;
  }

  applyRound(s, step, s.camp.night);
  if (s.camp.over) {
    endRun(s);
    return;
  }

  if (s.timeLeft <= 0) {
    s.timeLeft = 0;
    finishRound(s);
  }
}

/**
 * A tap at field position (x, y) during play. Returns a small result object
 * for sound and haptics, or null when the tap changed nothing.
 */
export function tap(s, x, y) {
  if (s.phase !== PHASE.PLAY || !s.round) return null;
  const r = s.round;
  const night = s.camp.night;

  if (r.kind === 'chop') {
    const hit = tapChop(r, x, y);
    if (!hit) return null;
    const gained = stokeFire(s.camp, hit.value);
    s.fx.push({ type: 'stoke', x: hit.x, y: hit.y, value: hit.value, gained, gold: hit.itemType === 'gold' });
    return { kind: 'chop', ...hit, gained };
  }

  if (r.kind === 'fish') {
    const res = tapFish(r, night);
    if (res.status === 'catch') {
      const gained = addWarmth(s.camp, res.value);
      s.fx.push({ type: 'warm', x: FISH.cx, y: FISH.cy + FISH.r, value: res.value, gained });
      return { kind: 'fish', caught: true, value: res.value, gained };
    }
    if (res.status === 'spook') {
      s.fx.push({ type: 'spook' });
      return { kind: 'fish', caught: false };
    }
    return null;
  }

  const res = tapRescue(r, x, y);
  if (!res) return null;
  if (res.status === 'rescued') {
    s.fx.push({ type: 'rescued', x: res.survivor.x, y: res.survivor.y });
    return { kind: 'rescue', rescued: true, id: res.survivor.id, x: res.survivor.x, y: res.survivor.y };
  }
  s.fx.push({ type: 'dig', x: res.survivor.x, y: res.survivor.y });
  return { kind: 'rescue', rescued: false, id: res.survivor.id, x: res.survivor.x, y: res.survivor.y };
}
