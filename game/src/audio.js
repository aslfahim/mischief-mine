// Every sound in the mine is synthesized with WebAudio at the moment it plays: no files, no network.

let audio = null;
let master = null;
let limiter = null;
let muted = false;
let noise = null;

function context() {
  if (audio) return audio;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  audio = new Ctor();
  master = audio.createGain();
  master.gain.value = muted ? 0 : 0.45;
  // A burst can stack a crunch and two tones; a gentle limiter keeps the sum from clipping.
  limiter = audio.createDynamicsCompressor();
  limiter.threshold.value = -8;
  limiter.knee.value = 12;
  limiter.ratio.value = 8;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.18;
  master.connect(limiter).connect(audio.destination);
  return audio;
}

/** Called from a click so the browser lets the mine make noise. */
export function wakeAudio() {
  const ctx = context();
  if (ctx && ctx.state === 'suspended') ctx.resume();
}

export function toggleMute() {
  muted = !muted;
  if (master && audio) master.gain.setTargetAtTime(muted ? 0 : 0.45, audio.currentTime, 0.03);
  return muted;
}

export function isMuted() {
  return muted;
}

function noiseBuffer(ctx) {
  if (noise) return noise;
  const length = Math.floor(ctx.sampleRate * 0.7);
  noise = ctx.createBuffer(1, length, ctx.sampleRate);
  const channel = noise.getChannelData(0);
  for (let i = 0; i < length; i++) channel[i] = Math.random() * 2 - 1;
  return noise;
}

function tone(from, to, duration, { type = 'sine', gain = 0.1, delay = 0 } = {}) {
  const ctx = context();
  if (!ctx) return;
  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, start);
  if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(18, to), start + duration);
  env.gain.setValueAtTime(0.0001, start);
  env.gain.exponentialRampToValueAtTime(gain, start + Math.min(0.02, duration * 0.25));
  env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(env).connect(master);
  osc.start(start);
  osc.stop(start + duration + 0.05);
}

function crunch(duration, gain, cutoff, { delay = 0, type = 'lowpass' } = {}) {
  const ctx = context();
  if (!ctx) return;
  const start = ctx.currentTime + delay;
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(cutoff, start);
  filter.Q.value = 0.8;
  const env = ctx.createGain();
  env.gain.setValueAtTime(gain, start);
  env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  source.connect(filter).connect(env).connect(master);
  source.start(start, Math.random() * 0.3);
  source.stop(start + duration + 0.05);
}

export function sfxMine() {
  crunch(0.1, 0.14, 820);
  tone(105 + Math.random() * 25, 60, 0.11, { type: 'triangle', gain: 0.05 });
}

export function sfxPlace() {
  tone(230 + Math.random() * 30, 180, 0.07, { type: 'square', gain: 0.035 });
  crunch(0.055, 0.06, 1500);
}

export function sfxBounce() {
  tone(250, 690, 0.15, { type: 'sine', gain: 0.13 });
  tone(700, 430, 0.09, { type: 'sine', gain: 0.04, delay: 0.1 });
}

export function sfxBurst() {
  crunch(0.4, 0.26, 650);
  tone(150, 40, 0.38, { type: 'sine', gain: 0.15 });
  tone(90, 55, 0.2, { type: 'square', gain: 0.03, delay: 0.02 });
}

export function sfxWarp() {
  tone(1420, 210, 0.32, { type: 'sine', gain: 0.075 });
  tone(900, 160, 0.27, { type: 'triangle', gain: 0.03, delay: 0.04 });
}

export function sfxShard() {
  [880, 1320, 1760].forEach((freq, i) => tone(freq, freq * 1.01, 0.18, { type: 'sine', gain: 0.07, delay: i * 0.055 }));
}

export function sfxWin() {
  [523, 659, 784, 1046].forEach((freq, i) => tone(freq, freq, 0.3, { type: 'triangle', gain: 0.09, delay: i * 0.12 }));
}

export function sfxLose() {
  tone(220, 70, 0.9, { type: 'sawtooth', gain: 0.06 });
  crunch(0.8, 0.12, 380);
}

export function sfxClick() {
  tone(540, 400, 0.05, { type: 'square', gain: 0.025 });
}
