// Voxodon Web. Copyright (c) 2026 William D'angelo (Furball).
// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0. See LICENSE.md and NOTICE.

// Reads Mastodon's HTML post bodies as text. Post text is written by strangers, so it is never
// handed to the browser as HTML: this walks the string and returns plain runs of text, each with
// at most one destination. Port of the iPhone app's HTMLText.

const ENTITIES = [['&lt;', '<'], ['&gt;', '>'], ['&quot;', '"'], ['&#39;', "'"], ['&apos;', "'"], ['&nbsp;', ' ']];

export function decodeEntities(s) {
  if (!s.includes('&')) return s;
  let r = s;
  for (const [k, v] of ENTITIES) r = r.split(k).join(v);
  r = r.replace(/&#([xX]?)([0-9a-fA-F]{1,7});/g, (whole, hex, digits) => {
    if (!hex && !/^\d+$/.test(digits)) return whole;
    const code = parseInt(digits, hex ? 16 : 10);
    return code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : whole;
  });
  return r.split('&amp;').join('&');
}

function attribute(name, tag) {
  const start = tag.indexOf(`${name}="`);
  if (start < 0) return null;
  const from = start + name.length + 2;
  const end = tag.indexOf('"', from);
  return end < 0 ? null : decodeEntities(tag.slice(from, end));
}

function parseURL(href) {
  try { return new URL(href); } catch { return null; }
}

/** Best-effort "user@host" from a profile address such as https://host/@user. */
export function acctFromProfileURL(href) {
  const url = parseURL(href);
  if (!url || !url.hostname) return null;
  const parts = url.pathname.split('/').filter(Boolean).map(safeDecode);
  if (parts[0]?.startsWith('@')) return `${parts[0].slice(1)}@${url.hostname}`;
  if (parts.length >= 2 && parts[0] === 'users') return `${parts[1]}@${url.hostname}`;
  return null;
}

function safeDecode(s) {
  try { return decodeURIComponent(s); } catch { return s; }
}

/** Where an <a> tag goes: a hashtag, a profile, the web or mail. Anything else is dropped. */
function destination(tag, mentions) {
  const href = attribute('href', tag);
  if (href === null) return null;
  const cls = attribute('class', tag) ?? '';
  if (cls.includes('hashtag')) {
    const name = safeDecode(parseURL(href)?.pathname.split('/').filter(Boolean).pop() ?? '');
    if (name) return { type: 'tag', name };
  } else if (cls.includes('mention')) {
    const match = mentions?.find((m) => m.url === href);
    if (match) return { type: 'account', id: match.id };
    const acct = acctFromProfileURL(href);
    if (acct) return { type: 'lookup', acct };
  }
  const url = parseURL(href);
  if (!url || !['http:', 'https:', 'mailto:'].includes(url.protocol)) return null;
  return { type: url.protocol === 'mailto:' ? 'mail' : 'web', url: url.href };
}

const key = (link) => (link ? JSON.stringify(link) : '');

/** [{ text, link }] in reading order; neighbouring runs with the same destination are joined. */
export function runs(html, mentions) {
  const out = [];
  let link = null;
  const spans = [];
  let buffer = '';

  const add = (text, to) => {
    if (!text) return;
    const last = out[out.length - 1];
    if (last && key(last.link) === key(to)) last.text += text;
    else out.push({ text, link: to });
  };
  const hidden = () => spans.some((s) => s.hidden);
  const flush = () => {
    if (!buffer) return;
    if (!hidden()) add(decodeEntities(buffer), link);
    buffer = '';
  };

  let i = 0;
  const source = String(html ?? '');
  while (i < source.length) {
    const ch = source[i];
    const close = ch === '<' ? source.indexOf('>', i) : -1;
    if (close >= 0) {
      flush();
      const tag = source.slice(i + 1, close);
      const name = (tag.split(/[ /]/).filter(Boolean)[0] ?? '').toLowerCase();
      const closing = tag.startsWith('/');
      if (name === 'br') add('\n', null);
      else if (name === 'p' && closing) add('\n\n', null);
      else if (name === 'a') link = closing ? null : destination(tag, mentions);
      else if (name === 'span' && !closing) {
        const cls = attribute('class', tag) ?? '';
        spans.push({ hidden: cls.includes('invisible'), ellipsis: cls.includes('ellipsis') });
      } else if (name === 'span') {
        const s = spans.pop();
        if (s?.ellipsis && !hidden()) add('…', null);
      }
      i = close + 1;
    } else {
      buffer += ch;
      i += 1;
    }
  }
  flush();

  // Trim the blank lines left by the final </p>.
  while (out.length) {
    const last = out[out.length - 1];
    last.text = last.text.replace(/\n+$/, '');
    if (last.text) break;
    out.pop();
  }
  return out;
}

/** The text of some HTML with the tags taken out. */
export function plain(html) {
  return runs(html).map((r) => r.text).join('');
}
