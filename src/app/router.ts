import { useSyncExternalStore } from 'react';

/**
 * Tiny hash router: a handful of top-level screens do not justify a router dependency.
 * Hash URLs also work with GitHub Pages and the service worker fallback.
 */
export const ROUTES = ['library', 'bookmarks', 'storage', 'settings'] as const;
export type Route = (typeof ROUTES)[number];

/** Current screen; `read` carries the work being read (#/read/<workId>). */
export type Location = { route: Route } | { route: 'read'; workId: string };

function parse(): Location {
  const name = window.location.hash.replace(/^#\/?/, '');
  const read = /^read\/([\w-]+)$/.exec(name);
  if (read?.[1]) return { route: 'read', workId: read[1] };
  return { route: (ROUTES as readonly string[]).includes(name) ? (name as Route) : 'library' };
}

let cached: Location = { route: 'library' };
let cachedHash: string | null = null;
function current(): Location {
  // useSyncExternalStore needs a stable snapshot per hash.
  if (cachedHash !== window.location.hash) {
    cachedHash = window.location.hash;
    cached = parse();
  }
  return cached;
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export function useLocation(): Location {
  return useSyncExternalStore(subscribe, current);
}

/** Top-level route for navigation highlighting (the reader belongs to the library). */
export function useRoute(): Route {
  const location = useLocation();
  return location.route === 'read' ? 'library' : location.route;
}

export function hrefFor(route: Route): string {
  return `#/${route}`;
}

export function readerHref(workId: string): string {
  return `#/read/${workId}`;
}
