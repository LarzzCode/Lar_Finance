import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, TrendingDown, TrendingUp } from 'lucide-react';
import { usePrivacy } from '../context/PrivacyContext';
import { rupiah } from '../lib/financeDataV35';
import {
  buildCoverFlowMonths,
  computeCoverFlowCardTransform,
} from '../lib/iosSpatialV44';
import { triggerLightHaptic } from '../lib/iosMotionV42';
import AnimatedNumberV40 from './AnimatedNumberV40';

const DRAG_PX_PER_CARD = 148;

export default function CoverFlowMonthCarouselV44({
  transactions = [],
  activeMonthKey = 'all',
  onSelectMonth,
  loading = false,
}) {
  usePrivacy();
  const cards = useMemo(() => buildCoverFlowMonths(transactions), [transactions]);

  const activeIdxFromProp = useMemo(() => {
    const idx = cards.findIndex((card) => card.key === activeMonthKey);
    return idx >= 0 ? idx : Math.max(0, cards.length - 1);
  }, [cards, activeMonthKey]);

  const [floatIndex, setFloatIndex] = useState(activeIdxFromProp);
  const [dragging, setDragging] = useState(false);

  const dragRef = useRef({
    active: false,
    startX: 0,
    startY: 0,
    startFloat: activeIdxFromProp,
    locked: null,
    lastDetent: activeIdxFromProp,
  });

  useEffect(() => {
    if (!dragging) {
      setFloatIndex(activeIdxFromProp);
      dragRef.current.lastDetent = activeIdxFromProp;
    }
  }, [activeIdxFromProp, dragging]);

  const selectIndex = (index) => {
    const clamped = Math.max(0, Math.min(cards.length - 1, index));
    setFloatIndex(clamped);
    const chosen = cards[clamped];
    if (chosen && chosen.key !== activeMonthKey) {
      triggerLightHaptic(8);
      onSelectMonth?.(chosen);
    }
  };

  const handlePointerDown = (event) => {
    if (loading || cards.length <= 1) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    dragRef.current = {
      active: true,
      startX: event.clientX,
      startY: event.clientY,
      startFloat: floatIndex,
      locked: null,
      lastDetent: Math.round(floatIndex),
    };
  };

  const handlePointerMove = (event) => {
    const d = dragRef.current;
    if (!d.active) return;
    const dx = event.clientX - d.startX;
    const dy = event.clientY - d.startY;

    if (d.locked === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.25) {
        d.locked = 'x';
        setDragging(true);
        try {
          event.currentTarget.setPointerCapture?.(event.pointerId);
        } catch {
          // Ignore unsupported capture
        }
      } else {
        d.locked = 'y';
        d.active = false;
        return;
      }
    }

    if (d.locked !== 'x') return;
    const rawNext = d.startFloat - dx / DRAG_PX_PER_CARD;
    const maxIdx = cards.length - 1;
    const clamped = Math.max(-0.28, Math.min(maxIdx + 0.28, rawNext));
    setFloatIndex(clamped);

    const detent = Math.max(0, Math.min(maxIdx, Math.round(clamped)));
    if (detent !== d.lastDetent) {
      d.lastDetent = detent;
      triggerLightHaptic(8);
    }
  };

  const finishDrag = () => {
    const d = dragRef.current;
    if (!d.active) return;
    const wasLockedX = d.locked === 'x';
    d.active = false;
    d.locked = null;
    setDragging(false);

    if (wasLockedX) {
      const snapped = Math.max(0, Math.min(cards.length - 1, Math.round(floatIndex)));
      selectIndex(snapped);
    }
  };

  const currentIndex = Math.max(0, Math.min(cards.length - 1, Math.round(floatIndex)));
  const currentCard = cards[currentIndex] || cards[cards.length - 1];

  return (
    <section
      aria-label="Timeline bulan 3D Cover Flow"
      className="liquid-nav rounded-[2rem] p-4 sm:p-5 mb-5 overflow-hidden"
    >
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
            3D Timeline
          </p>
          <h2 className="text-base sm:text-lg font-semibold truncate">
            {currentCard?.isAll ? 'Semua waktu' : `${currentCard?.label || ''} ${currentCard?.year || ''}`}
          </h2>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={loading || currentIndex <= 0}
            onClick={() => selectIndex(currentIndex - 1)}
            aria-label="Bulan sebelumnya"
            className="w-10 h-10 rounded-full liquid-nav-pill inline-flex items-center justify-center text-slate-700 dark:text-slate-200 disabled:opacity-30 transition"
          >
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={loading || currentIndex >= cards.length - 1}
            onClick={() => selectIndex(currentIndex + 1)}
            aria-label="Bulan berikutnya"
            className="w-10 h-10 rounded-full liquid-nav-pill inline-flex items-center justify-center text-slate-700 dark:text-slate-200 disabled:opacity-30 transition"
          >
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* 3D Cover Flow Stage */}
      <div
        data-no-tab-swipe="true"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        className="lf-no-select relative h-[176px] touch-pan-y cursor-grab active:cursor-grabbing"
        style={{ perspective: 1100 }}
      >
        <div className="absolute inset-0 flex items-center justify-center" style={{ transformStyle: 'preserve-3d' }}>
          {cards.map((card, idx) => {
            const offset = idx - floatIndex;
            const tf = computeCoverFlowCardTransform(offset);
            if (!tf.visible) return null;

            const isCentered = Math.abs(offset) < 0.45;
            const deltaPct = card.expenseDeltaPct;
            const hasDelta = deltaPct !== null && Number.isFinite(deltaPct);

            return (
              <button
                key={card.key}
                type="button"
                aria-pressed={card.key === activeMonthKey}
                onClick={() => {
                  if (!dragging) selectIndex(idx);
                }}
                style={{
                  transform: `translate3d(${tf.x}px, 0, ${tf.z}px) rotateY(${tf.rotateY}deg) scale(${tf.scale})`,
                  opacity: tf.opacity,
                  zIndex: tf.zIndex,
                  transition: dragging
                    ? 'none'
                    : 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease',
                  backgroundColor: isCentered ? 'rgba(9, 13, 24, 0.95)' : undefined,
                }}
                className={`absolute w-[236px] sm:w-[258px] h-[156px] rounded-[1.75rem] p-4 text-left flex flex-col justify-between overflow-hidden ${
                  isCentered
                    ? 'bg-[#090d18]/[0.95] text-[#ffffff] border border-white/20 shadow-[0_20px_48px_rgba(2,6,23,0.34)]'
                    : 'bg-white/80 dark:bg-white/[0.06] text-slate-900 dark:text-slate-100 border border-slate-200/80 dark:border-white/12 backdrop-blur-md shadow-[0_10px_28px_rgba(15,23,42,0.10)]'
                }`}
              >
                {isCentered && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/40 to-transparent"
                  />
                )}

                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className={`text-sm font-semibold truncate ${isCentered ? 'text-[#ffffff]' : ''}`}>
                      {card.label}
                    </p>
                    <p className={`text-[10.5px] tabular-nums ${isCentered ? 'text-white/60' : 'text-slate-500 dark:text-slate-400'}`}>
                      {card.isAll ? `${card.count} transaksi total` : `${card.year} · ${card.count} trx`}
                    </p>
                  </div>

                  {hasDelta && (
                    <span
                      className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-semibold tabular-nums shrink-0 ${
                        deltaPct <= 0
                          ? isCentered
                            ? 'bg-emerald-400/18 text-emerald-300'
                            : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                          : isCentered
                            ? 'bg-rose-400/18 text-rose-300'
                            : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {deltaPct <= 0
                        ? <TrendingDown size={11} aria-hidden="true" />
                        : <TrendingUp size={11} aria-hidden="true" />}
                      {Math.abs(deltaPct)}%
                    </span>
                  )}
                </div>

                <div>
                  <p className={`text-[9.5px] uppercase tracking-[0.14em] ${isCentered ? 'text-white/55' : 'text-slate-500 dark:text-slate-400'}`}>
                    Net arus kas
                  </p>
                  <p className={`lf-money text-xl sm:text-[1.4rem] font-semibold tracking-[-0.03em] mt-0.5 tabular-nums truncate ${
                    card.net < 0
                      ? isCentered ? 'text-rose-300' : 'text-rose-500'
                      : isCentered ? 'text-[#ffffff]' : 'text-slate-900 dark:text-white'
                  }`}
                  >
                    {loading ? '…' : isCentered ? <AnimatedNumberV40 value={card.net} /> : rupiah(card.net)}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-current/10 text-[10.5px] tabular-nums">
                  <div className="min-w-0 truncate">
                    <span className={isCentered ? 'text-emerald-300 font-semibold' : 'text-emerald-600 dark:text-emerald-300 font-semibold'}>
                      +{rupiah(card.income)}
                    </span>
                  </div>
                  <div className="min-w-0 truncate text-right">
                    <span className={isCentered ? 'text-rose-300 font-semibold' : 'text-rose-500 font-semibold'}>
                      -{rupiah(card.expense)}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Compact indicator rail */}
      <div className="flex items-center justify-center gap-1.5 mt-2 overflow-x-auto pb-0.5">
        {cards.map((card, idx) => {
          const isCurrent = idx === currentIndex;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => selectIndex(idx)}
              aria-label={`Pilih ${card.isAll ? 'Semua waktu' : `${card.label} ${card.year}`}`}
              className={`h-1.5 rounded-full transition-all shrink-0 ${
                isCurrent
                  ? 'w-5 bg-slate-900 dark:bg-white'
                  : 'w-1.5 bg-slate-400/45 dark:bg-white/25 hover:bg-slate-600/60 dark:hover:bg-white/45'
              }`}
            />
          );
        })}
      </div>
    </section>
  );
}
