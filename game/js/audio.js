// audio.js — cute sound effects made in code with the Web Audio API.
// No audio files are needed: each sound is a few tiny synthesised notes.

let ctx = null;
let root = null;    // everything goes through here (mute)
let master = null;  // sound effects volume
let musicBus = null; // music volume (music.js plays into this)
let muted = false;
let sfxVolume = 0.8, musicVolume = 0.5;
let pitch = 1; // set for one play() call: lets a run of good moves climb up the scale

/** Browsers only allow sound after the player touches the page, so we start lazily. */
export function ensure() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    root = ctx.createGain();
    root.gain.value = muted ? 0 : 1;
    root.connect(ctx.destination);
    master = ctx.createGain();
    master.gain.value = 0.6 * sfxVolume;
    master.connect(root);
    musicBus = ctx.createGain();
    musicBus.gain.value = musicVolume;
    musicBus.connect(root);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
window.addEventListener('pointerdown', ensure, { once: true, capture: true });
window.addEventListener('keydown', ensure, { once: true, capture: true });

/** The audio context and the music channel, for music.js. */
export const audioParts = () => (ensure() ? { ctx, musicBus } : null);

const glide = (param, v) => { if (ctx) param.setTargetAtTime(v, ctx.currentTime, 0.08); };
export function setMuted(m) { muted = m; if (root) glide(root.gain, m ? 0 : 1); }
/** 0..1 */
export function setSfxVolume(v) { sfxVolume = v; if (master) glide(master.gain, 0.6 * v); }
/** 0..1 */
export function setMusicVolume(v) { musicVolume = v; if (musicBus) glide(musicBus.gain, v); }

/** One soft note. type: sine/triangle, f0 → f1 pitch glide, dur in seconds. */
function tone({ f0, f1 = f0, dur = 0.15, type = 'sine', vol = 0.25, at = 0 }) {
  const c = ensure(); if (!c || muted || sfxVolume === 0) return;
  const t = c.currentTime + at;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0 * pitch, t);
  o.frequency.exponentialRampToValueAtTime(f1 * pitch, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + dur + 0.02);
}

