import { cx } from './cx';

/** Decorative progress bar; the textual progress must be provided elsewhere. */
export function ProgressBar({ value, className }: { value: number; className?: string }) {
  return (
    <div aria-hidden="true" className={cx('h-1 overflow-hidden rounded-full bg-line', className)}>
      <div
        className="h-full rounded-full bg-progress"
        style={{ width: `${Math.round(Math.min(Math.max(value, 0), 1) * 100)}%` }}
      />
    </div>
  );
}
