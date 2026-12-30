# 🔥 Frostfire

A short, hands-on icy survival game for the browser and the iPhone Home screen. One thumb, three mini-games, one camp to keep alive until dawn.

Version 1.3 makes the **snow rescue** the default experience: the game opens straight into playable action on one continuous snow map. You drive a plow with tap or drag, it clears a persistent trail, you load people and resource crates by driving close, drive back to camp to unload and warm them, build a camp heater after three crates arrive, and get all six people to safety before the timer ends. The camp hub (camp emergency, snow road trip, camp upgrades, mock store and mock ads) sits behind the ☰ menu. The store and the ads are a demo only: mock items, mock prices, mock ad panel, local state, no real money.

Version 1.2 added the **snow road trip** beside the camp, **three camp upgrades** and the **mock store and ad interface**. Both the road trip and the camp emergency are still in the game, behind the ☰ menu on the rescue screen.

No backend, no accounts, no network calls during play. Plain HTML, CSS and JavaScript. Works on an iPhone in portrait and on a desktop with mouse and keyboard. It installs as a full-screen web app (home screen icon, no browser bars) and plays with no network after the first visit.

> **Note for the real iOS app:** the mock ads and the mock store in this version are a design prototype only. The real iOS version must sell digital items (camp skins, alternate vehicles, ad removal, any paid ad-free option) through **Apple in-app purchase** (StoreKit), as the App Store rules require. It must also use a real, consent-managed ad SDK for any real ads. This prototype has neither.

## How to play: snow rescue (the default screen)

The game opens on the rescue map with the timer held. Nothing moves and the timer does not tick until your first input.

- **Drive:** tap or drag anywhere on the snow to drive toward that point (one thumb). Keyboard: arrows or WASD.
- **Trail:** the plow clears the snow around it. The cleared trail stays for the whole run and is a little faster (12%).
- **People:** drive close to a waiting person (pulsing ring, warmth bar above the head) to load them. The plow carries two people at a time. Waiting people get colder; at zero warmth they freeze (ice block) and cannot be rescued.
- **Camp:** drive back into the camp circle to unload. People walk to a seat by the fire and warm up again. Everyone already safe stays safe.
- **Crates:** drive over a resource crate (wood, food, medicine) to load it (two at a time) and bring it to camp. The third delivered crate builds the **camp heater**; rescued people then warm up 1.5 times faster.
- **Win:** all six people are safe before the 150 s storm timer ends. Score = 100 per person + 25 per crate + 150 for the heater + a time bonus (up to 60). The reward is the delivered crates plus a small bonus (+2 wood, +1 food) and goes to the camp supplies.
- **Loss:** the timer runs out. No reward; people already saved stay saved. The result screen shows the score, the reward and the mock purchase state.
- **Camera:** follows the plow. Trees and rocks are sorted by depth, so they hide what is behind them. People, crates, the fire, the heater, the plow blade spray and the snow all move.
- **☰ menu:** pauses the rescue and opens the camp hub: **Resume rescue**, **Start camp emergency**, **Store (demo)**, **Snow road trip**, supplies, the three upgrades and the rewarded demo ad.

## Camp emergency (behind the ☰ menu)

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

The bottom right corner shows the version and the mode: `v1.3.0 · App` when the game runs from the Home screen (or a native shell), `v1.3.0 · Browser` in a normal browser tab.

## Camp hub, snow road trip and upgrades

The camp emergency (chop, fish, rescue) is unchanged and stays fully playable from the ☰ menu (**Start camp emergency**). A full camp-emergency run earns supplies: wood, food and medicine.

**Snow road trip** (from the ☰ menu camp hub, then back to the menu):

