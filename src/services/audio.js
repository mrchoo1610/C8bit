// WebAudio synth: every sound is generated (no audio files). Lazy-init on the first user gesture.
// Pure helpers live in audio-math.js. Spec: docs/specs/07-ui.md (Audio).
import { hasLineOfSight } from '../core/los.js';
import { MAX_VOICES, shouldThrottle, spatial } from './audio-math.js';

const LS_MUTE = 'c8bit.muted';
const LS_VOL = 'c8bit.volume';

function readStore(key, fallback) {
  try {
    const v = window.localStorage.getItem(key);
    return v === null ? fallback : v;
  } catch {
    return fallback;
  }
}
function writeStore(key, value) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // storage unavailable: setting just won't persist
  }
}

const CALLOUT_GAP = 2; // s between radio blips
const CENTER = { gain: 1, pan: 0, lowpass: 1 };

/** opts: { volume, muted } initial values and { persist: false } to leave storage to the settings service. */
export function createAudio(opts = {}) {
  const persist = opts.persist !== false;
  const store = (k, v) => { if (persist) writeStore(k, v); };
  let ctx = null;
  let master = null;
  let noiseBuf = null;
  let ambience = null;
  let active = 0;
  const last = new Map();
  let muted = readStore(LS_MUTE, '0') === '1';
  let volume = Math.min(1, Math.max(0, Number(readStore(LS_VOL, '0.6'))));
  if (Number.isNaN(volume)) volume = 0.6;
  if (typeof opts.volume === 'number') volume = Math.min(1, Math.max(0, opts.volume));
  if (typeof opts.muted === 'boolean') muted = opts.muted;

  // ----- context -----

  function applyMaster() {
    if (master) master.gain.value = muted ? 0 : volume;
  }

  function unlock() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.connect(ctx.destination);
    applyMaster();
    noiseBuf = makeNoise(ctx);
  }

  function makeNoise(c) {
    const buf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  // A low, filtered fan wash in the data centre. Pause stops the loop.
  function archiveAmbience(enabled) {
    if (!ctx || enabled === !!ambience) return;
    if (!enabled) {
      ambience.stop();
      ambience = null;
      return;
    }
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 360;
    const gain = ctx.createGain();
    gain.gain.value = 0.095;
    ambience = ctx.createBufferSource();
    ambience.buffer = noiseBuf;
    ambience.loop = true;
    ambience.connect(low).connect(gain).connect(master);
    ambience.start();
  }

  // ----- voices -----

  /** gain -> panner -> master; returns the input node. */
  function route(sp, gain, t0, dur) {
    const g = ctx.createGain();
    const amp = gain * sp.gain;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(Math.max(0.0001, amp), t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let out = g;
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = sp.pan;
      g.connect(p);
      out = p;
    }
    out.connect(master);
    return g;
  }

  function track(src, t0, dur) {
    active++;
    src.onended = () => { active--; };
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  /** Filtered noise burst. f0 -> f1 = lowpass (or bandpass when `band`) sweep. */
  function noise({ at = 0, dur, f0, f1 = f0, q = 0.7, gain, sp = CENTER, band = false }) {
    const t0 = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = band ? 'bandpass' : 'lowpass';
    f.Q.value = q;
    f.frequency.setValueAtTime(Math.max(40, f0 * sp.lowpass), t0);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, f1 * sp.lowpass), t0 + dur);
    src.connect(f);
    f.connect(route(sp, gain, t0, dur));
    track(src, t0, dur);
  }

  /** Oscillator with a frequency sweep; lowpass (cutoff 5000 Hz) honours the muffle factor. */
  function tone({ at = 0, type = 'sine', f0, f1 = f0, dur, gain, sp = CENTER, cutoff = 6000 }) {
    const t0 = ctx.currentTime + at;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = Math.max(80, cutoff * sp.lowpass);
    o.connect(f);
    f.connect(route(sp, gain, t0, dur));
    track(o, t0, dur);
  }

  // ----- recipes -----

  const click = (sp, at = 0, gain = 0.25) => noise({ at, dur: 0.02, f0: 2600, q: 2, gain, sp, band: true });

  const RECIPES = {
    file: () => [660, 990, 1320].forEach((f, i) => tone({ at: i * 0.075, type: 'sine', dur: 0.18, f0: f, gain: 0.14 })),
    carbine: (sp) => {
      noise({ dur: 0.16, f0: 3600, f1: 700, gain: 0.5, sp });
      tone({ dur: 0.09, f0: 150, f1: 50, gain: 0.5, sp });
    },
    pistol: (sp) => {
      noise({ dur: 0.1, f0: 6000, f1: 1400, gain: 0.5, sp });
      tone({ dur: 0.05, f0: 240, f1: 100, gain: 0.35, sp });
    },
    ak: (sp) => {
      noise({ dur: 0.22, f0: 2300, f1: 450, gain: 0.5, sp });
      tone({ dur: 0.13, f0: 110, f1: 40, gain: 0.55, sp });
    },
    impact: (sp) => noise({ dur: 0.04, f0: 3200, q: 1.5, gain: 0.18, sp, band: true }),
    hit: (sp) => {
      tone({ dur: 0.09, f0: 95, f1: 40, gain: 0.5, sp });
      noise({ dur: 0.06, f0: 700, f1: 300, gain: 0.3, sp });
    },
    reload: (sp) => {
      click(sp, 0, 0.3);
      click(sp, 0.18, 0.35);
    },
    swap: (sp) => click(sp, 0, 0.3),
    doorOpen: (sp) => {
      tone({ type: 'sawtooth', dur: 0.2, f0: 80, f1: 150, gain: 0.12, sp, cutoff: 700 });
      click(sp, 0, 0.15);
    },
    doorClose: (sp) => {
      tone({ dur: 0.13, f0: 75, f1: 38, gain: 0.5, sp });
      noise({ dur: 0.06, f0: 900, f1: 300, gain: 0.25, sp });
    },
    flashThrown: (sp) => noise({ dur: 0.18, f0: 1800, f1: 700, q: 1, gain: 0.18, sp, band: true }),
    fragThrown: (sp) => noise({ dur: 0.2, f0: 1200, f1: 450, q: 1, gain: 0.2, sp, band: true }),
    fragBeep: (sp) => tone({ type: 'square', dur: 0.09, f0: 1700, gain: 0.12, sp: { ...sp, gain: Math.max(sp.gain, 0.35) }, cutoff: 4000 }),
    fragBlast: (sp) => {
      noise({ dur: 0.9, f0: 2200, f1: 120, gain: 1.0, sp }); // roar
      tone({ dur: 0.5, f0: 90, f1: 28, gain: 0.95, sp }); // low boom
      noise({ at: 0.18, dur: 0.5, f0: 5200, f1: 1400, q: 1.5, gain: 0.22, sp, band: true }); // debris
      noise({ at: 0.34, dur: 0.3, f0: 4200, f1: 1800, q: 2, gain: 0.12, sp, band: true });
    },
    extinguisher: (sp) => {
      noise({ dur: 0.08, f0: 4200, f1: 900, q: 1.2, gain: 0.5, sp, band: true }); // pop
      tone({ dur: 0.07, f0: 180, f1: 70, gain: 0.35, sp });
      noise({ at: 0.06, dur: 1.2, f0: 6500, f1: 3200, q: 0.8, gain: 0.2, sp, band: true }); // hiss while it sprays
      noise({ at: 0.06, dur: 1.2, f0: 2600, f1: 1200, gain: 0.08, sp });
    },
    gasLeak: (sp) => { // hiss of escaping gas, then the jet ignites
      noise({ dur: 1.0, f0: 7500, f1: 4200, q: 0.7, gain: 0.32, sp, band: true });
      noise({ dur: 1.0, f0: 3400, f1: 2000, gain: 0.1, sp });
      noise({ at: 0.3, dur: 0.12, f0: 900, f1: 300, gain: 0.3, sp }); // whoomp when the jet catches
    },
    gasBoom: (sp) => {
      noise({ dur: 1.5, f0: 1900, f1: 80, gain: 1.0, sp }); // roar
      tone({ dur: 0.9, f0: 72, f1: 22, gain: 1.0, sp }); // deep boom
      tone({ at: 0.04, dur: 0.5, f0: 160, f1: 45, gain: 0.6, sp });
      noise({ at: 0.22, dur: 0.07, f0: 2600, q: 6, gain: 0.16, sp, band: true }); // metal clatter
      noise({ at: 0.36, dur: 0.06, f0: 3400, q: 7, gain: 0.13, sp, band: true });
      noise({ at: 0.52, dur: 0.07, f0: 2100, q: 6, gain: 0.12, sp, band: true });
      noise({ at: 0.74, dur: 0.05, f0: 3900, q: 8, gain: 0.08, sp, band: true });
    },
    gasFire: (sp) => { // crackling while the patch burns
      noise({ dur: 5.5, f0: 2200, f1: 1200, q: 3, gain: 0.05, sp, band: true });
      for (const at of [0.4, 1.7, 3.1, 4.4]) noise({ at, dur: 0.03, f0: 2400, q: 4, gain: 0.07, sp, band: true });
    },
    step: (sp) => noise({ dur: 0.04, f0: 450, f1: 250, gain: 0.07, sp }),
    callout: () => { // radio blip
      tone({ type: 'square', dur: 0.05, f0: 1900, gain: 0.05, cutoff: 3500 });
      tone({ at: 0.07, type: 'square', dur: 0.06, f0: 1500, gain: 0.05, cutoff: 3500 });
      noise({ dur: 0.14, f0: 2500, q: 1, gain: 0.025, band: true });
    },
    spotted: (sp) => tone({ type: 'square', dur: 0.05, f0: 1300, f1: 1500, gain: 0.05, sp }),
    cleared: () => [523, 659, 784].forEach((f, i) => tone({ at: i * 0.13, type: 'triangle', dur: 0.28, f0: f, gain: 0.22 })),
    rescued: () => {
      tone({ dur: 0.35, f0: 880, gain: 0.16 });
      tone({ at: 0.1, dur: 0.4, f0: 1320, gain: 0.12 });
    },
    victory: () => [523, 659, 784, 1047].forEach((f, i) => tone({ at: i * 0.15, type: 'triangle', dur: 0.4, f0: f, gain: 0.25 })),
    death: () => {
      tone({ type: 'sawtooth', dur: 1.0, f0: 320, f1: 50, gain: 0.25, cutoff: 1200 });
      noise({ dur: 0.5, f0: 800, f1: 150, gain: 0.25 });
    },
    flashBang: (sp, flashed) => {
      noise({ dur: 0.7, f0: 7000, f1: 600, gain: 0.9, sp });
      tone({ dur: 0.15, f0: 120, f1: 40, gain: 0.6, sp });
      // ringing: only really heard by a flashed player
      tone({ at: 0.05, dur: 2.8, f0: 3000, gain: flashed ? 0.16 : 0.025 * Math.max(sp.gain, 0.2) });
    },
  };

  // ----- events -----

  function weaponKey(ev) {
    return ev.weapon === 'pistol' ? 'pistol' : ev.weapon === 'ak' ? 'ak' : 'carbine';
  }

  /** Map a core event to [recipeName, throttleKey] or null. */
  function soundFor(ev) {
    switch (ev.type) {
      case 'shot': return weaponKey(ev);
      case 'impact': return ev.frag ? null : 'impact';
      case 'hit': return 'hit';
      case 'reload': return 'reload';
      case 'swap': return 'swap';
      case 'door': return ev.open ? 'doorOpen' : 'doorClose';
      case 'flashThrown': return 'flashThrown';
      case 'flashBang': return 'flashBang';
      case 'fragThrown': return 'fragThrown';
      case 'fragBeep': return 'fragBeep';
      case 'fragBlast': return 'fragBlast';
      case 'extinguisher': return 'extinguisher';
      case 'gasLeak': return 'gasLeak';
      case 'gasBoom': return 'gasBoom';
      case 'gasFire': return 'gasFire';
      case 'step': return 'step';
      case 'spotted': return 'spotted';
      case 'callout': return 'callout';
      case 'floorCleared': return 'cleared';
      case 'file': return 'file';
      case 'hostageRescued': return 'rescued';
      case 'victory': return 'victory';
      case 'playerDead': return 'death';
      default: return null;
    }
  }

  function spatialFor(ev, state) {
    const p = state.player;
    if (ev.x === undefined || ev.y === undefined || !p || ev.type === 'step' || ev.type === 'callout') return CENTER;
    const los = hasLineOfSight(state.grid, p.x, p.y, ev.x, ev.y, 'sight', false);
    return spatial(ev.x - p.x, ev.y - p.y, los);
  }

  /** Play the sounds for a batch of core events (call before they are cleared). */
  function play(events, state) {
    if (!ctx || muted || events.length === 0) return;
    for (const ev of events) {
      const name = soundFor(ev);
      if (!name) continue;
      const key = ev.type === 'shot' ? `${name}:${ev.shooter}` : name;
      if (shouldThrottle(last, key, ctx.currentTime, active, MAX_VOICES, ev.type === 'callout' ? CALLOUT_GAP : undefined)) continue;
      const sp = spatialFor(ev, state);
      if (sp.gain <= 0.003) continue;
      last.set(key, ctx.currentTime);
      RECIPES[name](sp, !!(state.player?.flashed > 0));
    }
  }

  // ----- controls -----

  function toggleMute() {
    muted = !muted;
    store(LS_MUTE, muted ? '1' : '0');
    applyMaster();
    return muted;
  }

  function setMuted(m) {
    muted = !!m;
    store(LS_MUTE, muted ? '1' : '0');
    applyMaster();
  }

  function setVolume(v) {
    volume = Math.min(1, Math.max(0, v));
    store(LS_VOL, volume);
    applyMaster();
  }

  for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, unlock, { passive: true });

  return { play, unlock, archiveAmbience, toggleMute, setMuted, setVolume, isMuted: () => muted, getVolume: () => volume };
}
