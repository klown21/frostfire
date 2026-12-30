import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { APP_NAME, APP_VERSION } from '../public/src/version.js';
import { detectMode, isIosSafari, shouldShowInstallHint, versionLabel } from '../public/src/pwa.js';
import { fingerprintPublic, listPublicFiles } from '../scripts/stamp-sw.mjs';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PUBLIC = join(ROOT, 'public');

const read = (rel) => readFileSync(join(PUBLIC, rel), 'utf8');
const manifest = JSON.parse(read('manifest.webmanifest'));
const html = read('index.html');
const css = read('styles.css');
const sw = read('sw.js');

const swConst = (name, source = sw) => {
  const m = source.match(new RegExp(`const ${name} = '([^']*)';`));
  return m ? m[1] : null;
};
const swAssets = [...sw.match(/const ASSETS = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

function pngSize(rel) {
  const buf = readFileSync(join(PUBLIC, rel));
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${rel} is a real PNG file`);
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

const icon = (purpose, sizes) => manifest.icons.find((i) => i.purpose === purpose && i.sizes === sizes);

// ---------------------------------------------------------------- manifest and icons

test('the manifest names the app and asks for a standalone, portrait app', () => {
  assert.equal(manifest.name, 'Frostfire');
  assert.equal(manifest.short_name, 'Frostfire', 'the name under the Home screen icon');
  assert.equal(APP_NAME, manifest.short_name);
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.orientation, 'portrait');
  assert.match(manifest.theme_color, /^#[0-9a-f]{6}$/i);
  assert.match(manifest.background_color, /^#[0-9a-f]{6}$/i);
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.id, './');
  assert.ok(manifest.description.length > 20);
});

test('the manifest has regular and maskable icons at 192 and 512, and the files are real PNGs', () => {
  const cases = [
    ['any', '192x192', 192],
    ['any', '512x512', 512],
    ['maskable', '192x192', 192],
    ['maskable', '512x512', 512],
  ];
  for (const [purpose, sizes, px] of cases) {
    const entry = icon(purpose, sizes);
    assert.ok(entry, `a ${purpose} icon at ${sizes}`);
    assert.equal(entry.type, 'image/png');
    const dims = pngSize(entry.src);
    assert.deepEqual(dims, { w: px, h: px }, `${entry.src} is ${px} x ${px}`);
  }
  assert.equal(manifest.icons.length, 4);
});

test('the 180 apple-touch-icon exists and index.html points iOS to it', () => {
  const entry = manifest.icons.find((i) => i.src.includes('apple-touch-icon'));
  assert.equal(entry, undefined, 'the apple-touch-icon is a page link, not a manifest icon');
  assert.deepEqual(pngSize('icons/apple-touch-icon.png'), { w: 180, h: 180 });
  assert.match(html, /<link rel="apple-touch-icon" sizes="180x180" href="icons\/apple-touch-icon\.png">/);
});

test('index.html has the tags for a full-screen iPhone Home screen app', () => {
  assert.match(html, /<meta name="theme-color" content="#071226">/);
  assert.equal(manifest.theme_color, '#071226');
  assert.equal(manifest.background_color, '#071226');
  assert.match(html, /<meta name="apple-mobile-web-app-capable" content="yes">/);
  assert.match(html, /<meta name="mobile-web-app-capable" content="yes">/);
  assert.match(html, /<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">/);
  assert.match(html, /<meta name="apple-mobile-web-app-title" content="Frostfire">/);
  assert.match(html, /<link rel="manifest" href="manifest\.webmanifest">/);
  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /user-scalable=no/);
});

test('index.html has the version label, the update note and the Home Screen hint', () => {
  assert.match(html, /id="version-label"/);
  assert.match(html, /id="update-note"[^>]*hidden/);
  assert.match(html, /id="install-hint"[^>]*hidden/);
  assert.match(html, /id="install-ok"/);
  assert.match(html, /id="install-close"/);
  assert.match(html, /Share/);
  assert.match(html, /Add to Home Screen/);
  assert.match(html, /id="game"/);
  // the hint must stay hidden until the script decides to show it
  assert.match(html, /id="install-hint"[^>]*\bhidden\b/);
  assert.match(html, /id="update-note"[^>]*\bhidden\b/);
});

test('index.html has the camp hub, the snow road trip, the store and the mock ad panel', () => {
  for (const id of [
    'panel-title',
    'start-btn',
    'trip-btn',
    'store-btn',
    'bonus-ad-btn',
    'res-row',
    'upgrades',
    'retry-ad-btn',
    'ad-slot-over',
    'to-hub-btn',
    'trip-screen',
    'road',
    'trip-exit',
    'trip-freeze-fill',
    'trip-cargo-fill',
    'trip-brake',
    'trip-boost',
    'trip-result',
    'trip-ad-btn',
    'trip-again-btn',
    'ad-slot-trip',
    'trip-hub-btn',
    'store-screen',
    'store-list',
    'ad-panel',
    'ad-close',
    'resume-btn',
    'rescue-screen',
    'rescue-canvas',
    'rescue-timer',
    'rescue-safe',
    'rescue-crates',
    'rescue-heater',
    'rescue-menu',
    'rescue-result',
    'rescue-result-score',
    'rescue-result-detail',
    'rescue-result-reward',
    'rescue-result-purchases',
    'rescue-ad-btn',
    'rescue-again-btn',
    'ad-slot-rescue',
    'rescue-menu-btn',
    'rescue-btn',
    'camp-screen',
    'camp-canvas',
    'camp-snow',
    'camp-labels',
    'camp-menu',
    'camp-money',
    'camp-heat-fill',
    'camp-heat-val',
    'camp-chill',
    'camp-logs',
    'camp-fish',
    'camp-workers',
    'camp-wall',
    'camp-finish',
    'camp-alert',
    'camp-hint',
    'camp-result',
    'camp-result-score',
    'camp-result-detail',
    'camp-result-reward',
    'camp-result-purchases',
    'camp-ad-btn',
    'camp-again-btn',
    'ad-slot-camp',
    'camp-hub-btn',
  ]) {
    assert.match(html, new RegExp(`id="${id}"`), `index.html has #${id}`);
  }
  // the ad slot and the rewarded ad buttons start hidden; the mock ad panel is clearly marked demo
  assert.match(html, /id="ad-slot-over"[^>]*\bhidden\b/);
  assert.match(html, /id="ad-slot-trip"[^>]*\bhidden\b/);
  assert.match(html, /id="ad-slot-trip"[^>]*\bhidden\b/);
  assert.match(html, /id="retry-ad-btn"[^>]*\bhidden\b/);
  assert.match(html, /id="trip-ad-btn"[^>]*\bhidden\b/);
  assert.match(html, /id="ad-panel"[^>]*\bhidden\b/);
  assert.match(html, /id="rescue-ad-btn"[^>]*\bhidden\b/);
  assert.match(html, /id="ad-slot-rescue"[^>]*\bhidden\b/);
  assert.match(html, /id="rescue-result"[^>]*\bhidden\b/);
  assert.match(html, /id="ad-slot-camp"[^>]*\bhidden\b/);
  assert.match(html, /id="camp-ad-btn"[^>]*\bhidden\b/);
  assert.match(html, /id="camp-result"[^>]*\bhidden\b/);
  assert.match(html, /DEMO/);
  assert.match(html, /mock/);
});

