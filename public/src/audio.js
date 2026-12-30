// audio.js - tiny WebAudio synth for game feedback. No files to download.
// Sound is off by default; the browser only makes sound after the player turns it on.

export function createSound() {
  let ac = null;
  let master = null;
  let enabled = false;

  function ensure() {
    if (ac) return ac;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ac = new AC();
      master = ac.createGain();
      master.gain.value = 0.5;
      master.connect(ac.destination);
    } catch {
      ac = null;
    }
    return ac;
  }

  function blip(freq, dur, { type = 'sine', vol = 0.16, to = null, delay = 0 } = {}) {
    if (!enabled) return;
    const c = ensure();
    if (!c) return;
    if (c.state === 'suspended') c.resume();
    const t0 = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  return {
    isEnabled() {
      return enabled;
    },
    setEnabled(on) {
      enabled = Boolean(on);
      if (enabled) {
        const c = ensure();
        if (c && c.state === 'suspended') c.resume();
      }
      return enabled;
    },
    start() {
      blip(440, 0.08, { type: 'triangle', vol: 0.14 });
      blip(660, 0.12, { type: 'triangle', vol: 0.14, delay: 0.07 });
    },
    hit(gold) {
      blip(gold ? 620 : 420, 0.07, { type: 'triangle', vol: 0.2, to: gold ? 920 : 250 });
      blip(gold ? 1150 : 760, 0.06, { type: 'sine', vol: 0.09, delay: 0.03 });
    },
    catch() {
      blip(520, 0.08, { type: 'sine', vol: 0.19, to: 800 });
      blip(900, 0.13, { type: 'sine', vol: 0.13, delay: 0.07 });
    },
    spook() {
      blip(210, 0.1, { type: 'sine', vol: 0.09, to: 140 });
    },
    dig() {
      blip(170, 0.05, { type: 'triangle', vol: 0.14, to: 115 });
    },
    rescue() {
      blip(520, 0.09, { type: 'triangle', vol: 0.15 });
      blip(660, 0.09, { type: 'triangle', vol: 0.15, delay: 0.07 });
      blip(880, 0.15, { type: 'triangle', vol: 0.15, delay: 0.14 });
    },
    lost() {
      blip(300, 0.32, { type: 'sawtooth', vol: 0.1, to: 88 });
    },
    night() {
      blip(392, 0.2, { type: 'sine', vol: 0.13 });
      blip(494, 0.2, { type: 'sine', vol: 0.13, delay: 0.12 });
      blip(587, 0.34, { type: 'sine', vol: 0.13, delay: 0.24 });
    },
    over() {
      blip(330, 0.3, { type: 'triangle', vol: 0.16, to: 165 });
      blip(220, 0.5, { type: 'triangle', vol: 0.14, to: 82, delay: 0.25 });
    },
  };
}
