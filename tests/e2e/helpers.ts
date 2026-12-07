import { expect, type Page } from '@playwright/test';

export async function waitForServiceWorker(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
}

export function audioTime(page: Page): Promise<number> {
  return page.getByTestId('audio').evaluate((el) => (el as HTMLAudioElement).currentTime);
}

export function audioPaused(page: Page): Promise<boolean> {
  return page.getByTestId('audio').evaluate((el) => (el as HTMLAudioElement).paused);
}

/** Reads the persisted playback row straight from IndexedDB (bypassing the UI). */
export function storedPosition(page: Page): Promise<number | null> {
  return page.evaluate(
    () =>
      new Promise<number | null>((resolve, reject) => {
        const req = indexedDB.open('bookbybook');
        req.onerror = () => reject(req.error ?? new Error('indexedDB.open failed'));
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('playbackStates', 'readonly');
          const all = tx.objectStore('playbackStates').getAll();
          all.onsuccess = () => {
            db.close();
            const rows = all.result as { positionSec: number }[];
            resolve(rows[0]?.positionSec ?? null);
          };
        };
      }),
  );
}

export async function expectPlaying(page: Page) {
  const t0 = await audioTime(page);
  await expect.poll(() => audioTime(page), { timeout: 10_000 }).toBeGreaterThan(t0 + 0.5);
}
