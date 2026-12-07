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
| Notes to Reviewer | paste `amo/reviewer-notes.md`, and fill in the test server and API key placeholder |
| Icon | `amo/icons/icon-64.png` (AMO asks for 32x32 and 64x64; 128x128 also provided) |
| Screenshots | still to do: 1280x800 (or 1.6:1), browser window with the sidebar open |
| Platform | Firefox desktop only. Do not tick Firefox for Android (no sidebar there). |
| Source code | not needed: no build step, nothing minified |

Category source: the AMO categories API, https://addons.mozilla.org/api/v5/addons/categories/ (read 2026-12-07). For extensions it lists: Feeds, News & Blogging; Web Development; Download Management; Privacy & Security; Search Tools; Appearance; Bookmarks; Language Support; Photos, Music & Videos; Social & Communication; Alerts & Updates; Other; Tabs; Shopping; Games & Entertainment. "Bookmarks" fits best (browse, search and save bookmarks). "Search Tools" or "Tabs" would be a poor fit. Choose one only, as PLAN.md section 10.2 advises.

## Steps (from PLAN.md section 10.3)

Already done by development: manifest data collection declaration, PRIVACY.md, version 0.2.1, test and lint, listing texts in four languages, PNG icons, reviewer notes.

Still open:

1. End-to-end test against a real Karakeep server (PLAN section 8, step 5), and fix what it finds.
2. Take 1280x800 screenshots (browser window plus sidebar) and add them to the listing.
3. Prepare a test Karakeep server URL and API key for the reviewers (or leave the self-host instructions only) and replace the placeholder in the reviewer notes.
4. Sign in to the AMO Developer Hub with your Firefox account and accept the Developer Agreement.
5. Submit, one of two ways:
   * Web: Developer Hub > Submit a New Add-on > "On this site" > upload `dist/sidebar_for_karakeep-0.2.1.zip` (from `npm run -s build`), then paste the listing fields above for each language (add en, zh-TW, zh-CN, ja as locales of the listing).
   * API: provide AMO API credentials (JWT issuer and secret) as environment variables, never in a file, and run `npx --yes web-ext@10.9.0 sign --channel=listed --source-dir . --api-key "$WEB_EXT_API_KEY" --api-secret "$WEB_EXT_API_SECRET"`. The listing text must then still be entered on the site.
6. After review: fix anything the reviewers raise. When approved, publish the same version as a Release on GitHub and GitLab, attaching the AMO-signed XPI.
