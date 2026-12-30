// rules.js - the shared camp rules (fire, warmth, crew, nights, score, game over).
// No DOM and no timers here: every function is pure or mutates only the camp object,
// so the rules can be unit tested in Node.

export const CFG = Object.freeze({
  fireStart: 70,
  fireMax: 100,
  warmthStart: 100,
  warmthMax: 100,
  crewStart: 3,
  roundSeconds: 15,
  roundsPerNight: 3,
  firePerLog: 5,
  warmthPerFish: 7,
  // Fire burn rate per second on night n: base + step * (n - 1).
  fireDecayBase: 1.0,
  fireDecayStep: 0.42,
  // Warmth loss per second when the fire is low.
  warmthDecayBase: 0.9,
  warmthDecayStep: 0.25,
  // Warmth gained per second while the fire is strong (fire >= warmFire).
  warmthRegen: 1.2,
  // Below coldFire the crew loses warmth coldPenalty times faster.
  coldFire: 30,
  warmFire: 60,
  coldPenalty: 1.8,
});

export function clamp(value, lo, hi) {
  return value < lo ? lo : value > hi ? hi : value;
}

/** Fire lost per second on the given night (1-based). Grows every night. */
export function fireDecay(night) {
  return CFG.fireDecayBase + CFG.fireDecayStep * (night - 1);
}

/** Warmth lost per second (with a weak fire) on the given night. Grows every night. */
export function warmthDecay(night) {
  return CFG.warmthDecayBase + CFG.warmthDecayStep * (night - 1);
}

export function createCamp() {
  return {
    fire: CFG.fireStart,
    warmth: CFG.warmthStart,
    crew: CFG.crewStart,
    night: 1,
    score: 0,
    over: null, // null | 'fire' | 'frozen'
  };
}

/** Sets camp.over when a fail condition is met. Returns camp.over. */
export function checkGameOver(camp) {
  if (camp.over) return camp.over;
  if (camp.fire <= 0) camp.over = 'fire';
  else if (camp.warmth <= 0 || camp.crew <= 0) camp.over = 'frozen';
  return camp.over;
}

/** Advances the camp by dt seconds: fire burns down, warmth rises or falls. */
export function stepCamp(camp, dt) {
  if (camp.over || !(dt > 0)) return camp;
  camp.fire = clamp(camp.fire - fireDecay(camp.night) * dt, 0, CFG.fireMax);

  let change;
  if (camp.fire >= CFG.warmFire) {
    change = CFG.warmthRegen * dt;
  } else {
    let rate = warmthDecay(camp.night);
    if (camp.fire < CFG.coldFire) rate *= CFG.coldPenalty;
    change = -rate * dt;
  }
  camp.warmth = clamp(camp.warmth + change, 0, CFG.warmthMax);

  checkGameOver(camp);
  return camp;
}

/** Adds wood to the fire. Returns how much was actually gained (the rest is wasted at the cap). */
export function stokeFire(camp, amount) {
  if (camp.over || !(amount > 0)) return 0;
  const before = camp.fire;
  camp.fire = clamp(camp.fire + amount, 0, CFG.fireMax);
  return camp.fire - before;
}

/** Adds food warmth to the crew. Returns how much was actually gained. */
export function addWarmth(camp, amount) {
  if (camp.over || !(amount > 0)) return 0;
  const before = camp.warmth;
  camp.warmth = clamp(camp.warmth + amount, 0, CFG.warmthMax);
  return camp.warmth - before;
}

/** Loses crew members. Returns the crew left. */
export function loseCrew(camp, count = 1) {
  if (camp.over || !(count > 0)) return camp.crew;
  camp.crew = Math.max(0, camp.crew - count);
  checkGameOver(camp);
  return camp.crew;
}

/** A full night is done: score +1 and the next night begins. Returns false when the run is over. */
export function completeNight(camp) {
  if (camp.over) return false;
  camp.score += 1;
  camp.night += 1;
  return true;
}

/**
 * Task order for one night. Chop always comes first (stoke the fire for the night),
 * then fish and rescue in random order.
 */
export function makeNightPlan(rng = Math.random) {
  return rng() < 0.5 ? ['chop', 'fish', 'rescue'] : ['chop', 'rescue', 'fish'];
}
