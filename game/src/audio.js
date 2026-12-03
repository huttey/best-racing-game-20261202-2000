// audio.js — tiny WebAudio synth: engine hum tied to speed, countdown
// beeps and a lap chime. No audio files, no network. Created lazily on the
// first user gesture so browsers allow it.

let ctx = null;
let engineOsc = null;
let engineGain = null;

export function ensureAudio() {
  if (ctx) return;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = ctx.createOscillator();
    engineGain = ctx.createGain();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 60;
    engineGain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    engineOsc.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(ctx.destination);
    engineOsc.start();
  } catch {
    ctx = null;
  }
}

export function engineSound(speed01, on) {
  if (!ctx || !engineOsc) return;
  const t = ctx.currentTime;
  engineGain.gain.setTargetAtTime(on ? 0.03 + speed01 * 0.05 : 0, t, 0.1);
  engineOsc.frequency.setTargetAtTime(55 + speed01 * 160, t, 0.1);
}

export function beep(freq = 440, dur = 0.12, vol = 0.12) {
  if (!ctx) return;
  try {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + dur);
  } catch { /* audio is decoration; never break the game */ }
}

export function lapChime() {
  beep(660, 0.1, 0.12);
  setTimeout(() => beep(880, 0.16, 0.12), 110);
}
