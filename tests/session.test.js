import test from 'node:test';
import assert from 'node:assert/strict';

import { CFG, fireDecay } from '../public/src/rules.js';
import { FISH, MINI } from '../public/src/minigames.js';
import { PHASE, TIMING, createSession, skipRound, startRun, tap, update } from '../public/src/session.js';
import { DT, botTick, enterPlay, fixed, runBot, runIdle, seeded, seq } from './helpers.js';

const close = (actual, expected, eps = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= eps, `expected ${actual} to be close to ${expected}`);

function newRun(rng = fixed(0.2)) {
  const s = createSession({ rng });
  startRun(s);
  return s;
}

// ---------------------------------------------------------------- flow

test('the session waits on the title screen until a run starts', () => {
  const s = createSession({ rng: fixed(0.2) });
  assert.equal(s.phase, PHASE.TITLE);
  assert.equal(s.camp.score, 0);
  update(s, 5);
  assert.equal(s.phase, PHASE.TITLE);
  assert.equal(tap(s, 50, 60), null);
  assert.equal(skipRound(s), false);
});

test('a run starts on night 1 with chop first, a banner, then play', () => {
  const s = newRun();
  assert.equal(s.phase, PHASE.INTRO);
  assert.deepEqual(s.plan, ['chop', 'fish', 'rescue']);
  assert.equal(s.round.kind, 'chop');
  assert.equal(s.timer, TIMING.introSeconds);
  assert.equal(s.camp.fire, CFG.fireStart);
  assert.equal(s.skipLeft, 1);

  assert.equal(enterPlay(s), true, 'intro ends in play');
  assert.equal(s.phase, PHASE.PLAY);
  assert.equal(s.timeLeft, CFG.roundSeconds);
});

test('the camp does not burn during the task banner', () => {
  const s = newRun();
  update(s, TIMING.introSeconds - 0.01);
  assert.equal(s.phase, PHASE.INTRO);
  assert.equal(s.camp.fire, CFG.fireStart);
  assert.equal(s.camp.warmth, CFG.warmthStart);
  assert.equal(tap(s, 50, 60), null, 'taps are ignored during the banner');
});

test('fire burns during play and a tap on a log feeds the fire', () => {
  const s = newRun();
  enterPlay(s);

  // wait for the first log to appear
  for (let i = 0; i < 60 && s.round.items.length === 0; i++) update(s, DT);
  const log = s.round.items[0];
  assert.ok(log, 'a log spawned');

  const before = s.camp.fire;
  const res = tap(s, log.x, log.y);
  assert.equal(res.kind, 'chop');
  assert.equal(res.gained, CFG.firePerLog);
  close(s.camp.fire, before + CFG.firePerLog);
  assert.ok(s.fx.some((e) => e.type === 'stoke' && e.value === CFG.firePerLog));
});

test('wood gathered at a full fire is wasted, not overfilled', () => {
  const s = newRun();
  enterPlay(s);
  for (let i = 0; i < 60 && s.round.items.length === 0; i++) update(s, DT);
  s.camp.fire = 98;
  const log = s.round.items[0];
  const res = tap(s, log.x, log.y);
  assert.equal(res.kind, 'chop');
  assert.equal(res.gained, 2);
  assert.equal(s.camp.fire, CFG.fireMax);
});

test('the task timer swaps to the next mini-game: chop, fish, rescue, then dawn', () => {
  const s = newRun(fixed(0.2));
  const rounds = { chop: false, fish: false }; // the bot only plays rescue
  enterPlay(s);

  runBot(s, (x) => x.phase !== PHASE.PLAY, 16, rounds);
  assert.equal(s.phase, PHASE.INTRO);
  assert.equal(s.round.kind, 'fish', 'task 2 is fish');

  enterPlay(s);
  runBot(s, (x) => x.phase !== PHASE.PLAY, 16, rounds);
  assert.equal(s.round.kind, 'rescue', 'task 3 is rescue');

  enterPlay(s);
  runBot(s, (x) => x.phase !== PHASE.PLAY, 16, rounds);
  assert.equal(s.phase, PHASE.DAWN, 'all three tasks done: dawn');
  assert.equal(s.camp.score, 1, 'night 1 survived');
  assert.equal(s.camp.night, 2);
  assert.ok(s.fx.some((e) => e.type === 'night' && e.score === 1));
});

