// Voxodon Web. Copyright (c) 2026 William D'angelo (Furball).
// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0. See LICENSE.md and NOTICE.
//
// What Voxodon says for each kind of post, in both detail levels. Ported from the iPhone app's
// `check narrate`, with the same posts and the same expectations.   npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import { Narrator, notificationScript } from '../site/js/narrator.js';

const now = new Date('2026-11-30T12:00:00Z');
const at = (minutesAgo) => new Date(now - minutesAgo * 60000).toISOString();

const account = (id, username, display_name, host) => ({ id, username, acct: host ? `${username}@${host}` : username, display_name });
const post = (id, by, content, { minutesAgo = 120, ...extra } = {}) => ({
  id, created_at: at(minutesAgo), content, account: by, media_attachments: [], replies_count: 0, reblogs_count: 0,
  favourites_count: 0, spoiler_text: '', sensitive: false, visibility: 'public', ...extra,
});
const media = (id, type, alt, duration) => ({
  id, type, url: `https://example.com/${id}`,
  ...(alt ? { description: alt } : {}),
  ...(duration ? { meta: { original: { duration } } } : {}),
});

const alper = account('1', 'alper', 'Alper', 'mas.to');
const iris = account('2', 'iris', 'Iris Young :verified:', 'neuromatch.social');
const henry = account('3', 'hl', 'Henry', 'social.lol');
const me = account('9', 'will', 'Will');

const narrator = (options = {}) => new Narrator({ now, myAccountID: '9', ...options });
const simple = narrator();
const detailed = narrator({ detail: 'detailed' });
const part = (s, name) => s.lines.find((l) => l.part === name)?.text;
const both = (p) => [simple.script(p), detailed.script(p)];

const photos = post('100', alper, '<p>Childhood desires from flea market for 3 €. What should I do with this now…</p>', {
  media_attachments: [
    media('m1', 'image', 'A Compaq iPAQ handheld computer in its cradle'),
    media('m2', 'image', 'Photo of the iPAQ screen showing the start menu'),
  ],
  replies_count: 4, reblogs_count: 2, favourites_count: 16,
});

const reply = post('102', iris,
  '<p><span class="h-card"><a href="https://mas.to/@alper" class="u-url mention">@<span>alper</span></a></span> <span class="h-card"><a href="https://social.lol/@hl" class="u-url mention">@<span>hl</span></a></span> I think you should set them up to send texts.</p>', {
    minutesAgo: 30, in_reply_to_id: '100', in_reply_to_account_id: '1',
    mentions: [
      { id: '3', username: 'hl', acct: 'hl@social.lol', url: 'https://social.lol/@hl' },
      { id: '1', username: 'alper', acct: 'alper@mas.to', url: 'https://mas.to/@alper' },
    ],
  });

