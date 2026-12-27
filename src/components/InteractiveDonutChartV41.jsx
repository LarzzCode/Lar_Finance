import { useMemo, useState } from 'react';
import { Check, X } from 'lucide-react';
import { usePrivacy } from '../context/PrivacyContext';
import { rupiah } from '../lib/financeDataV35';
import { buildCategoryDonutData } from '../lib/visualAnalyticsV41';
import AnimatedNumberV40 from './AnimatedNumberV40';

export default function InteractiveDonutChartV41({
  transactions = [],
  mode = 'expense',
  onModeChange,
  selectedCategoryName = '',
  onSelectCategory,
  allowModeToggle = true,
}) {
  usePrivacy();
  const [hoveredKey, setHoveredKey] = useState('');

  const donut = useMemo(
    () => buildCategoryDonutData(transactions, { mode, maxSlices: 7 }),
    [transactions, mode]
  );

  const focusedSlice = useMemo(() => {
    const key = hoveredKey || selectedCategoryName;
    if (!key) return null;
    return donut.slices.find((slice) => slice.name === key || slice.key === key) || null;
  }, [donut.slices, hoveredKey, selectedCategoryName]);

  const handleSliceClick = (slice) => {
    if (!onSelectCategory) return;
    if (slice.isOther) return;
    const isSame = selectedCategoryName === slice.name;
    onSelectCategory(isSame ? null : { name: slice.name, type: mode, id: slice.categoryId });
  };

  return (
    <div className="liquid-nav rounded-[2.2rem] p-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div>
          <p className="text-[10px] uppercase tracking-[0.15em] font-medium text-slate-500 dark:text-slate-400">
            Donat Interaktif · Click-to-Filter
          </p>
          <h2 className="text-lg md:text-xl font-semibold mt-1">
            Proporsi {mode === 'income' ? 'pemasukan' : 'pengeluaran'}
          </h2>
        </div>

        <div className="flex items-center gap-2">
          {selectedCategoryName && (
            <button
              type="button"
              onClick={() => onSelectCategory?.(null)}
              className="min-h-[34px] px-2.5 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 text-[11px] font-semibold inline-flex items-center gap-1"
            >
              <span>{selectedCategoryName}</span>
              <X size={12} aria-hidden="true" />
            </button>
          )}
          {allowModeToggle && onModeChange && (
            <div className="inline-flex liquid-nav-pill rounded-xl p-0.5 gap-0.5">
              <button
                type="button"
                onClick={() => onModeChange('expense')}
                className={`min-h-[32px] px-3 rounded-lg text-[11px] font-semibold transition ${
                  mode === 'expense'
                    ? 'liquid-primary text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Keluar
              </button>
              <button
                type="button"
                onClick={() => onModeChange('income')}
                className={`min-h-[32px] px-3 rounded-lg text-[11px] font-semibold transition ${
                  mode === 'income'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Masuk
              </button>
            </div>
          )}
        </div>
      </div>

      {!donut.slices.length ? (
        <div className="py-14 text-center text-sm text-slate-400">
          {mode === 'income' ? 'Belum ada transaksi pemasukan di rentang ini.' : 'Belum ada transaksi pengeluaran di rentang ini.'}
        </div>
      ) : (
        <div className="grid md:grid-cols-[240px_1fr] gap-6 items-center">
          {/* Interactive SVG Donut */}
          <div className="relative mx-auto w-[220px] h-[220px] sm:w-[236px] sm:h-[236px]">
            <svg
              viewBox="0 0 220 220"
              className="w-full h-full overflow-visible"
              role="img"
              aria-label={`Grafik donat ${mode === 'income' ? 'pemasukan' : 'pengeluaran'} berdasarkan kategori`}
            >
              {donut.slices.map((slice) => {
                const isSelected = selectedCategoryName === slice.name;
                const isHovered = hoveredKey === slice.key;
                const isEmphasized = isSelected || isHovered;
                const hasAnyFocus = Boolean(hoveredKey || selectedCategoryName);
                const opacity = hasAnyFocus && !isEmphasized ? 0.36 : 1;

                return (
                  <path
                    key={slice.key}
                    d={slice.pathD}
                    fill={slice.color}
                    fillOpacity={opacity}
                    transform={isEmphasized ? `translate(${slice.popOffset.dx}, ${slice.popOffset.dy})` : undefined}
                    onMouseEnter={() => setHoveredKey(slice.key)}
                    onMouseLeave={() => setHoveredKey('')}
                    onClick={() => handleSliceClick(slice)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleSliceClick(slice);
                      }
                    }}
                    role={slice.isOther ? undefined : 'button'}
                    tabIndex={slice.isOther ? undefined : 0}
                    aria-label={`${slice.name}: ${Math.round(slice.percent)}%, ${rupiah(slice.amount)}`}
                    className={`transition-all duration-200 motion-reduce:transition-none ${
                      slice.isOther ? 'cursor-default' : 'cursor-pointer focus:outline-none'
                    }`}
                  />
                );
              })}
            </svg>

            {/* Center readout */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-6">
              <p className="text-[10px] uppercase tracking-[0.12em] font-semibold text-slate-500 dark:text-slate-400 truncate max-w-[116px]">
                {focusedSlice ? focusedSlice.name : (mode === 'income' ? 'Total Masuk' : 'Total Keluar')}
              </p>
              <p className="lf-money text-base sm:text-lg font-semibold tracking-[-0.03em] text-slate-900 dark:text-white mt-0.5 tabular-nums leading-tight">
                {focusedSlice ? rupiah(focusedSlice.amount) : <AnimatedNumberV40 value={donut.total} />}
              </p>
              <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {focusedSlice
                  ? `${focusedSlice.percent.toFixed(1)}% · ${focusedSlice.count} tx`
                  : `${donut.count} transaksi`}
              </p>
            </div>
          </div>

          {/* Interactive Legend List */}
          <div className="space-y-1.5">
            {donut.slices.map((slice) => {
              const isSelected = selectedCategoryName === slice.name;
              const isHovered = hoveredKey === slice.key;
              return (
                <button
                  key={slice.key}
                  type="button"
                  disabled={slice.isOther}
                  onMouseEnter={() => setHoveredKey(slice.key)}
                  onMouseLeave={() => setHoveredKey('')}
                  onClick={() => handleSliceClick(slice)}
                  className={`w-full min-h-[46px] rounded-2xl px-3.5 py-2 flex items-center justify-between gap-3 text-left border transition ${
                    isSelected
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 border-transparent shadow-sm'
                      : isHovered
                        ? 'bg-white/80 dark:bg-white/[.08] border-slate-300/60 dark:border-white/15'
                        : 'bg-white/40 dark:bg-white/[.03] border-slate-200/60 dark:border-white/10'
                  } ${slice.isOther ? 'opacity-80 cursor-default' : 'cursor-pointer'}`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: slice.color }}
                      aria-hidden="true"
                    />
                    <span className="text-xs sm:text-sm font-semibold truncate">{slice.name}</span>
                    {isSelected && <Check size={13} className="shrink-0" aria-hidden="true" />}
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                      isSelected
                        ? 'bg-white/20 dark:bg-slate-900/15'
                        : 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-600 dark:text-slate-300'
                    }`}>
                      {slice.percent.toFixed(1)}%
                    </span>
                    <span className="lf-money text-xs sm:text-sm font-semibold whitespace-nowrap">
                      {rupiah(slice.amount)}
                    </span>
                  </div>
                </button>
              );
            })}
            <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1.5 px-1">
              Ketuk irisan grafik atau kategori untuk memfilter daftar transaksi di bawah.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
