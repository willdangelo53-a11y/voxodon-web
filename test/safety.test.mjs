// Voxodon Web. Copyright (c) 2026 William D'angelo (Furball).
// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0. See LICENSE.md and NOTICE.
//
// Post text is written by strangers: it must come out as plain words, with only ordinary links.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { runs, plain } from '../site/js/htmltext.js';

test('script and event handlers become nothing but text', () => {
  const out = runs('<p>hi<script>alert(1)</script> <img src=x onerror="alert(2)"> there</p>');
  assert.ok(out.every((r) => r.link === null));
  assert.equal(out.map((r) => r.text).join(''), 'hialert(1)  there');
});

test('only web and mail links survive', () => {
  for (const href of ['javascript:alert(1)', 'data:text/html,x', 'vbscript:x', 'tel:123', 'mono://settings', ' JaVaScRiPt:alert(1)', 'java&#9;script:alert(1)']) {
    assert.ok(runs(`<p><a href="${href}">x</a></p>`).every((r) => r.link === null), href);
  }
  assert.equal(runs('<a href="https://example.org/a">x</a>')[0].link.type, 'web');
});

test('encoded markup stays text', () => {
  assert.equal(plain('<p>&lt;b onclick=1&gt; &amp;lt; &#128512;</p>'), '<b onclick=1> &lt; 😀');
});

test('both hosting setups send the same security headers', () => {
  const read = (name) => readFileSync(new URL(`../site/${name}`, import.meta.url), 'utf8');
  const apache = [...read('.htaccess').matchAll(/Header always set (\S+) "([^"]*)"/g)].map((m) => `${m[1]}: ${m[2]}`);
  const pages = read('_headers').split('\n').filter((line) => line.startsWith('  ')).map((line) => line.trim());
  assert.deepEqual(pages, apache);
});

test('no code turns strings into HTML or code', () => {
  const dir = new URL('../site/js/', import.meta.url);
  for (const file of readdirSync(dir)) {
    const source = readFileSync(new URL(file, dir), 'utf8');
    assert.doesNotMatch(source, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|DOMParser/, file);
  }
});

test('no outside code or hosts in the page', () => {
  for (const page of ['index.html', 'privacy.html']) {
    const html = readFileSync(new URL(`../site/${page}`, import.meta.url), 'utf8');
    assert.doesNotMatch(html, /<(script|link|img|iframe)[^>]+(src|href)="(https?:)?\/\//, page);
    assert.match(html, /Content-Security-Policy/, page);
    assert.doesNotMatch(html, /unsafe-inline|unsafe-eval/, page);
  }
});
