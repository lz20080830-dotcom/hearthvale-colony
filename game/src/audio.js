// audio.js — small synthesized sounds, no audio files: a chop is a filtered
// noise knock, a finished building is two warm notes. One job: sound.
// The sim queues names in state.sfx; this file drains the queue each frame.

let ctx = null;
let master = null;
const lastPlayed = new Map();

export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.16;
    master.connect(ctx.destination);
  } catch { ctx = null; }
}

function tone(freq, dur, type = 'sine', vol = 1, slideTo = null, delay = 0) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(gain); gain.connect(master);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}

function knock(dur = 0.07, freq = 900, vol = 0.8) {
  if (!ctx) return;
  const t0 = ctx.currentTime;
  const len = Math.max(1, (ctx.sampleRate * dur) | 0);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = freq;
  const gain = ctx.createGain();
  gain.gain.value = vol;
  src.connect(filter); filter.connect(gain); gain.connect(master);
  src.start(t0);
}

const SOUNDS = {
  chop: () => knock(0.08, 700, 0.9),
  mine: () => { tone(1900, 0.05, 'square', 0.25); knock(0.05, 1600, 0.4); },
  hammer: () => knock(0.05, 1100, 0.55),
  pop: () => tone(520, 0.09, 'sine', 0.6, 880),
  cook: () => tone(300, 0.12, 'triangle', 0.4, 420),
  eat: () => tone(240, 0.08, 'triangle', 0.35, 190),
  plan: () => tone(660, 0.07, 'triangle', 0.4),
  deny: () => tone(160, 0.1, 'square', 0.2),
  built: () => { tone(523, 0.14, 'triangle', 0.55); tone(784, 0.2, 'triangle', 0.55, null, 0.1); },
  arrive: () => { tone(659, 0.12, 'sine', 0.5); tone(880, 0.18, 'sine', 0.5, null, 0.09); },
};

export function drainSfx(state) {
  if (!state.sfx.length) return;
  const names = state.sfx.splice(0, state.sfx.length);
  if (!ctx) return;
  const now = performance.now();
  let played = 0;
  for (const name of names) {
    if (played >= 5) break;
    if (now - (lastPlayed.get(name) || 0) < 70) continue;
    const fn = SOUNDS[name];
    if (fn) { fn(); lastPlayed.set(name, now); played++; }
  }
}
