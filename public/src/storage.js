// storage.js - tiny safe wrapper around localStorage (best score, sound setting, Home Screen hint).
// Every access is guarded so private browsing or a full quota never breaks the game.

const KEY_BEST = 'frostfire.best';
const KEY_SOUND = 'frostfire.sound';
const KEY_HINT = 'frostfire.installHint';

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
  };
}
