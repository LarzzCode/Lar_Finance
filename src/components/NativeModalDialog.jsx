import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

export default function NativeModalDialog({
  open,
  onClose,
  title,
  eyebrow,
  subtitle,
  maxWidthClass = 'max-w-lg',
  children,
}) {
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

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
      if (onCloseRef.current) onCloseRef.current();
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
  }, []);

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
            <p className="text-[10px] uppercase tracking-[0.15em] font-semibold text-slate-600 dark:text-slate-300">
              {eyebrow}
            </p>
          )}
          <h1 id={titleId} className="text-lg sm:text-xl font-semibold mt-0.5 truncate">
            {title}
          </h1>
          {subtitle && (
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 truncate">
              {subtitle}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Tutup dialog"
          className="liquid-nav-pill w-11 h-11 rounded-full inline-flex items-center justify-center shrink-0 text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white active:scale-[0.98] transition"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
