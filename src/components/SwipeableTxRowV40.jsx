import { useEffect, useRef } from 'react';
import { Copy, Trash2 } from 'lucide-react';
import { triggerLightHaptic } from '../lib/iosMotionV42';

const LONG_PRESS_MOVE_LIMIT = 8;
const LONG_PRESS_MS = 420;

export default function SwipeableTxRowV40({
  onDuplicate,
  onDelete,
  onLongPress,
  disabled = false,
  className = '',
  children,
}) {
  const startRef = useRef({ x: 0, y: 0, active: false });
  const longPressTimerRef = useRef(null);
  const suppressClickRef = useRef(false);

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
    startRef.current = { x: touch.clientX, y: touch.clientY, active: true };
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
      startRef.current.active = false;
    }
  };

  const finishTouch = () => {
    clearLongPress();
    startRef.current = { x: 0, y: 0, active: false };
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
    <div className={`relative rounded-2xl group ${className}`}>
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={finishTouch}
        onTouchCancel={finishTouch}
        onClickCapture={handleClickCapture}
        onContextMenu={handleContextMenu}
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
