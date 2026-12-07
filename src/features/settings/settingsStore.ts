import { create } from 'zustand';
import { container } from '../../app/container';
import { defaultSettings, sanitizeSettings, type Settings } from '../../domain/settings';
import { createTranslator, type Translate } from '../../i18n/translate';

const THEME_KEY = 'bookbybook.theme';

interface SettingsState {
  settings: Settings;
  loaded: boolean;
  t: Translate;
  load: () => Promise<void>;
  update: (patch: Partial<Settings>) => Promise<void>;
}

const initial = sanitizeSettings(
  // Theme is mirrored in localStorage (a few bytes) so the first paint uses the
  // right theme before IndexedDB answers. Everything else lives in IndexedDB.
  { theme: safeLocalStorageGet(THEME_KEY) },
  defaultSettings(typeof navigator === 'undefined' ? [] : navigator.languages),
);

export const useSettings = create<SettingsState>((set, get) => ({
  settings: initial,
  loaded: false,
  t: createTranslator(initial.language),
  async load() {
    const stored = await container.settings.load();
    const settings = sanitizeSettings(stored, get().settings);
    set({ settings, loaded: true, t: createTranslator(settings.language) });
  },
  async update(patch) {
    const settings = sanitizeSettings({ ...get().settings, ...patch }, get().settings);
    set({ settings, t: createTranslator(settings.language) });
    safeLocalStorageSet(THEME_KEY, settings.theme);
    await container.settings.save({ ...settings });
  },
}));

/** Applies theme + language to <html>; returns an unsubscribe function. */
export function bindDocumentSettings(): () => void {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const apply = () => {
    const { theme, language } = useSettings.getState().settings;
    const dark = theme === 'dark' || (theme === 'system' && media.matches);
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.lang = language;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#071a2b' : '#06395e');
  };
  apply();
  media.addEventListener('change', apply);
  const unsub = useSettings.subscribe(apply);
  return () => {
    media.removeEventListener('change', apply);
    unsub();
  };
}

function safeLocalStorageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeLocalStorageSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode / disabled storage: the IndexedDB copy still applies */
  }
}
