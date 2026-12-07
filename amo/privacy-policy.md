# Privacy policy (paste into the AMO privacy policy field)

Paste everything below the line. It mirrors PRIVACY.md in the repository root; keep the two in sync.

---

Sidebar for Karakeep is an unofficial Firefox extension for browsing and saving bookmarks on your own self-hosted Karakeep server.

## Where your data goes

The extension talks only to the Karakeep server address you enter in its settings. It has no developer server, no analytics and no third-party services. Nothing is sent to the developer.

## What is sent to your Karakeep server

- Your API key, in the `Authorization` header of every request.
- The URL and title of a page when you save it (the add button, or the Ctrl/Cmd+D shortcut).
- The text you type in the sidebar search box.
- Requests for your bookmarks, lists and tags.

If you are offline, saves wait in a local queue and are sent when the connection returns.

## What is stored on your computer

Everything below stays in `browser.storage.local` in your Firefox profile:

- Your settings, including the server address and the API key. The API key is stored in plain text. Anyone who can read your Firefox profile can read it.
- A cache of your bookmarks, used for offline browsing and search.
- The offline queue of pages waiting to be saved.
- Up to 2,000 log entries of API calls and your actions in the extension. The API key is never written to the log.

## Thumbnails and favicons

Thumbnails and favicons are loaded from the image addresses stored in Karakeep. Firefox may therefore contact the websites that host them.

## Removing your data

Uninstall the extension, which removes its local data. To clear only the logs, use "Clear logs" in the extension's settings page.

## Contact

Questions or issues: https://github.com/eliaya/karakeep-sidebar-firefox/issues
