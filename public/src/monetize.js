// monetize.js - mock monetization rules: where an ad may appear, the mock ad countdown,
// the mock store catalog and the mock purchase state.
// Pure: no DOM, no storage, no network, no payment. Nothing here touches the survival
// rules; every catalog item is a cosmetic or the ad switch. A real iOS release must use
// Apple in-app purchase for digital items (see README).

export const DEMO_LABEL = 'DEMO - mock items, mock prices, no real money';
export const AD_SECONDS = 5;

export const SCREENS = Object.freeze(['hub', 'emergency', 'run-summary', 'trip', 'trip-result', 'rescue', 'rescue-result', 'camp', 'camp-result', 'store']);

export const STORE_ITEMS = Object.freeze([
  { id: 'skin_ember', kind: 'skin', name: 'Ember camp', icon: '🔥', price: 0, default: true, note: 'The classic warm camp' },
  { id: 'skin_aurora', kind: 'skin', name: 'Aurora camp', icon: '🌌', price: 2.99, note: 'Green and blue sky' },
  { id: 'skin_polar', kind: 'skin', name: 'Polar camp', icon: '🧊', price: 2.99, note: 'Cold blue dawn' },
  { id: 'vehicle_snowcat', kind: 'vehicle', name: 'Snowcat', icon: '🚙', price: 0, default: true, note: 'The trusty starter crawler' },
  { id: 'vehicle_husky', kind: 'vehicle', name: 'Husky sled', icon: '🛷', price: 3.99, note: 'Light sled, same road' },
  { id: 'vehicle_crawler', kind: 'vehicle', name: 'Ice crawler', icon: '🚜', price: 4.99, note: 'Heavy treads, same road' },
  { id: 'remove_ads', kind: 'noads', name: 'Remove ads (and bonus ad buttons)', icon: '🚫', price: 4.99, note: 'One-time. Demo only.' },
]);

export const REWARDS = Object.freeze({
  bonus: Object.freeze({ id: 'bonus', title: 'Bonus supplies', text: '+3 🪵  +2 🍖  +1 💊', grant: Object.freeze({ wood: 3, food: 2, medicine: 1 }) }),
  retry: Object.freeze({ id: 'retry', title: 'One extra rescue attempt', text: 'Continue where you lost: camp fire reset, or +45 s in the snow' }),
  double: Object.freeze({ id: 'double', title: 'Double the haul', text: 'Double the camp supplies from this 3D camp run' }),
});

const DEFAULT_OWNED = STORE_ITEMS.filter((i) => i.default).map((i) => i.id);

export function createMonetizeState() {
  return { owned: [...DEFAULT_OWNED], skin: 'skin_ember', vehicle: 'vehicle_snowcat', removeAds: false };
}

const itemById = (id) => STORE_ITEMS.find((i) => i.id === id) || null;

/** Turns saved or broken data into a valid mock purchase state. Never throws. */
export function normalizeMonetize(raw) {
  const base = createMonetizeState();
  if (!raw || typeof raw !== 'object') return base;
  const owned = new Set(DEFAULT_OWNED);
  if (Array.isArray(raw.owned)) {
    for (const id of raw.owned) {
      const item = itemById(id);
      if (item) owned.add(id);
    }
  }
  base.owned = STORE_ITEMS.filter((i) => owned.has(i.id)).map((i) => i.id);
  const skin = itemById(raw.skin);
  if (skin && skin.kind === 'skin' && owned.has(skin.id)) base.skin = skin.id;
  const vehicle = itemById(raw.vehicle);
  if (vehicle && vehicle.kind === 'vehicle' && owned.has(vehicle.id)) base.vehicle = vehicle.id;
  base.removeAds = owned.has('remove_ads');
  return base;
}

export function owns(state, id) {
  return Boolean(state && Array.isArray(state.owned) && state.owned.includes(id));
}

/** Mock purchase: only local state changes. Returns { ok, reason? }. */
export function buyItem(state, id) {
  const item = itemById(id);
  if (!item) return { ok: false, reason: 'unknown' };
  if (owns(state, id)) return { ok: false, reason: 'owned' };
  state.owned.push(id);
  if (item.kind === 'noads') state.removeAds = true;
  return { ok: true, item };
}

/** Equips an owned cosmetic. The ad removal item is not equippable. */
export function equipItem(state, id) {
  const item = itemById(id);
  if (!item || !owns(state, id)) return { ok: false, reason: 'not-owned' };
  if (item.kind === 'skin') state.skin = id;
  else if (item.kind === 'vehicle') state.vehicle = id;
  else return { ok: false, reason: 'not-equippable' };
  return { ok: true, item };
}

/** What the shell reads to draw cosmetics. It contains no game numbers. */
export function cosmetics(state) {
  const safe = normalizeMonetize(state);
  return { skin: safe.skin, vehicle: safe.vehicle, adsRemoved: safe.removeAds };
}

