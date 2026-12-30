// camp-wire.js - connects the 3D camp shell to the camp progress, the store summary and the hub.
// The rules live in isocamp.js; the shell lives in isocamp-shell.js; no game numbers live here.

import { createIsoCampShell } from './isocamp-shell.js';
import { resultTitle as campTitle } from './isocamp.js';
import * as Camp from './camp.js';
import * as Money from './monetize.js';

export function wireCamp({ ui, keysDown, pwa, sound, getMoney, getProgress, saveProgress, updateHub, syncAdUi, onNewRun, onOpenHub, onOpenAd }) {
  let granted = false;
  let doubled = false;

  function applyCampResult(r) {
    if (!r) return;
    const res = r.reward;
    const progress = getProgress();
    if (!granted) {
      granted = true;
      Camp.addResources(progress, { wood: res.wood, food: res.food, medicine: res.medicine || 0 });
      saveProgress();
      updateHub();
    } else if (r.doubled && !doubled) {
      doubled = true;
      Camp.addResources(progress, { wood: res.wood / 2, food: res.food / 2, medicine: 0 });
      saveProgress();
      updateHub();
    }
    const set = (el, v) => {
      if (el && el.textContent !== v) el.textContent = v;
    };
    set(ui.campResultIcon, r.reason === 'left' ? '🏕️' : '🥶');
    set(ui.campResultTitle, campTitle(r));
    set(ui.campResultScore, String(r.score));
    set(ui.campResultDetail, `${r.logs} logs stacked · ${r.fish} fish caught · ${r.wallBuilt} wall tiles built · ${r.bears} bears turned away · ${r.survived} s`);
    set(ui.campResultReward, `🎁 Haul home: +${res.wood} 🪵  +${res.food} 🍖`);
    const summary = Money.buildRunSummary({ kind: 'camp', score: r.score, logs: r.logs, fish: r.fish, reward: res, state: getMoney() });
    set(ui.campResultPurchases, summary.purchaseText);
    syncAdUi();
  }

  return createIsoCampShell({
    ui,
    keysDown,
    pwa,
    sound,
    onResult: applyCampResult,
    onNewRun: () => {
      granted = false;
      doubled = false;
      if (onNewRun) onNewRun();
      updateHub();
      syncAdUi();
    },
    onOpenHub,
    onOpenAd,
  });
}
