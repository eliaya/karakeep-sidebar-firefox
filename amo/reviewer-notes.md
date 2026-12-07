# Notes for Reviewers (paste into the AMO "Notes to Reviewer" field)

## Source and build

There is no build step, no minification, no bundling and no transpilation. The submitted package is the repository as it is (native ES modules, plain HTML and CSS). No source-code upload is needed. Tests run with `node --test` and have no dependencies.

## How to test

The extension needs a Karakeep server and an API key.

* Test server and API key for review: `<TEST SERVER URL / API KEY — provided at submission time>`
* Or self-host Karakeep with the official Docker image (see the Karakeep documentation), create a user, and create an API key in the web UI under Settings > API Keys.

Steps:

1. Install the extension and open its settings page (about:addons > the extension > Preferences, or the sidebar's "More" menu > "Open settings").
2. Enter the server root address (for example `https://karakeep.example.com`, without `/api/v1`) and paste the API key into the API key field. Press "Test connection", then "Save".
3. Open the sidebar (Alt+Shift+K, or View > Sidebar). Browse All, Favorites, Archived, Lists and Tags, search, and switch between list and grid views.
4. Save a page: use the "Add bookmark" button in the sidebar, or press Ctrl+D (Cmd+D on macOS). The result appears as a notification.
5. Offline behaviour: disconnect the network, save a page (it is marked "Waiting to sync"), reconnect, and it is sent automatically.

## Permissions

* `storage`: settings, bookmark cache, offline queue and local log (`storage.local`).
* `alarms`: flushes the offline queue every 5 minutes.
* `tabs`: reads the URL and title of the current tab when the user saves it, and opens bookmarks in tabs.
* `notifications`: shows the result of a save made with the keyboard shortcut.

The extension requests no host permissions. Requests to the Karakeep server succeed through the server's CORS settings. The custom extension-page CSP (`script-src 'self'; object-src 'self'`) omits Firefox's default `upgrade-insecure-requests` on purpose: it would turn http requests into https and break plain-http servers on a local network.

## Data collection declaration

`data_collection_permissions.required` lists `browsingActivity` and `authenticationInfo`.

* `browsingActivity`: when the user saves a page, its URL and title are sent to the Karakeep server the user configured.
* `authenticationInfo`: the user's API key is sent in the Authorization header of every request to that server.

Per Mozilla's policy, data that leaves the browser counts as transmitted even when the destination is the user's own server, so it is declared. The data goes only to the server address the user enters. There is no developer server, no analytics and no third party. Nothing is sent to the developer. The privacy policy (PRIVACY.md, also in the listing) describes this in full. Sidebar search text goes only to the same server and is not declared as `searchTerms`, because it is typed in the extension's own search box and not in a search engine or the browser's search field.

## Keyboard shortcut (Ctrl/Cmd+D)

The `save-current-tab` command has the default `Ctrl+D`, but Firefox's built-in "Bookmark Current Tab" shortcut takes priority. When testing, open about:keyboard, find "Bookmark Current Tab…" in the Bookmarks group and clear its key (or reassign the extension shortcut under about:addons > Manage Extension Shortcuts). Alt+Shift+K opens the sidebar.

## Other

* Unofficial: not affiliated with the Karakeep project. The extension does not use Karakeep's logo.
* Firefox for Android is not supported (no sidebar); the listing is for desktop Firefox only.
* Interface language follows Firefox (en, zh_TW, zh_CN, ja).
