// Voxodon Web. Copyright (c) 2026 William D'angelo (Furball).
// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0. See LICENSE.md and NOTICE.

// The swipe screen, for phones and tablets with Voxodon's voice on: one post fills the screen and
// the iPhone app's gestures work anywhere on it. It sits on top of the ordinary page and presses
// that page's own buttons, so everything is confirmed and done the same way either way. A screen
// reader keeps swipes for itself, so "Use the normal page" is always the first thing on it.

import { settings } from './settings.js';
import { play, CUES, soundOpened } from './sounds.js';
import * as voice from './voice.js';
import { el, touch, announce } from './ui.js';
import { readAloud, scriptFor } from './posts.js';
import { recognizer } from './swipes.js';

/** True where swiping is how Voxodon is used. */
export const swiping = () => touch() && settings.voice && settings.gestures && Boolean(globalThis.speechSynthesis);

const ZONES = ['post', 'actions', 'menu'];
const ZONE_SOUND = { post: 'toPost', actions: 'toActions', menu: 'toMenu' };

let screen = null; // the swipe screen while it is up

export const swipeScreenOpen = () => screen !== null;

export function closeSwipeScreen() {
  screen?.close();
  screen = null;
}

/**
 * Puts the swipe screen over the list in `main`.
 * `hooks`: menu() gives [{ label, run }], loadMore(), back(), leave(), focus(key),
 * and `intro` is said before the first post.
 */