// ---------------------------------------------------------------- full screen CSS

test('the page is fixed to the screen: no scroll, no bounce, no zoom or callout on tap', () => {
  assert.match(css, /overscroll-behavior:\s*none/);
  assert.match(css, /-webkit-touch-callout:\s*none/);
  assert.match(css, /-webkit-text-size-adjust:\s*100%/);
  assert.match(css, /touch-action:\s*manipulation/);
  assert.match(css, /#game\s*\{[^}]*touch-action:\s*none/);
  assert.match(css, /#game\s*\{[^}]*-webkit-user-select:\s*none/);
  assert.match(css, /body\s*\{[^}]*position:\s*fixed/);
  assert.match(css, /body\s*\{[^}]*overflow:\s*hidden/);
  // notch and home bar
  assert.match(css, /env\(safe-area-inset-top/);
  assert.match(css, /env\(safe-area-inset-bottom/);
  assert.match(css, /env\(safe-area-inset-left/);
  assert.match(css, /env\(safe-area-inset-right/);
});

// ---------------------------------------------------------------- service worker

test('the service worker precaches every file of the game shell', () => {
  const onDisk = listPublicFiles().map((rel) => `./${rel}`);
  assert.ok(onDisk.includes('./index.html'));
  assert.ok(onDisk.includes('./manifest.webmanifest'));
  assert.ok(onDisk.includes('./icons/apple-touch-icon.png'));
  assert.deepEqual([...swAssets].sort(), [...onDisk].sort(), 'ASSETS lists exactly the files in public/ (without sw.js)');
  assert.equal(new Set(swAssets).size, swAssets.length, 'no duplicates');
  assert.equal(swAssets.includes('./sw.js'), false, 'the worker does not cache itself');
  for (const path of swAssets) {
    assert.ok(path.startsWith('./'), `${path} is a relative site path`);
    assert.doesNotThrow(() => pngSizeOrRead(path.slice(2)), `${path} exists in public/`);
  }
  function pngSizeOrRead(rel) {
    readFileSync(join(PUBLIC, rel));
  }
});

test('the service worker version and build fingerprint match the game files', () => {
  assert.equal(swConst('VERSION'), APP_VERSION, 'sw.js VERSION equals APP_VERSION in version.js');
  assert.equal(APP_VERSION, '2.2.0');
  const build = swConst('BUILD');
  assert.match(build, /^[0-9a-f]{10}$/, 'BUILD is a 10-character fingerprint (run npm run stamp)');
  assert.equal(build, fingerprintPublic(), 'BUILD matches the current files: run npm run stamp after a change');
  assert.match(sw, /const CACHE = `frostfire-shell-\$\{VERSION\}-\$\{BUILD\}`;/);
});

test('the service worker caches everything on install and serves the cached shell first', () => {
  for (const type of ['install', 'activate', 'fetch', 'message']) {
    assert.ok(sw.includes(`addEventListener('${type}'`), `handles ${type}`);
  }
  assert.match(sw, /cache\.put\(/);
  assert.match(sw, /caches\.open\(CACHE\)/);
  assert.match(sw, /req\.mode === 'navigate'/);
  assert.match(sw, /cache\.match\(absolute\('\.\/index\.html'\)\)/);
  assert.match(sw, /cache\.match\(req, \{ ignoreSearch: true \}\)/);
  assert.match(sw, /caches\.delete\(/);
  assert.match(sw, /self\.clients\.claim\(\)/);
  assert.match(sw, /SKIP_WAITING/);
  assert.match(sw, /self\.skipWaiting\(\)/);
  // the worker must not touch other origins
  assert.match(sw, /url\.origin !== self\.location\.origin/);
});

test('cached files are stored without content-encoding, so compressed hosts still load offline', () => {
  // A compressed host (Cloudflare: zstd/gzip/br) sends content-encoding with an already decoded body.
  // Stored as is, the browser decodes the body again when the worker returns it and the page fails.
  assert.match(sw, /new Request\(url, \{ cache: 'reload' \}\)/);
  assert.match(sw, /headers\.delete\('content-encoding'\)/);
  assert.match(sw, /headers\.delete\('content-length'\)/);
  assert.match(sw, /headers\.delete\('vary'\)/);
  assert.match(sw, /if \(!res\.ok\) throw new Error/);
  assert.match(sw, /new Response\(await res\.arrayBuffer\(\), \{ status: res\.status, statusText: res\.statusText, headers \}\)/);
  assert.match(sw, /await cache\.put\(url, await fetchForCache\(url\)\)/);
  // the response re-wrap must not happen after the cache was filled with raw responses
  assert.equal(/cache\.addAll\(/.test(sw), false, 'addAll would store the compressed headers again');
});

// ---------------------------------------------------------------- game logic stays pure

const GAME_MODULES = ['rules.js', 'minigames.js', 'session.js', 'version.js', 'camp.js', 'expedition.js', 'rescue.js', 'monetize.js', 'isocamp.js'];

test('the game logic has no DOM, browser storage or network calls', () => {
  const forbidden = /\b(document|window|localStorage|sessionStorage|navigator|indexedDB|caches|serviceWorker|XMLHttpRequest|fetch|alert|prompt|requestAnimationFrame|setInterval|setTimeout)\b/;
  for (const name of GAME_MODULES) {
    const source = read(`src/${name}`);
    const hit = source.match(forbidden);
    assert.equal(hit, null, `${name} must not use ${hit && hit[0]}`);
  }
});

test('the game logic imports only other game logic, never the browser shell', () => {
  const allowed = new Set(['rules.js', 'minigames.js', 'session.js', 'version.js', 'camp.js', 'expedition.js', 'rescue.js', 'monetize.js', 'isocamp.js']);
  for (const name of GAME_MODULES) {
    const source = read(`src/${name}`);
    const imports = [...source.matchAll(/from\s+'\.\/([^']+)'/g)].map((m) => m[1]);
    for (const target of imports) {
      assert.ok(allowed.has(target), `${name} must not import ${target}`);
    }
  }
});

test('main.js wires the version label, the PWA glue and the Home Screen hint', () => {
  const main = read('src/main.js');
  assert.match(main, /import\s*\{\s*APP_VERSION\s*\}\s*from\s*'\.\/version\.js'/);
  assert.match(main, /import\s*\{\s*initPwa,\s*versionLabel\s*\}\s*from\s*'\.\/pwa\.js'/);
  assert.match(main, /versionLabel\(APP_VERSION, pwa\.mode\)/);
  assert.match(main, /initPwa\(\{ store \}\)/);
  assert.match(main, /pwa\.hideInstallHint\(\)/);
  // the ad panels are gated by the pure ad rules before they open
  assert.match(main, /Money\.adSlotAllowed\(/);
  assert.match(main, /Money\.rewardedAdAllowed\(/);
  // the game loop itself never calls the network
  assert.equal(/fetch\(|XMLHttpRequest/.test(main), false);
});

// ---------------------------------------------------------------- pure PWA helpers

test('isIosSafari accepts iPhone Safari only', () => {
  const iphoneSafari =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
  const iphoneChrome =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.54 Mobile/15E148 Safari/604.1';
  const iphoneFirefox =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/127.0 Mobile/15E148 Safari/605.1.15';
  const iphoneEdge =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 EdgiOS/126.0.2592.56 Mobile/15E148 Safari/604.1';
  const macSafari =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
  const androidChrome =
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

  assert.equal(isIosSafari(iphoneSafari), true);
  assert.equal(isIosSafari(iphoneChrome), false);
  assert.equal(isIosSafari(iphoneFirefox), false);
  assert.equal(isIosSafari(iphoneEdge), false);
  assert.equal(isIosSafari(macSafari), false);
  assert.equal(isIosSafari(androidChrome), false);
  assert.equal(isIosSafari(''), false);
  assert.equal(isIosSafari(), false);
});

test('detectMode tells an app launch from a browser tab', () => {
  assert.equal(detectMode({}), 'browser');
  assert.equal(detectMode({ userAgent: 'iPhone' }), 'browser');
  assert.equal(detectMode({ standalone: true }), 'app');
  assert.equal(detectMode({ displayStandalone: true }), 'app');
  assert.equal(detectMode({ native: true }), 'app');
});

test('the Home Screen hint shows once, on iPhone Safari, only outside the app', () => {
  const ua =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
  assert.equal(shouldShowInstallHint({ userAgent: ua, mode: 'browser', seen: false }), true);
  assert.equal(shouldShowInstallHint({ userAgent: ua, mode: 'browser', seen: true }), false, 'shown once');
  assert.equal(shouldShowInstallHint({ userAgent: ua, mode: 'app', seen: false }), false, 'hidden in the app');
  assert.equal(shouldShowInstallHint({ userAgent: 'Mozilla/5.0 (Macintosh) Safari/605.1.15', mode: 'browser', seen: false }), false);
  assert.equal(
    shouldShowInstallHint({ userAgent: ua.replace('Safari/604.1', 'CriOS/126.0'), mode: 'browser', seen: false }),
    false,
  );
});

test('the version label says the version and the mode', () => {
  assert.equal(versionLabel('2.2.0', 'app'), 'v2.2.0 · App');
  assert.equal(versionLabel('2.2.0', 'browser'), 'v2.2.0 · Browser');
  assert.equal(versionLabel(APP_VERSION, 'browser'), 'v2.2.0 · Browser');
});

test('the shell opens straight into the 3D snow camp and keeps the rescue slice, hub, store and mock ads behind it', () => {
  const main = read('src/main.js');
  const wire = read('src/camp-wire.js');
  const shell = read('src/isocamp-shell.js');
  const scene = read('src/iso-scene.js');
  const gl = read('src/iso-gl.js');
  // the 3D camp is wired: rules + renderer + shell, rendered into a WebGL2 canvas every frame
  assert.match(main, /import\s*\{\s*wireCamp\s*\}\s*from\s*'\.\/camp-wire\.js'/);
  assert.match(wire, /import\s*\{\s*createIsoCampShell\s*\}\s*from\s*'\.\/isocamp-shell\.js'/);
  assert.match(wire, /Money\.buildRunSummary\(\{\s*kind: 'camp'/);
  assert.match(shell, /import\s*\{\s*createIsoGL\s*\}\s*from\s*'\.\/iso-gl\.js'/);
  assert.match(shell, /import\s*\{\s*createIsoScene\s*\}\s*from\s*'\.\/iso-scene\.js'/);
  assert.match(shell, /let camp = createIsoCamp\(\)/);
  assert.match(shell, /updateIsoCamp\(camp, dt\)/);
  assert.match(shell, /scene\.render\(camp, time, cosmetics && cosmetics\.skin\)/);
  assert.match(main, /campShell\.frame\(dt, view\.time, Money\.cosmetics\(money\), Boolean\(ad \|\| viewState\.storeOpen\)\)/);
  // real 3D: WebGL2, instanced draws, a shadow map, a fixed isometric camera and no network
  assert.match(gl, /getContext\('webgl2'/);
  assert.match(gl, /drawElementsInstanced/);
  assert.match(gl, /DEPTH_COMPONENT24/);
  assert.match(gl, /EL = Math\.PI \/ 4/);
  assert.equal(/fetch\(|XMLHttpRequest|https?:\/\//.test(gl + scene + shell), false, 'no network and no CDN links');
  // original models are built in code, not loaded from files
  assert.equal(/\.(glb|gltf|obj|fbx|png|jpg)\b/.test(scene), false, 'no model or texture files in the 3D scene');
  // the camp screen is the default; the rescue screen appears only in rescue mode
  assert.match(main, /rescueMode: false/);
  assert.match(main, /const campOn = titleOn && !viewState\.rescueMode;/);
  assert.match(main, /const rescueOn = titleOn && viewState\.rescueMode;/);
  assert.match(main, /campShell\.frame\(dt, view\.time/);
  assert.match(main, /rescueShell\.frame\(dt, view\.time/);
  // the hub menu is closed at start (no mode menu in front of the play screen)
  assert.match(main, /hubOpen: false/);
  assert.match(main, /const showTitle = s\.phase === PHASE\.TITLE && viewState\.hubOpen;/);
  // rescue (v1.3), the camp emergency, the store and the mock ads stay reachable from the hub
  for (const id of ['store-btn', 'bonus-ad-btn', 'start-btn', 'trip-btn', 'resume-btn', 'rescue-btn']) {
    assert.match(html, new RegExp(`id="${id}"`), `the hub still has #${id}`);
  }
  assert.match(main, /ui\.rescueBtn\.addEventListener\('click'/);
  // the camp result screen has its own ad slot and a rewarded "double the haul" button, gated by the ad rules
  assert.match(main, /ui\.adSlotCamp\.hidden = !\(slot && v\.screen === 'camp-result'\)/);
  assert.match(main, /ui\.campAdBtn\.hidden = !\(v\.screen === 'camp-result' && Money\.rewardedAdAllowed\(v, money\)\)/);
  assert.match(main, /screen: done \? 'camp-result' : 'camp'/);
  // the rescue result screen keeps its own ad slot and rewarded retry button, gated by the ad rules
  assert.match(main, /ui\.adSlotRescue\.hidden = !\(slot && v\.screen === 'rescue-result'\)/);
  assert.match(main, /ui\.rescueAdBtn\.hidden = !\(v\.screen === 'rescue-result' && Money\.rewardedAdAllowed\(v, money\)\)/);
  // v2.1: the hero is controlled by taps; helpers stay optional (hired on the worker pad)
  assert.match(shell, /commandHero\(camp, cmd\)/);
  assert.match(shell, /cmd = \{ type: 'chop', tree: tree\.i \}/);
  assert.match(shell, /cmd = \{ type: 'fish', z: g\.z \}/);
  assert.match(shell, /cmd = \{ type: 'tile', index: tile\.i \}/);
  assert.match(scene, /camp\.hero/);
  assert.equal(/startWorkers: 0,/.test(read('src/isocamp.js')), true, 'no free helpers at the start');
  // v2.2: coin upgrades automate the work step by step (auto-deliver, auto-chop, tender, haul, foreman)
  assert.match(read('src/isocamp.js'), /autoDeliverCost: 25,/);
  assert.match(read('src/isocamp.js'), /autoChopCost: 35,/);
  assert.match(read('src/isocamp.js'), /haulCost: 55,/);
  assert.match(read('src/isocamp.js'), /foremanCost: 95,/);
  assert.match(shell, /padCost\(camp, id\) == null\) continue/);
  assert.match(scene, /camp\.pile/);
  assert.match(shell, /zoom: 0\.7/, 'the camp opens with a wider view');
  // the renderer only draws; the rules stay in rescue.js and isocamp.js
  const renderer = read('src/rescue-render.js');
  assert.equal(/updateRescue|createRescue\(|retryRescue/.test(renderer), false, 'the renderer changes no game state');
  assert.equal(/updateIsoCamp|createIsoCamp\(|buyPad\(/.test(scene), false, 'the 3D scene changes no game state');
  assert.equal(/updateIsoCamp|createIsoCamp\(|buyPad\(/.test(gl), false, 'the GL engine changes no game state');
});
