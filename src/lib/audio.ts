/**
 * Original synthesized classroom sounds (Web Audio API). No audio files, no network.
 * A single shared AudioContext; every playing node is tracked so "Stop" silences everything.
 */
import type { SoundId } from "./types";

export const SOUNDS: { id: SoundId; name: string; emoji: string }[] = [
  { id: "bell", name: "Bell", emoji: "🔔" },
  { id: "chime", name: "Chime", emoji: "🎐" },
  { id: "ding", name: "Ding", emoji: "✨" },
  { id: "applause", name: "Applause", emoji: "👏" },
  { id: "attention", name: "Attention", emoji: "📣" },
  { id: "fanfare", name: "Trumpet Ta-da", emoji: "🎺" },
  { id: "sadTrombone", name: "Sad Trombone", emoji: "😢" },
  { id: "drumroll", name: "Drumroll", emoji: "🥁" },
  { id: "whistle", name: "Whistle", emoji: "😗" },
  { id: "buzzer", name: "Buzzer", emoji: "🚫" },
  { id: "magic", name: "Magic Sparkle", emoji: "🪄" },
  { id: "xylophone", name: "Clean-up Tune", emoji: "🎶" },
  { id: "gong", name: "Gong", emoji: "🥢" },
  { id: "countdown", name: "Countdown Beeps", emoji: "⏱️" },
  { id: "doorbell", name: "Doorbell", emoji: "🚪" },
];

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const active = new Set<AudioScheduledSourceNode>();
let settings = { volume: 0.7, muted: false };

export function setAudioSettings(volume: number, muted: boolean) {
  settings = { volume: Math.max(0, Math.min(1, volume)), muted };
  if (master && ctx) master.gain.setValueAtTime(settings.muted ? 0 : settings.volume, ctx.currentTime);
}

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) {
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = settings.muted ? 0 : settings.volume;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function track(node: AudioScheduledSourceNode) {
  active.add(node);
  node.onended = () => active.delete(node);
}

function tone(c: AudioContext, freq: number, start: number, dur: number, peak = 0.35, type: OscillatorType = "sine") {
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(peak, start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(g).connect(master!);
  osc.start(start);
  osc.stop(start + dur + 0.05);
  track(osc);
}

function bell(c: AudioContext, t: number) {
  // Inharmonic partials give a bell-like timbre.
  [1, 2.01, 2.76, 4.07, 5.4].forEach((ratio, i) => tone(c, 523.25 * ratio, t, 2.2 - i * 0.3, 0.3 / (i + 1)));
}

function chime(c: AudioContext, t: number) {
  [783.99, 987.77, 1174.66, 1567.98].forEach((f, i) => tone(c, f, t + i * 0.16, 1.4, 0.18, "triangle"));
}

function ding(c: AudioContext, t: number) {
  tone(c, 1318.5, t, 0.9, 0.3);
  tone(c, 2637, t, 0.5, 0.08);
}

function attention(c: AudioContext, t: number) {
  [659.25, 880, 1046.5].forEach((f, i) => tone(c, f, t + i * 0.22, 0.45, 0.28, "square"));
}

/** A short room echo, so claps sound like they're in a classroom instead of floating in space. */
let roomIR: AudioBuffer | null = null;
function room(c: AudioContext): AudioNode {
  if (!roomIR || roomIR.sampleRate !== c.sampleRate) {
    const len = Math.floor(c.sampleRate * 0.35);
    roomIR = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = roomIR.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3) * 0.5;
    }
  }
  const conv = c.createConvolver();
  conv.buffer = roomIR;
  const wet = c.createGain();
  wet.gain.value = 0.28;
  conv.connect(wet).connect(master!);
  return conv;
}

