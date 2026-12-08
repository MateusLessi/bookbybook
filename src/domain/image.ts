/** Image types accepted as covers. Checked by content (magic bytes), never by the declared MIME type or extension. */
export function sniffImage(d: Uint8Array): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (d[0] === 0xff && d[1] === 0xd8 && d[2] === 0xff) return 'image/jpeg';
  if (d[0] === 0x89 && d[1] === 0x50 && d[2] === 0x4e && d[3] === 0x47) return 'image/png';
  if (d[0] === 0x52 && d[1] === 0x49 && d[2] === 0x46 && d[3] === 0x46 && d[8] === 0x57 && d[9] === 0x45)
    return 'image/webp';
  return null;
}

/** Largest cover image accepted from the user, before any resizing. */
export const MAX_COVER_BYTES = 10 * 1024 * 1024;