test('dawn leads to the next night with fresh tasks and a fresh swap', () => {
  const s = newRun(fixed(0.2));
  const rounds = { chop: false, fish: false };
  enterPlay(s);
  runBot(s, (x) => x.phase !== PHASE.PLAY, 16, rounds);
  enterPlay(s);
  runBot(s, (x) => x.phase !== PHASE.PLAY, 16, rounds);
  enterPlay(s);
  runBot(s, (x) => x.phase !== PHASE.PLAY, 16, rounds);
  assert.equal(s.phase, PHASE.DAWN);

  // the camp rests during dawn
  const fireAtDawn = s.camp.fire;
  update(s, TIMING.dawnSeconds / 2);
  assert.equal(s.phase, PHASE.DAWN);
  assert.equal(s.camp.fire, fireAtDawn);

  update(s, TIMING.dawnSeconds / 2 + 0.01);
  assert.equal(s.phase, PHASE.INTRO);
  assert.equal(s.camp.night, 2);
  assert.equal(s.round.kind, 'chop');
  assert.equal(s.skipLeft, 1);
});

test('the second night burns faster than the first', () => {
  const s = newRun(fixed(0.2));
  const rounds = { chop: false, fish: false };
  enterPlay(s);

  const fire0 = s.camp.fire;
  update(s, 1); // nobody chops
  const lostNight1 = fire0 - s.camp.fire;
  close(lostNight1, fireDecay(1), 1e-6);

  runBot(s, (x) => x.phase === PHASE.DAWN, 80, rounds);
  assert.equal(s.phase, PHASE.DAWN);
  update(s, TIMING.dawnSeconds + 0.01);
  assert.equal(enterPlay(s), true);
  assert.equal(s.camp.night, 2);
  assert.equal(s.round.kind, 'chop');

  const before = s.camp.fire;
  update(s, 1); // nobody chops again
  const lostNight2 = before - s.camp.fire;
  close(lostNight2, fireDecay(2), 1e-6);
  assert.ok(lostNight2 > lostNight1, 'night 2 burns more fire than night 1');
});

// ---------------------------------------------------------------- on-demand swap

test('swap ends the current task on demand, once per night', () => {
  const s = newRun(fixed(0.2)); // chop -> fish -> rescue
  enterPlay(s);
  assert.equal(s.skipLeft, 1);

  assert.equal(skipRound(s), true);
  assert.equal(s.skipLeft, 0);
  assert.equal(s.phase, PHASE.INTRO);
  assert.equal(s.round.kind, 'fish', 'jumped straight to the next task');

  assert.equal(enterPlay(s), true);
  assert.equal(skipRound(s), false, 'only one swap per night');
  assert.equal(s.phase, PHASE.PLAY);

  // not allowed outside play either
  const t = newRun();
  assert.equal(skipRound(t), false, 'not during the banner');
});

test('swapping on the last task ends the night', () => {
  const s = newRun(fixed(0.2)); // chop -> fish -> rescue
  enterPlay(s);
  runIdle(s, (x) => x.phase !== PHASE.PLAY, 16); // chop times out
  assert.equal(s.round.kind, 'fish');
  enterPlay(s);
  runIdle(s, (x) => x.phase !== PHASE.PLAY, 16); // fish times out
  assert.equal(s.round.kind, 'rescue');
  enterPlay(s);
  assert.equal(s.skipLeft, 1, 'the swap was not used yet');
  assert.equal(skipRound(s), true);
  assert.equal(s.phase, PHASE.DAWN);
  assert.equal(s.camp.score, 1);
  assert.equal(s.camp.crew, 3);
});

// ---------------------------------------------------------------- fish and rescue through the session

test('a fish caught in the gate warms the crew', () => {
  const s = newRun(fixed(0.8)); // chop -> rescue -> fish
  enterPlay(s);
  skipRound(s); // -> rescue
  enterPlay(s);
  skipRound(s); // not allowed (already used) -> stay in rescue; play it out
  assert.equal(s.phase, PHASE.PLAY);
  runBot(s, (x) => x.phase !== PHASE.PLAY, 16, {}); // rescue ends -> fish
  assert.equal(s.round.kind, 'fish');
  enterPlay(s);

  s.camp.warmth = 60;
  // advance until the fish is inside the gate
  let guard = 0;
  while (s.round.cooldown > 0 && guard++ < 100) update(s, DT);
  while (Math.abs(s.round.angle - FISH.zone) > s.round.zoneHalf * 0.5 && guard++ < 1000) update(s, DT);
  s.camp.warmth = 60; // remove the effect of regen while waiting
  const res = tap(s, FISH.cx, FISH.cy + FISH.r);
  assert.equal(res.kind, 'fish');
  assert.equal(res.caught, true);
  assert.equal(res.value, CFG.warmthPerFish);
  assert.ok(Math.abs(s.camp.warmth - (60 + CFG.warmthPerFish)) < 1.5);
});

