// Voxodon Web. Copyright (c) 2026 William D'angelo (Furball).
// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0. See LICENSE.md and NOTICE.

// Turns a post into what a friend would say reading it to you: who it's from, what it says, what
// the photos show, where the links go, and how people reacted. No screen involved, so it's tested
// on its own. Port of the iPhone app's Narrator: same words, same order, same wording choices.
//
// One difference: a post's language comes from Mastodon's language tag only (the iPhone also
// recognises the language from the text itself).

import { runs } from './htmltext.js';

// ---- Speaking helpers ----------------------------------------------------

const isLetter = (c) => /\p{L}/u.test(c);
const isNumber = (c) => /\p{N}/u.test(c);
const isUpper = (c) => c !== c.toLowerCase() && c === c.toUpperCase();
const isLower = (c) => c !== c.toUpperCase() && c === c.toLowerCase();
const lastChar = (s) => Array.from(s).pop();

export const Speech = {
  clean(s) {
    return String(s ?? '')
      // Divider lines ("______", "-----", "•••") are for the eye: a pause, not words.
      .replace(/[_=~*•·—–\-]{3,}/g, '. ')
      .split('…').join('...')
      .split(/[\s\u0085\u200B]+/).filter(Boolean).join(' ');
  },

  /** Ends a sentence so speech pauses there. */
  sentence(s) {
    let t = String(s).trim();
    while (t && ',;:-–—'.includes(lastChar(t))) t = t.slice(0, -1).trim();
    if (!t) return t;
    return '.!?…"\'”’)'.includes(lastChar(t)) ? t : t + '.';
  },

  /** Fixes the punctuation left where pieces meet. */
  tidy(s) {
    return s
      .replace(/\.(\s+\.)+/g, '.')
      .replace(/[:;,]\s*\./g, '.')
      .replace(/([!?])\s*\./g, '$1')
      .replace(/,\s*([.,!?])/g, '$1')
      .replace(/\s+([.,!?])/g, '$1')
      .replace(/\.{4,}/g, '...')
      .replace(/\s{2,}/g, ' ')
      .trim();
  },

  quoted: (s) => `“${s}”`,

  /** "alper at mas.to" for "alper@mas.to". */
  handle: (acct) => acct.replace(/^@+|@+$/g, '').split('@').join(' at '),

  /** "RetroComputing" → "retro computing", "ai_art" → "ai art". */
  tagWords(tag) {
    let out = '';
    const chars = Array.from(tag);
    chars.forEach((c, i) => {
      if (c === '_' || c === '-') { out += ' '; return; }
      if (i > 0 && isUpper(c) && (isLower(chars[i - 1]) || (i + 1 < chars.length && isUpper(chars[i - 1]) && isLower(chars[i + 1])))) {
        out += ' ';
      } else if (i > 0 && isNumber(c) && !isNumber(chars[i - 1]) && chars[i - 1] !== '_') {
        out += ' ';
      }
      out += c;
    });
    // Words in capitals (EU, NASA) stay as they are so they're spelled or said properly.
    return out.split(' ').filter(Boolean).map((w) => {
      const chars = Array.from(w);
      return chars.length > 1 && chars.filter(isLetter).every(isUpper) ? w : w.toLowerCase();
    }).join(' ');
  },

  /** `:blobcat:` becomes "blobcat" when names are kept, or is dropped. */
  dropCustomEmoji(s, keepNames) {
    return String(s ?? '').replace(/:([A-Za-z0-9_]{2,}):/g, (_, name) => (keepNames ? ` ${name.split('_').join(' ')} ` : ' '));
  },

  /** "a, b, and c"; with "or" for choices. */
  list(items, joiner = 'and') {
    if (items.length === 0) return '';
    if (items.length === 1) return items[0];
    if (items.length === 2) return `${items[0]} ${joiner} ${items[1]}`;
    return `${items.slice(0, -1).join(', ')}, ${joiner} ${items[items.length - 1]}`;
  },

  count: (n, one, many) => (n === 1 ? `1 ${one}` : `${n} ${many}`),
  percent: (part, total) => `${Math.round((part / Math.max(total, 1)) * 100)} percent`,
  capitalizedFirst: (s) => { const [first = '', ...rest] = Array.from(s); return first.toUpperCase() + rest.join(''); },

  lowercasedFirst(s) {
    // Leave "I", acronyms and names that are capitals throughout alone.
    const first = s.split(' ').filter(Boolean)[0];
    if (!first || first === 'I') return s;
    const chars = Array.from(first);
    if (chars.length !== 1 && chars.every(isUpper)) return s;
    const [head, ...rest] = Array.from(s);
    return head.toLowerCase() + rest.join('');
  },

  shorten(s, words) {
    const all = s.split(' ').filter(Boolean);
    return all.length > words ? all.slice(0, words).join(' ') + ', and so on.' : s;
  },

  host(address) {
    try {
      const host = new URL(address).hostname.toLowerCase();
      return host ? host.replace(/^www\./, '') : null;
    } catch { return null; }
  },

  /** Alt text that already reads as a thing gets "It's" in front; null for a sentence or caption. */
  nounPhrase(alt) {
    const lower = alt.toLowerCase();
    for (const lead of ['a photo of ', 'a picture of ', 'an image of ', 'a screenshot of ', 'a drawing of ', 'a painting of ']) {
      if (lower.startsWith(lead)) return Speech.lowercasedFirst(alt);
    }
    for (const [lead, replacement] of [['photo of ', 'a photo of '], ['picture of ', 'a picture of '], ['image of ', 'an image of '],
      ['screenshot of ', 'a screenshot of '], ['drawing of ', 'a drawing of ']]) {
      if (lower.startsWith(lead)) return replacement + alt.slice(lead.length);
    }
    for (const article of ['a ', 'an ', 'the ']) {
      if (lower.startsWith(article)) {
        const short = alt.split(' ').filter(Boolean).length <= 25 && !/[.!?]/.test(alt.slice(0, -1));
        return short ? Speech.lowercasedFirst(alt) : null;
      }
    }
    return null;
  },

  mediaSummary(items) {
    const counts = [];
    const names = { image: ['photo', 'photos'], gifv: ['GIF', 'GIFs'], video: ['video', 'videos'], audio: ['audio clip', 'audio clips'] };
    for (const item of items) {
      const [one, many] = names[item.type] ?? ['attachment', 'attachments'];
      const found = counts.find((c) => c.one === one);
      if (found) found.n += 1; else counts.push({ one, many, n: 1 });
    }
    const seconds = items[0]?.meta?.original?.duration;
    if (items.length === 1 && seconds > 0 && (items[0].type === 'video' || items[0].type === 'audio')) {
      const length = Speech.duration(seconds);
      return items[0].type === 'video' ? `a ${length} video` : `an audio clip, ${length} long`;
    }
    return Speech.list(counts.map(({ one, many, n }) => (n === 1 ? `${Speech.article(one)} ${one}` : `${n} ${many}`)));
  },

  article(word) {
    if (word === 'GIF') return 'a';
    return 'aeiou'.includes(word.toLowerCase()[0] ?? 'x') ? 'an' : 'a';
  },

  duration(seconds) {
    const s = Math.round(seconds);
    if (s < 60) return `${Math.max(1, s)} second`;
    if (s < 3600) return `${Math.round(s / 60)} minute`;
    return `${Math.round(s / 3600)} hour`;
  },

  /** "just now", "an hour ago", "yesterday", "on Tuesday", "on March 3". */
  when(date, now) {
    const d = new Date(date);
    const seconds = (now - d) / 1000;
    if (seconds < 60) return 'just now';
    if (seconds < 5 * 60) return 'a few minutes ago';
    if (seconds < 55 * 60) return `${Math.round(seconds / 60)} minutes ago`;
    if (seconds < 90 * 60) return 'an hour ago';
    if (seconds < 20 * 3600) return `${Math.round(seconds / 3600)} hours ago`;
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) return 'yesterday';
    if (seconds < 6 * 86400) return `on ${d.toLocaleDateString('en-US', { weekday: 'long' })}`;
    const sameYear = d.getFullYear() === new Date(now).getFullYear();
    return `on ${d.toLocaleDateString('en-US', sameYear ? { month: 'long', day: 'numeric' } : { month: 'long', day: 'numeric', year: 'numeric' })}`;
  },

  until(date, now) {
    const seconds = (new Date(date) - now) / 1000;
    if (seconds <= 0) return 'any moment now';
    if (seconds < 5 * 60) return 'in a few minutes';
    if (seconds < 55 * 60) return `in ${Math.round(seconds / 60)} minutes`;
    if (seconds < 90 * 60) return 'in an hour';
    if (seconds < 36 * 3600) return `in ${Math.round(seconds / 3600)} hours`;
    return `in ${Math.round(seconds / 86400)} days`;
  },
};

