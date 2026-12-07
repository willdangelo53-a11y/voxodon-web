// Voxodon Web. Copyright (c) 2026 William D'angelo (Furball).
// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0. See LICENSE.md and NOTICE.

// The screens, getting around, keyboard shortcuts and auto reading.

import * as api from './api.js';
import { settings, set, apply } from './settings.js';
import { play, CUES } from './sounds.js';
import * as voice from './voice.js';
import { el, outside, announce, failed, dialog, uid, describe, CONTROLS, touch } from './ui.js';
import { article, redraw, change, reveal, readAloud, scriptFor, keyOf, accountOf, nameOf } from './posts.js';
import { compose } from './compose.js';
import { showPractice, PRACTICED, PRACTICE_KEYS } from './practice.js';
import { swiping, openSwipeScreen, closeSwipeScreen, swipeScreenOpen } from './gestures.js';

const KOFI = 'https://ko-fi.com/furball93878';
const SEEN = 'voxodon.lastSeenNotification';

const main = document.getElementById('main');
const nav = document.getElementById('nav');

const app = {
  session: null,
  client: null,
  me: null,
  maxCharacters: 500,
  screen: { name: 'home', arg: null },
  removeBy,
};

const cache = new Map(); // screen key → { items, end, focus }
let state = { items: [], end: true, focus: null };
let loadID = 0;
let auto = false;
let unread = 0;
let movedWithin = false; // whether Back stays inside Voxodon
let practice = null; // the tutorial, while it is on screen
let swiped = false; // whether the swipe screen has explained itself since the page loaded

// ---- Getting around ----------------------------------------------------------

const TITLES = { home: 'Home', notifications: 'Notifications', thread: 'Conversation', profile: 'Profile', settings: 'Settings', help: 'Keyboard shortcuts', practice: 'Practice', search: 'Search' };

