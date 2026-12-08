import { clampPlaybackRate } from './progress';

export type ThemePreference = 'system' | 'light' | 'dark';
export type Language = 'pt-BR' | 'en';

export interface Settings {
  theme: ThemePreference;
  language: Language;
  skipBackSec: number;
  skipForwardSec: number;
  defaultPlaybackRate: number;
  /** Reader text size, percent of the default. */
  readerFontPercent: number;
}

export const READER_FONT_OPTIONS = [80, 90, 100, 115, 130, 150, 175, 200] as const;

export const SKIP_OPTIONS_SEC = [5, 10, 15, 30, 45, 60] as const;

export function defaultSettings(preferredLanguages: readonly string[]): Settings {
  const lang = preferredLanguages.find((l) => /^(pt|en)\b/i.test(l)) ?? 'en';
  return {
    theme: 'system',
    language: lang.toLowerCase().startsWith('pt') ? 'pt-BR' : 'en',
    skipBackSec: 15,
    skipForwardSec: 30,
    defaultPlaybackRate: 1,
    readerFontPercent: 100,
  };
}

/** Validates untrusted stored values (storage can be edited or corrupted). */
export function sanitizeSettings(
  raw: Partial<Record<keyof Settings, unknown>>,
  fallback: Settings,
): Settings {
  const pick = <T>(value: unknown, allowed: readonly T[], def: T): T =>
    allowed.includes(value as T) ? (value as T) : def;
  const skip = (value: unknown, def: number) =>
    typeof value === 'number' && (SKIP_OPTIONS_SEC as readonly number[]).includes(value) ? value : def;
  return {
    theme: pick(raw.theme, ['system', 'light', 'dark'] as const, fallback.theme),
    language: pick(raw.language, ['pt-BR', 'en'] as const, fallback.language),
    skipBackSec: skip(raw.skipBackSec, fallback.skipBackSec),
    skipForwardSec: skip(raw.skipForwardSec, fallback.skipForwardSec),
    defaultPlaybackRate:
      typeof raw.defaultPlaybackRate === 'number' && Number.isFinite(raw.defaultPlaybackRate)
        ? clampPlaybackRate(raw.defaultPlaybackRate)
        : fallback.defaultPlaybackRate,
    readerFontPercent: pick<number>(raw.readerFontPercent, READER_FONT_OPTIONS, fallback.readerFontPercent),
  };
}
