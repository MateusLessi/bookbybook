import { describe, expect, it } from 'vitest';
import { rowsToPage, supabaseConfigFromEnv } from '../../src/infrastructure/sync/supabaseSync';

describe('supabaseConfigFromEnv', () => {
  it('is null when not configured', () => {
    expect(supabaseConfigFromEnv({})).toBeNull();
    expect(supabaseConfigFromEnv({ VITE_SUPABASE_URL: '', VITE_SUPABASE_PUBLISHABLE_KEY: '' })).toBeNull();
  });
  it('accepts only a Supabase project URL over https', () => {
    const key = 'sb_publishable_x';
    expect(
      supabaseConfigFromEnv({
        VITE_SUPABASE_URL: 'https://abc123.supabase.co/',
        VITE_SUPABASE_PUBLISHABLE_KEY: key,
      }),
    ).toEqual({
      url: 'https://abc123.supabase.co',
      key,
    });
    expect(
      supabaseConfigFromEnv({
        VITE_SUPABASE_URL: 'http://abc.supabase.co',
        VITE_SUPABASE_PUBLISHABLE_KEY: key,
      }),
    ).toBeNull();
    expect(
      supabaseConfigFromEnv({
        VITE_SUPABASE_URL: 'https://evil.example',
        VITE_SUPABASE_PUBLISHABLE_KEY: key,
      }),
    ).toBeNull();
  });
});

describe('rowsToPage', () => {
  it('keeps valid rows, drops malformed ones, and advances the cursor past both', () => {
    const page = rowsToPage([
      { kind: 'playback', key: 'fp', hlc: 'h1', deleted: false, data: { positionSec: 1 }, server_seq: '7' },
      { kind: 'nope', key: 'x', hlc: 'h2', deleted: false, data: null, server_seq: 8 },
      { kind: 'bookmark', key: 'b', hlc: 'h3', deleted: true, data: null, server_seq: 9 },
    ]);
    expect(page.cursor).toBe('9');
    expect(page.records).toEqual([
      { kind: 'playback', key: 'fp', hlc: 'h1', deleted: false, data: { positionSec: 1 } },
      { kind: 'bookmark', key: 'b', hlc: 'h3', deleted: true, data: null },
    ]);
  });
  it('handles an empty or unexpected answer', () => {
    expect(rowsToPage([])).toEqual({ records: [], cursor: null });
    expect(rowsToPage(null)).toEqual({ records: [], cursor: null });
  });
});