function parseRoute() {
  const [name = 'home', ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  let arg = rest.join('/') || null;
  try { arg = arg && decodeURIComponent(arg); } catch { /* keep as typed */ }
  return { name: name || 'home', arg };
}

const go = (hash) => {
  if (location.hash === hash) show();
  else location.hash = hash;
};

const titleOf = (screen) => {
  if (screen.name === 'tag') return `Hashtag ${screen.arg}`;
  if (screen.name === 'search' && screen.arg) return `Search for ${screen.arg}`;
  return TITLES[screen.name] ?? 'Voxodon';
};

const screenKey = (screen) => `${screen.name}/${screen.arg ?? ''}`;

async function show() {
  if (!app.session) return showSignIn();
  stopAuto(false);
  voice.stop();
  document.querySelectorAll('dialog').forEach((d) => d.remove());
  closeSwipeScreen();
  practice?.end();
  practice = null;
  const screen = parseRoute();
  const moved = screenKey(screen) !== screenKey(app.screen);
  app.screen = screen;
  drawNav();
  document.title = `${titleOf(screen)} - Voxodon`;
  const mine = ++loadID;
  if (moved) play('open');

  if (screen.name === 'settings') return showSettings();
  if (screen.name === 'help') return showHelp();
  if (screen.name === 'practice') {
    const swipe = swiping();
    practice = showPractice(main, { finish: finishPractice, voiceButton, swipe });
    state = { items: practice.items, end: true, focus: null };
    if (swipe) {
      openSwipeScreen(main, swipeHooks);
      practice.begin();
    }
    return undefined;
  }
  if (screen.name === 'lookup') {
    try {
      const account = await app.client.lookup(screen.arg);
      location.replace(`#/profile/${encodeURIComponent(account.id)}`);
    } catch (error) { failed(error); }
    return undefined;
  }

  const kept = cache.get(screenKey(screen));
  if (kept && screen.name !== 'notifications') {
    state = kept;
    render(screen, state.focus);
    return undefined;
  }

  state = { items: [], end: true, focus: null };
  frame(screen, el('p', {}, screen.name === 'search' && !screen.arg ? '' : 'Loading…'));
  if (screen.name === 'search' && !screen.arg) {
    main.querySelector('input')?.focus();
    return undefined;
  }
  try {
    const loaded = await load(screen);
    if (mine !== loadID) return undefined;
    state = loaded;
    cache.set(screenKey(screen), state);
    render(screen, state.focus);
  } catch (error) {
    if (mine !== loadID) return undefined;
    if (error.status === 401) return expired(error);
    frame(screen, el('p', {}, error.message), el('button', { type: 'button', onclick: () => refresh() }, 'Try again'));
    failed(error);
  }
  return undefined;
}

const asStatus = (status) => ({ kind: 'status', status });
const asNote = (note) => ({ kind: 'note', note });

async function load(screen) {
  const c = app.client;
  switch (screen.name) {
    case 'notifications': {
      const notes = await c.notifications();
      if (notes[0]) localStorage.setItem(SEEN, notes[0].id);
      unread = 0;
      drawNav();
      return { items: notes.map(asNote), end: notes.length === 0 };
    }
    case 'thread': {
      const [status, context] = await Promise.all([c.status(screen.arg), c.context(screen.arg)]);
      const items = [...context.ancestors, status, ...context.descendants].map(asStatus);
      return { items, end: true, focus: keyOf(asStatus(status)) };
    }
    case 'profile': {
      const [account, posts] = await Promise.all([c.account(screen.arg), c.accountStatuses(screen.arg)]);
      const relationship = account.id === app.me?.id ? null : await c.relationship(account.id).catch(() => null);
      return { items: [{ kind: 'profile', account, relationship }, ...posts.map(asStatus)], end: posts.length === 0 };
    }
    case 'search': {
      const found = await c.search(screen.arg);
      const items = [
        ...found.accounts.map((account) => ({ kind: 'profile', account })),
        ...found.hashtags.map((tag) => ({ kind: 'tag', tag })),
        ...found.statuses.map(asStatus),
      ];
      return { items, end: true };
    }
    case 'tag': {
      const posts = await c.tag(screen.arg);
      return { items: posts.map(asStatus), end: posts.length === 0 };
    }
    default: {
      const posts = await c.home();
      return { items: posts.map(asStatus), end: posts.length === 0 };
    }
  }
}

function frame(screen, ...content) {
  const heading = el('h1', { tabindex: '-1' }, titleOf(screen));
  const children = [heading];
  if (screen.name === 'search') children.push(searchForm(screen.arg));
  main.replaceChildren(...children, ...content.filter(Boolean));
  return heading;
}

function render(screen, focusKey) {
  const list = el('div', { id: 'list' }, ...state.items.map((item) => article(item, app)));
  const empty = state.items.length ? null : el('p', {}, screen.name === 'notifications' ? 'No notifications yet.' : 'Nothing here yet.');
  const tools = el('div', { class: 'row' },
    ['home', 'notifications', 'tag'].includes(screen.name)
      ? el('button', { type: 'button', onclick: () => refresh() }, 'Check for new ones') : null,
    touch() && settings.voice && !settings.gestures
      ? el('button', { type: 'button', onclick: () => { set('gestures', true); refresh(); } }, 'Swipe reading') : null);
  const more = state.end ? null : el('button', { type: 'button', id: 'more', onclick: () => loadMore() }, 'Load older');
  const heading = frame(screen, tools, empty, list, more);

  const target = focusKey && list.querySelector(`[data-key="${CSS.escape(focusKey)}"]`);
  if (target) {
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start' });
  } else if (!(screen.name === 'search' && document.activeElement?.type === 'search')) {
    heading.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
  const total = state.items.length;
  const said = `${titleOf(screen)}. ${total === 0 ? 'Nothing here yet.' : total === 1 ? '1 item.' : `${total} items.`}`;
  if (!target) announce(said, { aloud: false });
  if (swiping()) {
    const hint = swiped ? '' : ' Swipe up for the next post. Swipe right for what you can do with it.';
    swiped = true;
    openSwipeScreen(main, swipeHooks, { focus: focusKey, intro: `${said}${hint}` });
  } else if (settings.voice) {
    const first = target ?? list.firstElementChild;
    voice.speak([{ text: said }], () => first && readAloud(first, first.item, app));
  }
}

function refresh() {
  cache.delete(screenKey(app.screen));
  show();
}

async function loadMore() {
  if (state.end || state.loading) return false;
  const current = state;
  const screen = app.screen;
  const last = current.items.at(-1);
  const lastID = last?.status?.id ?? last?.note?.id;
  if (!lastID) return false;
  current.loading = true;
  const button = document.getElementById('more');
  if (button) button.textContent = 'Loading…';
  try {
    const c = app.client;
    const more = screen.name === 'notifications' ? (await c.notifications(lastID)).map(asNote)
      : screen.name === 'profile' ? (await c.accountStatuses(screen.arg, lastID)).map(asStatus)
        : screen.name === 'tag' ? (await c.tag(screen.arg, lastID)).map(asStatus)
          : (await c.home(lastID)).map(asStatus);
    if (state !== current) return false;
    const have = new Set(current.items.map(keyOf));
    const fresh = more.filter((item) => !have.has(keyOf(item)));
    current.items.push(...fresh);
    current.end = fresh.length === 0;
    const list = document.getElementById('list');
    const added = fresh.map((item) => article(item, app));
    list.append(...added);
    const hadFocus = document.activeElement === button;
    if (current.end) button?.remove(); else if (button) button.textContent = 'Load older';
    if (hadFocus) added[0]?.focus();
    announce(fresh.length ? `${fresh.length} more loaded.` : "That's everything for now.", { aloud: false });
    return fresh.length > 0;
  } catch (error) {
    if (button) button.textContent = 'Load older';
    failed(error);
    return false;
  } finally {
    current.loading = false;
  }
}

/** After a mute or block, that account's posts leave the lists right away. */
function removeBy(accountID) {
  cache.clear();
  const keep = (item) => item.kind === 'tag' || (item.kind === 'profile' && app.screen.name === 'profile')
    || ![accountOf(item)?.id, item.status?.account?.id, item.note?.account?.id].includes(accountID);
  state.items = state.items.filter(keep);
  for (const section of [...main.querySelectorAll('article')]) {
    if (!state.items.includes(section.item)) {
      const next = section.nextElementSibling ?? section.previousElementSibling;
      const hadFocus = section.contains(document.activeElement) || document.activeElement === document.body;
      section.remove();
      if (hadFocus) (next?.isConnected ? next : main.querySelector('h1')).focus();
    }
  }
}

function drawNav() {
  if (!app.session || app.screen.name === 'practice') { nav.replaceChildren(); return; }
  const here = app.screen.name;
  const item = (name, label) => el('li', {}, el('a', { href: `#/${name}`, 'aria-current': here === name ? 'page' : undefined }, label));
  nav.replaceChildren(el('ul', {},
    item('home', 'Home'),
    item('notifications', unread ? `Notifications, ${unread} new` : 'Notifications'),
    el('li', {}, el('button', { type: 'button', onclick: () => compose(app) }, 'Write a post')),
    item('search', 'Search'),
    app.me ? el('li', {}, el('a', { href: `#/profile/${encodeURIComponent(app.me.id)}` }, 'Your profile')) : null,
    item('settings', 'Settings'),
    item('help', 'Shortcuts'),
    el('li', {}, outside(KOFI, 'Support Voxodon on Ko-fi'))));
}

function searchForm(query) {
  const input = el('input', { type: 'search', id: uid('q'), value: query ?? '', autocomplete: 'off' });
  return el('form', {
    role: 'search',
    onsubmit: (event) => {
      event.preventDefault();
      const q = input.value.trim();
      if (!q) return;
      cache.delete(screenKey({ name: 'search', arg: q }));
      go(`#/search/${encodeURIComponent(q)}`);
    },
  },
  el('label', { for: input.id }, 'People, hashtags and posts'),
  el('div', { class: 'row' }, input, el('button', { type: 'submit' }, 'Search')));
}

const did = (what, section) => main.dispatchEvent(new CustomEvent('vox:did', { detail: { what, section } }));

// ---- The voice, and the tutorial ---------------------------------------------

// The M key only works once you're signed in (before that you're typing).
const voiceLabel = () => `Turn Voxodon's voice ${settings.voice ? 'off' : 'on'}${app.session && !touch() ? ' (M)' : ''}`;

function toggleVoice() {
  stopAuto(false);
  voice.stop();
  set('voice', !settings.voice);
  if (!settings.voice) closeSwipeScreen();
  cache.clear();
  document.querySelectorAll('[data-voice]').forEach((b) => { b.textContent = voiceLabel(); });
  document.getElementById('voice-settings')?.replaceWith(voiceSettings());
  play(settings.voice ? 'autoOn' : 'autoOff');
  announce(settings.voice ? "Voxodon's voice is on." : "Voxodon's voice is off.");
}

const voiceButton = () => el('button', { type: 'button', 'data-voice': true, onclick: toggleVoice }, voiceLabel());

function finishPractice() {
  stopAuto(false);
  voice.stop();
  closeSwipeScreen();
  try { localStorage.setItem(PRACTICED, 'yes'); } catch { /* private browsing */ }
  play('autoOn');
  location.replace('#/home');
}

// ---- Swipe reading -----------------------------------------------------------

function back() {
  if (app.screen.name === 'home' || app.screen.name === 'practice') { play('edge'); return; }
  play('back');
  if (movedWithin) history.back(); else go('#/home');
}

const swipeHooks = {
  loadMore: () => loadMore(),
  focus: (key) => { state.focus = key; },
  back,
  leave() {
    voice.stop();
    set('gestures', false);
    show();
    announce('This is the normal page. You can turn swipe reading back on in Settings.');
  },
  menu({ auto: reading, toggleAuto: toggle }) {
    const item = (label, run) => ({ label, run });
    if (app.screen.name === 'practice') {
      return [item('Finish practice and go to your timeline', finishPractice), item('Hear the instruction again', () => practice?.say())];
    }
    return [
      app.screen.name === 'home' ? null : item('Back', back),
      item('Home', () => go('#/home')),
      item(unread ? `Notifications, ${unread} new` : 'Notifications', () => go('#/notifications')),
      item('Write a post', () => compose(app)),
      item('Search', () => go('#/search')),
      app.me ? item('Your profile', () => go(`#/profile/${encodeURIComponent(app.me.id)}`)) : null,
      item(reading ? 'Auto reading is on. Turn it off' : 'Auto reading. Reads post after post for you', toggle),
      ['home', 'notifications', 'tag'].includes(app.screen.name) ? item('Check for new ones', refresh) : null,
      item('Settings', () => go('#/settings')),
    ].filter(Boolean);
  },
};

// ---- Auto reading ------------------------------------------------------------

function toggleAuto() {
  if (auto) { stopAuto(true); return; }
  if (!settings.voice || !voice.available()) {
    announce("Auto reading uses Voxodon's voice. Turn it on in Settings first.");
    return;
  }
  const start = currentArticle() ?? main.querySelector('article');
  if (!start) { play('edge'); return; }
  auto = true;
  play('autoOn');
  autoRead(start);
}

function autoRead(section) {
  if (!auto) return;
  focusArticle(section, false);
  readAloud(section, section.item, section.app, async () => {
    if (!auto) return;
    let next = section.nextElementSibling;
    if (!next && (await loadMore())) next = section.nextElementSibling;
    if (next) {
      play('next');
      setTimeout(() => autoRead(next), 350);
    } else {
      auto = false;
      play('autoOff');
      voice.speak([{ text: "That's everything for now. Auto reading off." }]);
      did('autoOff');
    }
  });
}

function stopAuto(say) {
  if (!auto) return;
  auto = false;
  voice.stop();
  if (say) {
    play('autoOff');
    announce('Auto reading off.');
    did('autoOff');
  }
}

// ---- Keyboard ----------------------------------------------------------------

const currentArticle = () => document.activeElement?.closest?.('article') ?? null;

function focusArticle(section, sound = true) {
  section.focus({ preventScroll: true });
  section.scrollIntoView({ block: 'start' });
  state.focus = section.dataset.key;
  if (!sound) return;
  const cue = CUES[scriptFor(section.item, app).lines[0].cue];
  play('next');
  if (cue && !settings.voice) setTimeout(() => play(cue), 80); // the voice plays it otherwise
}

async function step(delta) {
  stopAuto(false);
  const all = [...main.querySelectorAll('article')];
  if (!all.length) { play('edge'); return; }
  const current = currentArticle();
  let index = current ? all.indexOf(current) + delta : 0;
  if (index >= all.length) {
    if (!state.end && (await loadMore())) {
      const next = current.nextElementSibling;
      if (next) focusArticle(next);
      return;
    }
    play('edge');
    announce("That's everything for now.");
    return;
  }
  if (index < 0) {
    play('edge');
    announce("You're at the top.");
    return;
  }
  focusArticle(all[index]);
  if (settings.voice) readAloud(all[index], all[index].item, all[index].app);
  did(delta > 0 ? 'next' : 'previous', all[index]);
  if (index >= all.length - 3) loadMore();
}

const press = (section, action) => section?.querySelector(`[data-action="${action}"]`)?.click();

export const SHORTCUTS = [
  ['J', 'Next post'], ['K', 'Previous post'], ['Enter', 'Open the conversation (when a post is selected)'],
  ['F', 'Like, or unlike'], ['B', 'Boost, or undo'], ['D', 'Bookmark, or remove it'], ['R', 'Reply'], ['N', 'Write a post'],
  ['X', 'Show what is behind a warning'], ['P', "Go to the author's profile"], ['O', 'Open the link'],
  ['V', 'Read this post aloud'], ['A', 'Auto reading on or off'], ['M', "Voxodon's voice on or off"], ['G then H', 'Home'], ['G then N', 'Notifications'],
  ['/', 'Search'], ['Escape', 'Stop speaking, or go back'], ['?', 'This list'],
];

let waitingForG = 0;

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !app.session) voice.stop(); // hush the welcome
  if (event.defaultPrevented || !app.session || document.querySelector('dialog[open]')) return;
  if (swipeScreenOpen()) { // an iPad with a keyboard: Escape returns to the page, where keys work
    if (event.key === 'Escape') swipeHooks.leave();
    return;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target;
  const typing = target.closest?.('input, textarea, select, [contenteditable]');

  if (event.key === 'Escape') {
    if (typing) { target.blur(); return; }
    if (auto) stopAuto(true);
    else if (globalThis.speechSynthesis?.speaking) voice.stop();
    else if (app.screen.name !== 'home' && app.screen.name !== 'practice') back();
    return;
  }
  const practicing = app.screen.name === 'practice';
  if ((!settings.shortcuts && !practicing) || typing) return;

  const section = currentArticle();
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (practicing && !PRACTICE_KEYS.includes(key)) return; // the tutorial looks after the rest
  if (waitingForG && Date.now() - waitingForG < 1500 && (key === 'h' || key === 'n')) {
    waitingForG = 0;
    event.preventDefault();
    go(key === 'h' ? '#/home' : '#/notifications');
    return;
  }
  waitingForG = 0;

  const onPost = (kind) => { if (section) change(section, section.app, kind); else play('edge'); };
  const actions = {
    j: () => step(1),
    k: () => step(-1),
    f: () => onPost('favourite'),
    b: () => onPost('boost'),
    d: () => onPost('bookmark'),
    r: () => press(section, 'reply'),
    n: () => compose(app),
    x: () => section && reveal(section, app),
    p: () => press(section, 'profile'),
    o: () => press(section, 'link'),
    v: () => press(section, 'listen'),
    a: () => toggleAuto(),
    m: () => toggleVoice(),
    g: () => { waitingForG = Date.now(); },
    '/': () => { go('#/search'); setTimeout(() => main.querySelector('input[type="search"]')?.focus(), 0); },
    '?': () => go('#/help'),
  };
  if (key === 'Enter') {
    // Only when the post itself is selected: Enter on a button or link does that instead.
    if (section && target === section) {
      event.preventDefault();
      const first = ['thread', 'open', 'profile'].find((name) => section.querySelector(`[data-action="${name}"]`));
      if (first) press(section, first);
    }
    return;
  }
  if (actions[key] && !event.repeat) {
    event.preventDefault();
    if (key !== 'a') stopAuto(false); // anything else takes over from auto reading
    actions[key]();
  }
});