/** Picks wording from a post's id, so a post always reads the same way (and as on the iPhone). */
export class Seed {
  constructor(id) {
    const mask = (1n << 64n) - 1n;
    let h = 0xcbf29ce484222325n; // FNV-1a
    for (const b of new TextEncoder().encode(String(id))) h = ((h ^ BigInt(b)) * 0x100000001b3n) & mask;
    this.state = h === 0n ? 1n : h;
    this.mask = mask;
  }

  pick(options) {
    let s = this.state; // xorshift
    s ^= (s << 13n) & this.mask;
    s ^= s >> 7n;
    s ^= (s << 17n) & this.mask;
    this.state = s;
    return options[Number(s % BigInt(options.length))];
  }
}

// ---- The post's text, cleaned up for listening ---------------------------

/** Leading mentions are left out, hashtags become words, addresses aren't read, and a closing
 *  pile of hashtags is summed up. */
export function spokenBody(post, detail) {
  const mentionsByID = new Map((post.mentions ?? []).map((m) => [m.id, m]));
  const pieces = [];
  const webLinks = [];

  for (const run of runs(post.content, post.mentions)) {
    const link = run.link;
    if (!link) {
      // A shortened link's "…" comes right after it as plain text.
      const trimmed = run.text.trim();
      if (pieces.at(-1)?.kind === 'link' && trimmed.startsWith('…')) pieces.push({ kind: 'text', value: ' ' + trimmed.slice(1) });
      else pieces.push({ kind: 'text', value: run.text });
      continue;
    }
    if (link.type === 'account') {
      pieces.push({ kind: 'mention', value: mentionsByID.get(link.id)?.acct ?? run.text.replace(/^@+|@+$/g, '') });
    } else if (link.type === 'lookup') {
      pieces.push({ kind: 'mention', value: link.acct });
    } else if (link.type === 'tag') {
      pieces.push({ kind: 'tag', value: link.name });
    } else if (link.type === 'mail') {
      pieces.push({ kind: 'text', value: run.text });
    } else if (webLinks.at(-1) !== link.url) {
      webLinks.push(link.url);
      pieces.push({ kind: 'link' });
    }
  }

  const blank = (p) => p.kind === 'text' && !p.value.trim();

  while (pieces.length) {
    const first = pieces[0];
    if (first.kind === 'mention') { pieces.shift(); continue; }
    if (blank(first) && pieces.length > 1) { pieces.shift(); continue; }
    break;
  }

  let trailing = [];
  while (pieces.length) {
    const last = pieces.at(-1);
    if (last.kind === 'tag') { trailing.unshift(last.value); pieces.pop(); continue; }
    if (blank(last)) { pieces.pop(); continue; }
    break;
  }
  // One hashtag on its own at the end reads fine inline.
  if (trailing.length === 1) {
    pieces.push({ kind: 'text', value: ' ' }, { kind: 'tag', value: trailing[0] });
    trailing = [];
  }

  let out = '';
  const word = (w) => {
    const last = Array.from(out).pop();
    if (last && (isLetter(last) || isNumber(last))) out += ' ';
    out += w;
  };
  for (const p of pieces) {
    if (p.kind === 'text') out += p.value;
    else if (p.kind === 'mention') word(detail === 'detailed' ? Speech.handle(p.value) : p.value.split('@').filter(Boolean)[0] ?? '');
    else if (p.kind === 'tag') word(Speech.tagWords(p.value));
    else out += ' ';
  }
  let spoken = Speech.clean(Speech.dropCustomEmoji(out, detail === 'detailed'));
  if (spoken) spoken = Speech.sentence(spoken);

  if (trailing.length) {
    const words = trailing.map(Speech.tagWords);
    const tagged = detail === 'simple' && words.length > 3
      ? Speech.list([...words.slice(0, 3), `${words.length - 3} more`])
      : Speech.list(words);
    spoken += (spoken ? ' ' : '') + `Tagged ${tagged}.`;
  }
  return { text: spoken, webLinks };
}

