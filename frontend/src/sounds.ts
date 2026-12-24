import { isTouch } from "./device";

const KEY = "hisaab:sounds";
let context: AudioContext | null = null;

/** On for phones unless turned off, and off for computers unless turned on. */
export const soundsOn = () => (localStorage.getItem(KEY) ?? (isTouch() ? "on" : "off")) === "on";

/** Browsers only allow sound after a touch, and phones pause it when you switch apps. */
function wake() {
  if (!soundsOn()) return;
  if (!context) {
    // Lets your music carry on, and follows the iPhone's silent switch.
    const { audioSession } = navigator as { audioSession?: { type: string } };
    if (audioSession) audioSession.type = "ambient";
    context = new AudioContext();
  }
  if (context.state !== "running") void context.resume().catch(() => undefined);
}

export function prepareSounds() {
  document.addEventListener("pointerup", wake);
  document.addEventListener("keydown", wake);
}

/** Call this from a press, so that the browser allows sound right away. */
export function setSounds(on: boolean) {
  localStorage.setItem(KEY, on ? "on" : "off");
  wake();
}

/** Each note is a pitch in hertz, sliding to a second one, and when it starts in seconds. */
function play(notes: [from: number, to: number, at: number][], volume: number) {
  // Not playing at all is better than playing late.
  if (!context || context.state !== "running" || !soundsOn()) return;
  for (const [from, to, at] of notes) {
    const start = context.currentTime + at;
    const end = start + 0.16;
    const tone = new OscillatorNode(context, { frequency: from });
    const level = new GainNode(context, { gain: 0 });
    tone.frequency.exponentialRampToValueAtTime(to, start + 0.08);
    level.gain.setValueAtTime(0, start);
    level.gain.linearRampToValueAtTime(volume, start + 0.008);
    level.gain.exponentialRampToValueAtTime(0.0001, end);
    tone.connect(level).connect(context.destination);
    tone.start(start);
    tone.stop(end);
  }
}

export const playSent = () => play([[520, 880, 0]], 0.12);
export const playReceived = () => play([[880, 880, 0], [660, 660, 0.09]], 0.14);
