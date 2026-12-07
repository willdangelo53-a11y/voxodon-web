// Voxodon Web. Copyright (c) 2026 William D'angelo (Furball).
// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0. See LICENSE.md and NOTICE.

// The first-run tutorial, as on iPhone: the real post list with three pretend posts. Each step is
// spoken and shown, and moves on when the key is pressed (or, on a touch screen, the button is
// tapped), with a sound for each success.
// Nothing in practice is real or sent anywhere; it can be repeated from Settings.

import { play } from './sounds.js';
import * as voice from './voice.js';
import { el, announce, touch } from './ui.js';
import { article, readAloud } from './posts.js';

export const PRACTICED = 'voxodon.practiced';

/** The keys that work on posts during practice; the app handles these as usual. */
export const PRACTICE_KEYS = ['j', 'k', 'f', 'b', 'd', 'v', 'a', 'm', 'Escape'];

const STEPS = [
  ['next', "Welcome to Voxodon! This is a short practice with pretend posts, so nothing you do here is real. You'll hear a happy sound each time you get it right. If you use a screen reader, press M to turn my voice off. Press question mark to hear a step again, or S to skip the practice. First, press J to go to the next post."],
  ['previous', 'Nice. Press K to go back.'],
  ['favourite', 'Now press F to like this post.'],
  ['listen', 'Liked! Rising sounds mean something worked. Press V to hear this post again.'],
  ['boost', 'Press B to boost it, which shares it with the people who follow you.'],
  ['autoOff', 'Last one. Press A to start auto reading, which reads post after post for you. Press A again to stop.'],
  [null, "That's it, you're ready! N writes a new post, R replies, and question mark lists every key. You can practice again from Settings. Press Enter to go to your timeline."],
];

// A phone has no keys, so these use the buttons on the first post.
const TOUCH_STEPS = [
  ['favourite', "Welcome to Voxodon! This is a short practice with pretend posts, so nothing you do here is real. You'll hear a happy sound each time you get it right. If you use a screen reader, tap the button that turns my voice off. Swipe up or down to move through posts. First, on the first post, tap Like."],
  ['boost', 'Liked! Rising sounds mean something worked. Now tap Boost, which shares the post with the people who follow you.'],
  ['listen', 'Boosted. Last one. Tap Read it to me to hear the post.'],
  [null, "That's it, you're ready! Write a post is at the top of the page, and every post has its own buttons. You can practice again from Settings. Tap Finish practice to go to your timeline."],
];

// With swiping on, the same lessons as the iPhone app.
const SWIPE_STEPS = [
  ['next', "Welcome to Voxodon! This is a short practice with pretend posts, so nothing you do here is real. You'll hear a happy sound each time you get it right. If you use a screen reader, choose Use the normal page, at the top. First, swipe up to go to the next post."],
  ['previous', 'Nice. Swipe down to go back.'],
  ['favourite', 'Now double tap to like this post. The big button at the bottom does the same.'],
  ['zone:actions', "Liked! Rising sounds mean something worked. Next, swipe right to get to this post's actions."],
  ['actionStep', 'These are the things you can do with a post: like, boost, bookmark and more. Swipe up to hear the next one.'],
  ['zone:menu', 'Swipe right once more for the menu.'],
  ['auto', 'Last one. Double tap with two fingers to start auto reading, which reads post after post for you. Do it again any time to stop.'],
  [null, "That's it, you're ready! Touch and hold a post to reply, and swipe right with two fingers to go back. You can practice again from Settings. Now, in the menu, double tap Finish practice, or press the button at the bottom."],
];

export function practicePosts(now = Date.now()) {
  const person = (id, username, display_name) => ({ id, username, acct: `${username}@voxodon.example`, display_name });
  const guide = person('practice-guide', 'guide', 'Voxodon Guide');
  const post = (id, account, text, minutes, extra = {}) => ({
    id, account, content: `<p>${text}</p>`, created_at: new Date(now - minutes * 60000).toISOString(),
    media_attachments: [], replies_count: 0, reblogs_count: 0, favourites_count: 0,
    spoiler_text: '', sensitive: false, visibility: 'public', mentions: [], language: 'en', ...extra,
  });
  return [
    post('practice-1', guide, 'Hi! This is a practice post. Every post starts with who wrote it, then what they said.', 2, { favourites_count: 3 }),
    post('practice-2', person('practice-friend', 'sam', 'Sam'), "Here's a post with a photo. Voxodon reads the description people write for their photos.", 10, {
      media_attachments: [{ id: 'practice-photo', type: 'image', description: 'A golden retriever asleep on a sunny kitchen floor' }],
      replies_count: 2, favourites_count: 12,
    }),
    post('practice-3', guide, "And one more. When you reach the end, you'll hear a soft bump.", 30),
  ];
}

