// Voxodon Web. Copyright (c) 2026 William D'angelo (Furball).
// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0. See LICENSE.md and NOTICE.
//
// The gestures must be told apart reliably: nothing is liked by a stray touch.

import test from 'node:test';
import assert from 'node:assert/strict';
import { recognizer, HOLD, AGAIN } from '../site/js/swipes.js';

function hand() {
  let time = 0;
  let timers = [];
  const heard = [];
  const g = recognizer((name) => heard.push(name), {
    now: () => time,
    later: (run, ms) => { const t = { run, at: time + ms }; timers.push(t); return t; },
    never: (t) => { timers = timers.filter((x) => x !== t); },
  });
  const wait = (ms) => {
    time += ms;
    const due = timers.filter((t) => t.at <= time);
    timers = timers.filter((t) => t.at > time);
    due.forEach((t) => t.run());
  };
  const at = (dx, dy, fingers) => Array.from({ length: fingers }, (_, id) => ({ id, x: 100 + id * 80 + dx, y: 300 + dy }));
  const stroke = (dx = 0, dy = 0, { fingers = 1, ms = 80 } = {}) => {
    g.start(at(0, 0, fingers));
    wait(ms);
    g.move(at(dx, dy, fingers));
    g.end(at(dx, dy, fingers));
  };
  return { heard, wait, stroke, g, at };
}

test('swipes in four directions', () => {
  const h = hand();
  h.stroke(0, -120); h.stroke(0, 120); h.stroke(120, 10); h.stroke(-120, -10);
  assert.deepEqual(h.heard, ['up', 'down', 'right', 'left']);
});

test('one tap waits, then repeats; two taps like', () => {
  const h = hand();
  h.stroke();
  assert.deepEqual(h.heard, []);
  h.wait(AGAIN);
  assert.deepEqual(h.heard, ['tap']);
  h.stroke(); h.wait(150); h.stroke(); h.wait(1000);
  assert.deepEqual(h.heard, ['tap', 'double']);
});

test('a slow second tap is not a double tap', () => {
  const h = hand();
  h.stroke(); h.wait(AGAIN + 50); h.stroke(); h.wait(AGAIN);
  assert.deepEqual(h.heard, ['tap', 'tap']);
});

test('touch and hold', () => {
  const h = hand();
  h.stroke(0, 0, { ms: HOLD + 20 });
  assert.deepEqual(h.heard, ['hold']);
});

test('two fingers: double tap, and swipe right', () => {
  const h = hand();
  h.stroke(0, 0, { fingers: 2 }); h.wait(120); h.stroke(0, 0, { fingers: 2 });
  h.stroke(140, 0, { fingers: 2 });
  h.stroke(0, -140, { fingers: 2 });
  h.wait(1000);
  assert.deepEqual(h.heard, ['twoDouble', 'twoRight']);
});

test('fingers that land and lift one at a time still count as two', () => {
  const h = hand();
  for (let i = 0; i < 2; i += 1) {
    const [a, b] = h.at(0, 0, 2);
    h.g.start([a]); h.wait(20); h.g.start([b]); h.wait(60); h.g.end([a]); h.wait(20); h.g.end([b]); h.wait(100);
  }
  assert.deepEqual(h.heard, ['twoDouble']);
});

test('a wobbly or cancelled touch does nothing', () => {
  const h = hand();
  h.stroke(25, 25);
  h.g.start(h.at(0, 0, 1)); h.g.cancel();
  h.stroke(0, 0, { fingers: 3 });
  h.wait(1000);
  assert.deepEqual(h.heard, []);
});
