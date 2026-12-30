import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { usePrivacy } from '../context/PrivacyContext';
import { rupiah } from '../lib/financeDataV35';
import { computeScrubBucketIndex } from '../lib/iosCraftAndShieldV45';
import { triggerLightHaptic } from '../lib/iosMotionV42';

export default function TimelineScrubRailV45({
  buckets = [],
  activeKey = '',
  onScrubBucket,
  visible = true,
}) {
  usePrivacy();
  const railRef = useRef(null);
  const draggingRef = useRef(false);
  const lastBucketIdxRef = useRef(-1);
  const bucketsRef = useRef(buckets);
  const onScrubRef = useRef(onScrubBucket);

  const [scrubbing, setScrubbing] = useState(false);
  const [scrubRatio, setScrubRatio] = useState(0);
  const [scrubIndex, setScrubIndex] = useState(0);

  useEffect(() => {
    bucketsRef.current = buckets;
  }, [buckets]);

  useEffect(() => {
    onScrubRef.current = onScrubBucket;
  }, [onScrubBucket]);

  const activeIdx = useMemo(() => {
    if (!buckets.length) return 0;
    const found = buckets.findIndex((b) => b.key === activeKey);
    return found >= 0 ? found : 0;
  }, [buckets, activeKey]);

  const displayIdx = scrubbing ? scrubIndex : activeIdx;
  const displayRatio = scrubbing
    ? scrubRatio
    : buckets.length > 1
      ? displayIdx / (buckets.length - 1)
      : 0;
  const activeBucket = buckets[Math.max(0, Math.min(buckets.length - 1, displayIdx))] || null;

  useEffect(() => {
    const el = railRef.current;
    if (!el || !visible || buckets.length < 2) return undefined;

    const handleAtClientY = (clientY) => {
      const rect = el.getBoundingClientRect();
      if (!rect.height) return;
      const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      const list = bucketsRef.current;
      const idx = computeScrubBucketIndex(ratio, list.length);
      setScrubRatio(ratio);
      if (idx >= 0) {
        setScrubIndex(idx);
        if (idx !== lastBucketIdxRef.current) {
          lastBucketIdxRef.current = idx;
          triggerLightHaptic(7);
          onScrubRef.current?.(list[idx]);
        }
      }
    };

    const onTouchStart = (event) => {
      if (event.touches.length !== 1) return;
      draggingRef.current = true;
      lastBucketIdxRef.current = -1;
      setScrubbing(true);
      event.preventDefault();
      handleAtClientY(event.touches[0].clientY);
    };

    const onTouchMove = (event) => {
      if (!draggingRef.current || event.touches.length !== 1) return;
      event.preventDefault();
      handleAtClientY(event.touches[0].clientY);
    };

    const onTouchEnd = () => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      lastBucketIdxRef.current = -1;
      setScrubbing(false);
    };

    const onMouseDown = (event) => {
      if (event.button !== 0) return;
      draggingRef.current = true;
      lastBucketIdxRef.current = -1;
      setScrubbing(true);
      event.preventDefault();
      handleAtClientY(event.clientY);

      const onWindowMove = (moveEvent) => {
        if (!draggingRef.current) return;
        handleAtClientY(moveEvent.clientY);
      };
      const onWindowUp = () => {
        draggingRef.current = false;
        lastBucketIdxRef.current = -1;
        setScrubbing(false);
        window.removeEventListener('mousemove', onWindowMove);
        window.removeEventListener('mouseup', onWindowUp);
      };
      window.addEventListener('mousemove', onWindowMove);
      window.addEventListener('mouseup', onWindowUp);
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    el.addEventListener('mousedown', onMouseDown);

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
      el.removeEventListener('mousedown', onMouseDown);
    };
  }, [visible, buckets.length]);

  if (typeof document === 'undefined' || !visible || buckets.length < 2) {
    return null;
  }

  const maxTicks = Math.min(12, buckets.length);
  const hasMultiplePages = buckets.some((b) => b.page > 1);

  return createPortal(
    <div
      ref={railRef}
      data-no-tab-swipe="true"
      style={{ touchAction: 'none' }}
      role="slider"
      aria-label="Scrubber linimasa transaksi"
      aria-valuemin={1}
      aria-valuemax={buckets.length}
      aria-valuenow={displayIdx + 1}
      aria-valuetext={activeBucket?.fullLabel || ''}
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
          event.preventDefault();
          const next = Math.min(buckets.length - 1, activeIdx + 1);
          if (buckets[next]) {
            triggerLightHaptic(7);
            onScrubBucket?.(buckets[next]);
          }
        } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
          event.preventDefault();
          const prev = Math.max(0, activeIdx - 1);
          if (buckets[prev]) {
            triggerLightHaptic(7);
            onScrubBucket?.(buckets[prev]);
          }
        }
      }}
      className="lf-no-select fixed right-1 sm:right-2.5 top-1/2 -translate-y-1/2 z-[90] w-9 h-[min(52dvh,320px)] py-2 flex items-center justify-end cursor-ns-resize select-none"
    >
      {/* Visual Frosted Glass Track */}
      <div
        className={`relative h-full rounded-full backdrop-blur-md border transition-all duration-150 flex flex-col justify-between items-center py-2 ${
          scrubbing
            ? 'w-3 bg-slate-900/20 dark:bg-white/20 border-white/55 dark:border-white/25 shadow-lg'
            : 'w-2 bg-slate-900/10 dark:bg-white/12 border-white/35 dark:border-white/10'
        }`}
      >
        {Array.from({ length: maxTicks }, (_, idx) => (
          <span
            key={idx}
            aria-hidden="true"
            className="w-0.5 h-0.5 rounded-full bg-slate-700/35 dark:bg-white/40"
          />
        ))}

        {/* Active Thumb Indicator */}
        <span
          aria-hidden="true"
          style={{ top: `calc(${Math.round(displayRatio * 100)}% - 12px)` }}
          className={`absolute left-1/2 -translate-x-1/2 rounded-full bg-slate-900 dark:bg-white shadow-md transition-[width,height,transform] duration-100 ${
            scrubbing ? 'w-3.5 h-7' : 'w-2.5 h-6'
          }`}
        />
      </div>

      {/* Floating Frosted Glass Capsule Bubble while scrubbing */}
      <AnimatePresence>
        {scrubbing && activeBucket && (
          <motion.div
            key="scrub-bubble"
            initial={{ opacity: 0, x: 10, scale: 0.9 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 8, scale: 0.92 }}
            transition={{ type: 'spring', stiffness: 520, damping: 32 }}
            style={{
              top: `clamp(16px, calc(${Math.round(displayRatio * 100)}% - 26px), calc(100% - 58px))`,
              backgroundColor: 'rgba(9, 13, 24, 0.95)',
            }}
            className="pointer-events-none absolute right-10 rounded-2xl px-3.5 py-2 border border-white/15 text-[#ffffff] shadow-[0_14px_34px_rgba(2,6,23,0.45)] whitespace-nowrap"
          >
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold">{activeBucket.fullLabel}</span>
              {hasMultiplePages && (
                <span className="px-1.5 py-0.5 rounded-md bg-white/12 text-[10px] font-semibold tabular-nums text-slate-200">
                  Hal {activeBucket.page}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-[10px] text-slate-300 mt-0.5 tabular-nums">
              <span>{activeBucket.count} tx</span>
              <span>·</span>
              <span className={activeBucket.net < 0 ? 'text-rose-300 font-semibold' : 'text-emerald-300 font-semibold'}>
                {activeBucket.net >= 0 ? '+' : ''}{rupiah(activeBucket.net)}
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>,
    document.body,
  );
}
