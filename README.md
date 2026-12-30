# 🔥 Frostfire

A short, hands-on icy survival game for the browser. One thumb, three mini-games, one camp to keep alive until dawn.

No ads, no purchases, no backend, no accounts. Plain HTML, CSS and JavaScript. Works on an iPhone in portrait and on a desktop with mouse and keyboard.

## How to play

Keep the **fire** (🔥) and the **crew's warmth** (🧣) above zero and survive as many nights as you can. Each night is three 15-second tasks:

| Task | What to do | What it feeds |
| --- | --- | --- |
| 🪓 **Chop wood** | Tap the falling logs. Gold logs are worth double. | Fire +5 per log (+10 gold) |
| 🎣 **Ice fish** | Tap when the fish swims through the glowing gate at the bottom of the hole. A tap too early spooks the fish. | Warmth +7 per fish |
| 🛟 **Rescue** | Tap (or drag over) a buried friend twice before the freeze ring runs out. | Keeps a crew member |

Rules in one breath:

- The fire burns down all the time during a task. A weak fire (below 60) drains warmth; a strong fire warms the crew; a fire below 30 drains warmth almost twice as fast.
- You lose when the fire dies, the warmth hits zero, or all three friends freeze.
- Chop always comes first in a night. Fish and rescue swap order.
- **Swap task** (once per night, bottom left, or the Space key) ends the current task early.
- A night is survived when all three tasks are done. Score = nights survived. Best score is saved on the device.
- Sound is off by default. Turn it on with the speaker button.

Keyboard: `Enter` starts or restarts, `Space` swaps the task. Mouse clicks do everything a tap does.

## Run it locally

```bash
node scripts/serve.mjs      # http://localhost:3000  (no dependencies to install)
npm test                    # node --test, no dependencies
```

`scripts/serve.mjs` serves `public/` as static files. Any static file server works.

## Project layout

```
public/                 the game (everything here is deployed)
  index.html            HUD, overlays, canvas
  styles.css            portrait phone layout, safe areas, overlays
  favicon.svg
  src/rules.js          camp rules: fire, warmth, crew, nights, score, game over
  src/minigames.js      pure state machines for chop, ice fish and rescue
  src/session.js        run flow: title -> banner -> play -> dawn -> ... -> over
  src/render.js         canvas drawing (one 100 x 155 unit field, scaled to fit)
  src/main.js           DOM sync, input, game loop, particles, popups
  src/audio.js          tiny WebAudio synth (no sound files)
  src/storage.js        best score and sound setting in localStorage
tests/                  node:test suites for rules, mini-games, session flow, storage
scripts/serve.mjs       zero-dependency static server
worker/index.js         Cloudflare Worker that serves public/ from env.ASSETS
freebuff-site.json      Sites manifest (worker + static assets)
```

## Tests

`npm test` runs 65 tests with Node's built-in test runner:

- `tests/rules.test.js` – fire decay, warmth thresholds, caps, crew loss, fail states, night ramp, night plans, scoring.
- `tests/minigames.test.js` – chop spawn/hit/miss, fish gate/catch/spook/anti-spam, rescue dig/cooldown/freeze limit.
- `tests/session.test.js` – task timer swaps, dawn, on-demand swap, fish and rescue through the session, fire and freeze game over, restart, and full bot-played runs that check the difficulty ramp.
- `tests/storage.test.js` – best score save/load, bad values, sound toggle, blocked storage.

## Tuning

All numbers live in `CFG` (`public/src/rules.js`) and `MINI` / `FISH` (`public/src/minigames.js`). Difficulty is a set of small formulas of the night number `n` (1-based), each with a floor so late nights stay fair.

A simulated run (bot that taps each log with probability `p` and times fish with the same care) lasts about:

| Attention | Nights survived | Run length |
| --- | --- | --- |
| 45% | ~1 | ~1.4 min |
| 60% | ~2 | ~2.2 min |
| 75% | ~4.5 | ~4.4 min |
| 90%+ | ~6 | ~5.8 min |

## v2 ideas

- Weather nights: a blizzard that hides logs, or a cold snap that doubles fire burn for one task.
- A polar bear task: tap to scare a bear away from the camp before it raids the fish.
- Camp upgrades between runs (bigger fire cap, a second swap, a lantern).
- Daily seed and a share card with your nights survived.
- Haptics on iOS where supported, and a small "how to play" replay of each task on first launch.