test('a rescue task: tapping twice saves a friend, and the crew is kept', () => {
  const s = newRun(fixed(0.8)); // chop -> rescue -> fish
  enterPlay(s);
  skipRound(s); // -> rescue
  enterPlay(s);

  for (let i = 0; i < 60 && s.round.buried.length === 0; i++) update(s, DT);
  const b = s.round.buried[0];
  assert.ok(b, 'a friend is buried');
  assert.equal(s.camp.crew, 3);

  assert.equal(tap(s, b.x, b.y - 4).rescued, false);
  update(s, MINI.rescue.tapCooldown + 0.02);
  assert.equal(tap(s, b.x, b.y - 4).rescued, true);
  assert.equal(s.round.rescued, 1);

  // the others keep being rescued by the bot until the task ends: nobody is lost
  const rescueRound = s.round;
  assert.equal(rescueRound.lost, 0, 'nobody lost so far');
  runBot(s, (x) => x.phase !== PHASE.PLAY, 16, {});
  assert.equal(rescueRound.lost, 0, 'nobody was lost during the task');
  assert.equal(s.camp.crew, 3);
  assert.equal(s.phase, PHASE.INTRO);
});

test('a friend who freezes in the snow costs one crew member', () => {
  const s = newRun(fixed(0.8)); // chop -> rescue -> fish
  enterPlay(s);
  skipRound(s);
  enterPlay(s);

  for (let i = 0; i < 60 && s.round.buried.length === 0; i++) update(s, DT);
  assert.equal(s.round.buried.length, 1);
  // stand still until that friend freezes (but less than the task timer)
  runIdle(s, (x) => x.camp.crew < 3, 8, DT);
  assert.equal(s.camp.crew, 2);
  assert.ok(s.fx.some((e) => e.type === 'lost'));
  assert.equal(s.phase, PHASE.PLAY, 'the run goes on with two crew');
});

test('when the last crew member freezes the run is over', () => {
  const s = newRun(fixed(0.8)); // chop -> rescue -> fish
  enterPlay(s);
  skipRound(s);
  enterPlay(s);
  s.camp.crew = 1;

  for (let i = 0; i < 60 && s.round.buried.length === 0; i++) update(s, DT);
  runIdle(s, (x) => x.phase !== PHASE.PLAY, 8, DT);

  assert.equal(s.camp.crew, 0);
  assert.equal(s.camp.over, 'frozen');
  assert.equal(s.phase, PHASE.OVER);
  assert.ok(s.fx.some((e) => e.type === 'over' && e.cause === 'frozen'));
});

test('friends still buried when the storm passes are saved, not lost', () => {
  const s = newRun(fixed(0.8)); // chop -> rescue -> fish
  enterPlay(s);
  skipRound(s);
  enterPlay(s);

  // fast-forward to just before the rescue task ends, with a fresh survivor that has no time to freeze
  update(s, CFG.roundSeconds - 0.05);
  const before = s.camp.crew;
  update(s, 0.1);
  assert.equal(s.camp.crew, before, 'no crew lost at the task boundary');
  assert.equal(s.round.kind, 'fish', 'moved on to the next task');
  assert.ok(s.fx.some((e) => e.type === 'rescued' && e.auto === true));
});

// ---------------------------------------------------------------- game over

test('an idle player loses the crew in the snow on night 1', () => {
  const s = newRun();
  const played = runIdle(s, (x) => x.phase === PHASE.OVER, 200);
  assert.equal(s.phase, PHASE.OVER);
  assert.equal(s.camp.over, 'frozen');
  assert.equal(s.camp.crew, 0, 'all three friends froze in the snow');
  assert.ok(played > 30 && played < 60, `an idle run should last 30-60s, lasted ${played.toFixed(1)}s`);
  assert.ok(s.fx.some((e) => e.type === 'over' && e.cause === 'frozen'));
  assert.equal(s.round, null);

  // frozen state: nothing moves any more
  const frozen = { ...s.camp };
  update(s, 5);
  assert.equal(tap(s, 50, 60), null);
  assert.equal(skipRound(s), false);
  assert.deepEqual(s.camp, frozen);
});

test('a player who saves the crew but never feeds the fire loses the fire', () => {
  const s = createSession({ rng: seeded(3) });
  startRun(s);
  let t = 0;
  while (s.phase !== PHASE.OVER && t < 60 * 5) {
    botTick(s, { chop: false, fish: false, rescue: true });
    t += DT;
  }
  assert.equal(s.phase, PHASE.OVER);
  assert.equal(s.camp.over, 'fire');
  assert.equal(s.camp.crew, 3, 'the crew was rescued every time');
  assert.ok(s.camp.score <= 1, 'the fire dies on night 2 at the latest');
  assert.ok(t > 20 && t < 120, `should take about a minute, took ${t.toFixed(1)}s`);
});

