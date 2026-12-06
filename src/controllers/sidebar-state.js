// Sidebar navigation as plain data, so it can be tested without a DOM.
// picking: the lists/tags picker is open; crumb: the name of the list or tag being browsed.

export const initialNav = Object.freeze({ scope: { kind: 'all' }, picking: null, crumb: null, query: '' });

export function navigate(nav, action) {
  switch (action.type) {
    case 'scope':
      return action.kind === 'lists' || action.kind === 'tags'
        ? { ...nav, picking: action.kind, crumb: null, query: '' }
        : { scope: { kind: action.kind }, picking: null, crumb: null, query: '' };
    case 'pick':
      return { ...nav, scope: { kind: action.kind, id: action.id }, crumb: action.name };
    case 'back':
      return { ...nav, crumb: null };
    case 'search':
      return { ...nav, query: action.query.trim() };
    default:
      throw new TypeError(`Unknown navigation: ${action.type}`);
  }
}

/** What the main area shows: 'search', 'picker' (list tree or tags) or 'bookmarks'. */
export const screenOf = (nav) => (nav.query ? 'search' : nav.picking && !nav.crumb ? 'picker' : 'bookmarks');

/** Which scope button is highlighted; none while searching. */
export const currentTab = (nav) => (nav.query ? null : nav.picking ?? nav.scope.kind);
