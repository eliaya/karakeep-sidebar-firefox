# Sidebar for Karakeep (English)

## Name

Sidebar for Karakeep

## Summary

Unofficial. Browse, search and save bookmarks from your self-hosted Karakeep server in the Firefox sidebar, with list and grid views, lists, tags and an offline cache that queues your saves.

## Description

**Unofficial, not affiliated with Karakeep.** Sidebar for Karakeep is an independent Firefox extension. It can be used alongside the official Karakeep extension.

Keep your Karakeep bookmarks one click away in the Firefox sidebar.

**Features**

* Browse your bookmarks by scope: All, Favorites, Archived, Lists and Tags.
* Search from the sidebar. While online, the search runs on your Karakeep server. While offline, it searches the local cache by title, address and tag.
* Open bookmarks with a click. Middle-click, Ctrl+click (Cmd+click on macOS) opens a new tab.
* List and grid views. Your choice is remembered.
* Lists (including smart lists) and tags, as in Karakeep.
* Add the current tab, or type an address by hand.
* Offline cache and queued saves: bookmarks you have loaded are cached locally. A save made while offline waits in a queue marked "Waiting to sync" and is sent automatically when the connection returns. Sending twice is safe, because Karakeep returns the existing bookmark.
* Save the current page with Ctrl+D (Cmd+D on macOS). Firefox's own "Bookmark Current Tab" shortcut takes priority, so to use it open about:keyboard, find "Bookmark Current Tab…" in the Bookmarks group and clear its key. The result is shown as a notification.
* Open the sidebar with Alt+Shift+K. Both shortcuts can be changed in about:addons under "Manage Extension Shortcuts".
* Debug and audit log, kept locally: API calls (method, path, status, time, never the API key) and your actions, filterable, exportable as JSON and clearable in the settings page.
* Follows the Firefox interface language: English, Traditional Chinese, Simplified Chinese and Japanese.

**Requirements**

* A self-hosted Karakeep server that you can reach, and an API key created in Karakeep (Settings > API Keys).
* Firefox 140 or later on desktop. Firefox for Android has no sidebar, so it is not supported.

**Setup**

1. Open the extension's settings page.
2. Enter your server address, for example https://karakeep.example.com (no /api/v1).
3. Paste your API key, press "Test connection", then "Save".

**Data sent**

The extension talks only to the Karakeep server address you set. There is no developer server, no analytics and no third-party service. Sent to your server: your API key (in the Authorization header of every request); the URL and title of a page when you save it; the text you type in the sidebar search box; and requests for your bookmarks, lists and tags. Stored locally in your browser: your settings (the API key is kept in plain text), a bookmark cache, the offline queue and up to 2,000 log entries (the API key is never logged). Thumbnails and favicons are loaded from the addresses stored in Karakeep, so Firefox may contact those sites. See the privacy policy for details.

Karakeep is a trademark of its own project. This extension does not use its logo.
