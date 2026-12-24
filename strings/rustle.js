// Winter soundscape: brass hook click, frost crystal chimes climbing a combo scale, paper, spruce needles,
// flexing wood, soft miss sigh, and snow-breath sweeps, all by WebAudio synthesis; the wind behind the windows and the church bell are
// recordings (sound/, README.md says whose). Silent until wake().
let ctx, out, noise, air, pane, bell;

export function wake() {
  if (ctx) { ctx.resume?.(); return; }
  ctx = new AudioContext();
  out = ctx.createGain();
  out.gain.value = 0.8;
  const limit = ctx.createDynamicsCompressor();
  out.connect(limit).connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  document.addEventListener('visibilitychange', () => (document.hidden ? ctx.suspend() : ctx.resume())); // the wind does not blow from a page that is put away

  air = ctx.createGain();
  pane = ctx.createBiquadFilter();
  pane.type = 'lowpass';
  outdoors(0);
  const record = (name) => fetch(`./sound/${name}.mp3`).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b));
  record('wind').then((buffer) => {
    const wind = ctx.createBufferSource(), rise = ctx.createGain();
    Object.assign(wind, { buffer, loop: true, loopStart: 1, loopEnd: 57 }); // a second to spare on either side: decoders begin a little apart
    rise.gain.setValueAtTime(0, ctx.currentTime);
    rise.gain.linearRampToValueAtTime(1, ctx.currentTime + 4);
    wind.connect(pane).connect(air).connect(rise).connect(out);
    wind.start(0, 1);
  }).catch(() => {});
  record('bell').then((buffer) => { bell = buffer; }).catch(() => {});
}

// The winter behind the glass: near while the room is dark, further off as the tree is lit. lit: 0..1
export function outdoors(lit) {
  if (!ctx) return;
  air.gain.value = 0.25 - 0.12 * lit;
  pane.frequency.value = 1500 - 900 * lit;
}

function hiss({ f, to = f, q = 0.8, g, len, attack = 0.004, after = 0, type = 'bandpass' }) {
  const t = ctx.currentTime + after;
  const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), e = ctx.createGain();
  s.buffer = noise;
  b.type = type; b.Q.value = q;
  b.frequency.setValueAtTime(f, t);
  b.frequency.exponentialRampToValueAtTime(Math.max(40, to), t + len);
  e.gain.setValueAtTime(0.0001, t);
  e.gain.linearRampToValueAtTime(g, t + attack);
  e.gain.exponentialRampToValueAtTime(0.0001, t + attack + len);
  s.connect(b).connect(e).connect(out);
  s.start(t, Math.random() * 1.2, attack + len + 0.06);
}

function glassTone(freq, gain = 0.065, len = 0.65, after = 0) {
  const t = ctx.currentTime + after;
  for (const [mul, amp, dur] of [[1, 1, len], [2.756, 0.22, len * 0.45]]) {
    const o = ctx.createOscillator(), e = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq * mul, t);
    e.gain.setValueAtTime(0.0001, t);
    e.gain.linearRampToValueAtTime(gain * amp, t + 0.005);
    e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(e).connect(out);
    o.start(t);
    o.stop(t + dur + 0.04);
  }
}

const SCALE = [1046.5, 1174.7, 1318.5, 1568.0, 1760.0, 2093.0, 2349.3, 2637.0]; // C6..E7 winter pentatonic
const some = (n, f) => { for (let i = 0; i < n; i++) f(i); };
const R = Math.random;

