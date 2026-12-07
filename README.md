# Voxodon Web

**Mastodon, read to you like a friend would.** The web version of
[Voxodon](https://github.com/willdangelo53-a11y/voxodon), for blind and low-vision people.

Created by **William D'angelo (Furball)**. Free to use, change and share for any
**noncommercial** purpose; see [License](#license).

> Early version. It has been tested by keyboard in a browser, but **not yet with screen reader
> users**. See [Still to test](#still-to-test).

## What it does

- Sign in to any Mastodon server, on its own sign-in page
- Home, notifications, conversations, profiles, search and hashtags
- Each post narrated as in the iPhone app, in a simple or detailed style
- Photos are described only with their poster's words; undescribed ones stay reachable so your
  screen reader's own image recognition can try them
- Like, boost, bookmark, reply, write, follow; mute, block and report, each confirmed first
- Speaks from the start, naming buttons and fields as you Tab to them, with sounds too; screen reader users press M to turn the
  voice off
- A short spoken practice with pretend posts the first time, repeatable from Settings
- On a phone or tablet, swipe reading with the iPhone app's gestures
- Works by keyboard and screen reader
- Dark and light, text up to double size, Atkinson Hyperlegible, no moving parts

Not yet: photo attachments, editing or deleting posts, voting in polls, generated photo
descriptions, translation and voice reply.

## Using it

Each post is a section headed by who it's from, so screen reader users can move by heading, and
every post has its own buttons. Single-key shortcuts (which can be turned off in Settings):

| Key | Does |
| --- | --- |
| J / K | Next / previous post |
| Enter | Open the conversation |
| F, B, D | Like, boost, bookmark |
| R, N | Reply, write a post |
| X, P, O | Show behind a warning, author's profile, open the link |
| V, A | Read this post aloud, auto reading |
| M | Voxodon's voice on or off |
| G then H or N | Home, notifications |
| / | Search |
| Escape | Stop speaking, or go back |
| ? | List of shortcuts |

## On a phone or tablet

While Voxodon's voice is on, one post fills the screen. After the page loads, the screen is first
one big **Tap here to start** button, because a phone stays silent until a button is pressed.


| Gesture | Does |
| --- | --- |
| Swipe up / down | Next / previous post, action or menu item |
| Swipe right / left | Post, actions, menu, and back |
| Double tap, or the button at the bottom | Like, or do what's chosen |
| Touch and hold | Reply |
| Tap | Say it again |
| Two-finger double tap | Auto reading on or off (also in the menu) |
| Two-finger swipe right | Back |

A screen reader keeps swipes for itself, so **Use the normal page** is the first thing on the
screen, and turning Voxodon's voice off leaves swipe reading too. It can also be turned off in
Settings. Pinch zoom doesn't work on the swipe screen; text size in Settings does.

## Private by design

There is no Voxodon server. The page is a handful of static files; your browser talks to your own
Mastodon server (and loads photos from where that server keeps them). No analytics, no outside
scripts, fonts or widgets.

- Post HTML is read as text and never inserted into the page.
- A content security policy allows only Voxodon's own scripts. It has to allow connections to any
  HTTPS server, because people choose their own.
- Only the permissions the features use are asked for, with PKCE where the server supports it.
- Signing out revokes the token.
- A tiny service worker (`site/sw.js`) answers the return from sign-in inside the browser, so the
  one-time code is not sent to the web host. Upload it with the other files.
- The built-in voice uses only voices the browser reports as on-device.

The sign-in token is kept in the browser's storage, which is only as safe as that browser, its
extensions and the computer. On a shared computer, uncheck "Stay signed in".

## Hosting your own copy

Upload the **contents** of `site/` to the root of a website with HTTPS. There is nothing to build.

- **Give it its own origin**, such as a subdomain used for nothing else. Pages that share an
  origin share browser storage, including the sign-in.
- **Security headers:** on Apache hosting, include `.htaccess` (a hidden file). Cloudflare Pages
  reads `_headers` instead (upload `site/` as it is). On other hosts, set the same headers there.
- The host will see visitors' IP addresses; `privacy.html` says so.
- Moving to a new address later signs everyone out.

The support link points to the creator's Ko-fi page (`KOFI` in `site/js/app.js`).

## Working on it

No dependencies. With Node 20 or later:

```bash
npm test
```

```bash
npm run dev
```

The second serves the app with a pretend Mastodon server and made-up people: open
http://127.0.0.1:8098 and sign in to the server `127.0.0.1:8098`.

The narration in `site/js/narrator.js` is a port of the iPhone app's, and `test/` carries its
checks over. The one difference: a post's language comes only from Mastodon's language tag.

The icons are drawn by `python3 tools/make-icons.py` (needs Pillow), from the same shapes as the
iPhone app's icon.

## Still to test

With people who use them every day:

- NVDA and JAWS on Windows (Chrome, Edge, Firefox): heading navigation, announcements after
  actions, dialogs, and how shortcuts behave in browse and focus modes
- VoiceOver on Mac (Safari) and on iPhone: the headings rotor, announcements, dialogs
- Whether each screen reader's image recognition can reach and describe an undescribed photo
- Voice Control, Windows high contrast, and screen magnifiers
- Sign-in pages of several servers, including two-factor codes
- The built-in voice and sounds on Windows, Android and iPhone
- Tabbing with the built-in voice in Safari (which may need Option+Tab) and Firefox
- Adding it to an iPhone Home Screen or installing it, then signing in from there
- Swipe reading on real iPhones, iPads and Android phones: two-finger gestures, swipes near the
  screen edge, and long posts at large text sizes

## License

[PolyForm Noncommercial License 1.0.0](LICENSE.md). You may use, study, change and share Voxodon
for noncommercial purposes, keeping the copyright notice and license with every copy. Selling it,
or using it in something people pay for, needs written permission from William D'angelo (Furball).
This is "source-available" rather than OSI "open source".

Atkinson Hyperlegible Next is by the Braille Institute, under the SIL Open Font License
(`site/fonts/OFL.txt`). See [NOTICE](NOTICE).