test('photos with alt text', () => {
  const [s, d] = both(photos);
  assert.match(s.spoken, /^(Alper|Here's one from Alper)/);
  assert.ok(s.spoken.includes('2 hours ago'), s.spoken);
  assert.ok(part(s, 'media').includes('2 photos'));
  assert.ok(part(s, 'media').includes('The first is a Compaq iPAQ'), part(s, 'media'));
  assert.ok(part(s, 'media').includes('The second is a photo of the iPAQ screen'), part(s, 'media'));
  assert.equal(part(s, 'counts'), '4 replies and 16 likes.');
  assert.equal(part(d, 'counts'), '4 replies, 2 boosts, and 16 likes.');
  assert.ok(part(d, 'intro').includes('alper at mas.to'));
  assert.ok(!s.spoken.includes('@'), 'no @ signs are read');
});

test('a photo without alt text', () => {
  const bare = post('101', henry, '<p>Look at this</p>', { media_attachments: [media('m3', 'image')] });
  assert.equal(part(simple.script(bare), 'media'), "There's a photo here. It doesn't have a description.");
  const described = narrator({ generatedDescriptions: { m3: 'A cat sitting on a sunny windowsill' } });
  assert.equal(part(described.script(bare), 'media'),
    "There's a photo here. There's no description, but it looks like a cat sitting on a sunny windowsill.");
});

test('a reply with leading mentions', () => {
  const s = simple.script(reply);
  assert.match(part(s, 'intro'), /^Iris Young (replied to|answered) alper and hl/);
  assert.equal(part(s, 'body'), 'I think you should set them up to send texts.');
  assert.ok(!s.spoken.includes('verified'), 'custom emoji in names are dropped');
});

test('your own thread, hashtags and a link', () => {
  const tag = (n, text = n) => `<a href="https://mas.to/tags/${n}" class="mention hashtag">#${text}</a>`;
  const thread = post('103', me,
    `<p>New write-up on <a href="https://mas.to/tags/RetroComputing" class="mention hashtag">#<span>RetroComputing</span></a>: <a href="https://www.example.org/blog/ipaq-restore-guide" rel="nofollow"><span class="invisible">https://www.</span><span class="ellipsis">example.org/blog/ipaq-restore</span><span class="invisible">-guide</span></a></p><p>${['palm', 'askfedi', 'EU', 'ai_art', 'Web3D'].map((n) => tag(n)).join(' ')}</p>`, {
      minutesAgo: 3, in_reply_to_id: '99', in_reply_to_account_id: '9', favourited: true, favourites_count: 1,
      card: {
        url: 'https://www.example.org/blog/ipaq-restore-guide', title: 'Bringing an iPAQ back to life',
        description: 'A step by step guide to restoring a 2002 Pocket PC, from batteries to sync cables.', type: 'link', provider_name: '',
      },
    });
  const [s, d] = both(thread);
  assert.ok(!part(s, 'intro').startsWith('You added to their thread'));
  assert.ok(part(s, 'body').includes('retro computing'), part(s, 'body'));
  assert.ok(!/http|example\.org/.test(part(s, 'body')), 'addresses are not read');
  assert.ok(part(s, 'body').includes('Tagged palm, askfedi, EU, and 2 more.'), part(s, 'body'));
  assert.match(part(d, 'body'), /Tagged palm, askfedi, EU, ai art, and web 3 ?[dD]\./);
  assert.ok(part(s, 'link').includes('example.org') && part(s, 'link').includes('Bringing an iPAQ back to life'), part(s, 'link'));
  assert.ok(part(d, 'link').includes('A step by step guide'));
  assert.ok(part(s, 'counts').includes('You liked'), part(s, 'counts'));
});

test('a content warning holds back the text and media', () => {
  const cw = post('104', alper, '<p>The ending of the show</p>', {
    spoiler_text: 'TV spoilers', sensitive: true, media_attachments: [media('m4', 'image', 'A screenshot of the final scene')],
  });
  const held = simple.script(cw);
  const asked = narrator({ readsPastWarnings: true }).script(cw);
  assert.ok(part(held, 'warning').includes('TV spoilers'));
  assert.ok(!held.spoken.includes('ending of the show') && !held.spoken.includes('final scene'));
  assert.ok(held.spoken.includes('behind the warning'));
  assert.ok(asked.spoken.includes('ending of the show'));
  assert.ok(part(asked, 'media').includes('marked sensitive') && !asked.spoken.includes('final scene'), part(asked, 'media'));
});

test('a boosted poll you voted in', () => {
  const poll = post('105', iris, '<p>Tea or coffee?</p>', {
    poll: {
      id: 'p1', expired: false, multiple: false, votes_count: 10, voted: true, own_votes: [1], expires_at: at(-2 * 1440),
      options: [{ title: 'Tea', votes_count: 4 }, { title: 'Coffee', votes_count: 6 }],
    },
  });
  const [s, d] = both(post('106', henry, '', { minutesAgo: 10, reblog: poll }));
  assert.ok(part(s, 'intro').startsWith('Henry') && part(s, 'intro').includes('Iris Young'));
  assert.ok(part(s, 'poll').includes('Tea or Coffee'), part(s, 'poll'));
  assert.ok(part(s, 'poll').includes('closes in 2 days'));
  assert.ok(part(s, 'poll').includes('You voted for Coffee'));
  assert.ok(part(d, 'poll').includes('Coffee, 60 percent'), part(d, 'poll'));
});

test('a video with no text', () => {
  const video = post('107', henry, '<p></p>', {
    minutesAgo: 60 * 30, media_attachments: [media('m5', 'video', 'My dog runs across the beach. Then he jumps into the waves!', 12.4)],
  });
  const s = simple.script(video);
  assert.equal(part(s, 'body'), undefined);
  assert.ok(part(s, 'media').startsWith("There's a 12 second video here."), part(s, 'media'));
  assert.ok(part(s, 'media').includes('described like this: My dog runs'), part(s, 'media'));
  assert.ok(part(s, 'intro').includes('yesterday'), part(s, 'intro'));
});

test('wording is stable for a post and varies between posts', () => {
  assert.equal(simple.script(photos).spoken, simple.script(photos).spoken);
  const intros = new Set(Array.from({ length: 30 }, (_, i) => part(simple.script(post(`v${i}`, alper, '<p>hi</p>')), 'intro')));
  assert.ok(intros.size > 1);
});

test('a boosted post with a divider, a link and a photo', () => {
  const tags = ['furryart', 'furry', 'art', 'commission'].map((n) => `<a href="https://furry.engineer/tags/${n}" class="mention hashtag">#${n}</a>`).join(' ');
  const art = post('300', account('5', 'safiru', 'Safiru 🐝', 'furry.engineer'),
    `<p>Ready for warm winter evenings? Detailed fullbody for Zrana ❤️</p><p>_____________________</p><p>Commissions are open! ❤️ All info there: Google Forms: <a href="https://forms.gle/abc123" rel="nofollow"><span class="invisible">https://</span>forms.gle/abc123</a></p><p>${tags}</p>`,
    { media_attachments: [media('m9', 'image', 'A digital painting of a wolf character by a fireplace')] });
  const s = simple.script(post('301', account('6', 'jaaran', "Ja'aran"), '', { minutesAgo: 20, reblog: art }));
  const body = part(s, 'body');
  assert.ok(!body.includes('__') && !body.includes('. .') && !body.includes(':.'), body);
  assert.ok(body.startsWith('Ready for warm winter evenings?') && body.includes('Commissions are open!'), body);
  assert.deepEqual(s.lines.map((l) => l.part), ['intro', 'body', 'media', 'link']);
});

test('posts in another language say so and keep its language', () => {
  const german = post('400', alper, '<p>Heute habe ich endlich die neue Bank im Garten fertig gebaut.</p>', { language: 'de' });
  const s = simple.script(german);
  assert.ok(s.lines.some((l) => l.text === 'In German:'), s.spoken);
  assert.equal(s.lines.find((l) => l.part === 'body').language, 'de');
  assert.ok(!simple.script(photos).spoken.includes('In English'));
});

test('notifications', () => {
  const note = (id, type, from, status) => ({ id, type, created_at: at(10), account: from, ...(status ? { status } : {}) });
  const mine = post('200', me, "<p>Anyone else still using a Palm Pilot? It's honestly great for lists and I keep finding new uses for it every single week of the year</p>", { favourites_count: 3 });

  const liked = notificationScript(simple, note('n1', 'favourite', alper, mine));
  assert.match(liked.lines[0].text, /^Alper (liked|favourited) your post 10 minutes ago\.$/);
  assert.ok(liked.spoken.includes('Anyone else still using a Palm Pilot') && liked.spoken.includes('and so on'), liked.spoken);
  assert.equal(part(liked, 'counts'), undefined);

  const mention = notificationScript(simple, note('n2', 'mention', iris, reply));
  assert.match(mention.lines[0].text, /^Iris Young (replied to|answered) you/);
  assert.ok(mention.spoken.includes('I think you should set them up to send texts.'));

  const follow = notificationScript(simple, note('n3', 'follow', henry));
  assert.ok(follow.spoken.startsWith('Henry') && follow.spoken.includes('follow'), follow.spoken);
});
