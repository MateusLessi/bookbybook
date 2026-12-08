/**
 * Object URLs for stored covers, shared by every <WorkCover> showing the same
 * book. Covers are small and immutable per id (a new image gets a new id), so
 * URLs live until the cover is removed.
 */
const cache = new Map<string, Promise<string | null>>();

export function coverUrl(id: string, load: (id: string) => Promise<Blob | null>): Promise<string | null> {
  let url = cache.get(id);
  if (!url) {
    url = load(id)
      .then((blob) => (blob ? URL.createObjectURL(blob) : null))
      .catch(() => null);
    cache.set(id, url);
  }
  return url;
}

export function forgetCoverUrl(id: string | null): void {
  if (!id) return;
  const url = cache.get(id);
  cache.delete(id);
  void url?.then((u) => {
    if (u) URL.revokeObjectURL(u);
  });
}
