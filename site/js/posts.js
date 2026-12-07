// Voxodon Web. Copyright (c) 2026 William D'angelo (Furball).
// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0. See LICENSE.md and NOTICE.

// One item in a list: a post, a notification, a person or a hashtag. Each is a section headed by
// who it's from, so screen reader users move by heading, with the narration as ordinary text and
// the actions as ordinary buttons.

import { Narrator, notificationScript, spokenBody, shown, Speech } from './narrator.js';
import { plain } from './htmltext.js';
import { settings } from './settings.js';
import { play } from './sounds.js';
import { speak } from './voice.js';
import { el, outside, announce, failed, dialog, confirmAction, uid } from './ui.js';
import { compose } from './compose.js';

export const nameOf = (account) => Speech.clean(Speech.dropCustomEmoji(account.display_name, false)) || account.username;

export const keyOf = (item) => `${item.kind}:${item.status?.id ?? item.note?.id ?? item.account?.id ?? item.tag?.name}`;

/** The post an item's actions apply to, if there is one. */
const statusOf = (item) => {
  const status = item.kind === 'status' ? item.status : item.kind === 'note' ? item.note.status : null;
  return status ? shown(status) : null;
};

/** Whose post, profile or notification this is. */
export const accountOf = (item) => {
  if (item.kind === 'profile') return item.account;
  if (item.kind === 'note') return statusOf(item)?.account ?? item.note.account;
  return statusOf(item)?.account ?? null;
};

export function scriptFor(item, app) {
  const narrator = new Narrator({
    detail: settings.detail,
    myAccountID: app.me?.id ?? null,
    readsPastWarnings: item.revealed === true,
    describesSensitiveMedia: item.mediaShown === true,
  });
  if (item.kind === 'status') return narrator.script(item.status);
  if (item.kind === 'note') return notificationScript(narrator, item.note);
  if (item.kind === 'tag') {
    return fromText([`The hashtag ${Speech.tagWords(item.tag.name)}.`]);
  }
  return profileScript(item, app);
}

const fromText = (texts) => {
  const lines = texts.map((text, i) => ({ part: i ? 'body' : 'intro', text, cue: null, language: null }));
  return { lines, spoken: texts.join(' ') };
};

function profileScript(item, app) {
  const a = item.account;
  const lines = [`This is ${nameOf(a)}'s profile.`, `That's ${Speech.handle(a.acct)}.`];
  const bio = Speech.clean(plain(a.note ?? ''));
  if (bio) lines.push(`Their bio says: ${Speech.sentence(bio)}`);
  const stats = [];
  if (a.statuses_count !== undefined) stats.push(Speech.count(a.statuses_count, 'post', 'posts'));
  if (a.followers_count !== undefined) stats.push(Speech.count(a.followers_count, 'follower', 'followers'));
  if (a.following_count !== undefined) stats.push(`following ${a.following_count}`);
  if (stats.length) lines.push(Speech.sentence(Speech.capitalizedFirst(Speech.list(stats))));
  const r = item.relationship;
  if (a.id !== app.me?.id && r) {
    let text = r.following ? 'You follow them.' : r.requested ? "You've asked to follow them." : "You don't follow them yet.";
    if (r.followed_by) text += ' They follow you.';
    if (r.muting) text += ' You have muted them.';
    if (r.blocking) text += ' You have blocked them.';
    lines.push(text);
  }
  return fromText(lines);
}

/** Reads one item with Voxodon's own voice, highlighting the part being said. */
export function readAloud(article, item, app, done) {
  const script = scriptFor(item, app);
  const parts = [...article.querySelectorAll('[data-line]')];
  speak(script.lines.map((l, i) => ({
    ...l,
    onStart: () => {
      parts.forEach((p, j) => p.classList.toggle('speaking', i === j));
      // The swipe screen can't be scrolled by hand, so it follows the voice.
      const card = article.classList.contains('swipe-card') ? article : null;
      if (card && parts[i]) card.scrollTop = parts[i].offsetTop - 8;
    },
  })), () => {
    parts.forEach((p) => p.classList.remove('speaking'));
    done?.();
  });
}

// ---- Drawing -----------------------------------------------------------------

