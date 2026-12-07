// Voxodon Web. Copyright (c) 2026 William D'angelo (Furball).
// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0. See LICENSE.md and NOTICE.

// Mastodon, spoken to directly from the browser. Nothing goes through anyone else's server.

/** Only the permissions Voxodon's features use. */
export const SCOPES = [
  'read:accounts', 'read:statuses', 'read:notifications', 'read:search', 'read:follows',
  'write:statuses', 'write:favourites', 'write:bookmarks', 'write:follows', 'write:mutes', 'write:blocks', 'write:reports',
].join(' ');

const CLIENT_NAME = 'Voxodon Web';
const PENDING = 'voxodon.signingIn';
const SESSION = 'voxodon.session';

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.status = status;
  }
}

/** True when this page itself is a local test copy, the only time plain http is allowed. */
const isLocal = (host) => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);

/** "mas.to", "@me@mas.to" or a profile address all mean the server "mas.to". */
export function normalizeServer(input) {
  let s = String(input).trim().toLowerCase().replace(/^https?:\/\//, '');
  if (!s.includes('/') && s.includes('@')) s = s.slice(s.lastIndexOf('@') + 1);
  s = s.split('/')[0];
  if (!s || /[\s?#@\\]/.test(s)) return null;
  try { s = new URL(`https://${s}`).host; } catch { return null; }
  if (isLocal(s)) return isLocal(location.host) ? s : null;
  return s.includes('.') ? s : null;
}

const base = (host) => `${isLocal(host) ? 'http' : 'https'}://${host}`;

async function request(host, method, path, { token, query, form, json, headers = {} } = {}) {
  const url = new URL(path, base(host));
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null) url.searchParams.append(k, v);
  const init = { method, headers: { ...headers }, credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(30000) };
  if (token) init.headers.Authorization = `Bearer ${token}`;
  if (form) init.body = new URLSearchParams(form);
  if (json) { init.body = JSON.stringify(json); init.headers['Content-Type'] = 'application/json'; }

  let response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new ApiError(`I couldn't reach ${host}. Check the address and your connection.`);
  }
  let body = null;
  try { body = await response.json(); } catch { /* an empty or non-JSON reply */ }
  if (!response.ok) {
    if (response.status === 429) throw new ApiError('Your server asks us to slow down. Try again in a few minutes.', 429);
    if (response.status === 401) throw new ApiError('Your server no longer accepts this sign-in. Please sign in again.', 401);
    const said = typeof body?.error === 'string' ? body.error.slice(0, 200) : `error ${response.status}`;
    throw new ApiError(`Your server said: ${said}.`, response.status);
  }
  if (body === null) throw new ApiError(`${host} didn't answer like a Mastodon server.`, response.status);
  return body;
}

const id = (value) => encodeURIComponent(value);

/** The signed-in connection: everything Voxodon asks of the server. */
export class Client {
  constructor(session) {
    this.session = session;
    this.host = session.host;
  }

  call(method, path, options = {}) {
    return request(this.host, method, path, { ...options, token: this.session.token });
  }

  me() { return this.call('GET', '/api/v1/accounts/verify_credentials'); }

  async instance() {
    try { return await this.call('GET', '/api/v2/instance'); } catch { return this.call('GET', '/api/v1/instance'); }
  }

  home(maxID) { return this.call('GET', '/api/v1/timelines/home', { query: { limit: 20, max_id: maxID } }); }
  tag(name, maxID) { return this.call('GET', `/api/v1/timelines/tag/${id(name)}`, { query: { limit: 20, max_id: maxID } }); }
  notifications(maxID) { return this.call('GET', '/api/v1/notifications', { query: { limit: 30, max_id: maxID } }); }
  status(statusID) { return this.call('GET', `/api/v1/statuses/${id(statusID)}`); }
  context(statusID) { return this.call('GET', `/api/v1/statuses/${id(statusID)}/context`); }
  account(accountID) { return this.call('GET', `/api/v1/accounts/${id(accountID)}`); }
  lookup(acct) { return this.call('GET', '/api/v1/accounts/lookup', { query: { acct } }); }
  accountStatuses(accountID, maxID) {
    return this.call('GET', `/api/v1/accounts/${id(accountID)}/statuses`, { query: { limit: 20, exclude_replies: true, max_id: maxID } });
  }

  async relationship(accountID) {
    const list = await this.call('GET', '/api/v1/accounts/relationships', { query: { 'id[]': accountID } });
    return list[0] ?? null;
  }

  search(q) { return this.call('GET', '/api/v2/search', { query: { q, resolve: true, limit: 10 } }); }

  /** action: favourite, unfavourite, reblog, unreblog, bookmark, unbookmark */
  change(statusID, action) { return this.call('POST', `/api/v1/statuses/${id(statusID)}/${action}`); }

  /** action: follow, unfollow, mute, unmute, block, unblock */
  relate(accountID, action) { return this.call('POST', `/api/v1/accounts/${id(accountID)}/${action}`); }

  report({ accountID, statusID, category, comment, forward }) {
    return this.call('POST', '/api/v1/reports', {
      json: { account_id: accountID, category, comment, forward, ...(statusID ? { status_ids: [statusID] } : {}) },
    });
  }

  post({ text, visibility, inReplyTo }, idempotencyKey) {
    return this.call('POST', '/api/v1/statuses', {
      json: { status: text, visibility, ...(inReplyTo ? { in_reply_to_id: inReplyTo } : {}) },
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }
}

// ---- Signing in ------------------------------------------------------------

const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

/** Where the server sends you back: this page, without any ?code or #screen. */
export const redirectURI = () => location.origin + location.pathname.replace(/index\.html$/, '');

// sw.js keeps the sign-in code from reaching the web host. The only script address allowed is it.
let helper = null;

export function startHelper() {
  if (!navigator.serviceWorker) return Promise.resolve();
  helper ??= (async () => {
    const policy = globalThis.trustedTypes?.createPolicy('voxodon-worker', { createScriptURL: () => './sw.js' });
    await navigator.serviceWorker.register(policy ? policy.createScriptURL('') : './sw.js');
    await navigator.serviceWorker.ready;
  })().catch(() => {}); // some private windows refuse; signing in still works
  return helper;
}

async function supportsPKCE(host) {
  try {
    const meta = await request(host, 'GET', '/.well-known/oauth-authorization-server');
    return meta.code_challenge_methods_supported?.includes('S256') === true;
  } catch { return false; } // servers older than Mastodon 4.3
}

/** Registers with the server and sends the browser to its sign-in page. */
export async function beginSignIn(host, stay) {
  const redirect = redirectURI();
  const app = await request(host, 'POST', '/api/v1/apps', { form: { client_name: CLIENT_NAME, redirect_uris: redirect, scopes: SCOPES } });
  if (!app.client_id || !app.client_secret) throw new ApiError(`${host} didn't answer like a Mastodon server.`);

  const pending = { host, stay, redirect, clientId: app.client_id, clientSecret: app.client_secret, state: random() };
  const authorize = new URL('/oauth/authorize', base(host));
  authorize.searchParams.set('client_id', app.client_id);
  authorize.searchParams.set('scope', SCOPES);
  authorize.searchParams.set('redirect_uri', redirect);
  authorize.searchParams.set('response_type', 'code');
  authorize.searchParams.set('state', pending.state);
  if (await supportsPKCE(host)) {
    pending.verifier = random();
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pending.verifier));
    authorize.searchParams.set('code_challenge', base64url(new Uint8Array(hash)));
    authorize.searchParams.set('code_challenge_method', 'S256');
  }
  sessionStorage.setItem(PENDING, JSON.stringify(pending));
  // Make sure the helper is ready for the way back, without holding anyone up for long.
  await Promise.race([startHelper(), new Promise((done) => setTimeout(done, 3000))]);
  location.assign(authorize);
}

/** After the server sends you back: returns the new session, or null if this isn't a return. */
export async function finishSignIn() {
  const params = new URLSearchParams(location.search);
  const code = params.get('code');
  const refused = params.get('error');
  if (!code && !refused) return null;
  const pending = readJSON(sessionStorage, PENDING);
  sessionStorage.removeItem(PENDING);
  // Take the one-time code out of the address bar and history straight away.
  history.replaceState(null, '', location.pathname);
  if (refused) throw new ApiError("You didn't allow Voxodon, so you're not signed in.");
  if (!pending || params.get('state') !== pending.state) throw new ApiError("That sign-in didn't match the one started here. Please try again.");

  const token = await request(pending.host, 'POST', '/oauth/token', {
    form: {
      grant_type: 'authorization_code', code, client_id: pending.clientId, client_secret: pending.clientSecret,
      redirect_uri: pending.redirect, ...(pending.verifier ? { code_verifier: pending.verifier } : {}),
    },
  });
  if (!token.access_token) throw new ApiError("Your server didn't finish the sign-in.");
  const session = { host: pending.host, token: token.access_token, clientId: pending.clientId, clientSecret: pending.clientSecret };
  (pending.stay ? localStorage : sessionStorage).setItem(SESSION, JSON.stringify(session));
  return session;
}

function readJSON(store, key) {
  try { return JSON.parse(store.getItem(key)); } catch { return null; }
}

export function savedSession() {
  const s = readJSON(sessionStorage, SESSION) ?? readJSON(localStorage, SESSION);
  return s?.host && s?.token ? s : null;
}

export function forgetSession() {
  sessionStorage.removeItem(SESSION);
  localStorage.removeItem(SESSION);
}

/** Tells the server to cancel the token, then forgets it here. True when the server confirmed. */
export async function signOut(session) {
  let revoked = false;
  try {
    await request(session.host, 'POST', '/oauth/revoke', {
      form: { client_id: session.clientId, client_secret: session.clientSecret, token: session.token },
    });
    revoked = true;
  } catch { /* offline, or already revoked */ }
  forgetSession();
  return revoked;
}