test('everyone freezes when warmth runs out even if the fire still burns', () => {
  const s = newRun();
  enterPlay(s);
  s.camp.fire = 25;
  s.camp.warmth = 1;

  runIdle(s, (x) => x.phase !== PHASE.PLAY, 5);

  assert.equal(s.camp.over, 'frozen');
  assert.ok(s.camp.fire > 0, 'the fire was still burning');
  assert.equal(s.phase, PHASE.OVER);
  assert.equal(s.camp.score, 0);
});

test('a fresh run can be started again after game over', () => {
  const s = newRun();
  runIdle(s, (x) => x.phase === PHASE.OVER, 200);
  assert.equal(s.phase, PHASE.OVER);

  startRun(s);
  assert.equal(s.phase, PHASE.INTRO);
  assert.equal(s.camp.over, null);
  assert.equal(s.camp.fire, CFG.fireStart);
  assert.equal(s.camp.crew, 3);
  assert.equal(s.camp.score, 0);
  assert.equal(s.camp.night, 1);
});

// ---------------------------------------------------------------- balance and full runs

test('a careful player survives several nights, then the ramp ends the run', () => {
  const s = createSession({ rng: seeded(7) });
  startRun(s);

  let sawDawn = 0;
  let lastScore = 0;
  let t = 0;
  const maxTicks = 60 * 60 * 20; // 20 simulated minutes
  while (s.phase !== PHASE.OVER && t < maxTicks) {
    botTick(s, { fishSkill: 1 });
    if (s.phase === PHASE.DAWN) sawDawn = Math.max(sawDawn, s.camp.score);
    lastScore = s.camp.score;
    t += DT;
  }

  assert.equal(s.phase, PHASE.OVER, 'even a careful player is beaten in the end');
  assert.equal(s.camp.score, lastScore);
  assert.ok(sawDawn >= 4, `a careful player should survive at least 4 full nights, got ${sawDawn}`);
  assert.ok(s.camp.score <= 13, `the run should not run away, got ${s.camp.score} nights`);
  assert.ok(t < 60 * 12, `a perfect run should stay under 12 minutes, was ${(t / 60).toFixed(1)} min`);
});

test('night 1 is forgiving: a careful player ends it with fire and warmth high', () => {
  const s = createSession({ rng: seeded(11) });
  startRun(s);
  runBot(s, (x) => x.phase === PHASE.DAWN, 90, { fishSkill: 1 });

  assert.equal(s.phase, PHASE.DAWN);
  assert.equal(s.camp.score, 1);
  assert.ok(s.camp.fire >= 55, `fire after night 1: ${s.camp.fire.toFixed(1)}`);
  assert.ok(s.camp.warmth >= 70, `warmth after night 1: ${s.camp.warmth.toFixed(1)}`);
  assert.equal(s.camp.crew, 3);
});

test('a sloppy player on night 1 can still pass but loses ground', () => {
  const s = createSession({ rng: seeded(5) });
  startRun(s);
  // Only rescue is played well; chop and fish are ignored.
  runBot(s, (x) => x.phase === PHASE.DAWN || x.phase === PHASE.OVER, 90, { chop: false, fish: false });
  assert.equal(s.phase, PHASE.DAWN, 'ignoring chop and fish on night 1 is survivable');
  assert.ok(s.camp.fire < 55, 'but the fire is low');
});

test('doing nothing in a task never rewards the player', () => {
  const s = newRun(seq(0.2));
  enterPlay(s);
  const resBefore = { ...s.camp };
  runIdle(s, (x) => x.phase !== PHASE.PLAY, 16);
  assert.equal(s.camp.score, resBefore.score);
  assert.ok(s.camp.fire < resBefore.fire);
  assert.equal(s.camp.crew, resBefore.crew);
});

test('a full careful run reaches dawn repeatedly with consistent scoring', () => {
  const s = createSession({ rng: seeded(21) });
  startRun(s);
  const dawnScores = [];
  let guard = 0;
  while (s.phase !== PHASE.OVER && guard++ < 60 * 60 * 8) {
    botTick(s, { fishSkill: 0.9 });
    if (s.phase === PHASE.DAWN && dawnScores[dawnScores.length - 1] !== s.camp.score) dawnScores.push(s.camp.score);
  }
  assert.ok(dawnScores.length >= 3, `expected several dawns, got ${dawnScores}`);
  dawnScores.forEach((score, i) => assert.equal(score, i + 1, 'each dawn adds exactly one night'));
  assert.equal(s.camp.score, Math.max(...dawnScores));
});
