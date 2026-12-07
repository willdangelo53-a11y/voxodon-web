// Voxodon Web. Copyright (c) 2026 William D'angelo (Furball).
// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0. See LICENSE.md and NOTICE.

// Writing a post or a reply: one big text box, who can see it, and Post. Nothing is sent until
// you've confirmed, after seeing and hearing what will be sent and to whom.

import { spokenBody, Speech } from './narrator.js';
import { settings } from './settings.js';
import { play } from './sounds.js';
import { speak } from './voice.js';
import { el, announce, failed, dialog, confirmAction, uid } from './ui.js';

export const VISIBILITIES = [
  ['public', 'Public', 'everyone, and it shows in public timelines'],
  ['unlisted', 'Quiet public', 'everyone, but it stays out of public timelines'],
  ['private', 'Followers only', 'only your followers'],
  ['direct', 'Private mention', 'only the people you mention'],
];

/** Mastodon counts every link as 23 characters and a mention without its server. */
export function countCharacters(text) {
  const counted = text
    .replace(/https?:\/\/[^\s]+/g, 'x'.repeat(23))
    .replace(/(^|[^/\w])@(\w+)@[\w.-]+\w/g, '$1@$2');
  return [...counted].length;
}

const randomKey = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now());

export function compose(app, { replyTo = null } = {}) {
  const limit = app.maxCharacters;
  const name = replyTo && (Speech.clean(Speech.dropCustomEmoji(replyTo.account.display_name, false)) || replyTo.account.username);
  const noun = replyTo ? 'reply' : 'post';

  let start = '';
  let visibility = app.me?.source?.privacy ?? 'public';
  if (replyTo) {
    // Mastodon only notifies people who are mentioned, so a reply starts with their names.
    const names = [...new Set([replyTo.account.acct, ...(replyTo.mentions ?? []).map((m) => m.acct)])].filter((a) => a !== app.me?.acct);
    start = names.map((a) => `@${a} `).join('');
    // A reply stays as private as the post it answers.
    if (replyTo.visibility === 'private' || replyTo.visibility === 'direct') visibility = replyTo.visibility;
  }

  let key = randomKey();
  const hasWords = () => text.value.trim() !== '' && text.value.trim() !== start.trim();

  const text = el('textarea', { id: uid('text'), rows: 6, value: start, autofocus: true, 'aria-describedby': uid('count') });
  const count = el('p', { id: text.getAttribute('aria-describedby'), class: 'quiet' });
  const who = el('select', { id: uid('who'), onchange: () => { key = randomKey(); } },
    ...VISIBILITIES.map(([value, title, says]) => el('option', { value }, `${title}: ${says}`)));
  who.value = visibility;
  const says = () => VISIBILITIES.find((v) => v[0] === who.value)[2];
  const send = el('button', { type: 'submit', class: 'primary' }, replyTo ? 'Send reply' : 'Post');

  const update = () => {
    const left = limit - countCharacters(text.value);
    count.textContent = left >= 0 ? `${left} characters left` : `${-left} characters too many`;
    count.classList.toggle('over', left < 0);
    key = randomKey();
  };
  text.addEventListener('input', update);
  update();

  const spokenDraft = () => {
    const escaped = text.value.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    return spokenBody({ content: `<p>${escaped}</p>` }, 'simple').text || text.value;
  };

  const discard = async (close) => {
    if (!hasWords() || (await confirmAction('Throw this away?', null, 'Throw it away', 'Keep editing'))) close();
  };

  dialog(replyTo ? `Reply to ${name}` : 'New post', (close) => {
    const form = el('form', {
      onsubmit: async (event) => {
        event.preventDefault();
        if (!hasWords()) { announce('There is nothing to send yet.'); return; }
        if (countCharacters(text.value) > limit) { announce('That is too long to send.', { urgent: true }); return; }
        const ok = await confirmAction(`${replyTo ? 'Send' : 'Post'} this to ${says()}?`, `It says: ${text.value}`,
          replyTo ? 'Yes, send it' : 'Yes, post it', 'Keep editing');
        if (!ok) { text.focus(); return; }
        send.disabled = true;
        try {
          await app.client.post({ text: text.value, visibility: who.value, inReplyTo: replyTo?.id }, key);
          close();
          play('sent');
          announce(replyTo ? 'Reply sent.' : 'Posted.');
        } catch (error) {
          send.disabled = false;
          failed({ message: `It wasn't sent. ${error.message} Your words are still here.` });
        }
      },
    },
    replyTo ? el('p', { class: 'quiet' }, `Replying to: ${spokenBody(replyTo, 'simple').text || 'their post'}`) : null,
    replyTo ? el('p', {}, 'It already mentions them, so they will see it.') : null,
    el('label', { for: text.id }, replyTo ? 'Your reply' : 'Your post'),
    text,
    count,
    el('label', { for: who.id }, 'Who can see it'),
    who,
    el('div', { class: 'row' },
      el('button', { type: 'button', onclick: () => discard(close) }, 'Cancel'),
      el('button', {
        type: 'button',
        onclick: () => {
          const words = `Your ${noun}, for ${says()}, says: ${spokenDraft()}`;
          if (settings.voice) speak([{ text: words }]); else announce(words);
        },
      }, 'Read it back to me'),
      send));
    return [form];
  }, { onDismiss: discard });

  text.setSelectionRange(text.value.length, text.value.length);
}
