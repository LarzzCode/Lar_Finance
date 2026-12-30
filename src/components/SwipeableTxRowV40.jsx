import { useEffect, useRef, useState } from 'react';
import { Copy, Trash2 } from 'lucide-react';
import {
  HAPTIC_PRESS_TIMING,
  shouldCancelLongPress,
  triggerLightHaptic,
} from '../lib/iosMotionV42';

export default function SwipeableTxRowV40({
  onDuplicate,
  onDelete,
  onLongPress,
  disabled = false,
  className = '',
  children,
}) {
  const startRef = useRef({ x: 0, y: 0, active: false });
  const holdDelayTimerRef = useRef(null);
  const longPressTimerRef = useRef(null);
  const popBeatTimerRef = useRef(null);
  const popResetTimerRef = useRef(null);
  const suppressClickRef = useRef(false);
  const suppressClickTimerRef = useRef(null);
  const lastLongPressAtRef = useRef(0);
  const [pressPhase, setPressPhase] = useState('idle'); // 'idle' | 'pressing' | 'popped'

  const clearHoldTimers = () => {
    if (holdDelayTimerRef.current) {
      window.clearTimeout(holdDelayTimerRef.current);
      holdDelayTimerRef.current = null;
    }
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const clearAllTimers = () => {
    clearHoldTimers();
    if (popBeatTimerRef.current) {
      window.clearTimeout(popBeatTimerRef.current);
      popBeatTimerRef.current = null;
    }
    if (popResetTimerRef.current) {
      window.clearTimeout(popResetTimerRef.current);
      popResetTimerRef.current = null;
    }
    if (suppressClickTimerRef.current) {
      window.clearTimeout(suppressClickTimerRef.current);
      suppressClickTimerRef.current = null;
    }
  };

  useEffect(() => () => clearAllTimers(), []);

  const handleTouchStart = (event) => {
    if (disabled || event.touches.length !== 1) return;
    if (typeof onLongPress !== 'function') return;

    const touch = event.touches[0];
    clearHoldTimers();
    if (popBeatTimerRef.current) {
      window.clearTimeout(popBeatTimerRef.current);
      popBeatTimerRef.current = null;
    }
    if (popResetTimerRef.current) {
      window.clearTimeout(popResetTimerRef.current);
      popResetTimerRef.current = null;
    }
    if (suppressClickTimerRef.current) {
      window.clearTimeout(suppressClickTimerRef.current);
      suppressClickTimerRef.current = null;
    }

    startRef.current = { x: touch.clientX, y: touch.clientY, active: true };
    suppressClickRef.current = false;
    setPressPhase('idle');

    holdDelayTimerRef.current = window.setTimeout(() => {
      holdDelayTimerRef.current = null;
      if (startRef.current.active) {
        setPressPhase('pressing');
      }
    }, HAPTIC_PRESS_TIMING.holdDelayMs);

    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      startRef.current.active = false;
      suppressClickRef.current = true;
      lastLongPressAtRef.current = Date.now();
      window.getSelection?.()?.removeAllRanges?.();
      setPressPhase('popped');
      triggerLightHaptic(14);

      popBeatTimerRef.current = window.setTimeout(() => {
        popBeatTimerRef.current = null;
        onLongPress();
      }, HAPTIC_PRESS_TIMING.popBeatMs);

      popResetTimerRef.current = window.setTimeout(() => {
        popResetTimerRef.current = null;
        setPressPhase('idle');
      }, HAPTIC_PRESS_TIMING.popResetMs);
    }, HAPTIC_PRESS_TIMING.triggerMs);
  };

  const handleTouchMove = (event) => {
    if (!startRef.current.active || disabled || event.touches.length !== 1) return;
    const touch = event.touches[0];
    const dx = touch.clientX - startRef.current.x;
    const dy = touch.clientY - startRef.current.y;

    if (shouldCancelLongPress({ dx, dy })) {
      clearHoldTimers();
      startRef.current.active = false;
      setPressPhase('idle');
    }
  };

  const finishTouch = () => {
    clearHoldTimers();
    startRef.current = { x: 0, y: 0, active: false };
    setPressPhase((prev) => (prev === 'pressing' ? 'idle' : prev));

    if (suppressClickRef.current) {
      if (suppressClickTimerRef.current) window.clearTimeout(suppressClickTimerRef.current);
      suppressClickTimerRef.current = window.setTimeout(() => {
        suppressClickTimerRef.current = null;
        suppressClickRef.current = false;
      }, 350);
    }
  };

  const handleClickCapture = (event) => {
    if (suppressClickRef.current) {
      event.preventDefault();
      event.stopPropagation();
      suppressClickRef.current = false;
      if (suppressClickTimerRef.current) {
        window.clearTimeout(suppressClickTimerRef.current);
        suppressClickTimerRef.current = null;
      }
    }
  };

  const handleContextMenu = (event) => {
    if (disabled || typeof onLongPress !== 'function') return;
    event.preventDefault();
    if (Date.now() - lastLongPressAtRef.current < 700) return;
    triggerLightHaptic(10);
    onLongPress();
  };

  const pressClassName = pressPhase === 'pressing'
    ? 'lf-haptic-row--pressing bg-white/75 dark:bg-slate-800/75 shadow-[0_14px_34px_rgba(15,23,42,0.14)] dark:shadow-[0_14px_34px_rgba(0,0,0,0.42)] ring-1 ring-slate-900/[0.08] dark:ring-white/15'
    : pressPhase === 'popped'
      ? 'lf-haptic-row--popped bg-white/85 dark:bg-slate-800/85 shadow-[0_18px_40px_rgba(15,23,42,0.16)] dark:shadow-[0_18px_40px_rgba(0,0,0,0.48)] ring-1 ring-slate-900/[0.1] dark:ring-white/20'
      : 'bg-transparent';

  return (
    <div className={`lf-no-select relative rounded-2xl group ${className}`}>
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={finishTouch}
        onTouchCancel={finishTouch}
        onClickCapture={handleClickCapture}
        onContextMenu={handleContextMenu}
        className={`lf-haptic-row relative flex items-center gap-1.5 rounded-2xl ${pressClassName}`}
      >
        <div className="min-w-0 flex-1">{children}</div>

        {/* Desktop subtle hover/focus actions */}
        {(onDuplicate || onDelete) && (
          <div className="hidden md:flex items-center gap-1 pr-2 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
            {onDuplicate && (
              <button
                type="button"
                disabled={disabled}
                onClick={onDuplicate}
                title="Duplikat transaksi hari ini"
                aria-label="Duplikat transaksi"
                className="w-8 h-8 rounded-xl liquid-nav-pill text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-300 inline-flex items-center justify-center transition"
              >
                <Copy size={14} aria-hidden="true" />
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                disabled={disabled}
                onClick={onDelete}
                title="Pindahkan ke Trash"
                aria-label="Pindahkan transaksi ke Trash"
                className="w-8 h-8 rounded-xl liquid-nav-pill text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-300 inline-flex items-center justify-center transition"
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {pressPhase === 'pressing' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3 bottom-0.5 h-[2px] rounded-full overflow-hidden bg-slate-900/[0.06] dark:bg-white/[0.08]"
          >
            <span className="block h-full w-full rounded-full bg-slate-900/65 dark:bg-white/75 lf-haptic-bar" />
          </div>
        )}
      </div>
    </div>
  );
}
