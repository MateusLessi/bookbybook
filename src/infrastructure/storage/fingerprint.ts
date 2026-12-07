const SAMPLE_BYTES = 1024 * 1024; // 1 MiB

/**
 * Fast content fingerprint for deduplication: SHA-256 over
 * (size || first 1 MiB || last 1 MiB).
 *
 * This is deliberately NOT a full-file hash. Web Crypto's digest() is one-shot
 * (no incremental API), so hashing a 1 GB file with it would require the whole
 * file in memory. A full streaming SHA-256 in a Web Worker is tracked as tech
 * debt for Phase 4 (cross-device file identity), where collisions matter more.
 */
export async function quickFingerprint(file: Blob): Promise<string> {
  const head = file.slice(0, SAMPLE_BYTES);
  const tail =
    file.size > SAMPLE_BYTES ? file.slice(Math.max(SAMPLE_BYTES, file.size - SAMPLE_BYTES)) : new Blob();
  const sizePrefix = new TextEncoder().encode(`${file.size}:`);
  const data = await new Blob([sizePrefix, head, tail]).arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return `qfp1:${hex}`;
}
