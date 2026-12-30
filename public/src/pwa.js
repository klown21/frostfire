// pwa.js - browser glue for the installed app: app/browser mode, the Home Screen hint
// on iPhone Safari, service worker registration and the "update ready" note.
// No game rules live here. The game logic modules never import this file.

/** True for iPhone, iPad or iPod Safari only (not Chrome, Firefox, Edge or Opera on iOS). */
export function isIosSafari(userAgent = '') {
  const ua = String(userAgent);
  if (!/iPhone|iPad|iPod/i.test(ua)) return false;
  if (!/Safari/i.test(ua)) return false;
  return !/CriOS|FxiOS|EdgiOS|OPiOS|OPR\//i.test(ua);
}

/** 'app' when launched from the Home Screen or from a native shell; 'browser' otherwise. */
export function detectMode(env = {}) {
  return env.native || env.standalone || env.displayStandalone ? 'app' : 'browser';
}

/** The Home Screen hint shows once, on iPhone Safari, only when not already an app. */
export function shouldShowInstallHint(info = {}) {
  return info.mode !== 'app' && !info.seen && isIosSafari(info.userAgent);
}

/** Small label shown in the game: "v1.1.0 · App" or "v1.1.0 · Browser". */
export function versionLabel(version, mode) {
  return `v${version} · ${mode === 'app' ? 'App' : 'Browser'}`;
}

function readEnv(win) {
  let displayStandalone = false;
  try {
    displayStandalone = win.matchMedia('(display-mode: standalone)').matches === true;
  } catch {
    /* matchMedia is optional */
  }
  let native = win.__FROSTFIRE_NATIVE__ === true;
  try {
    const cap = win.Capacitor;
    if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) native = true;
  } catch {
    /* no native shell */
  }
  return {
    native,
    standalone: win.navigator.standalone === true,
    displayStandalone,
    userAgent: win.navigator.userAgent || '',
  };
}

/**
 * Wires the Home Screen hint, the service worker and the update note.
 * Returns { mode, hideInstallHint() }.
 */
export function initPwa({ win = window, doc = document, store = null } = {}) {
  const env = readEnv(win);
  const mode = detectMode(env);

  // ---- Home Screen hint (iPhone Safari, once) ----
  const hint = doc.getElementById('install-hint');
  const app = doc.getElementById('app');
  const hideHint = (markSeen) => {
    if (!hint || hint.hidden) return;
    hint.hidden = true;
    if (app) app.classList.remove('hint-open');
    if (markSeen && store) store.setInstallHintSeen();
  };
  const seen = Boolean(store && store.installHintSeen());
  if (hint && shouldShowInstallHint({ userAgent: env.userAgent, mode, seen })) {
    hint.hidden = false;
    if (app) app.classList.add('hint-open');
  }
  const ok = doc.getElementById('install-ok');
  const close = doc.getElementById('install-close');
  for (const btn of [ok, close]) {
    if (!btn) continue;
    btn.addEventListener('click', (ev) => {
      ev.currentTarget.blur();
      hideHint(true);
    });
  }

  // ---- service worker: cache the shell, show an "update ready" note ----
  const sw = win.navigator.serviceWorker;
  const canRegister = Boolean(sw) && /^https?:$/.test(win.location.protocol) && !env.native;
  const updateNote = doc.getElementById('update-note');
  const showUpdateNote = () => {
    if (updateNote) updateNote.hidden = false;
  };
  let registration = null;
  let reloading = false;

  if (canRegister) {
    // Only reload when the player asked to apply the waiting update (tap on the note).
    sw.addEventListener('controllerchange', () => {
      if (reloading) win.location.reload();
    });

    const register = async () => {
      try {
        registration = await sw.register('./sw.js', { scope: './' });
        if (registration.waiting) showUpdateNote(); // an update was already waiting from an earlier visit
        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            // "installed" plus an existing controller means: a newer version is waiting.
            if (installing.state === 'installed' && sw.controller) showUpdateNote();
          });
        });
      } catch {
        /* no service worker (for example a private window): the game still runs online */
      }
    };
    if (doc.readyState === 'complete') register();
    else win.addEventListener('load', register, { once: true });

    // Look for a new version when the player comes back to the app.
    doc.addEventListener('visibilitychange', () => {
      if (!doc.hidden && registration) registration.update().catch(() => {});
    });
  }

  if (updateNote) {
    updateNote.addEventListener('click', () => {
      if (registration && registration.waiting) {
        // Ask the waiting worker to start now; controllerchange then reloads the page.
        reloading = true;
        registration.waiting.postMessage({ type: 'SKIP_WAITING' });
      } else {
        win.location.reload();
      }
    });
  }

  return {
    mode,
    hideInstallHint() {
      hideHint(true);
    },
  };
}