/** A soft puff of filtered noise (for "poof" and sizzle-y sounds). */
function puff({ dur = 0.2, freq = 1200, vol = 0.12, at = 0, type = 'bandpass', q = 0.8 }) {
  const c = ensure(); if (!c || muted || sfxVolume === 0) return;
  const t = c.currentTime + at;
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = c.createBufferSource(); src.buffer = buf;
  const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain(); g.gain.value = vol;
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

const SOUNDS = {
  pick:    () => tone({ f0: 520, f1: 760, dur: 0.09, vol: 0.16 }),
  drop:    () => { tone({ f0: 240, f1: 150, dur: 0.12, type: 'triangle', vol: 0.22 }); puff({ dur: 0.08, freq: 600, vol: 0.05 }); },
  combine: () => { tone({ f0: 400, f1: 620, dur: 0.1, vol: 0.18 }); tone({ f0: 620, f1: 900, dur: 0.12, vol: 0.16, at: 0.08 }); puff({ dur: 0.18, freq: 2200, vol: 0.05 }); },
  discover: () => {
    // a happy little major arpeggio with a soft bell on top
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      tone({ f0: f, dur: 0.35, type: 'triangle', vol: 0.18, at: i * 0.09 });
      tone({ f0: f * 2, dur: 0.25, vol: 0.05, at: i * 0.09 });
    });
  },
  nope:    () => { tone({ f0: 330, f1: 300, dur: 0.12, type: 'triangle', vol: 0.14 }); tone({ f0: 262, f1: 240, dur: 0.16, type: 'triangle', vol: 0.14, at: 0.11 }); },
  poof:    () => puff({ dur: 0.22, freq: 900, vol: 0.12 }),
  // cooking sounds
  chop:    () => { for (let i = 0; i < 3; i++) { tone({ f0: 300, f1: 180, dur: 0.05, type: 'triangle', vol: 0.18, at: i * 0.09 }); puff({ dur: 0.04, freq: 2500, vol: 0.08, at: i * 0.09 }); } },
  bubble:  () => { for (let i = 0; i < 6; i++) tone({ f0: 300 + Math.random() * 300, f1: 700 + Math.random() * 400, dur: 0.07, vol: 0.09, at: i * 0.1 + Math.random() * 0.05 }); },
  sizzle:  () => { puff({ dur: 0.8, freq: 5000, vol: 0.07, type: 'highpass', q: 0.5 }); tone({ f0: 180, f1: 160, dur: 0.3, type: 'triangle', vol: 0.05 }); },
  whirr:   () => { tone({ f0: 120, f1: 420, dur: 0.7, type: 'sawtooth', vol: 0.04 }); puff({ dur: 0.7, freq: 1200, vol: 0.05 }); },
  grind:   () => { for (let i = 0; i < 4; i++) puff({ dur: 0.09, freq: 700, vol: 0.12, at: i * 0.16 }); },
  stir:    () => { puff({ dur: 0.35, freq: 1500, vol: 0.05 }); tone({ f0: 500, f1: 700, dur: 0.12, vol: 0.08, at: 0.2 }); },
  freeze:  () => { [1568, 2093, 2637].forEach((f, i) => tone({ f0: f, dur: 0.25, vol: 0.06, at: i * 0.07 })); },
  ding:    () => { tone({ f0: 1318.5, dur: 0.6, vol: 0.12 }); tone({ f0: 2637, dur: 0.4, vol: 0.03 }); },
  serve:   () => { tone({ f0: 392, dur: 0.12, type: 'triangle', vol: 0.14 }); tone({ f0: 523.25, dur: 0.2, type: 'triangle', vol: 0.14, at: 0.12 }); },
  star:    () => tone({ f0: 880, f1: 1320, dur: 0.12, type: 'triangle', vol: 0.12 }),
  rankup:  () => { [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => { tone({ f0: f, dur: 0.4, type: 'triangle', vol: 0.15, at: i * 0.11 }); }); },
  click:   () => tone({ f0: 880, f1: 700, dur: 0.05, vol: 0.08 }),
  knock:   () => { [0, 0.16, 0.42].forEach((at) => { tone({ f0: 190, f1: 120, dur: 0.07, type: 'triangle', vol: 0.3, at }); puff({ dur: 0.04, freq: 900, vol: 0.12, at }); }); },
  purr:    () => { for (let i = 0; i < 3; i++) { tone({ f0: 46, f1: 42, dur: 0.42, type: 'sawtooth', vol: 0.05, at: i * 0.5 }); puff({ dur: 0.4, freq: 220, vol: 0.05, at: i * 0.5 }); } },
  // juice: tiny extra sounds for game feel
  pop:     () => { tone({ f0: 420, f1: 980, dur: 0.08, vol: 0.14 }); tone({ f0: 1200, f1: 1500, dur: 0.06, vol: 0.05, at: 0.05 }); },
  plop:    () => { tone({ f0: 180, f1: 110, dur: 0.1, type: 'triangle', vol: 0.18 }); puff({ dur: 0.06, freq: 400, vol: 0.06 }); },
  tick:    () => tone({ f0: 1568, f1: 1760, dur: 0.06, type: 'triangle', vol: 0.08 }),
  whoosh:  () => puff({ dur: 0.3, freq: 1800, vol: 0.07, q: 0.6 }),
  fanfare: () => {
    [523.25, 659.25, 783.99].forEach((f, i) => tone({ f0: f, dur: 0.18, type: 'triangle', vol: 0.15, at: i * 0.1 }));
    [1046.5, 1318.5, 1568].forEach((f) => tone({ f0: f, dur: 0.9, type: 'triangle', vol: 0.09, at: 0.32 }));
    tone({ f0: 2093, dur: 0.7, vol: 0.04, at: 0.34 });
  },
  coin:    () => { tone({ f0: 988, dur: 0.08, type: 'triangle', vol: 0.12 }); tone({ f0: 1319, dur: 0.25, type: 'triangle', vol: 0.12, at: 0.07 }); },
};

/** Plays a sound. opts.pitch (e.g. 1.12) raises it: rising notes for a run of good moves. */
export function play(name, opts) {
  pitch = opts?.pitch || 1;
  try { SOUNDS[name]?.(); } catch (e) { /* sound is never important enough to crash */ }
  pitch = 1;
}
