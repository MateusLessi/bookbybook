import type { SettingsRepository } from '../../domain/ports';
import type { BookByBookDatabase } from './database';

export class DexieSettingsRepository implements SettingsRepository {
  constructor(private readonly db: BookByBookDatabase) {}

  async load(): Promise<Partial<Record<string, unknown>>> {
    const rows = await this.db.settings.toArray();
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  }

  async save(values: Record<string, unknown>): Promise<void> {
    await this.db.settings.bulkPut(Object.entries(values).map(([key, value]) => ({ key, value })));
  }
}
