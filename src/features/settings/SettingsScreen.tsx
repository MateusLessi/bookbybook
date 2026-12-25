import type { ReactNode } from 'react';
import { SKIP_OPTIONS_SEC, type Language, type ThemePreference } from '../../domain/settings';
import { PLAYBACK_RATES as RATES } from '../../domain/progress';
import { SyncSection } from '../sync/SyncSection';
import { useSettings } from './settingsStore';

const THEMES: ThemePreference[] = ['system', 'light', 'dark'];
const LANGUAGES: { value: Language; label: string }[] = [
  { value: 'pt-BR', label: 'Português (Brasil)' },
  { value: 'en', label: 'English' },
];

export function SettingsScreen() {
  const { t, settings, update } = useSettings();

  return (
    <section aria-labelledby="settings-title" className="flex max-w-2xl flex-col gap-6">
      <h1 id="settings-title" className="font-display text-3xl">
        {t('settings.title')}
      </h1>

      <div className="divide-y divide-line rounded-2xl border border-line bg-surface">
        <Row label={t('settings.theme')}>
          <div
            role="radiogroup"
            aria-label={t('settings.theme')}
            className="inline-flex rounded-full border border-line p-1"
          >
            {THEMES.map((theme) => (
              <button
                key={theme}
                type="button"
                role="radio"
                aria-checked={settings.theme === theme}
                onClick={() => void update({ theme })}
                className={
                  settings.theme === theme
                    ? 'min-h-9 rounded-full bg-accent px-3 text-sm text-on-accent'
                    : 'min-h-9 rounded-full px-3 text-sm text-ink hover:bg-surface-2'
                }
              >
                {t(`settings.theme.${theme}`)}
              </button>
            ))}
          </div>
        </Row>
        <Row label={t('settings.language')}>
          <Select
            value={settings.language}
            onChange={(v) => void update({ language: v as Language })}
            label={t('settings.language')}
          >
            {LANGUAGES.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </Select>
        </Row>
        <Row label={t('settings.skipBack')}>
          <Select
            value={String(settings.skipBackSec)}
            onChange={(v) => void update({ skipBackSec: Number(v) })}
            label={t('settings.skipBack')}
          >
            {SKIP_OPTIONS_SEC.map((s) => (
              <option key={s} value={s}>
                {t('settings.seconds', { seconds: s })}
              </option>
            ))}
          </Select>
        </Row>
        <Row label={t('settings.skipForward')}>
          <Select
            value={String(settings.skipForwardSec)}
            onChange={(v) => void update({ skipForwardSec: Number(v) })}
            label={t('settings.skipForward')}
          >
            {SKIP_OPTIONS_SEC.map((s) => (
              <option key={s} value={s}>
                {t('settings.seconds', { seconds: s })}
              </option>
            ))}
          </Select>
        </Row>
        <Row label={t('settings.defaultSpeed')}>
          <Select
            value={String(settings.defaultPlaybackRate)}
            onChange={(v) => void update({ defaultPlaybackRate: Number(v) })}
            label={t('settings.defaultSpeed')}
          >
            {RATES.map((r) => (
              <option key={r} value={r}>
                {r}×
              </option>
            ))}
          </Select>
        </Row>
      </div>

      <SyncSection />

      <div>
        <h2 className="mb-1 font-medium">{t('settings.about')}</h2>
        <p className="text-sm text-muted">{t('settings.aboutBody')}</p>
        <p className="mt-1 text-xs text-muted">v{__APP_VERSION__}</p>
      </div>
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
      <span>{label}</span>
      {children}
    </div>
  );
}

function Select({
  value,
  onChange,
  label,
  children,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  children: ReactNode;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="min-h-11 rounded-full border border-line bg-surface px-3 text-ink"
    >
      {children}
    </select>
  );
}
