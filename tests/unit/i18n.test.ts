import { describe, expect, it } from 'vitest';
import { en } from '../../src/i18n/en';
import { ptBR } from '../../src/i18n/pt-BR';
import { createTranslator } from '../../src/i18n/translate';

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('i18n', () => {
  it('every language uses the same placeholders as the source', () => {
    for (const key of Object.keys(ptBR) as (keyof typeof ptBR)[]) {
      expect(placeholders(en[key]), key).toEqual(placeholders(ptBR[key]));
    }
  });

  it('interpolates variables and leaves unknown ones visible', () => {
    const t = createTranslator('en');
    expect(t('library.progress', { percent: 40, where: 'ch. 2 of 9' })).toBe('40% · ch. 2 of 9');
    expect(t('library.noResults')).toBe('No books match “{query}”.');
  });
});