// The skip link moves focus without changing the screen.
document.getElementById('skip').addEventListener('click', (event) => {
  event.preventDefault();
  main.focus();
});

// Choosing anything takes over from auto reading.
main.addEventListener('click', () => stopAuto(false));

// Remember which post you're on, so Back returns you to it.
main.addEventListener('focusin', (event) => {
  const section = event.target.closest('article');
  if (section) state.focus = section.dataset.key;
});

// ---- Saying what you're on ---------------------------------------------------

// With Voxodon's voice, Tab says each button, link and field as you reach it. Only Tab: focus that
// Voxodon moves itself is already announced.
let tabbedAt = 0;
document.addEventListener('keydown', (event) => { if (event.key === 'Tab') tabbedAt = Date.now(); }, true);

function sayControl(control) {
  if (!settings.voice || voice.justBegan()) return;
  stopAuto(false);
  voice.speak([{ text: describe(control) }]);
}

document.addEventListener('focusin', (event) => {
  if (Date.now() - tabbedAt < 300 && event.target.matches(CONTROLS)) sayControl(event.target);
});

// Ticking a box or choosing from a list says the new setting.
document.addEventListener('change', (event) => {
  if (event.target.matches('input[type="checkbox"], input[type="radio"], select')) sayControl(event.target);
});

