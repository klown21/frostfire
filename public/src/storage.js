// storage.js - tiny safe wrapper around localStorage (best score, sound setting, Home Screen hint,
// camp progress and the mock store state).
// Every access is guarded so private browsing or a full quota never breaks the game.

const KEY_BEST = 'frostfire.best';
const KEY_SOUND = 'frostfire.sound';
const KEY_HINT = 'frostfire.installHint';
const KEY_CAMP = 'frostfire.camp';
const KEY_MONETIZE = 'frostfire.monetize';

export function createStore(storage) {
  const get = (key) => {
    try {
      return storage ? storage.getItem(key) : null;
    } catch {
      return null;
    }
  };
  const set = (key, value) => {
    try {
      if (storage) storage.setItem(key, value);
    } catch {
      /* storage is unavailable: keep playing without saving */
    }
  };
  const getJson = (key) => {
    const raw = get(key);
    if (!raw) return null;
    try {
      const value = JSON.parse(raw);
      return value && typeof value === 'object' ? value : null;
    } catch {
      return null;
    }
  };
  const setJson = (key, value) => {
    try {
      set(key, JSON.stringify(value));
    } catch {
      /* not serializable: skip saving */
    }
  };
  const toBest = (value) => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  };

  return {
    best() {
      return toBest(get(KEY_BEST));
    },
    setBest(nights) {
      const value = toBest(nights);
      set(KEY_BEST, String(value));
      return value;
    },
    sound() {
      return get(KEY_SOUND) === 'on';
    },
    setSound(on) {
      set(KEY_SOUND, on ? 'on' : 'off');
      return Boolean(on);
    },
    installHintSeen() {
      return get(KEY_HINT) === 'seen';
    },
    setInstallHintSeen() {
      set(KEY_HINT, 'seen');
    },
    campProgress() {
      return getJson(KEY_CAMP);
    },
    setCampProgress(progress) {
      setJson(KEY_CAMP, progress);
      return progress;
    },
    monetizeState() {
      return getJson(KEY_MONETIZE);
    },
    setMonetizeState(state) {
      setJson(KEY_MONETIZE, state);
      return state;
    },
  };
}
