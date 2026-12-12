# AMO submission checklist

## Listing fields

| Field | Value |
|---|---|
| Name | Sidebar for Karakeep |
| Add-on URL slug | suggestion: `sidebar-for-karakeep` |
| Summary (max 250 chars) | from `amo/listing.<lang>.md` (en 190, zh-TW 76, zh-CN 77, ja 102) |
| Description | from `amo/listing.<lang>.md` (Description section) |
| Category (one) | **Bookmarks** (`bookmarks`) |
| License | MIT (choose the MIT License option; text in `LICENSE`) |
| Support site | https://github.com/eliaya/karakeep-sidebar-firefox/issues |
| Homepage | https://github.com/eliaya/karakeep-sidebar-firefox |
| Privacy policy | paste `amo/privacy-policy.md` (below the line) |
| Notes to Reviewer | paste `amo/reviewer-notes.md`, and type the test server and API key into this AMO field only (never into the repository) |
| Icon | `amo/icons/icon-64.png` (AMO asks for 32x32 and 64x64; 128x128 also provided) |
| Screenshots | `screenshots/amo-1-list-light.png` to `amo-5-list-dark.png`, 1280x800 (kept out of git; upload from the local working copy) |
| Platform | Firefox desktop only. Do not tick Firefox for Android (no sidebar there). |
| Source code | not needed: no build step, nothing minified |

Category source: the AMO categories API, https://addons.mozilla.org/api/v5/addons/categories/ (read 2026-12-07). For extensions it lists: Feeds, News & Blogging; Web Development; Download Management; Privacy & Security; Search Tools; Appearance; Bookmarks; Language Support; Photos, Music & Videos; Social & Communication; Alerts & Updates; Other; Tabs; Shopping; Games & Entertainment. "Bookmarks" fits best (browse, search and save bookmarks). "Search Tools" or "Tabs" would be a poor fit. Choose one only; AMO advises against a second category when one fits.

## Steps

Done:

* Manifest data collection declaration, PRIVACY.md, version 0.3.0, test and lint, listing texts in four languages, PNG icons, reviewer notes.
* End-to-end test against a local Karakeep 0.36.0 server (plain http). It found two bugs, both fixed with regression tests: the outbox did not flush when the server answered again, and the HTTP cache served a stale bookmark list.
* Five 1280x800 screenshots (see Screenshots above).
* 0.3.0 adds a Reload button and a delete button on List rows. Delete was tested against a throwaway Karakeep 0.36.0 server through the real API client and bookmark model: 204 deletes and prunes the cache, a second delete gets 404 and counts as deleted, the API key never reaches the logs. The button states were checked in headless Firefox with a test page.
* Package `dist/sidebar_for_karakeep-0.3.0.zip` (from `npm run -s build`). Tag v0.3.0 is pushed to GitHub and GitLab; the GitHub release is still v0.2.1 (unsigned).

Still open:

1. Manual checks in a real Firefox window: Ctrl/Cmd+D after clearing the built-in key in `about:keyboard`, the save notification, an https Karakeep server, the Reload and delete buttons in the real sidebar.
2. The owner prepares a test Karakeep server URL and API key for the reviewers. Enter them only in the "Notes to Reviewer" field on AMO, never in this repository; the placeholder in `amo/reviewer-notes.md` stays.
3. Sign in to the AMO Developer Hub with your Firefox account and accept the Developer Agreement.
4. Create the GitHub and GitLab releases v0.3.0 (needs the GitLab web UI or a token).
5. Submit, one of two ways:
   * Web: Developer Hub > Submit a New Add-on > "On this site" > upload `dist/sidebar_for_karakeep-0.3.0.zip` (from `npm run -s build`), then paste the listing fields above for each language (add en, zh-TW, zh-CN, ja as locales of the listing).
   * API: provide AMO API credentials (JWT issuer and secret) as environment variables, never in a file, and run `npx --yes web-ext@10.9.0 sign --channel=listed --source-dir . --api-key "$WEB_EXT_API_KEY" --api-secret "$WEB_EXT_API_SECRET"`. A first listed submission may also need `--amo-metadata <file.json>` with the listing fields; otherwise enter the listing text on the site.
6. After review: fix anything the reviewers raise. When approved, publish the same version as a Release on GitHub and GitLab, attaching the AMO-signed XPI.
