import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDownRight,
  ArrowRightLeft,
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CirclePlus,
  Leaf,
  Repeat2,
  X,
} from 'lucide-react';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isBefore,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import { id } from 'date-fns/locale';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { usePrivacy } from '../context/PrivacyContext';
import { fetchAllUserRows, rupiah } from '../lib/financeDataV35';
import { computeCalendarHeatmapStats, UI_EVENTS } from '../lib/uiEnhancementsV40';
import AnimatedNumberV40 from '../components/AnimatedNumberV40';
import CategoryIcon from '../components/CategoryIcon';
import { GlassSkeletonBlock } from '../components/GlassSkeletonV40';

const dueDateForMonth = (day, monthDate) => {
  const last = endOfMonth(monthDate).getDate();
  return new Date(monthDate.getFullYear(), monthDate.getMonth(), Math.min(Number(day || 1), last));
};

const HEAT_CELL_CLASS = {
  0: 'border-white/50 dark:border-white/10 bg-white/25 dark:bg-white/[0.02] hover:bg-white/50 dark:hover:bg-white/[0.05]',
  1: 'border-amber-500/20 bg-amber-500/[0.08] dark:bg-amber-500/[0.10] hover:bg-amber-500/[0.14]',
  2: 'border-orange-500/25 bg-orange-500/[0.13] dark:bg-orange-500/[0.15] hover:bg-orange-500/[0.20]',
  3: 'border-rose-500/28 bg-rose-500/[0.17] dark:bg-rose-500/[0.20] hover:bg-rose-500/[0.24]',
  4: 'border-rose-500/40 bg-rose-500/[0.28] dark:bg-rose-500/[0.32] hover:bg-rose-500/[0.34]',
};

const NO_SPEND_CELL_CLASS = 'border-emerald-500/22 bg-emerald-500/[0.08] dark:bg-emerald-500/[0.11] hover:bg-emerald-500/[0.14]';