function noiseBuffer(c: AudioContext, seconds: number): AudioBuffer {
  const b = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

/**
 * A class clapping: about 14 people, each clapping 4–6 times a second with their own rhythm and
 * hand "pitch". Each clap is a quick burst of noise shaped like a real hand clap (a sharp attack,
 * ~30 ms decay, with the body around 1–2.5 kHz), and the crowd swells in, then fades out.
 */
function applause(c: AudioContext, t: number) {
  const dur = 3.2;
  const buf = noiseBuffer(c, 0.12);
  const out = c.createGain();
  out.gain.setValueAtTime(0.0001, t);
  out.gain.exponentialRampToValueAtTime(1, t + 0.35);
  out.gain.setValueAtTime(1, t + dur - 1.1);
  out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  out.connect(master!);
  out.connect(room(c));
  for (let p = 0; p < 14; p++) {
    const rate = 4 + Math.random() * 2.2; // claps per second
    const body = 900 + Math.random() * 1500; // each person's hands sound a bit different
    const loud = 0.12 + Math.random() * 0.1;
    let at = t + Math.random() * 0.3;
    // A few people stop early and a few start late, like a real class.
    const stop = t + dur - Math.random() * 0.9;
    while (at < stop) {
      const src = c.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 0.85 + Math.random() * 0.3;
      const bp = c.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = body * (0.92 + Math.random() * 0.16);
      bp.Q.value = 1.1;
      const hp = c.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 450;
      const g = c.createGain();
      const amp = loud * (0.7 + Math.random() * 0.6);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.linearRampToValueAtTime(amp, at + 0.0015);
      g.gain.exponentialRampToValueAtTime(amp * 0.25, at + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.045);
      src.connect(hp).connect(bp).connect(g).connect(out);
      src.start(at, Math.random() * 0.05, 0.06);
      track(src);
      at += (1 / rate) * (0.8 + Math.random() * 0.4);
    }
  }
}

/* ---------- more classroom sounds (all synthesized here; no files) ---------- */

function drumroll(c: AudioContext, t: number) {
  const buf = noiseBuffer(c, 0.08);
  const dur = 2.2;
  let at = t;
  let i = 0;
  while (at < t + dur) {
    const src = c.createBufferSource();
    src.buffer = buf;
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 2200;
    bp.Q.value = 0.7;
    const g = c.createGain();
    const swell = 0.08 + 0.22 * ((at - t) / dur);
    g.gain.setValueAtTime(swell * (i % 2 ? 0.8 : 1), at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
    src.connect(bp).connect(g).connect(master!);
    src.start(at, 0, 0.06);
    track(src);
    at += 0.032;
    i++;
  }
  // Cymbal crash at the end.
  const crash = c.createBufferSource();
  crash.buffer = noiseBuffer(c, 1.6);
  const hp = c.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 5000;
  const g = c.createGain();
  g.gain.setValueAtTime(0.35, t + dur);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 1.5);
  crash.connect(hp).connect(g).connect(master!);
  crash.start(t + dur);
  track(crash);
  tone(c, 110, t + dur, 0.5, 0.4); // the bass drum hit
}

function whistle(c: AudioContext, t: number) {
  const osc = c.createOscillator();
  const trill = c.createOscillator();
  const trillGain = c.createGain();
  const g = c.createGain();
  osc.frequency.value = 2900;
  trill.frequency.value = 28; // the pea rattling in the whistle
  trillGain.gain.value = 140;
  trill.connect(trillGain).connect(osc.frequency);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.2, t + 0.03);
  g.gain.setValueAtTime(0.2, t + 0.75);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
  osc.connect(g).connect(master!);
  osc.start(t);
  trill.start(t);
  osc.stop(t + 0.9);
  trill.stop(t + 0.9);
  track(osc);
  track(trill);
}

function buzzer(c: AudioContext, t: number) {
  tone(c, 140, t, 0.8, 0.25, "square");
  tone(c, 147, t, 0.8, 0.2, "sawtooth");
}

function magic(c: AudioContext, t: number) {
  [1046.5, 1318.5, 1568, 2093, 2637, 3136, 4186].forEach((f, i) => tone(c, f, t + i * 0.07, 0.7, 0.12, "triangle"));
}

function xylophone(c: AudioContext, t: number) {
  // A cheerful "time to clean up" tune.
  const notes = [523.25, 659.25, 783.99, 659.25, 698.46, 880, 783.99, 1046.5];
  notes.forEach((f, i) => {
    tone(c, f, t + i * 0.2, 0.5, 0.3);
    tone(c, f * 3.98, t + i * 0.2, 0.12, 0.05); // the bright "tock" of a wooden bar
  });
}

function gong(c: AudioContext, t: number) {
  [1, 1.48, 2.11, 2.73, 3.42].forEach((r, i) => tone(c, 98 * r, t + i * 0.01, 4 - i * 0.5, 0.3 / (i + 1)));
}

function countdown(c: AudioContext, t: number) {
  [0, 1, 2].forEach((i) => tone(c, 880, t + i, 0.18, 0.3, "square"));
  tone(c, 1760, t + 3, 0.6, 0.32, "square");
}

function doorbell(c: AudioContext, t: number) {
  tone(c, 659.25, t, 1.2, 0.35);
  tone(c, 523.25, t + 0.55, 1.6, 0.35);
}

