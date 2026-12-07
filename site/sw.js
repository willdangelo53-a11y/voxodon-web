// Voxodon Web. Copyright (c) 2026 William D'angelo (Furball).
// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0. See LICENSE.md and NOTICE.
//
// One job: keep the one-time sign-in code away from the web host. After you sign in, your server
// sends you back here with the code in the address. This answers that visit inside your browser,
// asking the host only for the plain page. It stores nothing and touches no other request.

const home = new URL('./', self.location);

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.mode !== 'navigate' || url.origin !== home.origin) return;
  if (!url.searchParams.has('code') && !url.searchParams.has('error')) return;
  event.respondWith(plainPage(url.pathname));
});

async function plainPage(path) {
  const page = await fetch(path, { cache: 'no-cache', referrerPolicy: 'no-referrer' });
  // A fresh response, so the browser keeps the address it was going to (the app reads the code there).
  return new Response(page.body, { status: page.status, headers: page.headers });
}