const SOUNDS = {
  // Soft frost tick when the arc settles onto a hook (clear positive confirmation!)
  tick: (step = 0) => {
    glassTone(SCALE[Math.min(SCALE.length - 1, 2 + step)], 0.024, 0.16, 0);
    hiss({ f: 4600, to: 3200, q: 4, g: 0.05, len: 0.022 });
  },
  // Crisp brass-hook catch + needle rustle + combo chime climbing the pentatonic scale!
  hook: (combo = 1) => {
    const idx = Math.min(SCALE.length - 1, Math.max(0, combo - 1));
    glassTone(SCALE[idx], 0.055, 0.55, 0.01);
    if (combo >= 3 && idx + 2 < SCALE.length) glassTone(SCALE[idx + 2], 0.025, 0.48, 0.055);
    hiss({ f: 4400, to: 2200, q: 3.6, g: 0.17, len: 0.028 });
    some(7, () => hiss({ f: 3400 + R() * 4800, q: 2.1, g: 0.05, len: 0.03 + R() * 0.05, after: 0.015 + R() * 0.15 }));
    hiss({ f: 185, to: 85, g: 0.28, len: 0.10, type: 'lowpass' });
  },
  box: (k = 1) => {
    hiss({ f: 960, to: 420, g: 0.25 * k, len: 0.06 });
    hiss({ f: 250, to: 115, g: 0.34 * k, len: 0.1, type: 'lowpass' });
  },
  crouch: (k = 1) => {
    const n = k > 1 ? 8 : 5;
    some(n, (i) => hiss({ f: 360 + R() * 240 + i * 38, q: 14, g: 0.09, len: 0.024 + R() * 0.022, after: i * 0.048 + R() * 0.025 }));
  },
  swing: (idx = 2) => {
    some(6, (i) => hiss({ f: 280 + idx * 70 + i * 45, q: 15, g: 0.10, len: 0.03, after: i * 0.038 }));
    hiss({ f: 2600, to: 4200, q: 1.2, g: 0.05, len: 0.09 });
  },
  sweetCue: () => {
    glassTone(2093, 0.032, 0.32, 0);
    hiss({ f: 2800, to: 5200, q: 1.5, g: 0.055, len: 0.06 });
  },
  leap: (k = 1) => {
    hiss({ f: 480, to: 2900, q: 0.65, g: 0.18 * k, len: 0.22, attack: 0.025 });
    some(6, () => hiss({ f: 4200 + R() * 4200, q: 2, g: 0.045 * k, len: 0.055, after: R() * 0.12 }));
  },
  sweet: (k = 1) => {
    hiss({ f: 650, to: 5400, q: 0.85, g: 0.28 * k, len: 0.36, attack: 0.04 });
    some(12, () => hiss({ f: 5800 + R() * 5200, q: 4.5, g: 0.052, len: 0.055, after: 0.04 + R() * 0.28 }));
    glassTone(1568, 0.038, 0.45, 0.02);
    glassTone(2093, 0.030, 0.48, 0.08);
  },
  // Soft falling airy sigh + parchment flutter on a miss (gentle, never scolding)
  miss: () => {
    hiss({ f: 1600, to: 540, q: 0.8, g: 0.14, len: 0.42, attack: 0.04 });
    some(3, (i) => hiss({ f: 1400 + i * 350, q: 1.0, g: 0.11, len: 0.045, after: 0.08 + i * 0.04 }));
  },
  chime: (hNorm = 0.5) => {
    const idx = Math.min(SCALE.length - 1, Math.max(0, Math.floor(hNorm * SCALE.length)));
    glassTone(SCALE[idx], 0.068, 0.85, 0);
    if (idx + 2 < SCALE.length) glassTone(SCALE[idx + 2], 0.026, 0.65, 0.055);
    hiss({ f: 5500, to: 8000, q: 3, g: 0.035, len: 0.06 });
  },
  breath: () => {
    hiss({ f: 1200, to: 3600, q: 0.7, g: 0.08, len: 1.1, attack: 0.25 });
    [2, 4, 5].forEach((n, i) => glassTone(SCALE[n], 0.026, 0.9, 0.08 + i * 0.12));
  },
  open: () => some(3, (i) => hiss({ f: 1600 + i * 520, q: 0.9, g: 0.15, len: 0.045, after: i * 0.032 })),
  fold: () => some(4, (i) => hiss({ f: 1800 + R() * 1200, q: 1.2, g: 0.19, len: 0.05, after: i * 0.20 })),
  // The church down the street, four strokes through the window
  bell: () => {
    if (!bell) return;
    const s = ctx.createBufferSource(), e = ctx.createGain();
    s.buffer = bell;
    e.gain.value = 0.16;
    s.connect(e).connect(out);
    s.start(ctx.currentTime + 1.6);
  },
  sweep: () => {
    hiss({ f: 850, to: 7200, q: 0.7, g: 0.11, len: 2.3, attack: 0.55 });
    [0, 1, 2, 3, 4, 5, 7].forEach((n, i) => glassTone(SCALE[n], 0.038, 1.25, 0.18 + i * 0.13));
  },
};

export const sound = (name, k) => { if (ctx && SOUNDS[name]) SOUNDS[name](k); };
