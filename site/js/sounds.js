// Voxodon Web. Copyright (c) 2026 William D'angelo (Furball).
// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0. See LICENSE.md and NOTICE.

// The same sounds as on iPhone, made in the browser: rising for things that went well or move
// forward, falling for undoing or going back, a low bump at the end of a list, and a distinct
// chime for each kind of thing a post can hold.

import { settings } from './settings.js';

/** [frequency in Hz, seconds] per note; 0 Hz is a short rest. */
export const SOUNDS = {
  next: [[880, 0.035]], previous: [[698, 0.035]], edge: [[196, 0.09]], item: [[1175, 0.025]],
  toPost: [[659, 0.04], [523, 0.05]], toActions: [[523, 0.04], [659, 0.05]], toMenu: [[523, 0.04], [784, 0.05]],
  open: [[659, 0.04], [523, 0.05]], dialog: [[523, 0.04], [659, 0.05]], back: [[784, 0.04], [587, 0.05]],
  boostedPost: [[659, 0.03], [988, 0.04]], reply: [[784, 0.03], [659, 0.03], [784, 0.04]],
  warning: [[330, 0.05], [0, 0.03], [330, 0.06]], media: [[1319, 0.06]], link: [[1047, 0.035], [784, 0.045]],
  poll: [[880, 0.025], [988, 0.025], [1109, 0.035]], quote: [[587, 0.03], [880, 0.04]],
  liked: [[659, 0.04], [784, 0.04], [988, 0.07]], unliked: [[784, 0.04], [587, 0.06]],
  boosted: [[587, 0.035], [880, 0.035], [1175, 0.06]], unboosted: [[880, 0.04], [587, 0.06]],
  bookmarked: [[880, 0.035], [1175, 0.06]], unbookmarked: [[1175, 0.035], [880, 0.06]],
  sent: [[523, 0.04], [659, 0.04], [784, 0.04], [1047, 0.09]], failed: [[311, 0.07], [233, 0.11]],
  newPosts: [[988, 0.04], [1319, 0.07]], loading: [[440, 0.03]],
  autoOn: [[523, 0.04], [784, 0.04], [1047, 0.06]], autoOff: [[1047, 0.04], [784, 0.04], [523, 0.06]],
};

/** The sound that leads into a kind of narration line. */
export const CUES = { boost: 'boostedPost', reply: 'reply', warning: 'warning', media: 'media', link: 'link', poll: 'poll', quote: 'quote' };

let context = null;

export function play(name) {
  const notes = SOUNDS[name];
  if (!settings.sounds || !notes) return;
  // Browsers only allow sound after a key press or click.
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  try {
    wake();
    let start = context.currentTime + 0.01;
    for (const [frequency, length] of notes) {
      if (frequency > 0) tone(frequency, start, length);
      start += length + 0.012;
    }
  } catch { /* no sound on this device */ }
}

// iPhones also use "interrupted", after a call or leaving the page.
function wake() {
  context ??= new AudioContext();
  if (context.state !== 'running') context.resume()?.catch(() => {});
}

// iPhones only let sound and speech begin from inside a press of a real button or key, not from a
// swipe and not a moment later. So each press wakes the sounds, and the first one also opens the
// voice with a silent word.
let opened = false;

/** True once a button or key has been pressed since the page loaded. */
export const soundOpened = () => opened;

function prime(event) {
  try {
    wake();
    if (event.type === 'touchend' || opened) return;
    opened = true;
    if (globalThis.speechSynthesis && !speechSynthesis.speaking) {
      const word = new SpeechSynthesisUtterance(' ');
      word.volume = 0;
      speechSynthesis.speak(word);
    }
  } catch { /* no sound on this device */ }
}
for (const type of ['touchend', 'click', 'keydown']) globalThis.addEventListener?.(type, prime, true);

// A sine with a little second harmonic for warmth, a fast attack and a gentle fade.
function tone(frequency, start, length) {
  for (const [multiple, strength] of [[1, 1], [2, 0.25]]) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const peak = 0.32 * strength * settings.volume;
    oscillator.frequency.value = frequency * multiple;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.004);
    gain.gain.setValueAtTime(peak, start + Math.max(0.004, length - 0.025));
    gain.gain.linearRampToValueAtTime(0, start + length);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + length + 0.02);
  }
}
