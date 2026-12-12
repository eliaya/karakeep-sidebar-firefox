// Message types between pages and the background page. The background owns all
// outbox writes, so pages ask it to add, flush, retry or remove; deleting a bookmark goes there too.

export const MSG = Object.freeze({
  ADD_BOOKMARK: 'bookmark/add', // { url, title } -> { state: 'sent' | 'queued', ... }
  DELETE_BOOKMARK: 'bookmark/delete', // { id }
  FLUSH_OUTBOX: 'outbox/flush',
  OUTBOX_RETRY: 'outbox/retry', // { clientId }
  OUTBOX_REMOVE: 'outbox/remove', // { clientId }
  SYNC_ALL: 'bookmarks/sync-all',
});
