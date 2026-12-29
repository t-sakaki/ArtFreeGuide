'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

/** A browser-native modal is above the fullscreen artwork and restores focus on close. */
export default function GuideNoticeDialog({
  title, closeLabel, onClose, children,
}: {
  title: string;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    }
    return () => {
      if (dialog.open && typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); onClose(); }}
      className="fixed inset-0 z-[100] m-auto w-[90vw] max-w-md max-h-[85vh] overflow-y-auto rounded-2xl border border-slate-700 bg-slate-950 p-5 text-left text-slate-100 shadow-2xl backdrop:bg-slate-950/75"
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id={titleId} className="text-base font-bold">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={closeLabel}
          className="shrink-0 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:text-teal-300"
        >
          {closeLabel}
        </button>
      </div>
      {children}
    </dialog>
  );
}