// Stands in for the app on the practice posts, so nothing can reach the real server.
const pretend = { practice: true, me: null, screen: { name: 'practice' }, client: { change: async () => {} } };

/** Draws the practice screen. Returns its items, and a function that takes it down again. */
export function showPractice(main, { finish, voiceButton, swipe = false }) {
  let step = -1; // not begun: a browser makes no sound until a key is pressed or the screen tapped
  const onTouch = touch();
  const steps = swipe ? SWIPE_STEPS : onTouch ? TOUCH_STEPS : STEPS;
  const listening = new AbortController();
  const items = practicePosts().map((status) => ({ kind: 'status', status }));
  const list = el('div', { id: 'list' }, ...items.map((item) => article(item, pretend)));
  const text = el('p', { id: 'instruction', class: 'instruction' },
    `A short practice with pretend posts. ${onTouch ? 'Tap Begin practice, or Skip practice.' : 'Press Enter to begin, or S to skip.'}`);
  const begin = el('button', { type: 'button', class: 'primary', onclick: () => go(0) }, 'Begin practice');
  const again = el('button', { type: 'button', onclick: () => say() }, 'Hear that again');
  const next = el('button', { type: 'button', onclick: () => go(step + 1) }, 'Skip this step');
  const leave = el('button', { type: 'button', onclick: () => finish() }, 'Skip practice');
  const controls = el('div', { class: 'row' }, begin, leave, voiceButton());
  main.replaceChildren(el('h1', { tabindex: '-1' }, 'Practice'), text, controls, list);

  function say() {
    announce(text.textContent, { aloud: false });
    voice.speak([{ text: text.textContent }]);
  }

  function go(to) {
    if (to >= steps.length) { finish(); return; }
    const first = step < 0;
    step = to;
    text.textContent = steps[step][1];
    if (first) {
      begin.replaceWith(again, next);
      if (onTouch) again.focus({ preventScroll: true });
      else list.firstElementChild.focus();
    }
    if (!steps[step][0]) {
      next.remove();
      leave.textContent = 'Finish practice';
    }
    say();
    show();
  }

  // On a small screen, bring each new step into view.
  function show() {
    if (onTouch) text.scrollIntoView({ block: 'start' });
  }

  main.addEventListener('vox:did', (event) => {
    const { what, section, read } = event.detail;
    const hearPost = (after) => {
      if (section) readAloud(section, section.item, pretend, after);
    };
    if (step < 0 || steps[step][0] !== what) return;
    event.preventDefault(); // the swipe screen leaves the speaking to us
    play('sent');
    step += 1;
    text.textContent = steps[step][1];
    if (!steps[step][0]) { next.remove(); leave.textContent = 'Finish practice'; }
    announce(text.textContent, { aloud: false });
    show();
    // Moving or listening reads the post first, then the next step.
    const instruction = () => voice.speak([{ text: text.textContent }]);
    if (read && voice.on()) read(instruction);
    else if (section && ['next', 'previous', 'listen'].includes(what) && voice.on()) hearPost(instruction);
    else instruction();
  }, { signal: listening.signal });

  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    const key = event.key.toLowerCase();
    if (key === 's') { event.preventDefault(); finish(); return; }
    if (key === '?') { event.preventDefault(); say(); return; }
    if (key === 'enter' && !event.target.closest?.('button, a')) {
      event.preventDefault();
      if (step < 0) go(0);
      else if (!steps[step][0]) finish();
    }
  }, { signal: listening.signal });

  begin.focus();
  voice.speak([{ text: text.textContent }]);
  return { items, say, begin: () => go(0), end: () => listening.abort() };
}