/** True when the ad slot may be on screen. Hard rule: only after a completed run. */
export function adSlotAllowed(view = {}, state = null) {
  if (state && normalizeMonetize(state).removeAds) return false;
  if (view.runActive || view.emergencyActive || view.tripActive || view.rescueActive || view.campActive) return false;
  return view.screen === 'run-summary' || view.screen === 'trip-result' || view.screen === 'rescue-result' || view.screen === 'camp-result';
}

/** True when a rewarded ad button may be offered. Never during play or an emergency. */
export function rewardedAdAllowed(view = {}, state = null) {
  if (state && normalizeMonetize(state).removeAds) return false;
  if (view.runActive || view.emergencyActive || view.tripActive || view.rescueActive || view.campActive) return false;
  return view.screen === 'hub' || view.screen === 'run-summary' || view.screen === 'trip-result' || view.screen === 'rescue-result' || view.screen === 'camp-result';
}

/** Maps a core session phase to the screen name the shell shows. */
export function screenForSession(phase) {
  if (phase === 'title') return 'hub';
  if (phase === 'over') return 'run-summary';
  return 'emergency'; // intro, play, dawn: the emergency is still running
}

/** Maps an expedition phase to the screen name the shell shows. */
export function screenForTrip(trip) {
  if (!trip) return 'hub';
  return trip.phase === 'done' ? 'trip-result' : 'trip';
}

/** Maps a rescue run to the screen name the shell shows. */
export function screenForRescue(run) {
  if (!run) return 'rescue';
  return run.phase === 'won' || run.phase === 'lost' ? 'rescue-result' : 'rescue';
}

/** Maps a 3D camp run to the screen name the shell shows. */
export function screenForCamp(camp) {
  if (!camp) return 'camp';
  return camp.phase === 'over' ? 'camp-result' : 'camp';
}

// ---------------------------------------------------------------- mock ad panel

/** A mock ad: a countdown, then the close button works. No network is used. */
export function createMockAd(seconds = AD_SECONDS) {
  const total = Math.max(0, Number(seconds) || 0);
  return { total, remaining: total, state: total > 0 ? 'countdown' : 'ready', rewardId: null, closed: false, rewarded: false };
}

export function tickMockAd(ad, dt) {
  if (ad.state !== 'countdown' || !(dt > 0)) return ad;
  ad.remaining = Math.max(0, ad.remaining - dt);
  if (ad.remaining <= 0) {
    ad.remaining = 0;
    ad.state = 'ready';
  }
  return ad;
}

export function canCloseAd(ad) {
  return ad.state === 'ready';
}

/** Closes the panel after the countdown. Returns false while the countdown runs. */
export function closeMockAd(ad) {
  if (!canCloseAd(ad)) return false;
  ad.state = 'closed';
  ad.closed = true;
  return true;
}

// ---------------------------------------------------------------- run summary

export function ownedNames(state) {
  const names = STORE_ITEMS.filter((i) => i.kind !== 'noads' && i.default && owns(state, i.id)).map((i) => i.name);
  const bought = STORE_ITEMS.filter((i) => owns(state, i.id) && !names.includes(i.name)).map((i) => i.name);
  return [...names, ...bought];
}

/** One line for the run summary: what the mock store state is right now. */
export function purchaseSummary(state) {
  const safe = normalizeMonetize(state);
  const bought = STORE_ITEMS.filter((i) => owns(safe, i.id) && !i.default).map((i) => i.name);
  if (!bought.length) return 'Demo purchases: none';
  return `Demo purchases: ${bought.join(', ')}`;
}

/**
 * The run summary shown between runs: score, reward and mock purchase state.
 * kind = 'emergency' | 'trip'. Purely text for the shell to render.
 */
export function buildRunSummary({ kind = 'emergency', score = 0, nights = 0, rescued = 0, logs = 0, fish = 0, reward = {}, state = null } = {}) {
  const safe = normalizeMonetize(state);
  const parts = ['wood', 'food', 'medicine'].filter((k) => (reward[k] || 0) > 0).map((k) => `+${reward[k]} ${k}`);
  const scoreText =
    kind === 'trip'
      ? `${score} trip points`
      : kind === 'rescue'
        ? `${score} rescue points`
        : kind === 'camp'
          ? `${score} camp points`
          : `${score} ${score === 1 ? 'night' : 'nights'} survived`;
  const detail =
    kind === 'camp'
      ? `${logs} logs stacked · ${fish} fish caught`
      : kind === 'trip' || kind === 'rescue'
        ? `${rescued} rescued`
        : `${nights} ${nights === 1 ? 'night' : 'nights'} in the camp`;
  return {
    kind,
    score,
    scoreText,
    detail,
    rewardText: parts.length ? parts.join('  ') : 'No supplies earned',
    purchaseText: purchaseSummary(safe),
    adsRemoved: safe.removeAds,
  };
}
