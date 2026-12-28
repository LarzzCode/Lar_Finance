import { useEffect, useRef, useState } from 'react';
import { Copy, Trash2 } from 'lucide-react';
import { triggerLightHaptic } from '../lib/iosMotionV42';

const LOCK_THRESHOLD = 10;
const LONG_PRESS_MOVE_LIMIT = 8;
const LONG_PRESS_MS = 420;
const TRIGGER_THRESHOLD = 64;
const MAX_OFFSET = 88;

export default function SwipeableTxRowV40({
  onDuplicate,
  onDelete,
  onLongPress,
  disabled = false,
  className = '',
  children,
}) {
  const startRef = useRef({ x: 0, y: 0, locked: null, active: false });
  const longPressTimerRef = useRef(null);
  const suppressClickRef = useRef(false);
  const [offsetX, setOffsetX] = useState(0);
  const [dragging, setDragging] = useState(false);

  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  useEffect(() => () => clearLongPress(), []);

  const handleTouchStart = (event) => {
    if (disabled || event.touches.length !== 1) return;
    const touch = event.touches[0];
    startRef.current = { x: touch.clientX, y: touch.clientY, locked: null, active: true };
    suppressClickRef.current = false;

    if (typeof onLongPress === 'function') {
      clearLongPress();
      longPressTimerRef.current = window.setTimeout(() => {
        longPressTimerRef.current = null;
        startRef.current.active = false;
        suppressClickRef.current = true;
        triggerLightHaptic(12);
        onLongPress();
      }, LONG_PRESS_MS);
    }
  };

  const handleTouchMove = (event) => {
    if (!startRef.current.active || disabled || event.touches.length !== 1) return;
    const touch = event.touches[0];
    const dx = touch.clientX - startRef.current.x;
    const dy = touch.clientY - startRef.current.y;

    if (Math.abs(dx) > LONG_PRESS_MOVE_LIMIT || Math.abs(dy) > LONG_PRESS_MOVE_LIMIT) {
      clearLongPress();
    }

    if (startRef.current.locked === null) {
      if (Math.abs(dx) < LOCK_THRESHOLD && Math.abs(dy) < LOCK_THRESHOLD) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.4) {
        startRef.current.locked = 'x';
        setDragging(true);
      } else {
        startRef.current.locked = 'y';
        return;
      }
    }

    if (startRef.current.locked !== 'x') return;
    const clamped = Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, dx));
    setOffsetX(clamped);
  };

  const finishTouch = () => {
    clearLongPress();
    const wasLockedX = startRef.current.locked === 'x';
    const finalOffset = offsetX;
    startRef.current = { x: 0, y: 0, locked: null, active: false };
    setDragging(false);
    setOffsetX(0);

    if (!wasLockedX || disabled) return;
    if (finalOffset >= TRIGGER_THRESHOLD && typeof onDuplicate === 'function') {
      onDuplicate();
    } else if (finalOffset <= -TRIGGER_THRESHOLD && typeof onDelete === 'function') {
      onDelete();
    }
  };

  const handleClickCapture = (event) => {
    if (suppressClickRef.current) {
      event.preventDefault();
      event.stopPropagation();
      suppressClickRef.current = false;
    }
  };

  const handleContextMenu = (event) => {
    if (disabled || typeof onLongPress !== 'function') return;
    event.preventDefault();
    onLongPress();
  };

  return (
    <div data-no-tab-swipe="true" className={`relative overflow-hidden rounded-2xl group ${className}`}>
      {/* Mobile swipe reveal backdrop */}
      {offsetX > 0 && (
        <div
          aria-hidden="true"
          className="md:hidden absolute inset-0 flex items-center justify-start pl-4 rounded-2xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
        >
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
            <Copy size={15} /> Duplikat
          </span>
        </div>
      )}
      {offsetX < 0 && (
        <div
          aria-hidden="true"
          className="md:hidden absolute inset-0 flex items-center justify-end pr-4 rounded-2xl bg-rose-500/15 text-rose-600 dark:text-rose-300"
        >
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
            Trash <Trash2 size={15} />
          </span>
        </div>
      )}

      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={finishTouch}
        onTouchCancel={finishTouch}
        onClickCapture={handleClickCapture}
        onContextMenu={handleContextMenu}
        style={{
          transform: offsetX ? `translate3d(${offsetX}px, 0, 0)` : undefined,
          transition: dragging ? 'none' : 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className="relative flex items-center gap-1.5 bg-transparent"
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
      </div>
    </div>
  );
}