export default function CalendarV32() {
  const { user } = useAuth();
  usePrivacy();
  const userId = user?.id;

  const [currentDate, setCurrentDate] = useState(new Date());
  const [transactions, setTransactions] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [recurring, setRecurring] = useState([]);
  const [selectedDate, setSelectedDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!userId) return;
    if (!silent) setLoading(true);
    const start = format(startOfMonth(currentDate), 'yyyy-MM-dd');
    const end = format(endOfMonth(currentDate), 'yyyy-MM-dd');
    const [txRes, transferRes, recurringRes] = await Promise.all([
      fetchAllUserRows(() => supabase
        .from('transactions')
        .select('id, amount, transaction_date, description, categories(name,type,icon), wallets(name)')
        .eq('user_id', userId)
        .gte('transaction_date', start)
        .lte('transaction_date', end)
        .order('transaction_date')
        .order('id')),
      fetchAllUserRows(() => supabase
        .from('transfers')
        .select('id, amount, transfer_date, note, from_wallet:wallets!transfers_from_wallet_id_fkey(name), to_wallet:wallets!transfers_to_wallet_id_fkey(name)')
        .eq('user_id', userId)
        .gte('transfer_date', start)
        .lte('transfer_date', end)
        .order('transfer_date')
        .order('id')),
      supabase
        .from('recurring_transactions')
        .select('id, name, type, amount, day_of_month, is_active, last_posted_month, categories(name), wallets(name)')
        .eq('user_id', userId)
        .eq('is_active', true)
        .order('day_of_month'),
    ]);
    const error = txRes.error || transferRes.error || recurringRes.error;
    if (error) toast.error(error.message || 'Gagal memuat kalender');
    setTransactions(txRes.data || []);
    setTransfers(transferRes.data || []);
    setRecurring(recurringRes.data || []);
    setLoading(false);
  }, [userId, currentDate]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const refresh = () => load({ silent: true });
    window.addEventListener(UI_EVENTS.TRANSACTIONS_CHANGED, refresh);
    return () => window.removeEventListener(UI_EVENTS.TRANSACTIONS_CHANGED, refresh);
  }, [load]);

  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(currentDate), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(currentDate), { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end });
  }, [currentDate]);
  const monthKey = format(startOfMonth(currentDate), 'yyyy-MM-dd');
  const today = format(new Date(), 'yyyy-MM-dd');
  const isCurrentMonthView = isSameMonth(currentDate, new Date());
  const showRecurring = !isBefore(startOfMonth(currentDate), startOfMonth(new Date()));

  const byDay = useMemo(() => {
    const map = {};
    const ensure = (key) => {
      if (!map[key]) map[key] = { income: 0, expense: 0, transfers: 0, transactions: [], transferItems: [], recurringItems: [] };
      return map[key];
    };
    transactions.forEach((tx) => {
      const item = ensure(tx.transaction_date);
      const amount = Number(tx.amount || 0);
      if (tx.categories?.type === 'income') item.income += amount;
      else item.expense += amount;
      item.transactions.push(tx);
    });
    transfers.forEach((transfer) => {
      const item = ensure(transfer.transfer_date);
      item.transfers += Number(transfer.amount || 0);
      item.transferItems.push(transfer);
    });
    if (showRecurring) {
      recurring.forEach((item) => {
        const key = format(dueDateForMonth(item.day_of_month, currentDate), 'yyyy-MM-dd');
        ensure(key).recurringItems.push({ ...item, posted: item.last_posted_month === monthKey });
      });
    }
    return map;
  }, [transactions, transfers, recurring, currentDate, monthKey, showRecurring]);

  const heatmap = useMemo(
    () => computeCalendarHeatmapStats(days, byDay, currentDate, today),
    [days, byDay, currentDate, today]
  );

  const summary = useMemo(() => transactions.reduce((acc, tx) => {
    const amount = Number(tx.amount || 0);
    if (tx.categories?.type === 'income') acc.income += amount;
    else acc.expense += amount;
    return acc;
  }, { income: 0, expense: 0 }), [transactions]);

  const selected = byDay[selectedDate] || {
    income: 0,
    expense: 0,
    transfers: 0,
    transactions: [],
    transferItems: [],
    recurringItems: [],
  };
  const selectedDateObj = new Date(`${selectedDate}T00:00:00`);
  const selectedIsNoSpend = selectedDate <= today && selected.expense <= 0;

  const changeMonth = (direction) => {
    const next = direction > 0 ? addMonths(currentDate, 1) : subMonths(currentDate, 1);
    setCurrentDate(next);
    setSelectedDate(format(startOfMonth(next), 'yyyy-MM-dd'));
    setMobileSheetOpen(false);
  };

  const goToday = () => {
    const now = new Date();
    setCurrentDate(now);
    setSelectedDate(format(now, 'yyyy-MM-dd'));
    setMobileSheetOpen(false);
  };

  const handleSelectDate = (key) => {
    setSelectedDate(key);
    if (typeof window !== 'undefined' && window.innerWidth < 1280) {
      setMobileSheetOpen(true);
    }
  };

  const renderDetailContent = () => (
    <>
      <div className="grid grid-cols-2 gap-3 mb-5">
        <div className="rounded-2xl bg-emerald-500/[.08] border border-emerald-500/15 p-3">
          <p className="text-[10px] text-emerald-700 dark:text-emerald-300 uppercase tracking-wide">Masuk</p>
          <p className="lf-money text-sm font-semibold mt-1 text-emerald-700 dark:text-emerald-300">+{rupiah(selected.income)}</p>
        </div>
        <div className="rounded-2xl bg-rose-500/[.08] border border-rose-500/15 p-3">
          <p className="text-[10px] text-rose-600 dark:text-rose-300 uppercase tracking-wide">Keluar</p>
          <p className="lf-money text-sm font-semibold mt-1 text-rose-600 dark:text-rose-300">-{rupiah(selected.expense)}</p>
        </div>
      </div>

      {selectedIsNoSpend && (
        <div className="mb-4 rounded-2xl bg-emerald-500/[0.08] border border-emerald-500/20 px-3.5 py-2.5 flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          <Leaf size={14} aria-hidden="true" className="shrink-0" />
          <span>Hari hemat — tidak ada pengeluaran tercatat.</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          <GlassSkeletonBlock className="h-12 w-full rounded-2xl" />
          <GlassSkeletonBlock className="h-12 w-full rounded-2xl" />
        </div>
      ) : !selected.transactions.length && !selected.transferItems.length && !selected.recurringItems.length ? (
        <div className="py-10 text-center">
          <p className="text-sm text-slate-400">Tidak ada aktivitas di tanggal ini.</p>
          <Link
            to="/input"
            onClick={() => setMobileSheetOpen(false)}
            className="inline-flex items-center gap-1.5 mt-3 text-xs font-semibold text-slate-800 dark:text-slate-100 underline underline-offset-4"
          >
            <CirclePlus size={14} aria-hidden="true" /> Catat transaksi
          </Link>
        </div>
      ) : (
        <div className="divide-y divide-slate-200/60 dark:divide-white/10">
          {selected.transactions.map((tx) => {
            const income = tx.categories?.type === 'income';
            return (
              <div key={`tx-${tx.id}`} className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      income
                        ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-500/12 text-rose-600 dark:text-rose-300'
                    }`}
                  >
                    <CategoryIcon
                      name={tx.categories?.icon}
                      fallback={income ? ArrowUpRight : ArrowDownRight}
                      size={15}
                    />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{tx.description || tx.categories?.name || 'Transaksi'}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {tx.categories?.name || 'Kategori'} · {tx.wallets?.name || 'Dompet'}
                    </p>
                  </div>
                </div>
                <p className={`lf-money text-xs sm:text-sm font-semibold whitespace-nowrap ${income ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-500'}`}>
                  {income ? '+' : '-'}{rupiah(tx.amount)}
                </p>
              </div>
            );
          })}

          {selected.transferItems.map((item) => (
            <div key={`transfer-${item.id}`} className="py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-sky-500/12 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                  <ArrowRightLeft size={15} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">
                    {item.from_wallet?.name || 'Dompet'} → {item.to_wallet?.name || 'Dompet'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Transfer · tidak masuk arus kas</p>
                </div>
              </div>
              <p className="lf-money text-xs sm:text-sm font-semibold text-sky-600 dark:text-sky-300 whitespace-nowrap">
                {rupiah(item.amount)}
              </p>
            </div>
          ))}

          {selected.recurringItems.map((item) => (
            <div key={`rec-${item.id}`} className="py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
                  <Repeat2 size={15} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{item.name}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Jadwal rutin · {item.posted ? 'sudah dicatat' : 'belum dicatat'}
                  </p>
                </div>
              </div>
              <p className={`lf-money text-xs sm:text-sm font-semibold whitespace-nowrap ${item.type === 'income' ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-500'}`}>
                {item.type === 'income' ? '+' : '-'}{rupiah(item.amount)}
              </p>
            </div>
          ))}
        </div>
      )}
    </>
  );

  return (
    <main className="min-h-screen pb-32 md:pb-16 pt-8 md:pt-32 text-slate-900 dark:text-slate-100">
      <div className="max-w-7xl mx-auto px-4 md:px-8">
        <header className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-5 mb-7">
          <div>
            <p className="text-[10px] uppercase tracking-[0.16em] text-slate-400">Calendar · Heatmap</p>
            <h1 className="text-[2rem] md:text-[2.7rem] font-semibold tracking-[-0.04em] mt-1">Kalender keuangan</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
              Warna sel menunjukkan intensitas belanja harian. Ketuk tanggal untuk membuka rinciannya.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
            {!isCurrentMonthView && (
              <button
                type="button"
                onClick={goToday}
                className="liquid-nav min-h-[44px] px-3.5 rounded-2xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white"
              >
                Bulan ini
              </button>
            )}
            <div className="liquid-nav inline-flex items-center rounded-2xl p-1">
              <button
                type="button"
                aria-label="Bulan sebelumnya"
                onClick={() => changeMonth(-1)}
                className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-slate-900/[0.05] dark:hover:bg-white/[.06]"
              >
                <ChevronLeft size={17} aria-hidden="true" />
              </button>
              <span className="min-w-[140px] text-center text-xs font-semibold uppercase tracking-wide">
                {format(currentDate, 'MMMM yyyy', { locale: id })}
              </span>
              <button
                type="button"
                aria-label="Bulan berikutnya"
                onClick={() => changeMonth(1)}
                className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-slate-900/[0.05] dark:hover:bg-white/[.06]"
              >
                <ChevronRight size={17} aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>

        {/* 4 Summary Cards including No-Spend Tracker */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
          <div className="liquid-nav rounded-[1.8rem] p-4 sm:p-5 lf-density-card">
            <p className="text-[10px] uppercase tracking-wide text-emerald-700 dark:text-emerald-400">Pemasukan</p>
            <p className="lf-money text-base sm:text-xl font-semibold mt-2 text-emerald-600 dark:text-emerald-300">
              {loading ? '…' : <AnimatedNumberV40 value={summary.income} prefix="+" />}
            </p>
          </div>
          <div className="liquid-nav rounded-[1.8rem] p-4 sm:p-5 lf-density-card">
            <p className="text-[10px] uppercase tracking-wide text-rose-500">Pengeluaran</p>
            <p className="lf-money text-base sm:text-xl font-semibold mt-2 text-rose-500 dark:text-rose-300">
              {loading ? '…' : <AnimatedNumberV40 value={summary.expense} prefix="-" />}
            </p>
          </div>
          <div className="liquid-nav rounded-[1.8rem] p-4 sm:p-5 lf-density-card">
            <p className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400">Net</p>
            <p className={`lf-money text-base sm:text-xl font-semibold mt-2 ${summary.income - summary.expense < 0 ? 'text-rose-500' : ''}`}>
              {loading ? '…' : <AnimatedNumberV40 value={summary.income - summary.expense} />}
            </p>
          </div>
          <div className="liquid-nav rounded-[1.8rem] p-4 sm:p-5 lf-density-card">
            <p className="text-[10px] uppercase tracking-wide text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
              <Leaf size={12} aria-hidden="true" /> Hari hemat
            </p>
            <p className="text-base sm:text-xl font-semibold mt-2 tabular-nums">
              {loading ? '…' : `${heatmap.noSpendDays}/${heatmap.elapsedDays} hari`}
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              Streak terbaik {heatmap.longestNoSpendStreak}h
            </p>
          </div>
        </section>

        <section className="grid xl:grid-cols-[1.35fr_.65fr] gap-5 items-start">
          <div className="liquid-nav rounded-[2.2rem] p-3 sm:p-5 overflow-hidden">
            {/* Heatmap Legend */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-3 mb-2 border-b border-slate-200/60 dark:border-white/10 text-[10px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500/25 border border-emerald-500/40" aria-hidden="true" />
                <span>Hemat (Rp 0)</span>
              </span>
              <div className="flex items-center gap-1">
                <span>Ringan</span>
                {[1, 2, 3, 4].map((lvl) => (
                  <span
                    key={lvl}
                    aria-hidden="true"
                    className={`w-3 h-3 rounded-sm border ${HEAT_CELL_CLASS[lvl].split(' ').slice(0, 2).join(' ')}`}
                  />
                ))}
                <span>Tinggi</span>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-1.5">
              {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((label) => (
                <div key={label} className="text-center text-[9px] sm:text-[10px] uppercase tracking-wide font-medium text-slate-400 py-1.5">
                  {label}
                </div>
              ))}
            </div>

            {loading ? (
              <div className="grid grid-cols-7 gap-1 sm:gap-2">
                {Array.from({ length: 35 }).map((_, idx) => (
                  <GlassSkeletonBlock key={idx} className="min-h-[58px] sm:min-h-[108px] rounded-2xl" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-7 gap-1 sm:gap-2">
                {days.map((day) => {
                  const key = format(day, 'yyyy-MM-dd');
                  const data = byDay[key] || { income: 0, expense: 0, transfers: 0, recurringItems: [] };
                  const active = selectedDate === key;
                  const inMonth = isSameMonth(day, currentDate);
                  const level = inMonth ? (heatmap.levelsByDate[key] || 0) : 0;
                  const isNoSpendElapsed = inMonth && key <= today && level === 0;
                  const cellTone = isNoSpendElapsed ? NO_SPEND_CELL_CLASS : (HEAT_CELL_CLASS[level] || HEAT_CELL_CLASS[0]);

                  return (
                    <button
                      type="button"
                      key={key}
                      onClick={() => handleSelectDate(key)}
                      aria-pressed={active}
                      aria-label={`${format(day, 'd MMMM yyyy', { locale: id })}${data.expense > 0 ? `, pengeluaran ${rupiah(data.expense)}` : isNoSpendElapsed ? ', hari hemat' : ''}`}
                      className={`min-h-[58px] sm:min-h-[108px] rounded-2xl p-1.5 sm:p-2.5 text-left border flex flex-col justify-between transition ${cellTone} ${
                        active ? 'ring-2 ring-slate-900 dark:ring-white/80' : ''
                      } ${!inMonth ? 'opacity-30' : ''}`}
                    >
                      <div className="flex items-center justify-between w-full gap-1">
                        <span
                          className={`text-[11px] sm:text-xs font-semibold tabular-nums ${
                            key === today
                              ? 'w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-slate-950 text-white dark:bg-white dark:text-slate-950 inline-flex items-center justify-center'
                              : ''
                          }`}
                        >
                          {format(day, 'd')}
                        </span>
                        {data.recurringItems?.length > 0 && (
                          <Repeat2 size={11} className="text-slate-600 dark:text-slate-300 shrink-0" aria-hidden="true" />
                        )}
                      </div>

                      {/* Mobile compact indicator dots (zero cramped truncated currency text) */}
                      <div className="flex sm:hidden items-center gap-1 pt-1">
                        {data.income > 0 && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />}
                        {data.expense > 0 && <span className="w-1.5 h-1.5 rounded-full bg-rose-500" aria-hidden="true" />}
                        {data.transfers > 0 && <span className="w-1.5 h-1.5 rounded-full bg-sky-500" aria-hidden="true" />}
                        {isNoSpendElapsed && data.income === 0 && data.transfers === 0 && (
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500/50" aria-hidden="true" />
                        )}
                      </div>

                      {/* Desktop readable figures */}
                      <div className="hidden sm:block mt-1.5 space-y-0.5 w-full min-w-0">
                        {data.income > 0 && (
                          <p className="lf-money text-[10px] font-medium text-emerald-700 dark:text-emerald-300 truncate">
                            +{rupiah(data.income)}
                          </p>
                        )}
                        {data.expense > 0 && (
                          <p className="lf-money text-[10px] font-medium text-rose-600 dark:text-rose-300 truncate">
                            -{rupiah(data.expense)}
                          </p>
                        )}
                        {data.transfers > 0 && (
                          <p className="lf-money text-[10px] font-medium text-sky-700 dark:text-sky-300 truncate">
                            ⇄ {rupiah(data.transfers)}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Mobile quick summary button (opens slide-up sheet) */}
          <button
            type="button"
            onClick={() => setMobileSheetOpen(true)}
            className="xl:hidden liquid-nav w-full rounded-[1.8rem] p-4 flex items-center justify-between gap-3 text-left"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-2xl bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
                <CalendarDays size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-wider text-slate-400">Ketuk untuk rincian</p>
                <p className="text-sm font-semibold truncate">{format(selectedDateObj, 'EEEE, d MMMM', { locale: id })}</p>
              </div>
            </div>
            <div className="text-right shrink-0">
              <p className="lf-money text-xs font-semibold text-rose-500">-{rupiah(selected.expense)}</p>
              <p className="lf-money text-[10px] text-emerald-600 dark:text-emerald-300">+{rupiah(selected.income)}</p>
            </div>
          </button>

          {/* Desktop sticky detail sidebar */}
          <aside className="hidden xl:block liquid-nav rounded-[2.2rem] p-5 md:p-6 xl:sticky xl:top-28">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-10 h-10 rounded-2xl bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
                <CalendarDays size={18} aria-hidden="true" />
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wide text-slate-400">Detail hari</p>
                <h2 className="text-lg font-semibold">{format(selectedDateObj, 'EEEE, d MMMM', { locale: id })}</h2>
              </div>
            </div>
            {renderDetailContent()}
          </aside>
        </section>
      </div>

      {/* Mobile Slide-Up Day Detail Sheet */}
      <AnimatePresence>
        {mobileSheetOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setMobileSheetOpen(false)}
            className="xl:hidden fixed inset-0 z-[95] bg-slate-950/40 backdrop-blur-sm flex items-end"
            role="dialog"
            aria-modal="true"
            aria-label={`Detail tanggal ${format(selectedDateObj, 'd MMMM yyyy', { locale: id })}`}
          >
            <motion.aside
              initial={{ y: 40, opacity: 0.92 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="lf-mobile-sheet liquid-nav w-full rounded-t-[2rem] p-6 max-h-[82dvh] flex flex-col shadow-2xl border-t border-white/70 dark:border-white/15"
            >
              <div className="w-10 h-1 rounded-full bg-slate-400/40 mx-auto mb-3" aria-hidden="true" />
              <div className="flex items-start justify-between gap-3 pb-4 mb-4 border-b border-slate-200/60 dark:border-white/10">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.16em] text-slate-400">Detail hari</p>
                  <h2 className="text-lg font-semibold mt-0.5">{format(selectedDateObj, 'EEEE, d MMMM yyyy', { locale: id })}</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileSheetOpen(false)}
                  aria-label="Tutup detail hari"
                  className="liquid-nav-pill w-9 h-9 rounded-full flex items-center justify-center shrink-0"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
              <div className="overflow-y-auto flex-1 pr-1 custom-scrollbar">
                {renderDetailContent()}
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
