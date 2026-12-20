import { useSettings } from './store';

/**
 * Small synthesised sound effects (no audio files), kept quiet on purpose. Everything goes through one shared
 * AudioContext, created on first use; browsers only allow sound after the person has interacted with the page,
 * so a cue that is refused is simply skipped.
 */
let ctx: AudioContext | null = null;
const audio = (): AudioContext | null => {
  if (typeof window === 'undefined') return null;
  try {
    ctx ??= new (
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    )();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
};

interface Note {
  /** Frequency in Hz. */
  f: number;
  /** Seconds after the cue starts. */
  at: number;
  /** Length in seconds. */
  len: number;
  /** Loudness before the volume setting, 0 to 1. */
  gain?: number;
  type?: OscillatorType;
}

function play(notes: Note[]) {
  const { sound, volume } = useSettings.getState();
  if (!sound || volume <= 0) return;
  const a = audio();
  if (!a || a.state !== 'running') return;
  const t0 = a.currentTime + 0.02;
  for (const n of notes) {
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = n.type ?? 'sine';
    o.frequency.value = n.f;
    const peak = (n.gain ?? 0.5) * volume * 0.25; // never loud: the loudest cue tops out around a quarter of full scale
    const t = t0 + n.at;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + n.len);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + n.len + 0.05);
  }
}

// notes on a C major pentatonic scale, from C5
const P = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98];

export const sound = {
  /** The turn has ended: two soft falling notes. */
  turnEnd: () =>
    play([
      { f: P[4]!, at: 0, len: 0.22, gain: 0.35 },
      { f: P[2]!, at: 0.11, len: 0.3, gain: 0.35 },
    ]),
  /** It is now your turn: a slightly brighter, rising pair. */
  yourTurn: () =>
    play([
      { f: P[2]!, at: 0, len: 0.2, gain: 0.35 },
      { f: P[4]!, at: 0.1, len: 0.32, gain: 0.4 },
    ]),
  /** Promotion to Stage 1-3: each stage climbs higher and adds a note, so progress can be heard. */
  promote: (stage: number) => {
    const st = Math.min(3, Math.max(1, stage));
    const n = st + 1; // stage I: 2 notes, II: 3, III: 4
    play(
      Array.from({ length: n }, (_, i) => ({
        f: P[Math.min(P.length - 1, st - 1 + i * 2)]!,
        at: i * 0.085,
        len: 0.28,
        gain: 0.45,
        type: 'triangle' as const,
      })),
    );
  },
  /** Stage IV: the winner's fanfare. */
  win: () =>
    play([
      { f: P[0]!, at: 0, len: 0.4, gain: 0.5, type: 'triangle' },
      { f: P[2]!, at: 0.12, len: 0.4, gain: 0.5, type: 'triangle' },
      { f: P[3]!, at: 0.24, len: 0.4, gain: 0.5, type: 'triangle' },
      { f: P[5]!, at: 0.36, len: 0.9, gain: 0.6, type: 'triangle' },
      { f: P[2]! * 2, at: 0.36, len: 0.9, gain: 0.3, type: 'sine' },
    ]),
  /** The other player won: soft and low, not harsh. */
  lose: () =>
    play([
      { f: P[3]!, at: 0, len: 0.35, gain: 0.3 },
      { f: P[1]!, at: 0.18, len: 0.35, gain: 0.3 },
      { f: P[0]! * 0.75, at: 0.36, len: 0.6, gain: 0.3 },
    ]),
  /** A die rattling: a handful of quick ticks. */
  roll: () =>
    play(
      Array.from({ length: 7 }, (_, i) => ({
        f: 700 + ((i * 137) % 5) * 90,
        at: i * 0.055,
        len: 0.05,
        gain: 0.25,
        type: 'square' as const,
      })),
    ),
  /** A card being dealt or flipped: one tiny tick. */
  tick: () => play([{ f: 1200, at: 0, len: 0.04, gain: 0.15, type: 'triangle' }]),
};
