import { useEffect, useState } from 'react';
import { container } from '../../app/container';
import type { Work } from '../../domain/types';
import { Cover } from '../../ui/Cover';
import { coverUrl } from './coverUrls';

/** Cover of a work: loads its stored image (if any) as an object URL, falls back to the generated one. */
export function WorkCover({
  work,
  ...props
}: {
  work: Pick<Work, 'title' | 'coverId'>;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [loaded, setLoaded] = useState<{ id: string; url: string | null } | null>(null);
  const { coverId } = work;
  useEffect(() => {
    if (!coverId) return;
    let alive = true;
    void coverUrl(coverId, (id) => container.covers.get(id)).then((url) => {
      if (alive) setLoaded({ id: coverId, url });
    });
    return () => {
      alive = false;
    };
  }, [coverId]);
  const src = loaded && loaded.id === coverId ? loaded.url : null;
  return <Cover title={work.title} src={src} {...props} />;
}
