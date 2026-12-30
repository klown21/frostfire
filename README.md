# 🔥 Frostfire

A short, hands-on icy survival game for the browser and the iPhone Home screen. One thumb, three mini-games, one camp to keep alive until dawn.

No ads, no purchases, no backend, no accounts. Plain HTML, CSS and JavaScript. Works on an iPhone in portrait and on a desktop with mouse and keyboard. It installs as a full-screen web app (home screen icon, no browser bars) and plays with no network after the first visit.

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

The bottom right corner shows the version and the mode: `v1.1.0 · App` when the game runs from the Home screen (or a native shell), `v1.1.0 · Browser` in a normal browser tab.

## Install on the iPhone Home screen

1. Open the game link in **Safari** on the iPhone (for example https://frostfire-udo7a6-preview.freebuff.site).
2. Tap the **Share** button (the square with the arrow up) in the toolbar.
3. Scroll down and tap **Add to Home Screen**.
4. Tap **Add**. The icon is a flame on snow and the name under it is **Frostfire**.
5. Open Frostfire from the Home screen. It starts full screen with no browser bars.

The first visit in Safari shows a short hint with these steps (Share, then Add to Home Screen). It shows once. It is hidden when the game already runs from the Home screen, and after the first run or after it is closed.

## Offline and updates

- `public/sw.js` is a service worker. On the first visit it caches every file of the game (the page, styles, scripts, manifest and icons).
- After that, every file comes from the cache. The game opens, starts and plays with no network.
- Cached files are stored without `content-encoding` / `content-length` / `vary`. A compressed host (Cloudflare sends zstd or gzip) hands the worker an already decoded body with the compression header still on it. Stored as is, the browser would decode the body a second time when the worker returns the page and the reload would fail. `tests/pwa.test.js` guards this.
- When a new version is deployed, the new worker downloads in the background and waits. The game shows a note: **Update ready**. The new version starts on the next launch (close the app and open it again). Tapping the note reloads at once.
- The note never reloads the page by itself, so a run is never lost.
- After you change anything in `public/`, run `npm run stamp`. It writes a fingerprint of the files into `sw.js`, so every device sees that a new version is ready. `tests/pwa.test.js` fails when the fingerprint or the file list is out of date. Bump `APP_VERSION` (`public/src/version.js`) and `VERSION` (`public/sw.js`) for a new release.

## Run it locally

```bash
node scripts/serve.mjs      # http://localhost:3000  (no dependencies to install)
npm test                    # node --test, no dependencies
npm run stamp               # write the file fingerprint into public/sw.js (after any change in public/)
npm run icons               # redraw the PNG icons in public/icons/ (rarely needed)
```

`scripts/serve.mjs` serves `public/` as static files. Any static file server works (HTTPS or localhost is needed for the service worker). The service worker and the Home screen install need HTTPS (or `localhost`).

## Project layout

```
public/                 the game (everything here is deployed)
  index.html            HUD, overlays, canvas, iOS meta tags, install hint, update note
  styles.css            portrait phone layout, safe areas, full-screen fixes, overlays
  manifest.webmanifest  web app manifest: name, colors, standalone, portrait, icons
  sw.js                 service worker: caches the whole shell, offline play, updates
  favicon.svg
  icons/                icon-192.png, icon-512.png, *-maskable.png, apple-touch-icon.png (180)
  src/rules.js          camp rules: fire, warmth, crew, nights, score, game over
  src/minigames.js      pure state machines for chop, ice fish and rescue
  src/session.js        run flow: title -> banner -> play -> dawn -> ... -> over
  src/version.js        APP_NAME and APP_VERSION (shown in the game, matches sw.js)
  src/pwa.js            browser glue: app/browser mode, Home screen hint, service worker, update note
  src/render.js         canvas drawing (one 100 x 155 unit field, scaled to fit)
  src/main.js           DOM sync, input, game loop, particles, popups
  src/audio.js          tiny WebAudio synth (no sound files)
  src/storage.js        best score, sound setting and hint flag in localStorage
tests/                  node:test suites for rules, mini-games, session flow, storage, PWA
scripts/serve.mjs       zero-dependency static server
scripts/make-icons.mjs  draws the PNG icons (no dependencies, plain Node)
scripts/stamp-sw.mjs    fingerprints public/ and writes BUILD into sw.js
worker/index.js         Cloudflare Worker that serves public/ from env.ASSETS
freebuff-site.json      Sites manifest (worker + static assets)
```

## Native wrapper (future App Store app)

Nothing in the game has to be rewritten for a native wrapper. A wrapper (for example a WKWebView shell or Capacitor) only has to show the files in `public/` and set one flag:

- **Files:** ship `public/` inside the app bundle and load `index.html` from there. No server, no network, no API.
- **Tell the shell it is an app:** set `window.__FROSTFIRE_NATIVE__ = true` before the page scripts run (or use Capacitor, which `pwa.js` detects through `Capacitor.isNativePlatform()`). The version label then shows `App`, and the Home screen hint and the service worker stay off (the files are already local).
- **What the wrapper provides:** the WebView (WKWebView on iOS), the app icon (use `icons/icon-512.png`, 1024 px source available from `npm run icons` if needed), a launch screen in `#071226`, and the full-screen/notch settings of the wrapper. In a native WebView the body is already fixed to the full screen; `env(safe-area-inset-*)` still applies.
- **Storage:** `src/storage.js` uses `localStorage`, which WKWebView supports. Best score, sound setting and the hint flag carry over as they are.
- **Sound:** `src/audio.js` uses WebAudio and starts after a tap, so no audio permission work is needed on iOS.
- **Game logic:** `rules.js`, `minigames.js`, `session.js` and `version.js` are plain JavaScript with no DOM, no storage and no timers. They can also run in a native JS runtime or in tests outside the browser. The browser parts (`main.js`, `render.js`, `pwa.js`, `audio.js`, `storage.js`) are kept apart from them; `tests/pwa.test.js` checks that the logic modules never import the browser modules.
- **Not included yet:** haptics, App Store assets (screenshots, privacy answers), push or analytics. The app collects no data and makes no network calls during play, so the App Store privacy answer is "no data collected".

## Tests

`npm test` runs 83 tests with Node's built-in test runner:

- `tests/rules.test.js` – fire decay, warmth thresholds, caps, crew loss, fail states, night ramp, night plans, scoring.
- `tests/minigames.test.js` – chop spawn/hit/miss, fish gate/catch/spook/anti-spam, rescue dig/cooldown/freeze limit.
- `tests/session.test.js` – task timer swaps, dawn, on-demand swap, fish and rescue through the session, fire and freeze game over, restart, and full bot-played runs that check the difficulty ramp.
- `tests/storage.test.js` – best score save/load, bad values, sound toggle, Home screen hint flag, blocked storage.
- `tests/pwa.test.js` – manifest fields, icon files and their real pixel sizes, iOS meta tags, full-screen CSS fixes, service worker file list / version / fingerprint / handlers, game-logic purity, and the mode / hint decisions for iPhone Safari.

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