// ---- Settings and help -------------------------------------------------------

function checkbox(label, name, help) {
  const input = el('input', { type: 'checkbox', id: uid('c'), checked: settings[name], onchange: () => { set(name, input.checked); cache.clear(); } });
  return el('p', { class: 'choice' }, input, el('label', { for: input.id }, ` ${label}`), help ? el('span', { class: 'quiet block' }, help) : null);
}

function select(label, name, options, convert = (v) => v) {
  const input = el('select', { id: uid('s'), onchange: () => { set(name, convert(input.value)); cache.clear(); } },
    ...options.map(([value, text]) => el('option', { value }, text)));
  input.value = String(settings[name]);
  return el('p', {}, el('label', { for: input.id }, label), input);
}

function voiceSettings() {
  const list = voice.voices();
  const box = el('fieldset', { id: 'voice-settings' }, el('legend', {}, "Voxodon's own voice"));
  box.append(el('p', {}, `Voxodon speaks unless you turn it off. If you use a screen reader, turn it off here${touch() ? '' : ' or press M'}, so they do not talk over each other.`));
  if (!list.length) {
    box.append(el('p', {}, 'This browser has no voice that works entirely on your device, so Voxodon stays quiet.'));
    return box;
  }
  box.append(
    checkbox('Let Voxodon speak', 'voice'),
    select('Voice', 'voiceName', [['', 'Best on this device'], ...list.map((v) => [v.name, `${v.name} (${v.lang})`])]),
    select('Speed', 'rate', [['0.8', 'Slower'], ['1', 'Normal'], ['1.2', 'A bit faster'], ['1.5', 'Fast'], ['2', 'Very fast']], Number),
    el('button', { type: 'button', onclick: () => (settings.voice ? voice.speak([{ text: "Hi! This is how I'll read your posts." }]) : announce('Turn the voice on first.')) }, 'Try the voice'),
  );
  return box;
}

