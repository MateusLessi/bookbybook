import { cx } from './cx';

/**
 * Book cover: the embedded/user image when there is one, otherwise a generated
 * cover. Deterministic: same title → same pattern, so the library feels stable.
 */
export function Cover({
  title,
  className,
  size = 'md',
  src = null,
}: {
  title: string;
  src?: string | null;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const hue = hash(title) % 3;
  const tones = ['bg-navy', 'bg-[#0a4a73]', 'bg-[#123f5f]'];
  if (src) {
    return (
      <img
        src={src}
        alt=""
        draggable={false}
        className={cx(
          'aspect-square shrink-0 rounded-xl bg-navy object-cover shadow-sm dark:ring-1 dark:ring-white/10',
          className,
        )}
      />
    );
  }
  return (
    <div
      aria-hidden="true"
      className={cx(
        'relative flex aspect-square shrink-0 overflow-hidden rounded-xl text-cream shadow-sm dark:ring-1 dark:ring-white/10',
        tones[hue],
        className,
      )}
    >
      <span className="absolute top-0 right-[18%] h-[22%] w-[12%] bg-highlight [clip-path:polygon(0_0,100%_0,100%_100%,50%_78%,0_100%)]" />
      <span
        className={cx(
          'mt-auto line-clamp-3 p-[10%] font-display leading-tight',
          size === 'sm' ? 'text-[0.55rem]' : size === 'lg' ? 'text-2xl' : 'text-base',
        )}
      >
        {size === 'sm' ? title.slice(0, 1).toUpperCase() : title}
      </span>
    </div>
  );
}

function hash(text: string): number {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}