- A snowy road runs from the camp (dist 0) to a rescue site (dist 260) and back. Two warming tents stand at dist 90 and dist 176.
- **Outbound:** steer past 3 snow drifts. At the site the vehicle stops for 1.2 s and loads survivors (one per bed level) and cargo (wood 3, food 2, medicine 1, capped by storage slots).
- **Homeward:** survivors and cargo have freeze bars. The tent zones warm them again (the fire pit upgrade warms faster). If every survivor freezes, or the 90 s storm timer runs out, the trip is lost. Cargo that freezes is dropped; the survivors can still make it home.
- **Hazards:** a drift slows the vehicle for 1.1 s and adds 1.5 s to the score penalty. A slide pushes the vehicle sideways for 0.8 s and adds 0.8 s. A stalled car takes one cargo unit, or adds 2 s when the vehicle is empty. No hazard ends the trip at once.
- **Cargo weight:** each cargo unit lowers the top speed by 5.5% (floor 55%).
- **Controls:** hold the left or right half of the road canvas to steer (one thumb). Hold **Boost** or **Brake** for speed. Keyboard: arrows or WASD (← → steer, ↑ boost, ↓ brake). The **←** button turns back to camp.
- **Result screen:** shows "Rescued!" (or why the trip was lost), the trip score, rescued count, crates delivered, time, and the hauled supplies. A rescue adds the delivered supplies to the camp.

**Camp upgrades (three only)** on the camp hub, bought with hauled supplies and saved on the device:

| Upgrade | Effect (trip only) |
| --- | --- |
| 🛏️ Beds | +1 survivor slot per level (max 2) |
| 📦 Storage | +2 cargo slots per level (max 2) |
| 🔥 Fire pit | +25% warming station rate per level (max 2) |

The upgrades never change the camp-emergency rules or tuning (`CFG`), and the core survival game is fully playable with no supplies, no upgrades and nothing bought.

## Store, mock ads and run summary (demo only)

- **Store (demo)** on the camp hub: camp skins (Ember default, Aurora, Polar), alternate vehicles (Snowcat default, Husky sled, Ice crawler) and a one-time Remove ads item. Every price is a mock number, every row says demo, and buying only changes local state. Cosmetics change colours and the drawn vehicle; they never change game numbers.
- **Rewarded ad button** (optional, player taps it): on the camp hub and on the trip result it gives bonus supplies (+3 wood, +2 food, +1 medicine). On the rescue result it gives one extra rescue attempt: +45 s on the timer and frozen people thaw back to waiting; everyone already safe stays safe. On the camp-emergency run summary it gives one extra rescue attempt: the same night restarts with full fire, warmth and crew, and the night score is kept. A **mock ad panel** shows a 5-second countdown, then the close button works.
- **Ad slot:** a mock banner that shows **only between completed runs** (the rescue-result screen, the trip-result screen and the run summary after a camp emergency) and never during play or an active rescue run, trip or emergency. The rule lives in `monetize.js` (`adSlotAllowed`, `rewardedAdAllowed`) and the shell checks it before any ad panel opens. A hard test fails if an ad could show mid-run, mid-trip or mid-rescue.
- **Run summary:** the game-over screen shows the nights survived, the run reward, the mock purchase state, the rewarded-ad button and the ad slot.
- **Remove ads (demo):** turns off the ad slot and the rewarded ad buttons.
- **No network, no real ad network, no payment service, no spending.** There are no third-party scripts and no requests. Ads and purchases change local state only.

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
- After you change anything in `public/`, run `npm run stamp`. It writes a fingerprint of the files into `sw.js`, so every device sees that a new version is ready. `tests/pwa.test.js` fails when the fingerprint or the file list is out of date. Bump `APP_VERSION` (`public/src/version.js`) and `VERSION` (`public/sw.js`) for a new release. (v1.3.0: 25 shell files.)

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
  src/camp.js           camp supplies, three upgrades, run reward, trip slots (pure)
  src/expedition.js     snow road trip rules: road, hazards, cargo weight, freeze, score (pure)
  src/rescue.js         snow rescue rules: map, plow, snow trail grid, people, crates, camp, heater, timer (pure)
  src/monetize.js       mock store, mock ad panel, ad-placement rules, run summary (pure)
  src/rescue-render.js  2.5D canvas drawing for the rescue map: camera, trail, depth, occlusion, animation
  src/rescue-shell.js   browser shell for the rescue screen: canvas fit, tap/drag input, HUD, result panel
  src/trip-render.js    canvas drawing for the snow road trip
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
- **Storage:** `src/storage.js` uses `localStorage`, which WKWebView supports. Best score, sound setting, the hint flag, camp progress and the mock store state carry over as they are.
- **Store and ads:** the mock store, the mock ad panel and the mock ad slot are demo interfaces. The real iOS version must use Apple in-app purchase (StoreKit) for every digital item and a real consent-managed ad SDK for real ads.
- **Sound:** `src/audio.js` uses WebAudio and starts after a tap, so no audio permission work is needed on iOS.
- **Game logic:** `rules.js`, `minigames.js`, `session.js`, `camp.js`, `expedition.js`, `rescue.js`, `monetize.js` and `version.js` are plain JavaScript with no DOM, no storage and no timers. They can also run in a native JS runtime or in tests outside the browser. The browser parts (`main.js`, `render.js`, `trip-render.js`, `rescue-render.js`, `rescue-shell.js`, `pwa.js`, `audio.js`, `storage.js`) are kept apart from them; `tests/pwa.test.js` checks that the logic modules never import the browser modules.
- **Not included yet:** haptics, App Store assets (screenshots, privacy answers), push or analytics. The app collects no data and makes no network calls during play, so the App Store privacy answer is "no data collected".