// ---- Languages -------------------------------------------------------------

export const sameLanguage = (a, b) => a.slice(0, 2).toLowerCase() === b.slice(0, 2).toLowerCase();

export function languageName(code, inLanguage = 'en') {
  try { return new Intl.DisplayNames([inLanguage], { type: 'language' }).of(code.slice(0, 2)) ?? code; }
  catch { return code; }
}

// ---- The narrator ----------------------------------------------------------

/** The post to show: the original when this entry is a boost. */
export const shown = (status) => status.reblog ?? status;

const line = (part, text, cue = null, language = null) => ({ part, text, cue, language });
const present = (s) => String(s ?? '').trim() !== '';

export class Narrator {
  constructor(options = {}) {
    Object.assign(this, {
      detail: 'simple',
      now: null,
      generatedDescriptions: {},
      readsPastWarnings: false,
      describesSensitiveMedia: false,
      myAccountID: null,
      appLanguage: 'en',
    }, options);
  }

  get time() { return this.now ?? new Date(); }

  /** { lines, spoken } */
  script(entry) {
    const post = shown(entry);
    const seed = new Seed(post.id);
    const lines = [this.#intro(entry, post, seed)];

    const hasWarning = present(post.spoiler_text);
    if (hasWarning) {
      const warning = Speech.clean(Speech.dropCustomEmoji(post.spoiler_text, this.detail === 'detailed'));
      lines.push(line('warning', seed.pick([
        `Heads up, there's a content warning: ${Speech.sentence(warning)}`,
        `Just so you know, ${this.#firstName(post.account)} added a content warning: ${Speech.sentence(warning)}`,
      ]), 'warning'));
    }
    const hidden = hasWarning && !this.readsPastWarnings;

    if (!hidden) {
      const body = spokenBody(post, this.detail);
      if (body.text) lines.push(...this.#bodyLines(post, body.text));
      const quote = this.#quote(post, seed);
      if (quote) lines.push(quote);
      const poll = this.#poll(post);
      if (poll) lines.push(poll);
    }

    const media = this.#media(post, hidden, seed);
    if (media) lines.push(media);
    if (!hidden) {
      const link = this.#link(post, seed);
      if (link) lines.push(link);
    }
    if (hidden) {
      lines.push(line('body', seed.pick([
        'The rest is hidden behind the warning for now.',
        "I'll hold the rest back unless you want to hear it.",
      ])));
    }
    const counts = this.#counts(post);
    if (counts) lines.push(counts);
    return script(lines);
  }

  #bodyLines(post, text) {
    const language = post.language;
    if (!language || sameLanguage(language, this.appLanguage)) return [line('body', text)];
    return [line('intro', `In ${languageName(language, this.appLanguage)}:`), line('body', text, null, language)];
  }

  #intro(entry, post, seed) {
    const who = this.#name(post.account);
    const when = Speech.when(post.created_at, this.time);

    if (entry.reblog) {
      const booster = this.#name(entry.account);
      let text = seed.pick([`${booster} shared a post from ${who}.`, `${booster} boosted this one from ${who}.`]);
      if (this.detail === 'detailed') text += ` ${this.#firstName(post.account)} posted it ${when}.`;
      return line('intro', text, 'boost');
    }

    if (post.in_reply_to_id) {
      let text;
      if (post.in_reply_to_account_id === post.account.id) {
        const their = post.account.id === this.myAccountID ? 'your' : 'their';
        text = seed.pick([`${who} added to ${their} thread ${when}.`, `${who} kept ${their} thread going ${when}.`]);
      } else {
        const to = this.#replyTargets(post);
        text = seed.pick([`${who} replied to ${to} ${when}.`, `${who} answered ${to} ${when}.`]);
      }
      return line('intro', text + this.#extras(post), 'reply');
    }

    const text = seed.pick([`${who} posted this ${when}.`, `Here's one from ${who}, ${when}.`, `${who} wrote this ${when}.`]);
    return line('intro', text + this.#extras(post), 'post');
  }

  #extras(post) {
    if (this.detail !== 'detailed') return '';
    let out = { private: " It's for followers only.", direct: " It's a private mention.", unlisted: " It's quiet public." }[post.visibility] ?? '';
    if (post.edited_at) out += ' It was edited after posting.';
    return out;
  }

  #name(account) {
    if (account.id === this.myAccountID) return 'You';
    const display = this.#firstName(account);
    return this.detail === 'detailed' ? `${display}, that's ${Speech.handle(account.acct)},` : display;
  }