voice.onVoices(() => document.getElementById('voice-settings')?.replaceWith(voiceSettings()));

function showSettings() {
  const heading = frame(app.screen,
    el('fieldset', {}, el('legend', {}, 'Reading'),
      select('How much to say', 'detail', [['simple', 'Simple: the essentials'], ['detailed', 'Detailed: full names, every hashtag, all counts']]),
      checkbox('Show photos', 'photos', 'Their descriptions are always read, whether or not they are shown. A photo with no description can only be tried with your screen reader while it is shown.')),
    voiceSettings(),
    el('fieldset', {}, el('legend', {}, 'Sounds'),
      checkbox('Play sounds', 'sounds'),
      select('Loudness', 'volume', [['0.3', 'Soft'], ['0.6', 'Medium'], ['1', 'Loud']], Number),
      el('button', { type: 'button', onclick: () => play('liked') }, 'Try a sound')),
    el('fieldset', {}, el('legend', {}, 'Appearance'),
      select('Colors', 'theme', [['auto', 'Match this device'], ['dark', 'Dark'], ['light', 'Light']]),
      select('Text size', 'textSize', [['100', 'Normal'], ['125', 'Large'], ['150', 'Larger'], ['175', 'Very large'], ['200', 'Largest']], Number)),
    touch() ? el('fieldset', {}, el('legend', {}, 'Swiping'),
      checkbox('Swipe reading', 'gestures', "One post fills the screen. Swipe up or down to move, swipe right for actions and the menu, double tap to like. It needs Voxodon's voice, and a screen reader keeps swipes for itself.")) : null,
    el('fieldset', {}, el('legend', {}, 'Keyboard'),
      checkbox('Single-key shortcuts', 'shortcuts', 'Turn off if they get in the way of your screen reader or voice control.')),
    el('p', {}, el('button', { type: 'button', onclick: () => go('#/practice') }, 'Practice again')),
    el('fieldset', {}, el('legend', {}, 'Account'),
      el('p', {}, `Signed in as ${app.me ? `@${app.me.acct} on ` : 'on '}${app.session.host}.`),
      el('button', { type: 'button', onclick: signOut }, 'Sign out')),
    el('p', {}, el('a', { href: './privacy.html' }, 'Privacy'), ' · ', outside(KOFI, 'Support Voxodon on Ko-fi')));
  heading.focus();
}

