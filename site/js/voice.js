// Voxodon Web. Copyright (c) 2026 William D'angelo (Furball).
// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0. See LICENSE.md and NOTICE.

// Voxodon's own voice, on unless turned off (people with a screen reader turn it off). Only voices the browser says are on
// this device are ever used, so no words are sent away to be spoken.

import { settings } from './settings.js';
import { play, CUES } from './sounds.js';

const synth = globalThis.speechSynthesis;

// Joke and sound-effect voices some systems ship with.
const NOVELTY = /^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley|Fred|Junior|Kathy|Ralph)\b/;

const quality = (v) => (/premium/i.test(v.name + v.voiceURI) ? 0 : /enhanced|natural/i.test(v.name + v.voiceURI) ? 1 : 2);

/** On-device voices, best first. */
export function voices() {
  if (!synth) return [];
  return synth.getVoices()
    .filter((v) => v.localService && !NOVELTY.test(v.name))
    .sort((a, b) => quality(a) - quality(b) || Number(b.default) - Number(a.default) || a.name.localeCompare(b.name));
}

export function onVoices(handler) {
  synth?.addEventListener('voiceschanged', handler);
}

function voiceFor(language) {
  const list = voices();
  const mine = (navigator.language || 'en').slice(0, 2).toLowerCase();
  const chosen = list.find((v) => v.name === settings.voiceName);
  const wanted = (language || 'en').slice(0, 2).toLowerCase();
  if (chosen && (!language || chosen.lang.toLowerCase().startsWith(wanted))) return chosen;
  const inLanguage = list.filter((v) => v.lang.toLowerCase().startsWith(wanted));
  return inLanguage.find((v) => v.lang.toLowerCase().startsWith(mine)) ?? inLanguage[0] ?? chosen ?? list[0] ?? null;
}

// How each part of a post sounds, so it reads like a person telling you about it.
const TONES = {
  intro: { pitch: 1.04, rate: 1.06 }, warning: { pitch: 0.96, rate: 0.97 }, body: {}, quote: {},
  media: { pitch: 0.93 }, link: { pitch: 0.93 }, poll: { pitch: 0.93 }, counts: { pitch: 0.95, rate: 1.12, volume: 0.85 },
};

// Long passages are said a sentence at a time (some browsers stop part way through long ones).
function sentences(text, language) {
  if (text.length < 180 || !Intl.Segmenter) return [text];
  const pieces = [...new Intl.Segmenter(language || 'en', { granularity: 'sentence' }).segment(text)];
  return pieces.map((s) => s.segment.trim()).filter(Boolean);
}

let run = 0;
let current = null; // keeps the utterance alive until it ends

export const available = () => voices().length > 0;

export const on = () => settings.voice && available();

// Browsers stay silent until a key press or click, so what should be said waits for the first one.
const locked = () => Boolean(navigator.userActivation && !navigator.userActivation.hasBeenActive);
let waiting = null;
let unlockedAt = 0;

/** True just after the first key press let out something that had been waiting to be said. */
export const justBegan = () => Date.now() - unlockedAt < 500;

function unlock() {
  if (!waiting || locked()) return;
  unlockedAt = Date.now();
  const [lines, done] = waiting;
  waiting = null;
  speak(lines, done);
}
for (const type of ['keydown', 'pointerup', 'click']) globalThis.addEventListener?.(type, unlock, true);

export function stop() {
  run += 1;
  waiting = null;
  synth?.cancel();
}

/**
 * Says lines in order, one at a time. Each line: { text, part, language, cue, onStart }.
 * `done` is called only if nothing interrupted.
 */
export function speak(lines, done) {
  stop();
  if (!settings.voice) return;
  if (locked()) { waiting = [lines, done]; return; }
  if (!available()) return;
  const mine = run;
  const queue = lines.flatMap((l) => sentences(l.text, l.language).map((text, i) => ({ ...l, text, first: i === 0 })));
  const next = () => {
    if (mine !== run) return;
    const item = queue.shift();
    if (!item) { done?.(); return; }
    const u = new SpeechSynthesisUtterance(item.text);
    const tone = TONES[item.part] ?? {};
    u.voice = voiceFor(item.language);
    u.lang = u.voice?.lang ?? item.language ?? 'en';
    u.pitch = tone.pitch ?? 1;
    u.rate = (tone.rate ?? 1) * settings.rate;
    u.volume = tone.volume ?? 1;
    u.onstart = () => item.onStart?.();
    u.onend = () => setTimeout(next, 120);
    u.onerror = () => { if (mine === run) setTimeout(next, 120); };
    if (item.first && CUES[item.cue]) play(CUES[item.cue]);
    current = u;
    synth.speak(u);
  };
  // Cancelling and speaking in the same tick is dropped by some browsers.
  setTimeout(next, 60);
  return current;
}
