import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import {
  computeSheetDragDismiss,
  notifySpatialSheetChange,
  notifySpatialSheetDrag,
} from '../lib/iosSpatialV44';
import { triggerLightHaptic } from '../lib/iosMotionV42';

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
  const registeredOpenRef = useRef(false);
  const dragCloseTimerRef = useRef(0);
  const dragRafRef = useRef(0);
  const titleId = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const setSheetRegistered = (nextOpen) => {
    if (nextOpen && !registeredOpenRef.current) {
      registeredOpenRef.current = true;
      notifySpatialSheetChange(1);
    } else if (!nextOpen && registeredOpenRef.current) {
      registeredOpenRef.current = false;
      notifySpatialSheetChange(-1);
    }
  };

  const clearDialogStyles = () => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.style.transition = '';
    dialog.style.transform = '';
    dialog.style.opacity = '';
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (dragCloseTimerRef.current) {
        window.clearTimeout(dragCloseTimerRef.current);
        dragCloseTimerRef.current = 0;
      }
      clearDialogStyles();
      if (!dialog.open) {
        dialog.showModal();
      }
      setSheetRegistered(true);
    } else {
      if (dialog.open) {
        dialog.close();
      }
      setSheetRegistered(false);
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    const handleClose = () => {
      if (dragCloseTimerRef.current) {
        window.clearTimeout(dragCloseTimerRef.current);
        dragCloseTimerRef.current = 0;
      }
      if (dragRafRef.current) {
        window.cancelAnimationFrame(dragRafRef.current);
        dragRafRef.current = 0;
      }
      clearDialogStyles();
      setSheetRegistered(false);
      dialog.returnValue = '';
      if (onCloseRef.current) onCloseRef.current();
    };

    dialog.addEventListener('close', handleClose);

    // Interactive mobile rubber-band pull-down dismiss (scales background page up in real time)
    const drag = {
      active: false,
      locked: false,
      startX: 0,
      startY: 0,
      startTime: 0,
      lastDy: 0,
    };

    const isDragBlockedTarget = (target) => {
      if (!target || typeof target.closest !== 'function') return false;
      return Boolean(target.closest('input, textarea, select, [contenteditable="true"], [data-no-sheet-drag="true"]'));
    };

    const onTouchStart = (event) => {
      if (typeof window === 'undefined' || window.innerWidth >= 768) return;
      if (event.touches.length !== 1 || dialog.scrollTop > 1) return;
      if (isDragBlockedTarget(event.target)) return;

      const touch = event.touches[0];
      drag.active = true;
      drag.locked = false;
      drag.startX = touch.clientX;
      drag.startY = touch.clientY;
      drag.startTime = performance.now();
      drag.lastDy = 0;
    };

    const onTouchMove = (event) => {
      if (!drag.active || event.touches.length !== 1) return;
      const touch = event.touches[0];
      const dx = touch.clientX - drag.startX;
      const dy = touch.clientY - drag.startY;

      if (!drag.locked) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (dy > 8 && dy > Math.abs(dx) * 1.25 && dialog.scrollTop <= 1) {
          drag.locked = true;
          dialog.style.transition = 'none';
        } else {
          drag.active = false;
          return;
        }
      }

      if (dy <= 0) {
        drag.lastDy = 0;
        if (dragRafRef.current) window.cancelAnimationFrame(dragRafRef.current);
        dragRafRef.current = window.requestAnimationFrame(() => {
          dragRafRef.current = 0;
          dialog.style.transform = 'translate3d(0, 0, 0)';
          notifySpatialSheetDrag(0);
        });
        return;
      }

      event.preventDefault();
      drag.lastDy = dy;
      const progress = Math.min(1, dy / 260);

      if (dragRafRef.current) window.cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = window.requestAnimationFrame(() => {
        dragRafRef.current = 0;
        dialog.style.transform = `translate3d(0, ${Math.round(dy)}px, 0)`;
        notifySpatialSheetDrag(progress);
      });
    };

    const finishDrag = () => {
      if (!drag.active) return;
      const wasLocked = drag.locked;
      const dy = drag.lastDy;
      const durationMs = performance.now() - drag.startTime;
      drag.active = false;
      drag.locked = false;
      drag.lastDy = 0;

      if (dragRafRef.current) {
        window.cancelAnimationFrame(dragRafRef.current);
        dragRafRef.current = 0;
      }

      if (!wasLocked) return;

      if (computeSheetDragDismiss({ dy, durationMs })) {
        triggerLightHaptic(8);
        dialog.style.transition = 'transform 185ms cubic-bezier(0.32, 0.72, 0, 1), opacity 185ms ease-out';
        dialog.style.transform = 'translate3d(0, 100%, 0)';
        dialog.style.opacity = '0';
        notifySpatialSheetDrag(1);

        if (dragCloseTimerRef.current) window.clearTimeout(dragCloseTimerRef.current);
        dragCloseTimerRef.current = window.setTimeout(() => {
          dragCloseTimerRef.current = 0;
          if (dialog.open) dialog.close();
        }, 185);
      } else {
        dialog.style.transition = 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)';
        dialog.style.transform = 'translate3d(0, 0, 0)';
        notifySpatialSheetDrag(0);
        if (dragCloseTimerRef.current) window.clearTimeout(dragCloseTimerRef.current);
        dragCloseTimerRef.current = window.setTimeout(() => {
          dragCloseTimerRef.current = 0;
          clearDialogStyles();
        }, 270);
      }
    };

    dialog.addEventListener('touchstart', onTouchStart, { passive: true });
    dialog.addEventListener('touchmove', onTouchMove, { passive: false });
    dialog.addEventListener('touchend', finishDrag, { passive: true });
    dialog.addEventListener('touchcancel', finishDrag, { passive: true });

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
      dialog.removeEventListener('touchstart', onTouchStart);
      dialog.removeEventListener('touchmove', onTouchMove);
      dialog.removeEventListener('touchend', finishDrag);
      dialog.removeEventListener('touchcancel', finishDrag);
      if (dragCloseTimerRef.current) {
        window.clearTimeout(dragCloseTimerRef.current);
        dragCloseTimerRef.current = 0;
      }
      if (dragRafRef.current) {
        window.cancelAnimationFrame(dragRafRef.current);
        dragRafRef.current = 0;
      }
      clearDialogStyles();
      setSheetRegistered(false);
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
      <div
        aria-hidden="true"
        className="md:hidden w-10 h-1 rounded-full bg-slate-400/45 dark:bg-white/25 mx-auto mb-3.5"
      />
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