  #firstName(account) {
    if (account.id === this.myAccountID) return 'you';
    return Speech.clean(Speech.dropCustomEmoji(account.display_name, false)) || account.username;
  }

  #replyTargets(post) {
    const people = (post.mentions ?? []).filter((m) => m.id !== post.account.id);
    const i = people.findIndex((m) => m.id === post.in_reply_to_account_id);
    if (i > 0) people.unshift(...people.splice(i, 1));
    const names = people.map((m) => {
      if (m.id === this.myAccountID) return 'you';
      return this.detail === 'detailed' ? Speech.handle(m.acct) : m.username;
    });
    if (!names.length) return 'someone';
    if (this.detail === 'simple' && names.length > 3) return Speech.list([...names.slice(0, 2), `${names.length - 2} others`]);
    return Speech.list(names);
  }

  #quote(post, seed) {
    const quoted = post.quote?.quoted_status;
    if (!quoted) return null;
    const who = quoted.account.id === this.myAccountID ? 'you' : this.#firstName(quoted.account);
    let said = spokenBody(quoted, this.detail).text;
    if (this.detail === 'simple') said = Speech.shorten(said, 40);
    const lead = seed.pick([`They're quoting ${who}, who said:`, `This quotes ${who}:`]);
    return line('quote', said ? `${lead} ${said}` : `They're quoting a post from ${who}.`, 'quote');
  }

  #poll(post) {
    const poll = post.poll;
    if (!poll) return null;
    const detailed = this.detail === 'detailed';
    const total = Math.max(poll.votes_count ?? 0, 1);
    let text = `There's a poll: ${Speech.list(poll.options.map((o) => Speech.clean(o.title)), 'or')}.`;

    if (poll.expired) {
      let best = null;
      for (const o of poll.options) if (!best || (o.votes_count ?? 0) > (best.votes_count ?? 0)) best = o;
      if (best && (best.votes_count ?? 0) > 0) text += ` It's closed. ${Speech.clean(best.title)} won with ${Speech.percent(best.votes_count, total)}.`;
      else text += " It's closed, with no votes.";
    } else if (poll.expires_at) {
      text += ` It closes ${Speech.until(poll.expires_at, this.time)}.`;
    }
    if (poll.voted === true && poll.own_votes?.length) {
      const picked = poll.own_votes.filter((i) => poll.options[i]).map((i) => Speech.clean(poll.options[i].title));
      text += ` You voted for ${Speech.list(picked)}.`;
    }
    if (detailed && (poll.voted === true || poll.expired)) {
      const results = poll.options.map((o) => `${Speech.clean(o.title)}, ${Speech.percent(o.votes_count ?? 0, total)}`);
      text += ` The results: ${Speech.list(results)}.`;
    }
    if (detailed && !poll.expired && poll.multiple) text += ' You can pick more than one.';
    return line('poll', text, 'poll');
  }

  #media(post, behindWarning, seed) {
    const items = post.media_attachments ?? [];
    if (!items.length) return null;
    const summary = Speech.mediaSummary(items);

    if (behindWarning) return line('media', `There's ${summary} too, behind the warning.`, 'media');
    if (post.sensitive && !this.describesSensitiveMedia) {
      return line('media', `There's ${summary} here, marked sensitive. I won't describe it unless you ask.`, 'media');
    }
    if (items.length === 1) return line('media', `There's ${summary} here. ${this.#describe(items[0], post.account, true)}`, 'media');

    let text = seed.pick([`There are ${summary} here.`, `This one has ${summary}.`]);
    const ordinals = ['The first', 'The second', 'The third', 'The fourth'];
    items.slice(0, 4).forEach((item, i) => { text += ` ${ordinals[i]} ${this.#describe(item, post.account, false)}`; });
    return line('media', text, 'media');
  }

  #describe(item, author, single) {
    const alt = Speech.clean(item.description ?? '');
    if (alt) {
      const phrase = Speech.nounPhrase(alt);
      if (phrase) return single ? `It's ${Speech.sentence(phrase)}` : `is ${Speech.sentence(phrase)}`;
      const whose = this.detail === 'detailed' && author.id !== this.myAccountID ? `${this.#firstName(author)} describes it` : "It's described";
      return single ? `${whose} like this: ${Speech.sentence(alt)}` : `is described like this: ${Speech.sentence(alt)}`;
    }
    const made = Speech.clean(this.generatedDescriptions[item.id] ?? '');
    if (made) {
      const looks = Speech.sentence(Speech.lowercasedFirst(Speech.nounPhrase(made) ?? made));
      return single ? `There's no description, but it looks like ${looks}` : `has no description, but it looks like ${looks}`;
    }
    return single ? "It doesn't have a description." : "doesn't have a description.";
  }

  #link(post, seed) {
    const hosts = spokenBody(post, this.detail).webLinks.map(Speech.host).filter(Boolean);
    const card = post.card;
    if (!hosts.length && !card) return null;

    const cardHost = card ? (card.url ? Speech.host(card.url) : null) ?? hosts[0] : null;
    if (card && cardHost) {
      const site = Speech.clean(card.provider_name ?? '') || cardHost;
      const title = Speech.clean(card.title ?? '');
      const kind = card.type === 'video' ? 'a video' : 'a page';
      let text = !title ? `There's a link to ${site}.` : seed.pick([
        `There's a link here to ${kind} on ${site} called ${Speech.quoted(title)}.`,
        `It links to ${kind} on ${site}: ${Speech.quoted(title)}.`,
      ]);
      const summary = Speech.clean(card.description ?? '');
      if (this.detail === 'detailed' && summary) text += ` It says: ${Speech.sentence(Speech.shorten(summary, 35))}`;
      const others = [...new Set(hosts)].filter((h) => h !== cardHost).sort();
      if (others.length) text += ` There are also links to ${Speech.list(others)}.`;
      return line('link', text, 'link');
    }

    if (!hosts.length) return null;
    const unique = [...new Set(hosts)];
    return line('link', hosts.length === 1
      ? `There's a link to ${unique[0]}.`
      : `There are ${hosts.length} links, to ${Speech.list(unique)}.`, 'link');
  }

  #counts(post) {
    const detailed = this.detail === 'detailed';
    const parts = [];
    if (post.replies_count > 0) parts.push(Speech.count(post.replies_count, 'reply', 'replies'));
    if (detailed && post.reblogs_count > 0) parts.push(Speech.count(post.reblogs_count, 'boost', 'boosts'));
    if (post.favourites_count > 0) parts.push(Speech.count(post.favourites_count, 'like', 'likes'));

    let text = parts.length ? Speech.sentence(Speech.capitalizedFirst(Speech.list(parts))) : '';
    if (detailed) {
      if (!parts.length) text = 'No replies or likes yet.';
      const yours = [];
      if (post.favourited) yours.push('liked');
      if (post.reblogged) yours.push('boosted');
      if (post.bookmarked) yours.push('bookmarked');
      if (yours.length) text += ` You ${Speech.list(yours)} it.`;
    } else if (post.favourited) {
      text += text ? ' You liked it.' : 'You liked this.';
    }
    text = text.trim();
    return text ? line('counts', text, 'counts') : null;
  }
}

