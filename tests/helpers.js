// Shared test helpers: a deterministic rng and a careful "bot" player.
import { PHASE, update, tap } from '../public/src/session.js';
import { FISH, angleDiff } from '../public/src/minigames.js';

export const DT = 1 / 60;

/** rng that always returns `value`. */
export const fixed = (value) => () => value;

/** rng that returns the given values in order, then repeats the last one. */
export function seq(...values) {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
}

/** Seeded rng (mulberry32) so bot runs are repeatable. */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * One frame of a careful player: advance time, then tap with good timing.
 * fishSkill = 1 means "tap as soon as the fish enters the gate";
 * smaller values wait until the fish is deeper inside the gate.
 */
export function botTick(s, opts = {}) {
  const { fishSkill = 1, chop = true, fish = true, rescue = true } = opts;
  update(s, DT);
  if (s.phase !== PHASE.PLAY) return;
  const r = s.round;

  if (r.kind === 'chop' && chop) {
    for (const item of [...r.items]) tap(s, item.x, item.y);
  } else if (r.kind === 'fish' && fish) {
    const inGate = Math.abs(angleDiff(r.angle, FISH.zone)) <= r.zoneHalf * fishSkill;
    if (r.cooldown <= 0 && inGate) tap(s, FISH.cx, FISH.cy + FISH.r);
  } else if (r.kind === 'rescue' && rescue) {
    for (const b of [...r.buried]) tap(s, b.x, b.y);
  }
}

/** Advances the intro banner until the round is in play. Returns false if it is not. */
export function enterPlay(s, maxSeconds = 3) {
  let t = 0;
  while (s.phase === PHASE.INTRO && t < maxSeconds) {
    update(s, DT);
    t += DT;
  }
  return s.phase === PHASE.PLAY;
}

/** Plays a session with the bot until `until(s)` is true or maxSeconds pass. Returns seconds played. */
export function runBot(s, until, maxSeconds = 60, opts = {}) {
  let t = 0;
  while (!until(s) && t < maxSeconds) {
    botTick(s, opts);
    t += DT;
  }
  return t;
}

/** Advances a session with no input until `until(s)` is true or maxSeconds pass. */
export function runIdle(s, until, maxSeconds = 300, dt = DT) {
  let t = 0;
  while (!until(s) && t < maxSeconds) {
    update(s, dt);
    t += dt;
  }
  return t;
}
