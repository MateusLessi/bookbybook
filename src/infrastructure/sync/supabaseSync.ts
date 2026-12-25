import type { SupabaseClient } from '@supabase/supabase-js';
import type { SyncTransport } from '../../application/syncEngine';
import { isSyncKind, type SyncRecord } from '../../domain/sync';

export interface SupabaseConfig {
  url: string;
  /** Publishable (anon) key: meant to be public; Row Level Security protects the data. */
  key: string;
}

/** Build-time configuration (VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY). Null when sync is not set up. */
export function supabaseConfigFromEnv(env: Record<string, unknown>): SupabaseConfig | null {
  const url = env.VITE_SUPABASE_URL;
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (typeof url !== 'string' || typeof key !== 'string' || !url || !key) return null;
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url)) return null;
  return { url: url.replace(/\/$/, ''), key };
}

interface Row {
  kind: string;
  key: string;
  hlc: string;
  deleted: boolean;
  data: unknown;
  server_seq: number | string;
}

/**
 * Supabase account (e-mail and password) and sync transport. Password sign-in
 * works inside an installed iPhone app; e-mail links would open Safari instead,
 * and new free Supabase projects cannot change the e-mail templates to send codes.
 * The client library (~50 kB gzipped) is loaded only once sync is used.
 */
export class SupabaseSync implements SyncTransport {
  private client: Promise<SupabaseClient> | null = null;

  constructor(private readonly config: SupabaseConfig) {}

  private async db(): Promise<SupabaseClient> {
    this.client ??= import('@supabase/supabase-js').then(({ createClient }) =>
      createClient(this.config.url, this.config.key, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
          storageKey: 'bookbybook.auth',
        },
      }),
    );
    return this.client;
  }

  /** E-mail of the signed-in user, or null. Works offline (reads the stored session). */
  async currentEmail(): Promise<string | null> {
    const { data } = await (await this.db()).auth.getSession();
    return data.session?.user.email ?? null;
  }

  /**
   * Creates the account. Returns true when the project asks to confirm the
   * e-mail first (the link only confirms; signing in happens here, with the password).
   */
  async signUp(email: string, password: string): Promise<{ needsConfirmation: boolean }> {
    const { data, error } = await (await this.db()).auth.signUp({ email, password });
    if (error) throw error;
    return { needsConfirmation: data.session === null };
  }

  async signIn(email: string, password: string): Promise<void> {
    const { error } = await (await this.db()).auth.signInWithPassword({ email, password });
    if (error) throw error;
  }

  async signOut(): Promise<void> {
    // 'local': ends the session on this device only.
    await (await this.db()).auth.signOut({ scope: 'local' });
  }

  async push(records: SyncRecord[]): Promise<void> {
    const { error } = await (await this.db()).rpc('push_records', { records });
    if (error) throw error;
  }

  async pull(
    cursor: string | null,
    limit: number,
  ): Promise<{ records: SyncRecord[]; cursor: string | null }> {
    const db = await this.db();
    const result: { data: unknown; error: Error | null } = await db.rpc('pull_records', {
      cursor: cursor === null ? 0 : Number(cursor),
      max_rows: limit,
    });
    if (result.error) throw result.error;
    return rowsToPage(result.data);
  }
}

/** Validates rows from the network; malformed ones are dropped. */
export function rowsToPage(data: unknown): { records: SyncRecord[]; cursor: string | null } {
  const rows = Array.isArray(data) ? (data as Partial<Row>[]) : [];
  const records: SyncRecord[] = [];
  let cursor: string | null = null;
  for (const row of rows) {
    const seq = Number(row.server_seq);
    if (Number.isSafeInteger(seq)) cursor = String(seq);
    if (!isSyncKind(row.kind) || typeof row.key !== 'string' || typeof row.hlc !== 'string') continue;
    records.push({
      kind: row.kind,
      key: row.key,
      hlc: row.hlc,
      deleted: row.deleted === true,
      data: row.data ?? null,
    });
  }
  return { records, cursor };
}
