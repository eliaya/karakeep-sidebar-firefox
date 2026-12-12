# Sidebar for Karakeep

English | [繁體中文](README.zh-TW.md) | [日本語](README.ja.md)

## Introduction

Sidebar for Karakeep is a Firefox sidebar extension (Manifest V3). It uses the REST API to browse, search, add and delete bookmarks on your self-hosted Karakeep server from the sidebar.

- This is an unofficial project, not affiliated with or endorsed by the Karakeep project. It can be used alongside the official extension: the official extension saves web pages, this one browses them.
- Requires Firefox 140 or later and a reachable Karakeep server.
- No framework and no build step: it runs as native ES modules.
- Status: 0.3.0. Tested end to end against Karakeep 0.36.0; for the 0.3.0 delete button, the API calls and the cache were tested against the server, the button itself in a test page. Not yet listed on AMO.

## Features

- Scopes: All, Favorites, Archived, Lists, Tags.
- Search: server-side search while online; offline, it matches titles, URLs and tags in the local cache.
- Display: List and Grid views. Your choice is remembered in the settings.
- Opening bookmarks: a click opens the bookmark in the current tab; middle-click or Ctrl+click (Cmd+click on macOS) opens it in a new tab. Text and file bookmarks open Karakeep's preview page.
- Adding bookmarks: add the current tab, or type a URL by hand.
- Reload: the button to the right of the search box reloads the current view.
- Deleting bookmarks: in List view, click the "x" on a row, then click "Delete?" within 4 seconds. Karakeep deletes the bookmark permanently. Deleting needs the server; it is not queued offline.
- Shortcuts: Alt+Shift+K opens the sidebar. You can change it under "Manage Extension Shortcuts" in `about:addons`.
- Works offline: cache, pending queue and automatic resend. See "Offline behavior".

## Interface language

The interface follows Firefox's interface language; the extension has no language option. It currently ships English (`en`, the default), Traditional Chinese (`zh_TW`), Simplified Chinese (`zh_CN`) and Japanese (`ja`). Firefox in any other language shows English. Dates and times are also formatted according to Firefox's interface language.

To add a language:

1. Copy `_locales/en` to `_locales/<language code>` (use an underscore in the folder name, for example `ko` or `pt_BR`) and translate the `message` of every entry in `messages.json`.
2. Keep placeholders such as `$1` and `$2`, identical to the English version. Do not use any other `$` in a message.
3. Run `node --test`. The tests check that every locale has the same keys and the same placeholders, and that every key used by the code and the pages exists.

All interface text lives in `_locales/`. `src/` and `pages/` contain only keys; text is looked up through `t()` in `src/core/i18n.js` and the `data-i18n` attribute in the pages.

## Development install

1. Open `about:debugging` in Firefox.
2. Select "This Firefox", click "Load Temporary Add-on…", and choose `manifest.json` in the project root.

A temporary add-on is removed when Firefox restarts, so you have to load it again. You can also use web-ext to start a Firefox with this extension loaded:

```sh
npx --yes web-ext@10.9.0 run
```

## Setup

1. Open the settings page: find the extension in `about:addons` and open its settings, or choose "Open settings" from the sidebar's More menu.
2. Enter the server address. It must start with `http://` or `https://` and be the server's root URL (for example `https://karakeep.example.com`). Do not add `/api/v1`.
3. Create an API key in Karakeep: sign in to the Karakeep web app, go to "Settings > API Keys", create one and copy the key. The exact names may differ between versions.
4. Paste the key into the settings page, click "Test connection" to confirm it works, then click "Save".

The extension does not guess the protocol for an address. Guessing `http` would send the API key in plain text; guessing `https` would break plain-http servers on a local network. So please state it yourself.

## Saving the current page with Ctrl/Cmd+D

1. The default shortcut is Ctrl+D (Cmd+D on macOS), but Firefox's built-in "Bookmark Current Tab…" shortcut takes priority. You have to clear it before the extension's shortcut works.
2. Open `about:keyboard`, find "Bookmark Current Tab…" in the Bookmarks group, and clear its key.
3. If it still does not work, go to `about:addons`, click the gear and choose "Manage Extension Shortcuts", then set "Save the current page to Karakeep" to Ctrl/Cmd+D.
4. If you would rather not touch the built-in shortcut, skip step 2 and give the extension's shortcut a different combination.
5. The result is shown as a system notification (saved, already bookmarked, a configuration problem, or a failure). When offline, the page goes into the pending queue and is sent automatically when the connection returns.

