// Voxodon Web. Copyright (c) 2026 William D'angelo (Furball).
// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0. See LICENSE.md and NOTICE.

// Your choices, kept in this browser only.

const KEY = 'voxodon.settings';

export const defaults = {
  detail: 'simple',
  sounds: true,
  volume: 0.6,
  // On at first, so you can start by listening. A web page can't tell whether a screen reader is
  // already speaking, so turning it off is one key (M) or one button away.
  voice: true,
  voiceName: '',
  rate: 1,
  theme: 'auto',
  textSize: 100,
  shortcuts: true,
  photos: true,
  // Swipe reading, on phones and tablets while Voxodon's voice is on.
  gestures: true,
};

function load() {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return { ...defaults }; }
}

export const settings = load();

export function set(name, value) {
  settings[name] = value;
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private browsing */ }
  apply();
}

/** Theme and text size apply to the whole page. */
export function apply() {
  const root = document.documentElement;
  if (settings.theme === 'auto') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', settings.theme);
  root.style.fontSize = `${settings.textSize}%`;
}