function script(lines) {
  const tidied = lines.map((l) => ({ ...l, text: Speech.tidy(l.text) }));
  return { lines: tidied, spoken: tidied.map((l) => l.text).join(' ') };
}

// ---- Notifications ---------------------------------------------------------

/** Who did what, then the post it's about, in the same voice as the timeline. */
export function notificationScript(narrator, note) {
  const detailed = narrator.detail === 'detailed';
  const display = Speech.clean(Speech.dropCustomEmoji(note.account.display_name, false)) || note.account.username;
  const who = detailed ? `${display}, that's ${Speech.handle(note.account.acct)},` : display;
  const when = Speech.when(note.created_at, narrator.time);
  const seed = new Seed(note.id);
  const intro = (text, cue) => line('intro', text, cue);

  const postLines = (full) => {
    if (!note.status) return [];
    let lines = narrator.script(note.status).lines.filter((l) => l.part !== 'intro');
    if (!full) {
      lines = lines.filter((l) => l.part !== 'counts');
      const body = lines.find((l) => l.part === 'body');
      if (body) body.text = Speech.sentence(Speech.shorten(body.text, 20));
    }
    return lines;
  };

  let first;
  let rest = [];
  switch (note.type) {
    case 'mention':
      first = intro(seed.pick(note.status?.in_reply_to_id
        ? [`${who} replied to you ${when}.`, `${who} answered you ${when}.`]
        : [`${who} mentioned you ${when}.`, `${who} tagged you in a post ${when}.`]), 'reply');
      rest = postLines(true);
      break;
    case 'favourite':
      first = intro(seed.pick([`${who} liked your post ${when}.`, `${who} favourited your post ${when}.`]), 'post');
      rest = postLines(false);
      break;
    case 'reblog':
      first = intro(seed.pick([`${who} boosted your post ${when}.`, `${who} shared your post ${when}.`]), 'boost');
      rest = postLines(false);
      break;
    case 'quote':
      first = intro(`${who} quoted your post ${when}.`, 'quote');
      rest = postLines(true);
      break;
    case 'follow':
      first = intro(seed.pick([`${who} followed you ${when}.`, `${who} started following you ${when}.`]), 'post');
      if (detailed) rest = [line('intro', `That's ${Speech.handle(note.account.acct)}.`)];
      break;
    case 'follow_request':
      first = intro(`${who} asked to follow you ${when}.`, 'post');
      break;
    case 'poll':
      first = intro(`A poll has ended ${when}.`, 'poll');
      rest = postLines(true);
      break;
    case 'status':
      first = intro(`${who} just posted, ${when}.`, 'post');
      rest = postLines(true);
      break;
    case 'update':
      first = intro(`${who} edited a post you interacted with, ${when}.`, 'post');
      rest = postLines(false);
      break;
    default:
      first = intro(`There's a notification from ${who}, ${when}.`, 'post');
      rest = postLines(false);
  }
  return script([first, ...rest]);
}
