// Voxodon Web. Copyright (c) 2026 William D'angelo (Furball).
// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0. See LICENSE.md and NOTICE.

// Turns raw touches into Voxodon's gestures, the same set as on iPhone. No page code in here, so
// it can be tested on its own.

export const SWIPE = 40; // how far a finger travels to count as a swipe, in CSS pixels
export const STILL = 20; // how far it may wander and still be a tap or a hold
export const HOLD = 600; // milliseconds
export const AGAIN = 400; // the longest pause inside a double tap

/**
 * Feed it `start`, `move` and `end` with lists of { id, x, y } for the fingers concerned, and it
 * calls `emit` with: up, down, left, right, tap, double, hold, twoDouble or twoRight.
 */
export function recognizer(emit, { now = () => Date.now(), later = setTimeout, never = clearTimeout } = {}) {
  let touch = null; // the fingers now down
  let tapped = null; // a first tap, waiting to see if a second follows

  const forget = () => {
    if (tapped) never(tapped.timer);
    tapped = null;
  };

  function finish() {
    const { fingers, count, began } = touch;
    touch = null;
    if (count > 2) { forget(); return; }
    const moves = [...fingers.values()];
    const dx = moves.reduce((sum, f) => sum + f.dx, 0) / moves.length;
    const dy = moves.reduce((sum, f) => sum + f.dy, 0) / moves.length;

    if (Math.max(Math.abs(dx), Math.abs(dy)) >= SWIPE) {
      forget();
      const way = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
      if (count === 1) emit(way);
      else if (way === 'right') emit('twoRight');
      return;
    }
    if (moves.some((f) => f.far > STILL)) { forget(); return; }
    if (now() - began >= HOLD) {
      forget();
      if (count === 1) emit('hold');
      return;
    }
    if (tapped && tapped.count === count) {
      forget();
      emit(count === 1 ? 'double' : 'twoDouble');
      return;
    }
    forget();
    // A single tap says it again, once it's clear no second tap is coming.
    tapped = { count, timer: later(() => { tapped = null; if (count === 1) emit('tap'); }, AGAIN) };
  }

  return {
    start(points) {
      touch ??= { fingers: new Map(), down: new Set(), count: 0, began: now() };
      if (tapped) never(tapped.timer); // hold the single tap while another touch is under way
      for (const p of points) {
        touch.fingers.set(p.id, { x: p.x, y: p.y, dx: 0, dy: 0, far: 0 });
        touch.down.add(p.id);
      }
      touch.count = Math.max(touch.count, touch.down.size);
    },
    move(points) {
      for (const p of points) {
        const finger = touch?.fingers.get(p.id);
        if (!finger) continue;
        finger.dx = p.x - finger.x;
        finger.dy = p.y - finger.y;
        finger.far = Math.max(finger.far, Math.hypot(finger.dx, finger.dy));
      }
    },
    end(points) {
      if (!touch) return;
      this.move(points);
      for (const p of points) touch.down.delete(p.id);
      if (touch.down.size === 0) finish();
    },
    cancel() {
      touch = null;
      forget();
    },
  };
}
