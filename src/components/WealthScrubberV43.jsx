import { useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import { usePrivacy } from '../context/PrivacyContext';
import { rupiah } from '../lib/financeDataV35';
import { triggerLightHaptic } from '../lib/iosMotionV42';
import {
  buildScrubberSvgGeometry,
  buildWealthTimeline,
  findNearestPointIndex,
  SCRUBBER_RANGES,
} from '../lib/wealthScrubberV43';
import AnimatedNumberV40 from './AnimatedNumberV40';

const SVG_WIDTH = 640;
const SVG_HEIGHT = 208;
const PAD_X = 12;
const PAD_Y = 20;

function formatShortDate(iso) {
  if (!iso) return '-';
  try {
    return format(parseISO(iso), 'd MMM yyyy', { locale: idLocale });
  } catch {
    return iso;
  }
}

export default function WealthScrubberV43({
  wallets = [],
  transactions = [],
  initialRange = '30d',
  onOpenTxDetail,
  onSelectDate,
  className = 'mb-5',
}) {
  usePrivacy();
  const rawUid = useId();
  const gradId = `lf-scrubber-grad-${rawUid.replace(/:/g, '')}`;
  const svgRef = useRef(null);
  const lastIndexRef = useRef(-1);

  const [rangeKey, setRangeKey] = useState(initialRange);
  const [scrubIndex, setScrubIndex] = useState(null);
  const [isScrubbing, setIsScrubbing] = useState(false);

  const timeline = useMemo(
    () => buildWealthTimeline({ wallets, transactions, rangeKey }),
    [wallets, transactions, rangeKey]
  );

  const geometry = useMemo(
    () => buildScrubberSvgGeometry(timeline.points, { width: SVG_WIDTH, height: SVG_HEIGHT, padX: PAD_X, padY: PAD_Y }),
    [timeline.points]
  );

  const lastIdx = Math.max(0, timeline.points.length - 1);
  const activeIdx = scrubIndex != null && scrubIndex >= 0 && scrubIndex <= lastIdx ? scrubIndex : lastIdx;
  const activePoint = timeline.points[activeIdx] || null;
  const activeCoord = geometry.coords[activeIdx] || null;

  const activeDelta = activePoint ? activePoint.balance - timeline.startBalance : timeline.delta;
  const activeDeltaPercent = timeline.startBalance !== 0
    ? (activeDelta / Math.abs(timeline.startBalance)) * 100
    : (activeDelta === 0 ? 0 : 100);
  const isUp = activeDelta >= 0;
  const strokeColor = isUp ? '#10b981' : '#f43f5e';
  const fillStopColor = isUp ? '#10b981' : '#f43f5e';

  const updateIndexFromClientX = (clientX) => {
    const svgEl = svgRef.current;
    if (!svgEl || geometry.coords.length === 0) return;
    const rect = svgEl.getBoundingClientRect();
    const nextIdx = findNearestPointIndex(geometry.coords, clientX, rect);
    if (nextIdx !== lastIndexRef.current) {
      if (nextIdx === timeline.peakIndex || nextIdx === timeline.troughIndex) {
        triggerLightHaptic(10);
      }
      lastIndexRef.current = nextIdx;
      setScrubIndex(nextIdx);
    }
  };

  const handlePointerDown = (event) => {
    setIsScrubbing(true);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ignore pointer capture issues on older browsers
    }
    updateIndexFromClientX(event.clientX);
  };

  const handlePointerMove = (event) => {
    if (isScrubbing || event.pointerType === 'mouse') {
      updateIndexFromClientX(event.clientX);
    }
  };

  const handlePointerEnd = () => {
    setIsScrubbing(false);
    lastIndexRef.current = -1;
  };

  const handleKeyDown = (event) => {
    if (timeline.points.length <= 1) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setScrubIndex(Math.max(0, activeIdx - 1));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      setScrubIndex(Math.min(lastIdx, activeIdx + 1));
    } else if (event.key === 'Home') {
      event.preventDefault();
      setScrubIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setScrubIndex(lastIdx);
    }
  };

  const rangeMeta = SCRUBBER_RANGES.find((r) => r.key === rangeKey) || SCRUBBER_RANGES[1];
  const isShowingToday = activeIdx === lastIdx;

  return (
    <section
      className={`liquid-nav rounded-[2.2rem] p-5 md:p-7 lf-density-card ${className}`}
      aria-label="Time-Machine Saldo"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-[0.16em] font-semibold text-slate-500 dark:text-slate-400">
            Time-Machine Saldo · {isShowingToday ? 'Hari ini' : formatShortDate(activePoint?.date)}
          </p>
          <p className="lf-money text-[clamp(1.75rem,6.5vw,2.6rem)] leading-tight font-semibold tracking-[-0.045em] text-slate-900 dark:text-white mt-1.5 tabular-nums">
            <AnimatedNumberV40 value={activePoint ? activePoint.balance : timeline.endBalance} />
          </p>
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold tabular-nums ${
                isUp
                  ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
              }`}
            >
              {isUp ? <TrendingUp size={13} aria-hidden="true" /> : <TrendingDown size={13} aria-hidden="true" />}
              <span>
                {activeDelta >= 0 ? '+' : '-'}{rupiah(Math.abs(activeDelta))}
              </span>
              <span className="opacity-80">
                ({activeDelta >= 0 ? '+' : ''}{activeDeltaPercent.toFixed(1).replace('.', ',')}%)
              </span>
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {isShowingToday ? rangeMeta.description : `Dibanding ${formatShortDate(timeline.points[0]?.date)}`}
            </span>
          </div>
        </div>

        <div
          className="inline-flex self-start liquid-nav-pill rounded-2xl p-1 gap-1 shrink-0"
          data-no-tab-swipe="true"
          role="group"
          aria-label="Rentang waktu Time-Machine Saldo"
        >
          {SCRUBBER_RANGES.map((item) => {
            const active = rangeKey === item.key;
            return (
              <button
                key={item.key}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setRangeKey(item.key);
                  setScrubIndex(null);
                  lastIndexRef.current = -1;
                }}
                className={`min-h-[36px] min-w-[42px] px-3 rounded-xl text-xs font-semibold transition ${
                  active
                    ? 'liquid-primary text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrubbing Surface */}
      <div
        className="mt-5 relative select-none touch-none cursor-crosshair rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-500/60"
        data-no-tab-swipe="true"
        role="slider"
        tabIndex={0}
        aria-label="Geser untuk melihat histori saldo harian"
        aria-valuemin={0}
        aria-valuemax={lastIdx}
        aria-valuenow={activeIdx}
        aria-valuetext={`${formatShortDate(activePoint?.date)}, saldo ${rupiah(activePoint?.balance || 0)}`}
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onPointerLeave={handlePointerEnd}
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
          className="w-full h-[185px] sm:h-[215px] overflow-visible"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={fillStopColor} stopOpacity="0.26" />
              <stop offset="100%" stopColor={fillStopColor} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Reference baseline for starting balance */}
          <line
            x1={PAD_X}
            y1={geometry.baselineY}
            x2={SVG_WIDTH - PAD_X}
            y2={geometry.baselineY}
            stroke="currentColor"
            strokeOpacity="0.16"
            strokeDasharray="4 6"
            strokeWidth="1.25"
            className="text-slate-500 dark:text-slate-400"
          />

          {/* Area fill */}
          {geometry.areaPath && (
            <path
              d={geometry.areaPath}
              fill={`url(#${gradId})`}
              style={{ transition: 'fill 180ms ease' }}
            />
          )}

          {/* Main trend line */}
          {geometry.linePath && (
            <path
              d={geometry.linePath}
              fill="none"
              stroke={strokeColor}
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ transition: 'stroke 180ms ease' }}
            />
          )}

          {/* Magnetic vertical crosshair & active point halo */}
          {activeCoord && (
            <>
              <line
                x1={activeCoord.x}
                y1={PAD_Y - 6}
                x2={activeCoord.x}
                y2={SVG_HEIGHT - PAD_Y + 4}
                stroke={strokeColor}
                strokeOpacity="0.45"
                strokeWidth="1.5"
                strokeDasharray="3 4"
              />
              <circle
                cx={activeCoord.x}
                cy={activeCoord.y}
                r="10"
                fill={strokeColor}
                fillOpacity="0.18"
              />
              <circle
                cx={activeCoord.x}
                cy={activeCoord.y}
                r="5"
                fill={strokeColor}
                stroke="#ffffff"
                strokeWidth="2.2"
              />
            </>
          )}
        </svg>

        <div className="flex items-center justify-between text-[10.5px] font-medium text-slate-500 dark:text-slate-400 px-1 mt-1 tabular-nums">
          <span>{formatShortDate(timeline.points[0]?.date)}</span>
          <span className="hidden sm:inline text-slate-400 dark:text-slate-500">
            Geser kiri/kanan pada grafik untuk menjelajah tanggal
          </span>
          <span>{formatShortDate(timeline.points[lastIdx]?.date)}</span>
        </div>
      </div>

      {/* Selected Day Detail Bar */}
      {activePoint && (
        <div className="mt-4 pt-4 border-t border-slate-200/70 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 min-w-0">
            <div className="flex items-center gap-1.5 text-xs">
              <span className="w-6 h-6 rounded-lg bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 inline-flex items-center justify-center">
                <ArrowUpRight size={13} aria-hidden="true" />
              </span>
              <span className="text-slate-500 dark:text-slate-400">Masuk:</span>
              <span className="lf-money font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                {rupiah(activePoint.income)}
              </span>
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <span className="w-6 h-6 rounded-lg bg-rose-500/12 text-rose-700 dark:text-rose-300 inline-flex items-center justify-center">
                <ArrowDownRight size={13} aria-hidden="true" />
              </span>
              <span className="text-slate-500 dark:text-slate-400">Keluar:</span>
              <span className="lf-money font-semibold text-rose-600 dark:text-rose-300 tabular-nums">
                {rupiah(activePoint.expense)}
              </span>
            </div>

            {activePoint.topTx && (
              <button
                type="button"
                onClick={() => onOpenTxDetail?.(activePoint.topTx.raw)}
                disabled={!onOpenTxDetail}
                className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-200 hover:underline underline-offset-4 disabled:no-underline min-w-0 max-w-full"
              >
                <Sparkles size={12} className="text-slate-500 shrink-0" aria-hidden="true" />
                <span className="truncate max-w-[180px] sm:max-w-[240px]">
                  Terbesar: <strong>{activePoint.topTx.description}</strong>
                </span>
                <span className="lf-money font-semibold shrink-0 tabular-nums">
                  ({rupiah(activePoint.topTx.amount)})
                </span>
              </button>
            )}

            {!activePoint.topTx && (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Tidak ada transaksi tercatat pada tanggal ini
              </span>
            )}
          </div>

          {onSelectDate ? (
            <button
              type="button"
              onClick={() => onSelectDate(activePoint.date)}
              className="self-start sm:self-auto shrink-0 min-h-[38px] px-3.5 rounded-xl liquid-nav-pill text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 hover:bg-white/85 dark:hover:bg-white/15 transition"
            >
              <span>Filter hari ini</span>
              <ArrowRight size={13} aria-hidden="true" />
            </button>
          ) : (
            <Link
              to={`/rekap?date=${encodeURIComponent(activePoint.date)}`}
              className="self-start sm:self-auto shrink-0 min-h-[38px] px-3.5 rounded-xl liquid-nav-pill text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 hover:bg-white/85 dark:hover:bg-white/15 transition"
            >
              <span>Lihat hari ini</span>
              <ArrowRight size={13} aria-hidden="true" />
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
