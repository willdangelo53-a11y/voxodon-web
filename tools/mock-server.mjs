// Voxodon Web. Copyright (c) 2026 William D'angelo (Furball).
// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0. See LICENSE.md and NOTICE.
//
// For testing only: serves the app with the same security headers as the real thing, and plays a
// pretend Mastodon server with made-up people. Run `npm run dev`, open http://127.0.0.1:8098 and
// sign in to the server "127.0.0.1:8098".  http://127.0.0.1:8098/debug shows what it was asked.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = fileURLToPath(new URL('../site/', import.meta.url));
const PORT = Number(process.env.PORT || process.argv[2] || 8098);
const htaccess = await readFile(join(SITE, '.htaccess'), 'utf8');
const CSP = htaccess.match(/Content-Security-Policy "([^"]+)"/)[1];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8' };

const ago = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();
const person = (id, username, display_name, host) => ({
  id, username, acct: host ? `${username}@${host}` : username, display_name, avatar: '', note: `<p>${display_name} is made up.</p>`,
  statuses_count: 12, followers_count: 34, following_count: 56,
});
const me = { ...person('9', 'tester', 'Test Person'), source: { privacy: 'public' } };
const maya = person('1', 'maya', 'Maya Chen', 'example.social');
const theo = person('2', 'theo', 'Theo Okafor', 'fedi.example');
const lena = person('4', 'lena', 'Lena Vogel', 'example.social');
const mallory = person('5', 'mallory', 'Mallory <img src=x onerror="document.title=1">', 'bad.example');
const people = [me, maya, theo, lena, mallory];

const post = (id, account, content, minutes, extra = {}) => ({
  id, created_at: ago(minutes), content, account, media_attachments: [], replies_count: 0, reblogs_count: 0, favourites_count: 0,
  spoiler_text: '', sensitive: false, visibility: 'public', mentions: [], language: 'en', favourited: false, reblogged: false, bookmarked: false, ...extra,
});

const posts = [
  post('120', maya, '<p>Finally finished the garden bench. Cedar, no screws, and it holds two people and a very opinionated cat.</p>', 75, {
    media_attachments: [{ id: 'm1', type: 'image', url: 'https://example.com/1.jpg', preview_url: 'https://example.com/1.jpg', description: 'A wooden garden bench in afternoon sun, with a ginger cat curled up on one end' }],
    card: { url: 'https://blog.example/bench', title: 'How I built a bench with no screws', description: 'Joinery for beginners.', type: 'link', provider_name: "Maya's Workshop" },
    replies_count: 1, reblogs_count: 8, favourites_count: 64,
  }),
  post('119', theo, '<p>Quick poll: what do you listen to while reading?</p>', 140, {
    poll: { id: 'p1', expired: false, multiple: false, votes_count: 213, voted: false, own_votes: [], expires_at: ago(-1440), options: [{ title: 'Rain', votes_count: 98 }, { title: 'Silence', votes_count: 115 }] },
    favourites_count: 40,
  }),
  post('118', mallory, '<p>Nasty<script>document.title="x"</script> <img src="x" onerror="document.title=2"> <a href="javascript:document.title=3">click me</a> &lt;b&gt;not bold&lt;/b&gt;</p>', 160),
  post('117', lena, '<p>Heute habe ich endlich die neue Bank im Garten fertig gebaut.</p>', 200, { language: 'de', favourites_count: 9 }),
  post('116', theo, '<p>The ending was not what I expected.</p>', 260, { spoiler_text: 'TV spoilers' }),
];
// Enough older posts for a second page.
for (let i = 0; i < 24; i++) posts.push(post(String(100 - i), i % 2 ? maya : theo, `<p>Older post number ${i + 1}.</p>`, 400 + i * 30));
const replies = [post('121', theo, '<p><span class="h-card"><a href="https://example.social/@maya" class="u-url mention">@<span>maya</span></a></span> That cat looks very pleased.</p>', 30, {
  in_reply_to_id: '120', in_reply_to_account_id: '1', mentions: [{ id: '1', username: 'maya', acct: 'maya@example.social', url: 'https://example.social/@maya' }],
})];
const mine = post('90', me, '<p>Testing Voxodon.</p>', 500, { favourites_count: 1 });
const notifications = [
  { id: 'n3', type: 'mention', created_at: ago(5), account: theo, status: replies[0] },
  { id: 'n2', type: 'favourite', created_at: ago(20), account: maya, status: mine },
  { id: 'n1', type: 'follow', created_at: ago(90), account: lena },
];

const relationships = new Map();
const relationship = (id) => {
  if (!relationships.has(id)) relationships.set(id, { id, following: id === '1', followed_by: false, blocking: false, muting: false, requested: false });
  return relationships.get(id);
};

const log = [];
const codes = new Map();
let revoked = false;
const all = () => [...posts, ...replies, mine];

function page(list, query) {
  const max = query.get('max_id');
  const from = max ? list.findIndex((x) => x.id === max) + 1 : 0;
  return list.slice(from, from + Number(query.get('limit') || 20));
}

async function body(req) {
  let text = '';
  for await (const chunk of req) text += chunk;
  if ((req.headers['content-type'] || '').includes('json')) return JSON.parse(text || '{}');
  return Object.fromEntries(new URLSearchParams(text));
}

