// All sound is synthesised on the spot with the Web Audio API — there are no audio files in the
// entry. The context is created on the first click so browsers allow it, and a master gain lets the
// mute key silence everything without tearing the graph down.

let context = null;
let master = null;
let muted = false;
const VOLUME = 0.3;

function audio() {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext ?? window.webkitAudioContext;
  if (!Ctor) return null;
  if (!context) {
    context = new Ctor();
    master = context.createGain();
    master.gain.value = muted ? 0 : VOLUME;
    master.connect(context.destination);
  }
  if (context.state === 'suspended') context.resume().catch(() => {});
  return context;
}

export function wakeAudio() {
  audio();
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : VOLUME;
  return muted;
}

export function isMuted() {
  return muted;
}

function tone({ start, end = start, duration = 0.16, type = 'sine', gain = 0.35, delay = 0, curve = 'exp' }) {
  const ac = audio();
  if (!ac || !master || muted) return;
  const t0 = ac.currentTime + delay;
  const oscillator = ac.createOscillator();
  const envelope = ac.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(Math.max(20, start), t0);
  if (curve === 'exp') {
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, end), t0 + duration);
  } else {
    oscillator.frequency.linearRampToValueAtTime(Math.max(20, end), t0 + duration);
  }
  envelope.gain.setValueAtTime(0.0001, t0);
  envelope.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  envelope.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  oscillator.connect(envelope);
  envelope.connect(master);
  oscillator.start(t0);
  oscillator.stop(t0 + duration + 0.03);
}

function noise({ duration = 0.18, gain = 0.4, cutoff = 1200, sweep = 400, delay = 0, type = 'lowpass' }) {
  const ac = audio();
  if (!ac || !master || muted) return;
  const length = Math.max(1, Math.floor(ac.sampleRate * duration));
  const buffer = ac.createBuffer(1, length, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const source = ac.createBufferSource();
  source.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = type;
  const t0 = ac.currentTime + delay;
  filter.frequency.setValueAtTime(cutoff, t0);
  filter.frequency.exponentialRampToValueAtTime(Math.max(80, sweep), t0 + duration);
  const envelope = ac.createGain();
  envelope.gain.setValueAtTime(gain, t0);
  envelope.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  source.connect(filter);
  filter.connect(envelope);
  envelope.connect(master);
  source.start(t0);
}

export function sfxMine() {
  noise({ duration: 0.1, gain: 0.32, cutoff: 900, sweep: 240 });
  tone({ start: 168, end: 96, duration: 0.12, type: 'triangle', gain: 0.18 });
}

export function sfxPlace() {
  tone({ start: 420, end: 260, duration: 0.08, type: 'square', gain: 0.12 });
  noise({ duration: 0.06, gain: 0.18, cutoff: 2000, sweep: 600 });
}

export function sfxBounce() {
  tone({ start: 620, end: 190, duration: 0.26, type: 'triangle', gain: 0.26 });
  tone({ start: 330, end: 130, duration: 0.3, type: 'sine', gain: 0.18, delay: 0.04 });
}

export function sfxBurst() {
  noise({ duration: 0.34, gain: 0.5, cutoff: 1500, sweep: 150 });
  tone({ start: 130, end: 46, duration: 0.32, type: 'sawtooth', gain: 0.2 });
}

export function sfxWarp() {
  tone({ start: 190, end: 1500, duration: 0.22, type: 'sine', gain: 0.2 });
  tone({ start: 1200, end: 300, duration: 0.24, type: 'triangle', gain: 0.14, delay: 0.06 });
  noise({ duration: 0.16, gain: 0.16, cutoff: 3000, sweep: 1800, type: 'bandpass' });
}

export function sfxShard() {
  [660, 880, 1320].forEach((freq, i) => {
    tone({ start: freq, end: freq * 1.01, duration: 0.22, type: 'triangle', gain: 0.2, delay: i * 0.06 });
  });
}

export function sfxWin() {
  [523, 659, 784, 1047, 1319].forEach((freq, i) => {
    tone({ start: freq, end: freq, duration: 0.34, type: 'triangle', gain: 0.18, delay: i * 0.1 });
  });
}

export function sfxLose() {
  tone({ start: 240, end: 48, duration: 0.9, type: 'sawtooth', gain: 0.24 });
  tone({ start: 120, end: 36, duration: 1.1, type: 'sine', gain: 0.2, delay: 0.1 });
  noise({ duration: 0.8, gain: 0.22, cutoff: 800, sweep: 90 });
}

export function sfxClick() {
  tone({ start: 460, end: 620, duration: 0.05, type: 'square', gain: 0.09 });
}
