import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BarChart3, PieChart } from 'lucide-react';
import { usePrivacy } from '../context/PrivacyContext';
import { rupiah } from '../lib/financeDataV35';
import { buildSevenDaySpendingSeries, buildTopExpenseCategories } from '../lib/uiEnhancementsV40';
import CategoryIcon from './CategoryIcon';
import { GlassSkeletonBlock } from './GlassSkeletonV40';

const SEGMENT_COLORS = [
  '#0f172a',
  '#0284c7',
  '#059669',
  '#d97706',
  '#94a3b8',
];

const SEGMENT_COLORS_DARK = [
  '#e2e8f0',
  '#38bdf8',
  '#34d399',
  '#fbbf24',
  '#64748b',
];

export default function DashboardMiniAnalyticsV40({
  transactions = [],
  scopeTransactions = [],
  scopeLabel = 'Semua waktu',
  loading = false,
}) {
  usePrivacy();
  const [selectedDayIndex, setSelectedDayIndex] = useState(6);

  const series = useMemo(() => buildSevenDaySpendingSeries(transactions, new Date()), [transactions]);
  const maxExpense = useMemo(
    () => Math.max(1, ...series.map((day) => day.expense)),
    [series]
  );
  const sevenDayTotal = useMemo(
    () => series.reduce((sum, day) => sum + day.expense, 0),
    [series]
  );
  const sevenDayAvg = Math.round(sevenDayTotal / 7);
  const activeDay = series[Math.min(Math.max(selectedDayIndex, 0), series.length - 1)] || null;

  const topCategories = useMemo(
    () => buildTopExpenseCategories(scopeTransactions, 4),
    [scopeTransactions]
  );

  const isDark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  const palette = isDark ? SEGMENT_COLORS_DARK : SEGMENT_COLORS;

  if (loading) {
    return (
      <section className="grid md:grid-cols-2 gap-5 mb-5" aria-label="Memuat analitik ringkas">
        <div className="liquid-nav rounded-[2.2rem] p-5 md:p-6 space-y-4">
          <GlassSkeletonBlock className="h-4 w-36 rounded-full" />
          <GlassSkeletonBlock className="h-28 w-full rounded-2xl" />
        </div>
        <div className="liquid-nav rounded-[2.2rem] p-5 md:p-6 space-y-3">
          <GlassSkeletonBlock className="h-4 w-40 rounded-full" />
          <GlassSkeletonBlock className="h-3 w-full rounded-full" />
          <GlassSkeletonBlock className="h-8 w-full rounded-xl" />
          <GlassSkeletonBlock className="h-8 w-5/6 rounded-xl" />
        </div>
      </section>
    );
  }

  return (
    <section className="grid md:grid-cols-2 gap-5 mb-5" aria-label="Analitik ringkas dashboard">
      {/* 7-day spending sparkline */}
      <div className="liquid-nav rounded-[2.2rem] p-5 md:p-6 flex flex-col justify-between">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-[0.15em] text-slate-500 dark:text-slate-400">
              Ritme 7 hari terakhir
            </p>
            <h2 className="text-lg font-semibold mt-0.5">Tren pengeluaran</h2>
          </div>
          <span className="w-9 h-9 rounded-2xl bg-slate-900/[0.05] dark:bg-white/[0.07] text-slate-700 dark:text-slate-200 inline-flex items-center justify-center shrink-0">
            <BarChart3 size={17} aria-hidden="true" />
          </span>
        </div>

        {/* Selected day readout */}
        <div className="flex items-baseline justify-between gap-3 pb-3 mb-3 border-b border-slate-200/70 dark:border-white/10">
          <div className="min-w-0">
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {activeDay
                ? `${activeDay.shortLabel}, ${activeDay.date} · ${activeDay.count} transaksi`
                : '7 hari terakhir'}
            </p>
            <p className="lf-money text-xl font-semibold tracking-[-0.03em] text-slate-900 dark:text-white mt-0.5">
              {rupiah(activeDay?.expense || 0)}
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className="text-[10px] uppercase tracking-wider text-slate-400">Rata-rata/hari</p>
            <p className="lf-money text-xs font-semibold text-slate-700 dark:text-slate-200 mt-0.5">
              {rupiah(sevenDayAvg)}
            </p>
          </div>
        </div>

        {/* Interactive 7-bar sparkline */}
        <div className="grid grid-cols-7 gap-2 items-end h-28 pt-2" role="group" aria-label="Pengeluaran harian 7 hari terakhir">
          {series.map((day, idx) => {
            const active = idx === selectedDayIndex;
            const heightPct = day.expense > 0 ? Math.max(12, Math.round((day.expense / maxExpense) * 100)) : 5;
            return (
              <button
                key={day.date}
                type="button"
                onClick={() => setSelectedDayIndex(idx)}
                onMouseEnter={() => setSelectedDayIndex(idx)}
                aria-pressed={active}
                aria-label={`${day.shortLabel} ${day.date}: ${rupiah(day.expense)}`}
                className="h-full flex flex-col items-center justify-end gap-1.5 group focus-visible:outline-none"
              >
                <div className="w-full flex-1 flex items-end justify-center">
                  <div
                    className={`w-full max-w-[30px] rounded-xl transition-all duration-200 ${
                      day.expense === 0
                        ? active
                          ? 'bg-emerald-500/45'
                          : 'bg-emerald-500/25'
                        : active
                          ? 'bg-rose-500 shadow-sm'
                          : 'bg-slate-400/40 dark:bg-white/20 group-hover:bg-rose-400/70'
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
                <span
                  className={`text-[10px] font-semibold tabular-nums transition-colors ${
                    active ? 'text-slate-950 dark:text-white' : 'text-slate-400'
                  }`}
                >
                  {day.shortLabel}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-3 pt-2.5 border-t border-slate-200/60 dark:border-white/[0.08] flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span>Total 7 hari</span>
          <span className="lf-money font-semibold text-slate-800 dark:text-slate-100">{rupiah(sevenDayTotal)}</span>
        </div>
      </div>

      {/* Top expense categories */}
      <div className="liquid-nav rounded-[2.2rem] p-5 md:p-6 flex flex-col justify-between">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-[0.15em] text-slate-500 dark:text-slate-400">
              Porsi · {scopeLabel}
            </p>
            <h2 className="text-lg font-semibold mt-0.5">Top kategori pengeluaran</h2>
          </div>
          <span className="w-9 h-9 rounded-2xl bg-slate-900/[0.05] dark:bg-white/[0.07] text-slate-700 dark:text-slate-200 inline-flex items-center justify-center shrink-0">
            <PieChart size={17} aria-hidden="true" />
          </span>
        </div>

        {topCategories.items.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Belum ada pengeluaran pada periode ini.
          </div>
        ) : (
          <div className="flex-1 flex flex-col justify-between gap-4">
            {/* Multi-segment proportion bar */}
            <div className="h-3 rounded-full overflow-hidden flex gap-0.5 bg-slate-200/60 dark:bg-white/[0.06]" role="img" aria-label="Proporsi kategori pengeluaran">
              {topCategories.items.map((item, idx) => (
                <div
                  key={item.id}
                  style={{
                    width: `${Math.max(item.percent, 2)}%`,
                    backgroundColor: palette[idx % palette.length],
                  }}
                  title={`${item.name}: ${item.percent}%`}
                  className="h-full first:rounded-l-full last:rounded-r-full transition-all duration-300"
                />
              ))}
            </div>

            {/* Category breakdown rows */}
            <div className="divide-y divide-slate-200/60 dark:divide-white/[0.08]">
              {topCategories.items.map((item, idx) => {
                const isOthers = item.id === '__others__';
                const rowContent = (
                  <>
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: palette[idx % palette.length] }}
                        aria-hidden="true"
                      />
                      <span className="w-7 h-7 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.06] text-slate-700 dark:text-slate-200 inline-flex items-center justify-center shrink-0">
                        <CategoryIcon name={item.icon} size={13} />
                      </span>
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {item.name}
                      </span>
                    </div>
                    <div className="text-right shrink-0 pl-2">
                      <p className="lf-money text-xs font-semibold text-slate-900 dark:text-white">
                        {rupiah(item.amount)}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {item.percent}%
                      </p>
                    </div>
                  </>
                );

                return isOthers ? (
                  <div key={item.id} className="py-2.5 flex items-center justify-between gap-2">
                    {rowContent}
                  </div>
                ) : (
                  <Link
                    key={item.id}
                    to={`/rekap?q=${encodeURIComponent(item.name)}`}
                    className="py-2.5 px-1.5 -mx-1.5 rounded-xl flex items-center justify-between gap-2 hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.04] transition-colors"
                  >
                    {rowContent}
                  </Link>
                );
              })}
            </div>

            <Link
              to="/rekap"
              className="inline-flex items-center justify-between pt-2 border-t border-slate-200/60 dark:border-white/[0.08] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white"
            >
              <span>Lihat rincian lengkap</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}