function api(req, url, data) {
  const path = url.pathname;
  const q = url.searchParams;
  const hidden = (s) => relationship(s.account.id).muting || relationship(s.account.id).blocking;
  let m;
  if (path === '/.well-known/oauth-authorization-server') return [200, { code_challenge_methods_supported: ['S256'] }];
  if (path === '/api/v1/apps') return [200, { client_id: 'test-client', client_secret: 'test-secret' }];
  if (path === '/oauth/token') {
    const made = codes.get(data.code);
    const ok = made && (!made.challenge || createHash('sha256').update(data.code_verifier || '').digest('base64url') === made.challenge);
    if (!ok) return [400, { error: 'invalid_grant' }];
    codes.delete(data.code);
    revoked = false;
    return [200, { access_token: 'test-token' }];
  }
  if (path === '/oauth/revoke') { revoked = true; return [200, {}]; }

  if (req.headers.authorization !== 'Bearer test-token' || revoked) return [401, { error: 'The access token is invalid' }];
  if (path === '/api/v1/accounts/verify_credentials') return [200, me];
  if (path.endsWith('/instance')) return [200, { configuration: { statuses: { max_characters: 500 } } }];
  if (path === '/api/v1/timelines/home') return [200, page(posts.filter((s) => !hidden(s)), q)];
  if (path.startsWith('/api/v1/timelines/tag/')) return [200, q.get('max_id') ? [] : posts.slice(0, 3)];
  if (path === '/api/v1/notifications') return [200, page(notifications, q)];
  if ((m = path.match(/^\/api\/v1\/statuses\/(\w+)\/context$/))) return [200, { ancestors: [], descendants: m[1] === '120' ? replies : [] }];
  if ((m = path.match(/^\/api\/v1\/statuses\/(\w+)\/(favourite|unfavourite|reblog|unreblog|bookmark|unbookmark)$/))) {
    const s = all().find((x) => x.id === m[1]);
    const flag = { favourite: 'favourited', reblog: 'reblogged', bookmark: 'bookmarked' }[m[2].replace(/^un/, '')];
    s[flag] = !m[2].startsWith('un');
    return [200, s];
  }
  if ((m = path.match(/^\/api\/v1\/statuses\/(\w+)$/))) {
    const s = all().find((x) => x.id === m[1]);
    return s ? [200, s] : [404, { error: 'Record not found' }];
  }
  if (path === '/api/v1/statuses' && req.method === 'POST') return [200, post('200', me, `<p>${data.status.replace(/</g, '&lt;')}</p>`, 0)];
  if (path === '/api/v1/accounts/relationships') return [200, [relationship(q.get('id[]'))]];
  if (path === '/api/v1/accounts/lookup') return [200, people.find((p) => p.acct === q.get('acct')) ?? maya];
  if ((m = path.match(/^\/api\/v1\/accounts\/(\w+)\/statuses$/))) return [200, q.get('max_id') ? [] : all().filter((s) => s.account.id === m[1]).slice(0, 5)];
  if ((m = path.match(/^\/api\/v1\/accounts\/(\w+)\/(follow|unfollow|mute|unmute|block|unblock)$/))) {
    const r = relationship(m[1]);
    const flag = { follow: 'following', mute: 'muting', block: 'blocking' }[m[2].replace(/^un/, '')];
    r[flag] = !m[2].startsWith('un');
    return [200, r];
  }
  if ((m = path.match(/^\/api\/v1\/accounts\/(\w+)$/))) return [200, people.find((p) => p.id === m[1]) ?? maya];
  if (path === '/api/v1/reports') return [200, { id: 'r1' }];
  if (path === '/api/v2/search') return [200, { accounts: [maya], hashtags: [{ name: 'GardenBench' }], statuses: [posts[0]] }];
  return [404, { error: 'Not found' }];
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const send = (status, type, content, headers = {}) => {
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...headers });
    res.end(content);
  };
  try {
    if (url.pathname === '/debug') return send(200, 'application/json', JSON.stringify({ log, revoked }, null, 1));
    if (url.pathname === '/oauth/authorize') {
      const code = `code-${Date.now()}`;
      codes.set(code, { challenge: url.searchParams.get('code_challenge') });
      log.push({ authorize: { scope: url.searchParams.get('scope'), pkce: url.searchParams.get('code_challenge_method') } });
      const back = new URL(url.searchParams.get('redirect_uri'));
      back.searchParams.set('code', code);
      back.searchParams.set('state', url.searchParams.get('state'));
      return send(200, TYPES['.html'], `<!doctype html><html lang="en"><title>Pretend server sign-in</title><h1>Pretend server</h1><p>No password needed.</p><p><a href="${back.href.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}">Allow Voxodon</a></p>`);
    }
    if (/^\/(api|oauth|\.well-known)\//.test(url.pathname)) {
      const data = req.method === 'POST' ? await body(req) : {};
      const [status, reply] = api(req, url, data);
      if (req.method === 'POST') {
        const safe = { ...data };
        for (const k of ['client_secret', 'token', 'code', 'code_verifier']) if (safe[k]) safe[k] = '(set)';
        log.push({ post: url.pathname, data: safe, key: req.headers['idempotency-key'] ? '(set)' : undefined, status });
      }
      return send(status, 'application/json', JSON.stringify(reply));
    }
    const path = normalize(url.pathname === '/' ? '/index.html' : url.pathname);
    if (path.includes('..') || path.includes('/.')) return send(404, 'text/plain', 'Not found');
    if (path === '/index.html') log.push({ page: path, sawCode: url.searchParams.has('code') });
    const content = await readFile(join(SITE, path));
    return send(200, TYPES[extname(path)] ?? 'application/octet-stream', content, { 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff' });
  } catch {
    return send(404, 'text/plain', 'Not found');
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Voxodon test server on http://127.0.0.1:${PORT}`));
