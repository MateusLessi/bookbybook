import type { Language } from '../domain/settings';
import { en } from './en';
import { ptBR, type MessageKey } from './pt-BR';

const dictionaries: Record<Language, Record<MessageKey, string>> = { 'pt-BR': ptBR, en };

export type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string;

/**
 * Minimal, dependency-free i18n: typed keys + "{name}" interpolation.
 * Plurals/dates use Intl directly. Swap for i18next/FormatJS only if the
 * project ever needs ICU plurals or many languages.
 */
export function createTranslator(language: Language): Translate {
  const dict = dictionaries[language];
  return (key, vars) =>
    dict[key].replace(/\{(\w+)\}/g, (match, name: string) =>
      vars && name in vars ? String(vars[name]) : match,
    );
}

export type { MessageKey };