/** Makes the section for an item. `redraw` refreshes it in place, keeping focus. */
export function article(item, app) {
  const section = el('article', { tabindex: '-1', class: `item ${item.kind}`, 'data-key': keyOf(item) });
  section.item = item;
  section.app = app;
  draw(section, app);
  return section;
}

export function redraw(section, app) {
  const had = section.contains(document.activeElement) ? document.activeElement.dataset.action : null;
  const articleHadFocus = document.activeElement === section;
  draw(section, app);
  if (had) (section.querySelector(`[data-action="${had}"]`) ?? section).focus();
  else if (articleHadFocus) section.focus();
}

function draw(section, app) {
  const item = section.item;
  const script = scriptFor(item, app);
  const [first, ...rest] = script.lines;
  const heading = el('h2', { id: section.dataset.heading ??= uid('h'), 'data-line': true, class: 'who' }, first.text);
  section.setAttribute('aria-labelledby', heading.id);

  section.replaceChildren(
    heading,
    ...rest.map((l) => el('p', { 'data-line': true, class: `line ${l.part}`, lang: l.language }, l.text)),
    ...pictures(item),
    actions(section, item, app),
  );
}

// A picture its poster described is already described in words above, so the picture itself is
// hidden from screen readers; it's there for people with some sight. One with no description stays
// reachable, so a screen reader's own image recognition can have a try. Voxodon guesses nothing.
function pictures(item) {
  const post = statusOf(item);
  if (!post || !settings.photos || !post.media_attachments?.length) return [];
  if (post.spoiler_text?.trim() && !item.revealed) return [];
  if (post.sensitive && !item.mediaShown) return [];
  const safe = (u) => (typeof u === 'string' && /^https:\/\//.test(u) ? u : null);
  const shownMedia = post.media_attachments.slice(0, 4).map((m, i) => {
    const preview = safe(m.preview_url);
    const full = safe(m.url);
    if (!full && !preview) return null;
    const kind = { image: 'photo', video: 'video', gifv: 'GIF', audio: 'audio' }[m.type] ?? 'attachment';
    const number = post.media_attachments.length > 1 ? ` ${i + 1}` : '';
    return el('figure', {},
      preview && m.type !== 'audio' ? el('img', { src: preview, alt: m.description?.trim() ? '' : `${Speech.capitalizedFirst(kind)}${number} with no description`, loading: 'lazy', referrerpolicy: 'no-referrer' }) : null,
      el('figcaption', {}, outside(full ?? preview, `Open ${kind}${number}`)));
  }).filter(Boolean);
  return shownMedia.length ? [el('div', { class: 'media-row' }, ...shownMedia)] : [];
}

// ---- Actions -----------------------------------------------------------------

function actions(section, item, app) {
  const row = el('div', { class: 'actions' });
  const button = (action, label, run, props = {}) =>
    row.append(el('button', { type: 'button', 'data-action': action, onclick: run, ...props }, label));
  const toggle = (action, label, on, run) =>
    button(action, [el('span', { 'aria-hidden': 'true', class: 'tick' }, on ? '✓ ' : ''), label], run, { 'aria-pressed': String(Boolean(on)) });
  const link = (action, label, href) => row.append(el('a', { href, 'data-action': action, class: 'button' }, label));

  const post = statusOf(item);
  const account = accountOf(item);
  const mine = account && account.id === app.me?.id;

  if (item.kind === 'tag') {
    link('open', "Hear this hashtag's posts", `#/tag/${encodeURIComponent(item.tag.name)}`);
    return row;
  }

  // In practice only the harmless actions are offered.
  if (post) {
    if (!app.practice) button('reply', 'Reply', () => compose(app, { replyTo: post }));
    toggle('favourite', 'Like', post.favourited, () => change(section, app, 'favourite'));
    if (post.visibility !== 'private' && post.visibility !== 'direct') {
      toggle('boost', 'Boost', post.reblogged, () => change(section, app, 'boost'));
    }
    toggle('bookmark', 'Bookmark', post.bookmarked, () => change(section, app, 'bookmark'));
    if (post.spoiler_text?.trim() && !item.revealed) button('reveal', 'Show what is behind the warning', () => reveal(section, app));
    else if (post.sensitive && post.media_attachments?.length && !item.mediaShown) button('reveal', 'Describe the sensitive media', () => reveal(section, app));

    const hidden = post.spoiler_text?.trim() && !item.revealed;
    const address = hidden ? null : post.card?.url ?? spokenBody(post, 'simple').webLinks[0];
    if (address && /^https?:\/\//i.test(address)) {
      row.append(outside(address, `Open the link to ${Speech.host(address)}`, { class: 'button', 'data-action': 'link' }));
    }
    if (!app.practice) link('thread', post.replies_count > 0 ? 'Hear the replies' : 'Open conversation', `#/thread/${encodeURIComponent(post.id)}`);
  }

  if (item.kind === 'note' && !post) link('profile', `Go to ${nameOf(item.note.account)}'s profile`, `#/profile/${encodeURIComponent(item.note.account.id)}`);
  if (post && !app.practice) link('profile', `Go to ${nameOf(post.account)}'s profile`, `#/profile/${encodeURIComponent(post.account.id)}`);

  if (item.kind === 'profile') {
    if (app.screen.name !== 'profile') link('profile', 'Open profile', `#/profile/${encodeURIComponent(account.id)}`);
    const r = item.relationship;
    if (!mine && app.screen.name === 'profile') {
      button('follow', r?.following ? 'Unfollow' : r?.requested ? 'Cancel follow request' : 'Follow', () => follow(section, app));
    }
  }

  if (account && !mine && !app.practice) {
    const who = nameOf(account);
    const r = item.relationship;
    button('mute', r?.muting ? `Unmute ${who}` : `Mute ${who}`, () => relate(section, app, r?.muting ? 'unmute' : 'mute'));
    button('block', r?.blocking ? `Unblock ${who}` : `Block ${who}`, () => relate(section, app, r?.blocking ? 'unblock' : 'block'));
    button('report', post ? 'Report this post' : `Report ${who}`, () => report(app, account, post));
  }

  button('listen', 'Read it to me', () => {
    if (!settings.voice) announce("Voxodon's voice is off. You can turn it on in Settings.");
    else readAloud(section, section.item, app);
    // Reported with the voice off too, so the practice step never gets stuck.
    section.dispatchEvent(new CustomEvent('vox:did', { bubbles: true, detail: { what: 'listen', section } }));
  });
  return row;
}

export function reveal(section, app) {
  const item = section.item;
  const post = statusOf(item);
  if (!post) return;
  if (post.spoiler_text?.trim() && !item.revealed) item.revealed = true;
  else if (post.sensitive && !item.mediaShown) item.mediaShown = true;
  else return;
  redraw(section, app);
  section.focus();
  play('open');
  announce(scriptFor(item, app).spoken, { aloud: false });
  if (settings.voice) readAloud(section, item, app);
}

const CHANGES = {
  favourite: { flag: 'favourited', count: 'favourites_count', on: ['favourite', 'liked', 'Liked.'], off: ['unfavourite', 'unliked', 'Like removed.'] },
  boost: { flag: 'reblogged', count: 'reblogs_count', on: ['reblog', 'boosted', 'Boosted.'], off: ['unreblog', 'unboosted', 'Boost removed.'] },
  bookmark: { flag: 'bookmarked', on: ['bookmark', 'bookmarked', 'Bookmarked.'], off: ['unbookmark', 'unbookmarked', 'Bookmark removed.'] },
};

/** Like, boost or bookmark: heard immediately, and put back if the server says no. */
export async function change(section, app, kind) {
  const post = statusOf(section.item);
  const busy = (section.busy ??= new Set());
  if (!post || busy.has(kind)) return;
  if (kind === 'boost' && (post.visibility === 'private' || post.visibility === 'direct')) {
    play('edge');
    announce("This one can't be boosted: it isn't public.");
    return;
  }
  const rule = CHANGES[kind];
  const was = Boolean(post[rule.flag]);
  const [verb, sound, said] = was ? rule.off : rule.on;
  const before = { flag: post[rule.flag], count: post[rule.count] };
  const set = (flag, count) => {
    post[rule.flag] = flag;
    if (rule.count) post[rule.count] = count;
    redraw(section, app);
  };
  busy.add(kind);
  set(!was, Math.max(0, (before.count ?? 0) + (was ? -1 : 1)));
  play(sound);
  announce(said);
  section.dispatchEvent(new CustomEvent('vox:did', { bubbles: true, detail: { what: kind, section } }));
  try {
    await app.client.change(post.id, verb);
  } catch (error) {
    set(before.flag, before.count);
    failed(error);
  } finally {
    busy.delete(kind);
  }
}

async function follow(section, app) {
  const item = section.item;
  const on = !(item.relationship?.following || item.relationship?.requested);
  try {
    item.relationship = await app.client.relate(item.account.id, on ? 'follow' : 'unfollow');
    redraw(section, app);
    play(on ? 'liked' : 'unliked');
    announce(on ? (item.relationship.requested ? 'Follow request sent.' : 'Following.') : 'Unfollowed.');
  } catch (error) { failed(error); }
}

const QUESTIONS = {
  mute: (n) => [`Mute ${n}?`, "You won't see their posts. They aren't told.", `Yes, mute ${n}`, `Muted ${n}. You won't see their posts.`],
  unmute: (n) => [`Unmute ${n}?`, 'Their posts will show up again.', `Yes, unmute ${n}`, `Unmuted ${n}.`],
  block: (n) => [`Block ${n}?`, "You won't see each other's posts, and they can't follow you.", `Yes, block ${n}`, `Blocked ${n}.`],
  unblock: (n) => [`Unblock ${n}?`, 'They will be able to see and follow you again.', `Yes, unblock ${n}`, `Unblocked ${n}.`],
};

async function relate(section, app, action) {
  const account = accountOf(section.item);
  const [title, detail, yes, done] = QUESTIONS[action](nameOf(account));
  if (!(await confirmAction(title, detail, yes))) return;
  try {
    const relationship = await app.client.relate(account.id, action);
    play(action === 'mute' || action === 'block' ? 'unliked' : 'liked');
    announce(done);
    if (section.item.kind === 'profile') {
      section.item.relationship = relationship;
      redraw(section, app);
    }
    if (action === 'mute' || action === 'block') app.removeBy(account.id);
  } catch (error) { failed(error); }
}

const REASONS = [
  ['spam', 'Spam', 'spam', 'Reported with Voxodon'],
  ['abuse', 'Abusive or harmful', 'other', 'Abusive or harmful (reported with Voxodon)'],
  ['illegal', 'Illegal', 'legal', 'Reported with Voxodon'],
  ['other', 'Something else', 'other', 'Reported with Voxodon'],
];

function report(app, account, post) {
  const who = nameOf(account);
  const remote = account.acct.includes('@');
  dialog(post ? `Report this post by ${who}?` : `Report ${who}?`, (close) => {
    const group = uid('reason');
    // Focus starts on the chosen reason; arrow keys change it and Tab moves on to the buttons.
    const choices = REASONS.map(([value, label], i) => el('label', { class: 'choice' },
      el('input', { type: 'radio', name: group, value, checked: i === 3, autofocus: i === 3 }), ` ${label}`));
    const send = el('button', { type: 'submit', class: 'primary' }, 'Send report');
    const form = el('form', {
      onsubmit: async (event) => {
        event.preventDefault();
        const chosen = form.querySelector('input:checked').value;
        const [, , category, comment] = REASONS.find((r) => r[0] === chosen);
        send.disabled = true;
        try {
          await app.client.report({ accountID: account.id, statusID: post?.id, category, comment, forward: remote });
          close();
          play('sent');
          announce(`Reported. Your server's moderators will look at it${remote ? `, and so will ${who}'s server` : ''}. Thank you.`);
        } catch (error) {
          send.disabled = false;
          failed(error);
        }
      },
    },
    el('fieldset', {}, el('legend', {}, "What's wrong?"), ...choices),
    el('p', {}, `It goes to your server's moderators${remote ? " and to theirs" : ''}.`),
    el('div', { class: 'row' }, el('button', { type: 'button', onclick: close }, 'Cancel'), send));
    return [form];
  });
}
