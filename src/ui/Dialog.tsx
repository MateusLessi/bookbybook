import { useEffect, useId, useRef, type ReactNode } from 'react';

/**
 * Accessible modal built on the native <dialog>: focus trap, Escape and
 * inert background come from the browser (supported on all target platforms).
 */
export function Dialog({
  open,
  onClose,
  title,
  children,
  actions,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  actions: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby={titleId}
      className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-2xl border border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-black/50"
    >
      <form method="dialog" className="flex flex-col gap-4 p-6" onSubmit={(e) => e.preventDefault()}>
        <h2 id={titleId} className="font-display text-xl">
          {title}
        </h2>
        <div className="text-sm">{children}</div>
        <div className="flex flex-wrap justify-end gap-2">{actions}</div>
      </form>
    </dialog>
  );
}
