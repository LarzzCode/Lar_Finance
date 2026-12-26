import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Info, Trash2 } from 'lucide-react';
import { registerConfirmHandler, unregisterConfirmHandler } from '../lib/confirmDialogV40';

export default function ConfirmSheetV40() {
  const dialogRef = useRef(null);
  const queueRef = useRef([]);
  const [active, setActive] = useState(null);

  const advanceQueue = useCallback(() => {
    const next = queueRef.current.shift() || null;
    setActive(next);
  }, []);

  const settleCurrent = useCallback((result) => {
    setActive((current) => {
      if (current?.resolve) {
        current.resolve(Boolean(result));
      }
      return queueRef.current.shift() || null;
    });
  }, []);

  useEffect(() => {
    const handler = (options) => new Promise((resolve) => {
      const entry = { ...options, resolve };
      setActive((current) => {
        if (!current) return entry;
        queueRef.current.push(entry);
        return current;
      });
    });

    registerConfirmHandler(handler);
    return () => {
      unregisterConfirmHandler(handler);
      while (queueRef.current.length > 0) {
        const pending = queueRef.current.shift();
        pending?.resolve?.(false);
      }
    };
  }, [advanceQueue]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (active) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [active]);

  const tone = active?.tone || 'danger';
  const Icon = tone === 'danger' ? Trash2 : tone === 'warning' ? AlertTriangle : Info;
  const iconToneClass = tone === 'danger'
    ? 'bg-rose-500/12 text-rose-600 dark:text-rose-300'
    : tone === 'warning'
      ? 'bg-amber-500/14 text-amber-700 dark:text-amber-300'
      : 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-700 dark:text-slate-200';
  const confirmBtnClass = tone === 'danger'
    ? 'bg-rose-600 hover:bg-rose-700 text-white'
    : 'liquid-primary text-white';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="lf-confirm-title"
      aria-describedby="lf-confirm-desc"
      onCancel={(event) => {
        event.preventDefault();
        settleCurrent(false);
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) {
          settleCurrent(false);
        }
      }}
      className="lf-confirm-dialog bg-transparent p-0 border-0 outline-none"
    >
      {active && (
        <div className="liquid-nav rounded-t-[2rem] sm:rounded-[2rem] p-6 sm:p-7 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl border border-white/75 dark:border-white/15 text-slate-900 dark:text-slate-100">
          <div className="sm:hidden w-10 h-1 rounded-full bg-slate-400/40 mx-auto mb-4" aria-hidden="true" />

          <div className="flex items-start gap-3.5">
            <span className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${iconToneClass}`}>
              <Icon size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 id="lf-confirm-title" className="text-base sm:text-lg font-semibold leading-snug">
                {active.title}
              </h2>
              <p id="lf-confirm-desc" className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                {active.message}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 mt-6">
            <button
              type="button"
              onClick={() => settleCurrent(false)}
              className="min-h-[48px] rounded-2xl bg-slate-900/[0.06] dark:bg-white/[0.07] hover:bg-slate-900/[0.10] dark:hover:bg-white/[0.12] text-sm font-semibold text-slate-700 dark:text-slate-200 transition"
            >
              {active.cancelLabel || 'Batal'}
            </button>
            <button
              type="button"
              autoFocus
              onClick={() => settleCurrent(true)}
              className={`min-h-[48px] rounded-2xl text-sm font-semibold transition active:scale-[0.98] ${confirmBtnClass}`}
            >
              {active.confirmLabel || 'Lanjutkan'}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