## Tests

`npm test` runs 141 tests with Node's built-in test runner:

- `tests/rules.test.js` – fire decay, warmth thresholds, caps, crew loss, fail states, night ramp, night plans, scoring.
- `tests/minigames.test.js` – chop spawn/hit/miss, fish gate/catch/spook/anti-spam, rescue dig/cooldown/freeze limit.
- `tests/session.test.js` – task timer swaps, dawn, on-demand swap, fish and rescue through the session, fire and freeze game over, restart, and full bot-played runs that check the difficulty ramp.
- `tests/storage.test.js` – best score save/load, bad values, sound toggle, Home screen hint flag, camp progress and mock store state round-trip, broken JSON, blocked storage.
- `tests/camp.test.js` – supplies, the three upgrades, costs and caps, that upgrades touch trip numbers only (all `CFG` numbers unchanged), run reward.
- `tests/expedition.test.js` – trip layout, steering and speed, cargo weight, drift/slide/stalled-car penalties, site loading, freeze bars and warming stations, loss and rescue, seeded bot drives.
- `tests/rescue.test.js` – rescue loop: timer held before the first input, tap target and keyboard drive, **trail creation** and persistence, **person pickup** and capacity, **camp delivery** with warming and the walk to the fire, **crate delivery**, **heater built on the third crate** (once, and faster warming), **six-person win** in a scripted full run, **timeout loss** (also with partial progress), and the extra attempt (thaws frozen people, keeps saved people, refused after a win).
- `tests/monetize.test.js` – **hard ad rules** (no ad mid-run, during an emergency, during a trip or during a rescue run; the slot only between runs), mock ad countdown and close, store items and demo text, **core survival playable with all purchases off**, **mock purchases unlock no survival advantage**, extra-attempt revive, run summary, no network.
- `tests/pwa.test.js` – manifest fields, icon files and their real pixel sizes, iOS meta tags, full-screen CSS fixes, service worker file list / version / fingerprint / handlers, game-logic purity, the shell wiring of the rescue screen and that the hub, store and mock ads stay behind it, and the mode / hint decisions for iPhone Safari.

## Tuning

All numbers live in `CFG` (`public/src/rules.js`) and `MINI` / `FISH` (`public/src/minigames.js`). Difficulty is a set of small formulas of the night number `n` (1-based), each with a floor so late nights stay fair.

A simulated run (bot that taps each log with probability `p` and times fish with the same care) lasts about:

| Attention | Nights survived | Run length |
| --- | --- | --- |
| 45% | ~1 | ~1.4 min |
| 60% | ~2 | ~2.2 min |
| 75% | ~4.5 | ~4.4 min |
| 90%+ | ~6 | ~5.8 min |

## Ideas for later

- Swap the 2.5D canvas art for a 3D engine (for example Godot or a browser 3D engine) once the rescue play loop feels right.
- More rescue map layouts, a second plow upgrade, and a use for the camp upgrades (beds, storage, fire pit) inside the rescue run.
- Weather nights: a blizzard that hides logs, or a cold snap that doubles fire burn for one task.
- A polar bear task: tap to scare a bear away from the camp before it raids the fish.
- More camp upgrades (bigger fire cap, a second swap, a lantern).
- Real store and ads behind Apple in-app purchase and a consent-managed ad SDK (not in this prototype).
- Daily seed and a share card with your nights survived.
- Haptics on iOS where supported, and a small "how to play" replay of each task on first launch.
