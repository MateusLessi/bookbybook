import { describe, expect, it } from 'vitest';
import { defaultSettings, sanitizeSettings } from '../../src/domain/settings';

describe('settings', () => {
  it('picks the language from the browser preferences', () => {
    expect(defaultSettings(['pt-BR', 'en']).language).toBe('pt-BR');
    expect(defaultSettings(['pt-PT']).language).toBe('pt-BR');
    expect(defaultSettings(['fr-FR', 'en-US']).language).toBe('en');
    expect(defaultSettings([]).language).toBe('en');
  });

  it('rejects invalid stored values and keeps valid ones', () => {
    const fallback = defaultSettings(['en']);
    const result = sanitizeSettings(
      {
        theme: 'neon',
        language: 'pt-BR',
        skipBackSec: 7,
        skipForwardSec: 45,
        defaultPlaybackRate: 9,
        readerFontPercent: 999,
      },
      fallback,
    );
    expect(result).toEqual({
      theme: 'system',
      language: 'pt-BR',
      skipBackSec: 15,
      skipForwardSec: 45,
      defaultPlaybackRate: 3,
      readerFontPercent: 100,
    });
  });
});