function showHelp() {
  const heading = frame(app.screen,
    el('p', {}, 'With a screen reader, you can also move by heading from post to post, and each post has its own buttons. Single-key shortcuts work when your screen reader passes keys through (focus mode). You can turn them off in Settings.'),
    el('table', {},
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Key'), el('th', { scope: 'col' }, 'What it does'))),
      el('tbody', {}, ...SHORTCUTS.map(([key, what]) => el('tr', {}, el('th', { scope: 'row' }, el('kbd', {}, key)), el('td', {}, what))))));
  heading.focus();
}

// ---- Signing in and out ------------------------------------------------------

function showSignIn(message) {
  closeSwipeScreen();
  document.title = 'Voxodon - Mastodon, read to you';
  drawNav();
  const server = el('input', { type: 'text', id: 'server', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', inputmode: 'url', 'aria-describedby': 'server-help' });
  const stay = el('input', { type: 'checkbox', id: 'stay', checked: true });
  const button = el('button', { type: 'submit', class: 'primary' }, 'Sign in');
  const problem = el('p', { id: 'problem', class: 'over' }, message ?? '');
  const form = el('form', {
    onsubmit: async (event) => {
      event.preventDefault();
      const host = api.normalizeServer(server.value);
      if (!host) {
        problem.textContent = 'That does not look like a server. Try something like mastodon.social.';
        failed({ message: problem.textContent });
        server.focus();
        return;
      }
      button.disabled = true;
      problem.textContent = '';
      announce(`Next, the sign-in page of ${host} opens. It asks for your email and password, then asks you to allow Voxodon. Voxodon can't speak on that page. When you come back, ${touch() ? 'tap the screen' : 'press Enter'}.`);
      try {
        await heard(); // let the warning finish before the page changes
        await api.beginSignIn(host, stay.checked);
      } catch (error) {
        button.disabled = false;
        problem.textContent = error.message;
        failed(error);
      }
    },
  },
  el('label', { for: 'server' }, 'Your Mastodon server'),
  el('p', { id: 'server-help', class: 'quiet' }, 'For example mastodon.social. Your full handle, like @you@mas.to, works too.'),
  server,
  el('p', { class: 'choice' }, stay, el('label', { for: 'stay' }, ' Stay signed in on this device'),
    el('span', { class: 'quiet block' }, 'Uncheck this on a shared computer.')),
  button,
  problem);

  const heading = el('h1', { tabindex: '-1' }, 'Voxodon');
  main.replaceChildren(
    heading,
    el('p', {}, 'Mastodon, read to you like a friend would. Made for blind and low-vision people.'),
    el('p', {}, voiceButton()),
    form,
    el('p', {}, 'You sign in on your own server’s page. Voxodon never sees your password, and there is no Voxodon server: your posts go only between this browser and yours.'),
    voiceSettings(),
    el('p', {}, el('a', { href: './privacy.html' }, 'Privacy'), ' · ', outside(KOFI, 'Support Voxodon on Ko-fi')));
  if (settings.voice) {
    server.focus();
    const [quiet, send] = touch()
      ? ['use the button above the server field', 'tap Sign in']
      : ['press Shift Tab, then Enter,', 'press Enter'];
    voice.speak([{ text: `Welcome to Voxodon. I read Mastodon to you. If you use a screen reader, ${quiet} to turn my voice off. Otherwise, type your server's name, such as mastodon dot social, and ${send}.` }]);
  }
}

// Waits for the voice to finish, but never long.
async function heard() {
  if (!voice.on()) return;
  const until = Date.now() + 15000;
  const pause = () => new Promise((done) => setTimeout(done, 250));
  await pause();
  await pause();
  while (globalThis.speechSynthesis?.speaking && Date.now() < until) await pause();
}

async function signOut() {
  stopAuto(false);
  const revoked = await api.signOut(app.session);
  localStorage.removeItem(SEEN);
  cache.clear();
  Object.assign(app, { session: null, client: null, me: null, screen: { name: 'home', arg: null } });
  unread = 0;
  history.replaceState(null, '', location.pathname);
  showSignIn();
  const said = revoked ? 'Signed out. Your server has cancelled this sign-in.'
    : "Signed out here, but I couldn't reach your server to cancel the sign-in. You can remove Voxodon Web under Authorized apps in your server's settings.";
  document.getElementById('problem').textContent = said;
  main.querySelector('h1').focus();
  announce(said);
}

function expired(error) {
  api.forgetSession();
  Object.assign(app, { session: null, client: null, me: null });
  cache.clear();
  showSignIn(error.message);
  failed(error);
}

// ---- Starting ----------------------------------------------------------------

async function watchNotifications() {
  if (!app.client || document.hidden || ['notifications', 'practice'].includes(app.screen.name)) return;
  try {
    const notes = await app.client.notifications();
    const seen = localStorage.getItem(SEEN);
    if (!seen) { if (notes[0]) localStorage.setItem(SEEN, notes[0].id); return; }
    const found = notes.findIndex((n) => n.id === seen);
    const count = found < 0 ? notes.length : found;
    if (count === unread) return;
    if (count > unread && !auto) {
      play('newPosts');
      announce(`${count} new ${count === 1 ? 'notification' : 'notifications'}.`, { aloud: false });
    }
    unread = count;
    // Redraw without stealing focus from a menu item.
    const focused = nav.contains(document.activeElement) ? document.activeElement.getAttribute('href') : null;
    drawNav();
    if (focused) nav.querySelector(`[href="${CSS.escape(focused)}"]`)?.focus();
  } catch { /* try again next minute */ }
}

async function start(session) {
  app.session = session;
  app.client = new api.Client(session);
  try {
    app.me = await app.client.me();
  } catch (error) {
    if (error.status === 401) { expired(error); return; }
  }
  app.client.instance()
    .then((info) => { app.maxCharacters = info.configuration?.statuses?.max_characters ?? 500; })
    .catch(() => {});
  if (!localStorage.getItem(PRACTICED)) history.replaceState(null, '', '#/practice');
  await show();
  watchNotifications();
}

async function boot() {
  apply();
  api.startHelper();
  window.addEventListener('hashchange', () => { movedWithin = true; show(); });
  // Coming back from the server's sign-in page without signing in leaves the button usable.
  window.addEventListener('pageshow', (event) => { if (event.persisted && !app.session) showSignIn(); });
  setInterval(watchNotifications, 60000);
  try {
    const fresh = await api.finishSignIn();
    const session = fresh ?? api.savedSession();
    if (!session) { showSignIn(); return; }
    await start(session);
    if (fresh) {
      play('sent');
      announce(`You're signed in${app.me ? ` as ${nameOf(app.me)}` : ''} on ${session.host}.`);
    }
  } catch (error) {
    showSignIn(error.message);
    failed(error);
  }
}

boot();