## Offline behavior

- Every successful load of bookmarks is written to the local cache.
- "Sync all for offline use" downloads all bookmarks, 100 at a time.
- While offline, the sidebar shows the cached content and search runs locally.
- Bookmarks added while offline go into the pending queue and are marked "Waiting to sync". The background page resends them automatically when the connection returns, when the sidebar opens, and every 5 minutes.
- Sending the same bookmark twice is safe: if the URL already exists, the server returns the existing bookmark and creates no duplicate.
- When a resend fails:
  - 400: marked "Sync failed" and kept, so you can retry or delete it.
  - 401: resending is paused until the API key is replaced.
  - 429 or 5xx: retried later, with increasing intervals.

## Logs and privacy

- Debug log: for each API call, the request ID, method, path and query parameters, status code, duration, response size and error category.
- Audit log: settings changes, opening and adding bookmarks, syncs, and clearing and exporting the log.
- Logs are kept only in the local `storage.local`, up to 2,000 entries; the oldest are dropped when the limit is exceeded.
- The API key and the `Authorization` header are never logged; the logger masks them in one place.
- The "Logs" section of the settings page lets you filter by level and category, export JSON, or clear the log.
- The exported JSON contains the URLs you opened or added and your search terms. Check it before sharing.
- The API key is stored in plain text in `storage.local`, the same as the official extension. Anyone who can read your Firefox profile can read the key.
- The extension talks only to your own Karakeep server. To show thumbnails, the browser also fetches images and favicons from the hosts the bookmarks point to.
- For the full description of what is sent and stored, see [PRIVACY.md](PRIVACY.md).

## Permissions

- `storage`: stores the settings, cache, pending queue and logs.
- `alarms`: resends the pending queue every 5 minutes.
- `tabs`: reads the URL and title of the current tab (for "Add current tab") and opens bookmarks in tabs.
- `notifications`: shows the result as a system notification after saving a page with the shortcut.

No host permissions are requested. Requests succeed because the Karakeep server's CORS allows them.

Extension pages use a custom CSP: `script-src 'self'; object-src 'self'`. Firefox MV3's default CSP contains `upgrade-insecure-requests`, which upgrades http requests to https and would make plain-http servers on a local network unreachable, so that directive is left out here.

## Permanent install (signing)

Regular Firefox can install only signed XPIs. For personal use, sign with the "unlisted" channel:

1. On addons.mozilla.org, open the Developer Hub "API keys" page and get a JWT issuer and a JWT secret.
2. Run this in the project root:

```sh
npx --yes web-ext@10.9.0 sign --channel unlisted \
  --api-key "$WEB_EXT_API_KEY" --api-secret "$WEB_EXT_API_SECRET"
```

The signed XPI is written to `web-ext-artifacts/`; install it with Firefox's "Install Add-on From File".

`data_collection_permissions` in `manifest.json` is declared as `browsingActivity` and `authenticationInfo`: when you save a page, its URL and title, and the API key with every request, are sent to the Karakeep server you configured.

## Development

```sh
node --test
npx --yes web-ext@10.9.0 lint --source-dir .
```

The tests use only Node's built-in `node:test`, with no dependencies.

Directory layers:

- `src/core/`: logging, the `storage.local` wrapper, message types and URL checks. Independent of the DOM.
- `src/models/`: data and business rules (API client, settings, bookmarks, lists and tags, offline queue).
- `src/views/`: DOM only; user actions are reported through events.
- `src/controllers/`: receive view events, call models, update views.
- `src/background/`: alarm resend, resend on reconnect, message handling.
- `pages/`: the HTML of the sidebar and settings pages, and the entry scripts that only wire up the model, view and controller.

Dependency rules: a view does not import a model; a model does not import a view or a controller, and model changes are announced to controllers through `EventTarget`.

## License

MIT; see `LICENSE`.

The name Karakeep belongs to its project. This project does not use Karakeep's logo.
