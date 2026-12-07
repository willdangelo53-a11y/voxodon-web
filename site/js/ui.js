// Voxodon Web. Copyright (c) 2026 William D'angelo (Furball).
// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0. See LICENSE.md and NOTICE.

// Small building blocks. Everything is made as elements and text, never from HTML strings.

import { settings } from './settings.js';
import { play } from './sounds.js';
import { speak, stop } from './voice.js';

/** el('button', { class: 'x', onclick: fn }, 'Label') */
/** True on a phone or tablet with no mouse, where instructions should say tap, not press. */
export const touch = () => globalThis.matchMedia?.('(hover: none) and (pointer: coarse)').matches === true;

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (name === 'class') node.className = value;
    else if (name === 'value') node.value = value;
    else if (name === 'checked') node.checked = value;
    else node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

/** A link that leaves Voxodon: new tab, and it says so. */
export const outside = (href, label, props = {}) =>
  el('a', { href, target: '_blank', rel: 'noopener noreferrer', referrerpolicy: 'no-referrer', ...props }, label,
    el('span', { class: 'quiet' }, ' (opens in a new tab)'));

let clearing = null;

/** Says what just happened: to screen readers, and aloud if Voxodon's voice is on. */
export function announce(text, { urgent = false, aloud = true } = {}) {
  // Inside an open dialog the page's live regions are hidden, so use the dialog's own.
  const open = document.querySelector('dialog[open] [data-live]');
  const region = open ?? document.getElementById(urgent ? 'alert' : 'status');
  region.textContent = '';
  clearTimeout(clearing);
  // A moment later, so repeating the same words is announced again.
  clearing = setTimeout(() => { region.textContent = text; }, 60);
  if (aloud && settings.voice) speak([{ text }]);
}

const words = (node) => {
  if (!node) return '';
  const copy = node.cloneNode(true);
  copy.querySelectorAll('[aria-hidden="true"], select, option').forEach((n) => n.remove());
  return copy.textContent.replace(/\s+/g, ' ').trim();
};

/** What a control is, as a person would say it: its name, what kind it is, and how it is set. */
export function describe(control) {
  const label = words(control.labels?.[0]);
  const type = control.type;
  if (control.tagName === 'A') return `${words(control)}, link${control.getAttribute('aria-current') ? ', current page' : ''}.`;
  if (control.tagName === 'BUTTON') {
    const pressed = control.getAttribute('aria-pressed');
    return `${words(control)}, button${pressed ? `, ${pressed === 'true' ? 'on' : 'off'}` : ''}.`;
  }
  if (control.tagName === 'SELECT') return `${label}, list, set to ${control.selectedOptions[0]?.textContent ?? 'nothing'}.`;
  if (type === 'checkbox') return `${label}, checkbox, ${control.checked ? 'checked' : 'not checked'}.`;
  if (type === 'radio') return `${label}, choice, ${control.checked ? 'selected' : 'not selected'}.`;
  return `${label}, ${type === 'search' ? 'search field' : 'text field'}.`;
}

export const CONTROLS = 'a[href], button, input, select, textarea';

export function failed(error) {
  play('failed');
  announce(`That didn't work. ${error.message ?? error}`, { urgent: true });
}

let counter = 0;
export const uid = (prefix = 'v') => `${prefix}${++counter}`;

/** A modal dialog. Focus goes in, stays in, and returns to where you were. */
export function dialog(title, build, { onDismiss } = {}) {
  const heading = el('h2', { id: uid('title') }, title);
  const box = el('dialog', { 'aria-labelledby': heading.id });
  const returnTo = document.activeElement;
  const close = () => {
    box.close();
    box.remove();
    stop();
    if (returnTo?.isConnected) returnTo.focus();
  };
  box.append(heading, ...build(close).flat().filter(Boolean), el('p', { class: 'sr-only', role: 'status', 'data-live': true }));
  box.addEventListener('cancel', (event) => {
    event.preventDefault();
    if (onDismiss) onDismiss(close); else close();
  });
  document.body.append(box);
  box.showModal();
  play('dialog');
  return { box, close };
}

/** Asks before doing something. Resolves true only for the confirming button. */
export function confirmAction(title, detail, yes, no = 'Cancel') {
  return new Promise((resolve) => {
    let answer = false;
    dialog(title, (close) => {
      const done = (value) => { answer = value; close(); resolve(answer); };
      return [
        detail ? el('p', {}, detail) : null,
        el('div', { class: 'row' },
          el('button', { type: 'button', onclick: () => done(false), autofocus: true }, no),
          el('button', { type: 'button', class: 'primary', onclick: () => done(true) }, yes)),
      ];
    }, { onDismiss: (close) => { close(); resolve(false); } });
    if (settings.voice) speak([{ text: `${title} ${detail ?? ''}${touch() ? '' : ` ${no} is selected. Press Tab for ${yes}.`}` }]);
  });
}
