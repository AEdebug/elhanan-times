// Every sound is synthesized with the Web Audio API: no audio files.
// Muted by default; the audio context starts on the first unmute.
let ctx = null, out = null, noise = null;
let enabled = localStorage.getItem('et-sound') === 'on';

export const isEnabled = () => enabled;

export function setEnabled(on) {
  enabled = on;
  localStorage.setItem('et-sound', on ? 'on' : 'off');
  if (on) ensure();
  if (ctx) on ? ctx.resume() : ctx.suspend();
}

function ensure() {
  if (ctx) return;
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  out = ctx.createGain();
  out.gain.value = 0.55;
  out.connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

function ready() {
  if (!enabled) return false;
  ensure();
  if (ctx.state === 'suspended') ctx.resume();
  return true;
}

function noiseSource(t, dur) {
  const s = ctx.createBufferSource();
  s.buffer = noise;
  s.loop = true;
  s.start(t, Math.random() * 1.5);
  s.stop(t + dur + 0.05);
  return s;
}

function filter(type, freq, q = 0.8) {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  return f;
}

export function lampClick() {
  if (!ready()) return;
  const t = ctx.currentTime;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.9, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
  noiseSource(t, 0.05).connect(filter('highpass', 2500)).connect(g).connect(out);
  const o = ctx.createOscillator();
  const og = ctx.createGain();
  o.frequency.value = 1900;
  og.gain.setValueAtTime(0.15, t);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
  o.connect(og).connect(out);
  o.start(t); o.stop(t + 0.04);
}

/** Paper rustle: band-passed noise with a fluttering envelope. */
export function rustle(dur = 0.6, level = 0.5) {
  if (!ready()) return;
  const t = ctx.currentTime;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  for (let x = 0; x < dur; x += 0.025) {
    const env = Math.sin(Math.PI * (x / dur));
    g.gain.linearRampToValueAtTime(level * env * (0.3 + Math.random() * 0.9), t + x);
  }
  g.gain.linearRampToValueAtTime(0.0001, t + dur);
  const bp = filter('bandpass', 2600, 0.6);
  bp.frequency.setValueAtTime(1800, t);
  bp.frequency.linearRampToValueAtTime(3600, t + dur);
  noiseSource(t, dur).connect(filter('highpass', 700)).connect(bp).connect(g).connect(out);
}

/** Crumpling: dense random crackles. */
export function crumple(dur = 0.75) {
  if (!ready()) return;
  const t = ctx.currentTime;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  for (let x = 0; x < dur; x += 0.012) {
    const v = Math.random() < 0.35 ? 0.4 + Math.random() * 0.8 : Math.random() * 0.12;
    g.gain.setValueAtTime(v * (1 - x / dur * 0.5), t + x);
  }
  g.gain.setValueAtTime(0.0001, t + dur);
  noiseSource(t, dur).connect(filter('highpass', 1400, 0.5)).connect(g).connect(out);
}

export function whoosh() {
  if (!ready()) return;
  const t = ctx.currentTime;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.18, t + 0.12);
  g.gain.linearRampToValueAtTime(0.0001, t + 0.45);
  const bp = filter('bandpass', 500, 1.2);
  bp.frequency.linearRampToValueAtTime(1400, t + 0.4);
  noiseSource(t, 0.5).connect(bp).connect(g).connect(out);
}

export function thud(level = 1) {
  if (!ready()) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.setValueAtTime(140, t);
  o.frequency.exponentialRampToValueAtTime(55, t + 0.12);
  g.gain.setValueAtTime(0.45 * level, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
  o.connect(g).connect(out);
  o.start(t); o.stop(t + 0.2);
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.25 * level, t);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
  noiseSource(t, 0.1).connect(filter('lowpass', 900)).connect(ng).connect(out);
}

/** Paper ball hitting a metal bin rim. */
export function clang() {
  if (!ready()) return;
  const t = ctx.currentTime;
  for (const [f, a, d] of [[620, 0.22, 0.5], [1180, 0.12, 0.35], [1730, 0.06, 0.25]]) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = f * (0.98 + Math.random() * 0.04);
    g.gain.setValueAtTime(a, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + d + 0.02);
  }
}

export function buzz() {
  if (!ready()) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  o.type = 'square';
  o.frequency.value = 150;
  const g = ctx.createGain();
  g.gain.value = 0;
  for (const [s, e] of [[0, 0.16], [0.24, 0.4]]) {
    g.gain.setValueAtTime(0.0001, t + s);
    g.gain.linearRampToValueAtTime(0.08, t + s + 0.01);
    g.gain.setValueAtTime(0.08, t + e - 0.01);
    g.gain.linearRampToValueAtTime(0.0001, t + e);
  }
  o.connect(filter('lowpass', 400)).connect(g).connect(out);
  o.start(t); o.stop(t + 0.45);
}

export function sip() {
  if (!ready()) return;
  const t = ctx.currentTime;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.2, t + 0.1);
  g.gain.setValueAtTime(0.2, t + 0.45);
  g.gain.linearRampToValueAtTime(0.0001, t + 0.6);
  const bp = filter('bandpass', 700, 3);
  bp.frequency.linearRampToValueAtTime(1500, t + 0.55);
  noiseSource(t, 0.65).connect(bp).connect(g).connect(out);
}

export function pop() {
  if (!ready()) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.setValueAtTime(520, t);
  o.frequency.exponentialRampToValueAtTime(1040, t + 0.09);
  g.gain.setValueAtTime(0.16, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
  o.connect(g).connect(out);
  o.start(t); o.stop(t + 0.22);
}