const PLAYERS: Record<SoundId, (c: AudioContext, t: number) => void> = {
  bell,
  chime,
  ding,
  attention,
  applause,
  fanfare: (c, t) => fanfare(c, t),
  sadTrombone: (c, t) => lose(c, t),
  drumroll,
  whistle,
  buzzer,
  magic,
  xylophone,
  gong,
  countdown,
  doorbell,
};

/** A brass-like note: sawtooth through a soft low-pass filter, with a little vibrato. */
function brass(c: AudioContext, freq: number, start: number, dur: number, peak = 0.22, endFreq?: number) {
  const osc = c.createOscillator();
  const lfo = c.createOscillator();
  const lfoGain = c.createGain();
  const filter = c.createBiquadFilter();
  const g = c.createGain();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, start + dur);
  lfo.frequency.value = 5.5;
  lfoGain.gain.value = freq * 0.012;
  lfo.connect(lfoGain).connect(osc.frequency);
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(1400, start);
  filter.Q.value = 1.2;
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(peak, start + 0.04);
  g.gain.setValueAtTime(peak * 0.85, start + Math.max(0.05, dur - 0.08));
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(filter).connect(g).connect(master!);
  osc.start(start);
  lfo.start(start);
  osc.stop(start + dur + 0.05);
  lfo.stop(start + dur + 0.05);
  track(osc);
  track(lfo);
}

/** Trumpet "ta-da-da-DAAA!" for a correct answer. */
function fanfare(c: AudioContext, t: number) {
  const notes: [number, number, number][] = [
    [392.0, 0, 0.13], // G4
    [392.0, 0.15, 0.13],
    [392.0, 0.3, 0.13],
    [523.25, 0.45, 0.75], // C5, held
  ];
  for (const [f, at, d] of notes) {
    brass(c, f, t + at, d);
    brass(c, f * 1.5, t + at, d, 0.08); // a fifth above makes it sound like a section
  }
}

/** Sad trombone "wah-wah-wah-waaah" for a point lost. */
function lose(c: AudioContext, t: number) {
  const notes: [number, number, number, number?][] = [
    [311.13, 0, 0.32],
    [293.66, 0.36, 0.32],
    [277.18, 0.72, 0.32],
    [261.63, 1.08, 0.9, 246.94],
  ];
  for (const [f, at, d, end] of notes) brass(c, f / 2, t + at, d, 0.26, end ? end / 2 : undefined);
}

const EFFECTS = { fanfare, lose };

/** Game effects that aren't on the soundboard: "fanfare" (correct) and "lose" (point lost). */
export function playEffect(id: keyof typeof EFFECTS): boolean {
  if (settings.muted) return false;
  const c = getCtx();
  if (!c || !master) return false;
  EFFECTS[id](c, c.currentTime + 0.02);
  return true;
}

/** Plays a sound. Returns false when audio is unavailable or muted. */
export function playSound(id: SoundId): boolean {
  if (settings.muted) return false;
  const c = getCtx();
  if (!c || !master) return false;
  PLAYERS[id]?.(c, c.currentTime + 0.02);
  return true;
}

const clips = new Set<HTMLAudioElement>();

/** Play a teacher's own sound clip (a data: URL saved in the widget). */
export function playClip(src: string): boolean {
  if (settings.muted || typeof Audio === "undefined") return false;
  try {
    const a = new Audio(src);
    a.volume = settings.volume;
    clips.add(a);
    a.onended = () => clips.delete(a);
    void a.play().catch(() => clips.delete(a));
    return true;
  } catch {
    return false;
  }
}

export function stopAllSounds() {
  for (const a of clips) a.pause();
  clips.clear();
  for (const node of active) {
    try {
      node.stop();
    } catch {
      /* already stopped */
    }
  }
  active.clear();
}

export function isSoundId(v: unknown): v is SoundId {
  return typeof v === "string" && v in PLAYERS;
}

/**
 * Read text aloud with the browser's built-in voice (no network). Respects mute and volume.
 * Returns false when speech isn't available or sound is muted.
 */
export function speak(text: string, onEnd?: () => void): boolean {
  if (settings.muted || typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.volume = settings.volume;
    u.rate = 0.95;
    if (onEnd) {
      // onend can be skipped by some voices; a safety timer makes sure the game moves on.
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        onEnd();
      };
      u.onend = finish;
      u.onerror = finish;
      setTimeout(finish, 1500 + text.length * 90);
    }
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
    return true;
  } catch {
    return false;
  }
}
