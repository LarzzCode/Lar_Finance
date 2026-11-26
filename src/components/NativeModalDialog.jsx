import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

export default function NativeModalDialog({
  open,
  onClose,
  title,
  eyebrow,
  maxWidthClass = 'max-w-lg',
  children,
}) {
  const dialogRef = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      if (onClose) onClose();
    };

    dialog.addEventListener('close', handleClose);

    // Safari and pre-2025 browsers lack closedBy; require both press and release outside dialog bounds.
    let cleanupLightDismiss = null;
    if (typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (event) => {
        const rect = dialog.getBoundingClientRect();
        return (
          event.clientX < rect.left
          || event.clientX > rect.right
          || event.clientY < rect.top
          || event.clientY > rect.bottom
        );
      };
      const onPointerDown = (event) => {
        pressedOutside = event.target === dialog && isOutside(event);
      };
      const onPointerUp = (event) => {
        if (pressedOutside && event.target === dialog && isOutside(event)) {
          dialog.close();
        }
        pressedOutside = false;
      };
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
      cleanupLightDismiss = () => {
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      if (cleanupLightDismiss) cleanupLightDismiss();
    };
  }, [onClose]);

  return (
    <dialog
      ref={dialogRef}
      {...{ closedby: 'any' }}
      aria-labelledby={titleId}
      className={`lf-native-dialog liquid-nav w-[calc(100vw-1.5rem)] ${maxWidthClass} rounded-[2rem] p-5 sm:p-6 text-slate-900 dark:text-slate-100 border border-white/70 dark:border-white/10 shadow-2xl`}
    >
      <div className="flex items-start justify-between gap-4 mb-4">
        <div className="min-w-0">
          {eyebrow && (
            <p className="text-[10px] uppercase tracking-[0.15em] font-medium text-slate-500 dark:text-slate-400">
              {eyebrow}
            </p>
          )}
          <h1 id={titleId} className="text-lg sm:text-xl font-semibold mt-0.5 truncate">
            {title}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Tutup dialog"
          className="liquid-nav-pill w-10 h-10 rounded-full inline-flex items-center justify-center shrink-0 text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white"
        >
          <X size={17} aria-hidden="true" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
