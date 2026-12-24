import { isTouch } from "./device";

const KEY = "hisaab:sounds";
/** A tap that comes later than this, because the sound system was asleep, stays silent. */
const LATE_MS = 200;
const TAPPABLE = "button, a[href], label, summary, [role=button], .wheel span";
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

/** A solid knock, like a firm key: a low body, and a moment of noise where it hits. */
function knock(audio: AudioContext) {
  const start = audio.currentTime;
  const end = start + 0.07;
  // Phone speakers can't play much below this, so a deeper one would only sound weaker.
  const body = new OscillatorNode(audio, { type: "triangle", frequency: 420 });
  body.frequency.exponentialRampToValueAtTime(170, start + 0.04);
  const bodyLevel = new GainNode(audio, { gain: 0 });
  bodyLevel.gain.setValueAtTime(0, start);
  bodyLevel.gain.linearRampToValueAtTime(0.32, start + 0.002);
  bodyLevel.gain.exponentialRampToValueAtTime(0.0001, end);
  body.connect(bodyLevel).connect(audio.destination);
  body.start(start);
  body.stop(end);

  const noise = new AudioBuffer({ length: Math.ceil(audio.sampleRate * 0.012), sampleRate: audio.sampleRate });
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length) ** 3;
  }
  const hit = new AudioBufferSourceNode(audio, { buffer: noise });
  hit.connect(new BiquadFilterNode(audio, { type: "lowpass", frequency: 2200 }))
    .connect(new GainNode(audio, { gain: 0.22 }))
    .connect(audio.destination);
  hit.start(start);
}

/** On phones only. */
export function playTap() {
  if (!isTouch()) return;
  wake();
  const click = () => { if (soundsOn() && context?.state === "running") knock(context); };
  if (!context || context.state === "running") return click();
  const tapped = performance.now();
  void context.resume().then(() => performance.now() - tapped < LATE_MS && click(), () => undefined);
}

export function prepareSounds() {
  // A click only follows a real tap, not a scroll or a swipe.
  document.addEventListener("click", ({ target, isTrusted }) => {
    const control = isTrusted && (target as Element).closest?.(TAPPABLE);
    if (control && !control.hasAttribute("data-own-sound")) playTap();
  }, true);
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
    level.gain.linearRampToValueAtTime(volume, start + 0.004);
    level.gain.exponentialRampToValueAtTime(0.0001, end);
    tone.connect(level).connect(context.destination);
    tone.start(start);
    tone.stop(end);
  }
}

export const playSent = () => play([[520, 880, 0]], 0.12);
export const playReceived = () => play([[880, 880, 0], [660, 660, 0.09]], 0.14);
