import { useSyncExternalStore } from 'react';

/**
 * Tiny hash router: a handful of top-level screens do not justify a router dependency.
 * Hash URLs also work with GitHub Pages and the service worker fallback.
 */
export const ROUTES = ['library', 'bookmarks', 'storage', 'settings'] as const;
export type Route = (typeof ROUTES)[number];

function current(): Route {
  const name = window.location.hash.replace(/^#\/?/, '');
  return (ROUTES as readonly string[]).includes(name) ? (name as Route) : 'library';
}

export function useRoute(): Route {
  return useSyncExternalStore((onChange) => {
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, current);
}

export function hrefFor(route: Route): string {
  return `#/${route}`;
}