export function openSwipeScreen(main, hooks, { focus = null, intro = null } = {}) {
  closeSwipeScreen();
  let zone = 'post';
  let index = 0;
  let choice = 0; // the chosen action or menu item
  let auto = false;
  let current = null; // the ordinary page's section for what is on screen

  const banner = el('p', { class: 'instruction', hidden: true });
  const card = el('div', { class: 'swipe-card', tabindex: '-1' });
  const chosen = el('p', { class: 'swipe-chosen' });
  const where = el('p', { class: 'swipe-where quiet', 'aria-hidden': 'true' });
  const surface = el('div', { class: 'swipe-surface' }, banner, card, chosen);
  // The same as a double tap, for anyone who would rather press something.
  const doIt = el('button', { type: 'button', class: 'primary swipe-do', onclick: () => { stopReading(); activate(); } });
  const root = el('div', { id: 'swipe', role: 'region', 'aria-label': 'Swipe reading' },
    el('button', { type: 'button', onclick: () => hooks.leave() }, 'Use the normal page'),
    surface,
    where,
    doIt);

  const sections = () => [...main.querySelectorAll('article')];
  const app = () => current.app;

  function drawCard() {
    if (!current) {
      card.replaceChildren(el('p', {}, 'Nothing here yet.'));
      return;
    }
    const [first, ...rest] = scriptFor(current.item, app()).lines;
    const pictures = current.querySelector('.media-row')?.cloneNode(true);
    card.replaceChildren(
      el('h2', { 'data-line': true, class: 'who' }, first.text),
      ...rest.map((l) => el('p', { 'data-line': true, class: `line ${l.part}`, lang: l.language }, l.text)),
      ...(pictures ? [pictures] : []));
  }

  const controls = () => (current ? [...current.querySelectorAll('.actions [data-action]')] : []);

  // A button's own words, with whether it is on.
  const labelOf = (control) => {
    const copy = control.cloneNode(true);
    copy.querySelectorAll('[aria-hidden="true"], .quiet').forEach((n) => n.remove());
    const pressed = control.getAttribute('aria-pressed');
    return `${copy.textContent.trim()}${pressed === 'true' ? ', on' : ''}`;
  };

  function choices() {
    return zone === 'actions' ? controls().map((c) => ({ label: labelOf(c), run: () => c.click(), control: c }))
      : hooks.menu({ auto, toggleAuto });
  }

  const chosenWords = () => {
    const list = choices();
    if (!list.length) return 'Nothing to do here.';
    choice = Math.min(choice, list.length - 1);
    return `${list[choice].label}. ${choice + 1} of ${list.length}.`;
  };

  // What a double tap on the post does: like it, or open or follow what it is.
  function mainControl() {
    if (!current) return null;
    const kind = current.item.kind;
    const first = kind === 'tag' ? ['open'] : kind === 'profile' ? ['follow', 'profile'] : ['favourite', 'profile'];
    const all = controls();
    return first.map((name) => all.find((c) => c.dataset.action === name)).find(Boolean) ?? null;
  }

  function drawButton() {
    const control = zone === 'post' ? mainControl() : null;
    const list = zone === 'post' ? [] : choices();
    const words = control
      ? (control.dataset.action === 'favourite' && control.getAttribute('aria-pressed') === 'true' ? 'Remove like' : labelOf(control))
      : list.length ? `Do this: ${list[Math.min(choice, list.length - 1)].label}` : '';
    doIt.textContent = words;
    doIt.hidden = !words;
  }

  function drawWhere() {
    const total = sections().length;
    chosen.textContent = zone === 'post' ? '' : `${zone === 'actions' ? 'Actions' : 'Menu'}: ${chosenWords()}`;
    chosen.hidden = zone === 'post';
    card.classList.toggle('behind', zone !== 'post');
    where.textContent = total ? `${index + 1} of ${total}` : '';
    drawButton();
  }

  // What the ordinary page shows changed under us: a like, a mute, more posts, the next instruction.
  function sync() {
    const words = main.querySelector('#instruction')?.textContent ?? '';
    banner.textContent = words;
    banner.hidden = !words;
    const all = sections();
    if (!current?.isConnected) {
      index = Math.max(0, Math.min(index, all.length - 1));
      current = all[index] ?? null;
    } else index = all.indexOf(current);
    drawCard();
    drawWhere();
  }

  const say = (text, done) => voice.speak([{ text }], done);
  // The tutorial's instruction, which auto reading talks over, so it is said again afterwards.
  const lesson = () => main.querySelector('#instruction')?.textContent ?? '';

  function readCurrent(done) {
    if (!current) { say('Nothing here yet.', done); return; }
    card.scrollTop = 0;
    readAloud(card, current.item, app(), done);
  }

  // Tells the tutorial what was done. It decides when to speak, using `read` first if given.
  function did(what, read) {
    const event = new CustomEvent('vox:did', { detail: { what, section: current, read }, cancelable: true });
    main.dispatchEvent(event);
    if (!event.defaultPrevented) read?.();
  }

  function show(next) {
    current = next;
    index = sections().indexOf(next);
    hooks.focus(next.dataset.key);
    drawCard();
    drawWhere();
  }

  async function stepPost(delta) {
    const all = sections();
    let target = all[index + delta];
    if (!target && delta > 0 && (await hooks.loadMore())) target = sections()[index + delta];
    if (!target) {
      play('edge');
      say(delta > 0 ? "That's everything for now." : "You're at the top.");
      return;
    }
    show(target);
    play(delta > 0 ? 'next' : 'previous');
    const cue = CUES[scriptFor(current.item, app()).lines[0].cue];
    if (cue) setTimeout(() => play(cue), 80);
    did(delta > 0 ? 'next' : 'previous', readCurrent);
  }

  function stepChoice(delta) {
    const list = choices();
    if (!list.length) { play('edge'); return; }
    choice = (Math.min(choice, list.length - 1) + delta + list.length) % list.length;
    play('item');
    drawWhere();
    const words = chosenWords();
    if (zone === 'actions') did('actionStep', (done) => say(words, done));
    else say(words);
  }

  function setZone(next) {
    if (next === zone) return;
    zone = next;
    choice = 0;
    play(ZONE_SOUND[zone]);
    drawWhere();
    if (zone === 'post') say('Post.', () => readCurrent());
    else {
      const words = `${zone === 'actions' ? 'Actions' : 'Menu'}. ${chosenWords()}`;
      did(`zone:${zone}`, (done) => say(words, done));
    }
  }

  function moveZone(delta) {
    const next = ZONES[ZONES.indexOf(zone) + delta];
    if (next) setZone(next); else play('edge');
  }

  const press = (name) => {
    const control = controls().find((c) => c.dataset.action === name);
    control?.click();
    return Boolean(control);
  };

  // Double tap: like a post, open a person or hashtag, or do what's chosen.
  function activate() {
    if (zone === 'post') {
      const control = mainControl();
      if (control) control.click(); else play('edge');
      return;
    }
    const list = choices();
    const picked = list[Math.min(choice, list.length - 1)];
    if (!picked) { play('edge'); return; }
    const reveals = picked.control?.dataset.action === 'reveal';
    picked.run();
    if (!screen || screen.root !== root) return; // it left this screen
    if (reveals) { sync(); setZone('post'); } else if (picked.control) drawWhere();
  }

  function reply() {
    if (!press('reply')) {
      play('edge');
      announce("There's nothing to reply to here.");
    }
  }

  function toggleAuto() {
    if (auto) {
      auto = false;
      voice.stop();
      play('autoOff');
      announce(`Auto reading off. ${lesson()}`.trim());
      did('auto');
      return;
    }
    if (!current) { play('edge'); return; }
    auto = true;
    zone = 'post';
    drawWhere();
    play('autoOn');
    did('auto', () => say('Auto reading.', autoRead));
  }

  function autoRead() {
    if (!auto) return;
    readCurrent(async () => {
      if (!auto) return;
      let next = sections()[index + 1];
      if (!next && (await hooks.loadMore())) next = sections()[index + 1];
      if (!next) {
        auto = false;
        play('autoOff');
        say(`That's everything for now. Auto reading off. ${lesson()}`.trim());
        return;
      }
      if (!auto) return;
      show(next);
      play('next');
      setTimeout(autoRead, 350);
    });
  }

  function repeat() {
    if (zone === 'post') readCurrent();
    else say(chosenWords());
  }

  const GESTURES = {
    up: () => (zone === 'post' ? stepPost(1) : stepChoice(1)),
    down: () => (zone === 'post' ? stepPost(-1) : stepChoice(-1)),
    right: () => moveZone(1),
    left: () => moveZone(-1),
    double: activate,
    tap: repeat,
    hold: reply,
    twoDouble: toggleAuto,
    twoRight: () => (zone !== 'post' ? setZone('post') : hooks.back()),
  };

  const gestures = recognizer((name) => {
    // The first touch only lets out speech the browser was holding back.
    if (voice.justBegan() && (name === 'tap' || name === 'double')) return;
    if (name !== 'twoDouble') stopReading();
    GESTURES[name]();
  });

  // Doing anything else takes over from auto reading.
  function stopReading() {
    if (!auto) return;
    auto = false;
    voice.stop();
  }

  const points = (list) => [...list].map((t) => ({ id: t.identifier, x: t.clientX, y: t.clientY }));
  for (const [type, feed] of [['touchstart', 'start'], ['touchmove', 'move'], ['touchend', 'end'], ['touchcancel', 'cancel']]) {
    surface.addEventListener(type, (event) => {
      event.preventDefault(); // no scrolling, zooming or stray taps underneath
      gestures[feed](points(event.changedTouches));
    }, { passive: false });
  }

  const behind = [document.querySelector('header'), main, document.getElementById('skip')];
  behind.forEach((n) => { n.inert = true; });
  document.body.append(root);
  document.documentElement.classList.add('swiping');

  const changes = new MutationObserver(sync);
  changes.observe(main, { childList: true, subtree: true });

  const all = sections();
  current = all.find((s) => s.dataset.key === focus) ?? all[0] ?? null;
  index = Math.max(0, all.indexOf(current));
  sync();
  card.focus({ preventScroll: true });

  screen = {
    root,
    close() {
      auto = false;
      gestures.cancel();
      changes.disconnect();
      behind.forEach((n) => { n.inert = false; });
      document.documentElement.classList.remove('swiping');
      root.remove();
    },
  };

  // After the page loads, an iPhone stays silent until a real button is pressed, so the whole
  // screen is one until then.
  const welcome = () => {
    const words = intro ?? lesson();
    if (words) say(words, intro ? () => readCurrent() : undefined);
  };
  if (soundOpened()) {
    if (intro) welcome();
  } else {
    const start = el('button', { type: 'button', class: 'primary swipe-start' }, 'Tap here to start');
    start.addEventListener('click', () => {
      start.remove();
      surface.hidden = false;
      doIt.classList.remove('waiting');
      card.focus({ preventScroll: true });
      play('autoOn');
      welcome();
    });
    surface.hidden = true;
    doIt.classList.add('waiting');
    surface.before(start);
    start.focus({ preventScroll: true });
  }
  return { readCurrent, say };
}
