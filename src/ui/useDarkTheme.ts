import { useSyncExternalStore } from 'react';

/** True while the app shows the dark theme (the `dark` class on <html>). */
export function useDarkTheme(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const observer = new MutationObserver(onChange);
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
      return () => {
        observer.disconnect();
      };
    },
    () => document.documentElement.classList.contains('dark'),
  );
}
