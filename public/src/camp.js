// camp.js - camp progress outside the survival run: hauled resources and three upgrades.
// Pure: no DOM, no storage, no timers. The browser shell saves and loads plain objects.
// The upgrades only change the snow-road trip (beds, storage) and its warming station
// (fire pit). They never change the core survival numbers in rules.js.

export const RESOURCE_KEYS = Object.freeze(['wood', 'food', 'medicine']);
export const RESOURCE_ICON = Object.freeze({ wood: '🪵', food: '🍖', medicine: '💊' });

export const UPGRADE_KEYS = Object.freeze(['beds', 'firepit', 'storage']);

// Each level costs more than the one before. Costs are in hauled resources.
export const UPGRADES = Object.freeze({
  beds: Object.freeze({
    name: 'Beds',
    icon: '🛏️',
    max: 3,
    cost: (level) => ({ wood: 4 + 3 * level, food: 2 + 2 * level, medicine: 0 }),
    perk: (level) => `${1 + level} survivor${level === 0 ? '' : 's'} per trip`,
  }),
  firepit: Object.freeze({
    name: 'Fire pit',
    icon: '🔥',
    max: 3,
    cost: (level) => ({ wood: 6 + 3 * level, food: 0, medicine: 1 + level }),
    perk: (level) => `warmer stations (+${Math.round(level * WARM_BONUS * 100)}%)`,
  }),
  storage: Object.freeze({
    name: 'Storage',
    icon: '📦',
    max: 3,
    cost: (level) => ({ wood: 3 + 2 * level, food: 1 + level, medicine: 0 }),
    perk: (level) => `${CARGO_BASE + CARGO_STEP * level} cargo slots per trip`,
  }),
});

const WARM_BONUS = 0.25; // +25% warming rate per fire pit level
const CARGO_BASE = 4;
const CARGO_STEP = 2;
const SURVIVOR_BASE = 1;

export function createProgress() {
  return { wood: 0, food: 0, medicine: 0, rescued: 0, upgrades: { beds: 0, firepit: 0, storage: 0 } };
}

const toCount = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

/** Turns saved or broken data into a valid progress object. Never throws. */
export function normalizeProgress(raw) {
  const out = createProgress();
  if (!raw || typeof raw !== 'object') return out;
  for (const key of RESOURCE_KEYS) out[key] = toCount(raw[key]);
  out.rescued = toCount(raw.rescued);
  const up = raw.upgrades && typeof raw.upgrades === 'object' ? raw.upgrades : {};
  for (const key of UPGRADE_KEYS) out.upgrades[key] = Math.min(UPGRADES[key].max, toCount(up[key]));
  return out;
}

/** Adds hauled resources. Returns what was added. */
export function addResources(progress, add = {}) {
  const added = { wood: 0, food: 0, medicine: 0 };
  for (const key of RESOURCE_KEYS) {
    const n = toCount(add[key]);
    progress[key] += n;
    added[key] = n;
  }
  return added;
}

export function awardRescue(progress, count = 1) {
  progress.rescued += toCount(count);
  return progress.rescued;
}

/** Cost of the next level, or null when the upgrade is at its maximum. */
export function upgradeCost(progress, key) {
  const def = UPGRADES[key];
  if (!def) return null;
  const level = progress.upgrades[key];
  if (level >= def.max) return null;
  return def.cost(level);
}

export function canAfford(progress, cost) {
  if (!cost) return false;
  return RESOURCE_KEYS.every((k) => progress[k] >= (cost[k] || 0));
}

/** Buys one level of an upgrade with hauled resources. Returns { ok, reason? }. */
export function buyUpgrade(progress, key) {
  const def = UPGRADES[key];
  if (!def) return { ok: false, reason: 'unknown' };
  const cost = upgradeCost(progress, key);
  if (!cost) return { ok: false, reason: 'max', level: progress.upgrades[key] };
  if (!canAfford(progress, cost)) return { ok: false, reason: 'resources', cost };
  for (const k of RESOURCE_KEYS) progress[k] -= cost[k] || 0;
  progress.upgrades[key] += 1;
  return { ok: true, level: progress.upgrades[key], cost };
}

/** How many cargo slots a trip gets. Storage adds two per level. */
export function cargoSlots(progress) {
  return CARGO_BASE + CARGO_STEP * progress.upgrades.storage;
}

/** How many survivors a trip can carry. Beds add one per level. */
export function survivorSlots(progress) {
  return SURVIVOR_BASE + progress.upgrades.beds;
}

/** Multiplier for the warming stations on the road (fire pit). */
export function warmFactor(progress) {
  return 1 + WARM_BONUS * progress.upgrades.firepit;
}

/** Resources earned from a camp-emergency run that lasted `nights` nights. */
export function rewardForRun(nights) {
  const n = toCount(nights);
  return { wood: n, food: Math.ceil(n / 2), medicine: Math.floor(n / 2) };
}

export function rewardText(add) {
  const parts = RESOURCE_KEYS.filter((k) => (add[k] || 0) > 0).map((k) => `+${add[k]} ${RESOURCE_ICON[k]}`);
  return parts.length ? parts.join('  ') : 'no supplies this time';
}
