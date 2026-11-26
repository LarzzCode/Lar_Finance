import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { addMonths, isSameMonth, parseISO, subMonths } from 'date-fns';
import toast from 'react-hot-toast';
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  Layers,
  Maximize2,
  PlusCircle,
  Store,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { usePrivacy } from '../context/PrivacyContext';
import { fetchAllUserRows, rupiah } from '../lib/financeDataV35';
import { buildFinancialWrapped, renderWrappedSummaryCanvas } from '../lib/wrappedAnalyticsV38';
import NativeModalDialog from '../components/NativeModalDialog';

const SLIDE_TITLES = [
  'Arus kas & tabungan',
  'Pola hari aktif',
  'Kategori & merchant',
  'Perbandingan periode',
  'Kartu ringkasan',
];

export default function FinancialWrappedV38() {
  const { user } = useAuth();
  const { isStealth, toggleStealth } = usePrivacy();
  const [transactions, setTransactions] = useState([]);
  const [profileName, setProfileName] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [cycleMode, setCycleMode] = useState('calendar');
  const [anchorDate, setAnchorDate] = useState(() => new Date());
  const [slideIndex, setSlideIndex] = useState(0);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewDataUrl, setPreviewDataUrl] = useState('');

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setLoadError('');

    const [txRes, profileRes] = await Promise.all([
      fetchAllUserRows(() =>
        supabase
          .from('transactions')
          .select('id, amount, transaction_date, description, category_id, categories(name, type)')
          .eq('user_id', user.id)
          .order('transaction_date', { ascending: false })
          .order('id', { ascending: false })
      ),
      supabase.from('profiles').select('full_name').eq('id', user.id).maybeSingle(),
    ]);

    if (txRes.error) {
      setLoadError(txRes.error.message || 'Gagal memuat histori transaksi untuk kilas balik.');
      setLoading(false);
      return;
    }

    setTransactions(txRes.data || []);
    if (profileRes.data?.full_name) {
      setProfileName(profileRes.data.full_name.trim().split(' ')[0]);
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const wrapped = useMemo(
    () => buildFinancialWrapped({ transactions, anchorDate, cycleMode }),
    [transactions, anchorDate, cycleMode]
  );

  const latestTransactionDate = transactions[0]?.transaction_date || '';

  useEffect(() => {
    const onKeyDown = (event) => {
      const tag = String(event.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || previewOpen) return;
      if (event.key === 'ArrowRight') {
        setSlideIndex((curr) => Math.min(SLIDE_TITLES.length - 1, curr + 1));
      } else if (event.key === 'ArrowLeft') {
        setSlideIndex((curr) => Math.max(0, curr - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewOpen]);

  const maxWeekdayExpense = useMemo(
    () => Math.max(1, ...wrapped.weekdayStats.map((item) => item.expense)),
    [wrapped.weekdayStats]
  );

  const openCardPreview = () => {
    const canvas = renderWrappedSummaryCanvas(wrapped, {
      stealth: isStealth,
      userName: profileName || user?.email?.split('@')[0] || 'Pengguna',
    });
    setPreviewDataUrl(canvas.toDataURL('image/png'));
    setPreviewOpen(true);
  };

  const downloadSummaryPng = () => {
    const canvas = renderWrappedSummaryCanvas(wrapped, {
      stealth: isStealth,
      userName: profileName || user?.email?.split('@')[0] || 'Pengguna',
    });
    const link = document.createElement('a');
    const slug = wrapped.period.shortLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    link.download = `lar-finance-wrapped-${slug}${isStealth ? '-privasi' : ''}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    toast.success('Kartu ringkasan berhasil diunduh');
  };

  const copySummaryText = async () => {
    const topCat = wrapped.topCategories[0];
    const lines = [
      `Kilas Balik Keuangan · ${wrapped.period.label}`,
      `Status: ${wrapped.persona.title} (${wrapped.txCount} transaksi pada ${wrapped.activeDaysCount} hari aktif)`,
      `Pemasukan: ${rupiah(wrapped.income)}`,
      `Pengeluaran: ${rupiah(wrapped.expense)}`,
      wrapped.savingsRate !== null ? `Savings rate: ${Math.round(wrapped.savingsRate)}%` : null,
      topCat ? `Kategori terbesar: ${topCat.name} (${Math.round(topCat.sharePct)}%)` : null,
      wrapped.busiestWeekday ? `Hari paling aktif: ${wrapped.busiestWeekday.name}` : null,
    ].filter(Boolean);

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      toast.success('Ringkasan disalin ke clipboard');
    } catch {
      toast.error('Tidak dapat menyalin ke clipboard di perangkat ini');
    }
  };

  return (
    <main className="min-h-screen pb-32 md:pb-16 pt-6 md:pt-28 text-slate-900 dark:text-slate-100">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <header className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-6">
          <div>
            <h1 className="text-[2rem] md:text-[2.65rem] font-semibold tracking-[-0.04em] leading-tight">
              Financial Wrapped
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 max-w-2xl">
              Evaluasi kebiasaan uangmu dalam lima kartu ringkas berdasarkan transaksi nyata, lengkap dengan opsi sensor nominal saat ingin dibagikan.
            </p>
          </div>

          <button
            type="button"
            onClick={toggleStealth}
            aria-pressed={isStealth}
            className={`min-h-[44px] self-start md:self-auto px-4 py-2.5 rounded-2xl text-xs font-semibold inline-flex items-center gap-2 transition ${
              isStealth
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'liquid-nav-pill text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-white/15'
            }`}
          >
            {isStealth ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
            <span>Sensor nominal (B)</span>
          </button>
        </header>

        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="inline-flex liquid-nav-pill rounded-2xl p-1 gap-1" role="group" aria-label="Mode periode">
            <button
              type="button"
              onClick={() => {
                setCycleMode('calendar');
                setSlideIndex(0);
              }}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
                cycleMode === 'calendar'
                  ? 'liquid-primary text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              Bulan kalender
            </button>
            <button
              type="button"
              onClick={() => {
                setCycleMode('payday25');
                setSlideIndex(0);
              }}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                cycleMode === 'payday25'
                  ? 'liquid-primary text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <CalendarRange size={14} aria-hidden="true" />
              Siklus tgl 25
            </button>
          </div>

          <div className="flex items-center gap-2">
            <div className="liquid-nav-pill rounded-2xl p-1 inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => setAnchorDate((prev) => subMonths(prev, 1))}
                aria-label="Periode sebelumnya"
                className="w-11 h-10 rounded-xl inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10"
              >
                <ChevronLeft size={17} aria-hidden="true" />
              </button>
              <span className="px-3 text-xs font-semibold capitalize min-w-[140px] text-center">
                {wrapped.period.label}
              </span>
              <button
                type="button"
                onClick={() => setAnchorDate((prev) => addMonths(prev, 1))}
                aria-label="Periode berikutnya"
                className="w-11 h-10 rounded-xl inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10"
              >
                <ChevronRight size={17} aria-hidden="true" />
              </button>
            </div>

            {!isSameMonth(anchorDate, new Date()) && (
              <button
                type="button"
                onClick={() => setAnchorDate(new Date())}
                className="min-h-[44px] px-3.5 rounded-2xl liquid-nav text-xs font-semibold text-indigo-600 dark:text-indigo-300"
              >
                Periode berjalan
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <section className="liquid-nav rounded-[2.3rem] p-8 md:p-12 text-center">
            <div className="w-9 h-9 mx-auto rounded-full border-2 border-slate-300 border-t-indigo-600 animate-spin" />
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300 mt-4">
              Menghitung kilas balik transaksi periode {wrapped.period.label}...
            </p>
          </section>
        ) : loadError ? (
          <section className="liquid-nav rounded-[2.3rem] p-8 text-center">
            <p className="text-base font-semibold text-rose-600 dark:text-rose-400">Gagal memuat Financial Wrapped</p>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">{loadError}</p>
            <button
              type="button"
              onClick={loadData}
              className="mt-5 min-h-[44px] px-5 rounded-2xl liquid-primary text-white text-xs font-semibold"
            >
              Muat ulang data
            </button>
          </section>
        ) : !wrapped.hasData ? (
          <section className="liquid-nav rounded-[2.3rem] p-8 md:p-12 text-center">
            <h2 className="text-xl font-semibold">Belum ada transaksi di periode {wrapped.period.label}</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 max-w-md mx-auto">
              Kilas balik hanya dihitung dari transaksi nyata agar tidak menampilkan angka rekayasa. Catat transaksi pertamamu atau pindah ke bulan yang memiliki histori.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {latestTransactionDate && (
                <button
                  type="button"
                  onClick={() => setAnchorDate(parseISO(latestTransactionDate))}
                  className="min-h-[44px] px-4 py-2.5 rounded-2xl liquid-nav-pill text-xs font-semibold text-slate-800 dark:text-slate-100"
                >
                  Buka bulan transaksi terakhir ({latestTransactionDate.slice(0, 7)})
                </button>
              )}
              <Link
                to="/input"
                className="min-h-[44px] px-5 py-2.5 rounded-2xl liquid-primary text-white text-xs font-semibold inline-flex items-center gap-2"
              >
                <PlusCircle size={15} aria-hidden="true" />
                Catat transaksi baru
              </Link>
            </div>
          </section>
        ) : (
          <>
            <nav aria-label="Slide kilas balik" className="grid grid-cols-5 gap-1.5 sm:gap-2 mb-5">
              {SLIDE_TITLES.map((label, idx) => {
                const active = idx === slideIndex;
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setSlideIndex(idx)}
                    aria-current={active ? 'step' : undefined}
                    className={`min-h-[44px] rounded-2xl px-2 py-2 text-left transition border ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-950 dark:border-white'
                        : 'liquid-nav border-white/60 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-white/10'
                    }`}
                  >
                    <span className="block text-[10px] font-semibold opacity-75">0{idx + 1}</span>
                    <span className="block text-[11px] font-semibold truncate mt-0.5">{label}</span>
                  </button>
                );
              })}
            </nav>

            <section className="liquid-nav rounded-[2.4rem] p-6 sm:p-8 md:p-10 min-h-[400px] flex flex-col justify-between">
              {slideIndex === 0 && (
                <div>
                  <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-300">
                    Slide 1 dari 5 · {wrapped.period.label}
                  </p>
                  <h2 className="text-2xl sm:text-4xl font-semibold tracking-[-0.04em] mt-2">
                    {wrapped.persona.title}
                  </h2>
                  <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 mt-2 max-w-2xl">
                    {wrapped.persona.summary}
                  </p>

                  <div className="grid sm:grid-cols-3 gap-3.5 mt-7">
                    <div className="rounded-[1.6rem] bg-emerald-500/[.09] border border-emerald-500/20 p-5">
                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">Total pemasukan</p>
                      <p className="lf-money text-2xl font-semibold mt-2 text-slate-900 dark:text-white">
                        {rupiah(wrapped.income)}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-2">
                        {wrapped.savingsRate !== null
                          ? `Savings rate ${Math.round(wrapped.savingsRate)}%`
                          : 'Belum ada pemasukan tercatat'}
                      </p>
                    </div>

                    <div className="rounded-[1.6rem] bg-rose-500/[.09] border border-rose-500/20 p-5">
                      <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">Total pengeluaran</p>
                      <p className="lf-money text-2xl font-semibold mt-2 text-slate-900 dark:text-white">
                        {rupiah(wrapped.expense)}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-2">
                        {wrapped.txCount} transaksi di {wrapped.activeDaysCount} hari aktif
                      </p>
                    </div>

                    <div className="rounded-[1.6rem] bg-indigo-500/[.09] border border-indigo-500/20 p-5">
                      <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">Selisih bersih (Net)</p>
                      <p className={`lf-money text-2xl font-semibold mt-2 ${wrapped.net < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'}`}>
                        {wrapped.net >= 0 ? '+' : '-'}{rupiah(Math.abs(wrapped.net))}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-2">
                        Rata-rata {rupiah(wrapped.dailyBurnRate)} / hari aktif
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {slideIndex === 1 && (
                <div>
                  <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-300">
                    Slide 2 dari 5 · Ritme harian
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.04em] mt-2">
                    {wrapped.busiestWeekday
                      ? `Pengeluaran tertinggi jatuh pada hari ${wrapped.busiestWeekday.name}`
                      : 'Belum ada pengeluaran harian'}
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5">
                    {wrapped.busiestWeekday
                      ? `Tercatat ${wrapped.busiestWeekday.count}x transaksi dengan akumulasi ${rupiah(wrapped.busiestWeekday.expense)}${
                          wrapped.calmestWeekday ? `, sedangkan hari paling ringan adalah ${wrapped.calmestWeekday.name}.` : '.'
                        }`
                      : 'Hanya pemasukan yang tercatat pada periode ini.'}
                  </p>

                  <div className="mt-6 space-y-2.5">
                    {wrapped.weekdayStats.map((day) => {
                      const widthPct = day.expense > 0 ? Math.max(6, Math.round((day.expense / maxWeekdayExpense) * 100)) : 0;
                      const isPeak = wrapped.busiestWeekday?.dayIndex === day.dayIndex && day.expense > 0;
                      return (
                        <div key={day.name} className="grid grid-cols-[72px_minmax(0,1fr)_auto] items-center gap-3">
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">{day.name}</span>
                          <div className="h-3 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${isPeak ? 'bg-rose-500' : 'bg-indigo-500'}`}
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                          <span className="lf-money text-xs font-semibold text-slate-700 dark:text-slate-200 min-w-[96px] text-right">
                            {rupiah(day.expense)}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {wrapped.largestExpense && (
                    <div className="mt-6 rounded-2xl bg-white/55 dark:bg-white/[.04] border border-slate-300/60 dark:border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          Transaksi tunggal terbesar ({wrapped.largestExpense.date})
                        </p>
                        <p className="text-sm font-semibold mt-0.5">
                          {wrapped.largestExpense.description} · {wrapped.largestExpense.category}
                        </p>
                      </div>
                      <p className="lf-money text-base font-semibold text-rose-600 dark:text-rose-400">
                        {rupiah(wrapped.largestExpense.amount)}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {slideIndex === 2 && (
                <div>
                  <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-300">
                    Slide 3 dari 5 · Tujuan arus keluar
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.04em] mt-2">
                    Kategori & merchant yang paling sering muncul
                  </h2>

                  <div className="grid md:grid-cols-2 gap-5 mt-6">
                    <div className="rounded-[1.7rem] bg-white/50 dark:bg-white/[.03] border border-slate-300/60 dark:border-white/10 p-5">
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-4">
                        <Layers size={15} className="text-indigo-500" aria-hidden="true" />
                        <span>Porsi kategori teratas</span>
                      </div>
                      {wrapped.topCategories.length === 0 ? (
                        <p className="text-sm text-slate-500">Belum ada pengeluaran di periode ini.</p>
                      ) : (
                        <div className="space-y-3.5">
                          {wrapped.topCategories.map((cat) => (
                            <div key={cat.name}>
                              <div className="flex items-center justify-between text-xs font-semibold mb-1">
                                <span>{cat.name} ({Math.round(cat.sharePct)}%)</span>
                                <span className="lf-money">{rupiah(cat.amount)}</span>
                              </div>
                              <div className="h-2 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-indigo-500"
                                  style={{ width: `${Math.max(4, Math.min(100, Math.round(cat.sharePct)))}%` }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="rounded-[1.7rem] bg-white/50 dark:bg-white/[.03] border border-slate-300/60 dark:border-white/10 p-5">
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-4">
                        <Store size={15} className="text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                        <span>Merchant / catatan paling sering</span>
                      </div>
                      {wrapped.topMerchants.length === 0 ? (
                        <p className="text-sm text-slate-500">Belum ada catatan merchant.</p>
                      ) : (
                        <div className="divide-y divide-slate-200/70 dark:divide-white/10">
                          {wrapped.topMerchants.map((merchant) => (
                            <div key={merchant.name} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <p className="text-sm font-semibold truncate">{merchant.name}</p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {merchant.count}x transaksi · {merchant.category}
                                </p>
                              </div>
                              <span className="lf-money text-xs font-semibold shrink-0">{rupiah(merchant.amount)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {slideIndex === 3 && (
                <div>
                  <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-300">
                    Slide 4 dari 5 · Evaluasi antar periode
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.04em] mt-2">
                    {wrapped.expenseDeltaPct === null
                      ? 'Periode pembanding sebelumnya belum memiliki catatan pengeluaran'
                      : wrapped.expenseDeltaPct <= 0
                        ? `Total pengeluaran turun ${Math.abs(Math.round(wrapped.expenseDeltaPct))}% dibanding periode lalu`
                        : `Total pengeluaran naik ${Math.round(wrapped.expenseDeltaPct)}% dibanding periode lalu`}
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5">
                    Pembanding dihitung terhadap rentang {wrapped.period.prevStart} sampai {wrapped.period.prevEnd}.
                  </p>

                  <div className="grid sm:grid-cols-2 gap-4 mt-6">
                    <div className="rounded-[1.7rem] bg-emerald-500/[.08] border border-emerald-500/20 p-5">
                      <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                        <TrendingDown size={16} aria-hidden="true" />
                        <span>Penghematan terbesar</span>
                      </div>
                      {wrapped.biggestSaving ? (
                        <>
                          <p className="text-xl font-semibold mt-3">{wrapped.biggestSaving.name}</p>
                          <p className="lf-money text-sm font-semibold text-emerald-700 dark:text-emerald-300 mt-1 flex items-center gap-1">
                            <ArrowDownRight size={15} aria-hidden="true" />
                            Hemat {rupiah(wrapped.biggestSaving.savedAmount)} ({Math.round(wrapped.biggestSaving.pct)}%)
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-400 mt-2">
                            Dari {rupiah(wrapped.biggestSaving.previous)} menjadi {rupiah(wrapped.biggestSaving.current)}.
                          </p>
                        </>
                      ) : (
                        <p className="text-sm text-slate-600 dark:text-slate-400 mt-3">
                          Belum ada kategori yang turun dibanding periode sebelumnya.
                        </p>
                      )}
                    </div>

                    <div className="rounded-[1.7rem] bg-amber-500/[.09] border border-amber-500/20 p-5">
                      <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
                        <TrendingUp size={16} aria-hidden="true" />
                        <span>Kenaikan terbesar</span>
                      </div>
                      {wrapped.biggestSpike ? (
                        <>
                          <p className="text-xl font-semibold mt-3">{wrapped.biggestSpike.name}</p>
                          <p className="lf-money text-sm font-semibold text-rose-600 dark:text-rose-400 mt-1 flex items-center gap-1">
                            <ArrowUpRight size={15} aria-hidden="true" />
                            Bertambah {rupiah(wrapped.biggestSpike.addedAmount)}
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-400 mt-2">
                            Dari {rupiah(wrapped.biggestSpike.previous)} menjadi {rupiah(wrapped.biggestSpike.current)}.
                          </p>
                        </>
                      ) : (
                        <p className="text-sm text-slate-600 dark:text-slate-400 mt-3">
                          Tidak ada kategori yang mengalami kenaikan dari periode lalu.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {slideIndex === 4 && (
                <div>
                  <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-300">
                    Slide 5 dari 5 · Siap simpan & bagikan
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.04em] mt-2">
                    Simpan arsip kilas balik bulan ini
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5">
                    Aktifkan tombol <strong>Sensor nominal</strong> bila ingin mengunduh kartu gambar dengan persentase utuh tanpa memperlihatkan jumlah rupiah.
                  </p>

                  <div className="mt-6 rounded-[2rem] bg-slate-900 text-white p-6 sm:p-7 border border-white/10">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] uppercase tracking-[0.15em] text-slate-400 font-semibold">
                        Lar Finance · {wrapped.period.label}
                      </span>
                      <span className="text-xs font-semibold px-3 py-1 rounded-full bg-indigo-500/20 text-indigo-200">
                        {wrapped.txCount} transaksi
                      </span>
                    </div>
                    <p className="text-2xl sm:text-3xl font-semibold mt-3">{wrapped.persona.title}</p>
                    <div className="grid sm:grid-cols-3 gap-3 mt-5">
                      <div className="rounded-2xl bg-white/[.06] p-4">
                        <p className="text-[11px] text-emerald-300 font-medium">Pemasukan</p>
                        <p className="lf-money text-lg font-semibold mt-1">{rupiah(wrapped.income)}</p>
                      </div>
                      <div className="rounded-2xl bg-white/[.06] p-4">
                        <p className="text-[11px] text-rose-300 font-medium">Pengeluaran</p>
                        <p className="lf-money text-lg font-semibold mt-1">{rupiah(wrapped.expense)}</p>
                      </div>
                      <div className="rounded-2xl bg-white/[.06] p-4">
                        <p className="text-[11px] text-indigo-300 font-medium">Kategori utama</p>
                        <p className="text-lg font-semibold mt-1 truncate">
                          {wrapped.topCategories[0]
                            ? `${wrapped.topCategories[0].name} (${Math.round(wrapped.topCategories[0].sharePct)}%)`
                            : '-'}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={downloadSummaryPng}
                      className="min-h-[44px] px-5 py-2.5 rounded-2xl liquid-primary text-white text-xs font-semibold inline-flex items-center gap-2"
                    >
                      <Download size={15} aria-hidden="true" />
                      Unduh kartu PNG
                    </button>
                    <button
                      type="button"
                      onClick={openCardPreview}
                      className="min-h-[44px] px-4 py-2.5 rounded-2xl liquid-nav-pill text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-2"
                    >
                      <Maximize2 size={15} aria-hidden="true" />
                      Pratinjau ukuran penuh
                    </button>
                    <button
                      type="button"
                      onClick={copySummaryText}
                      className="min-h-[44px] px-4 py-2.5 rounded-2xl liquid-nav-pill text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-2"
                    >
                      <Copy size={15} aria-hidden="true" />
                      Salin teks ringkasan
                    </button>
                  </div>
                </div>
              )}

              <div className="mt-8 pt-5 border-t border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={slideIndex === 0}
                  onClick={() => setSlideIndex((curr) => Math.max(0, curr - 1))}
                  className="min-h-[44px] px-4 rounded-2xl liquid-nav-pill text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-35"
                >
                  <ChevronLeft size={16} aria-hidden="true" />
                  Sebelumnya
                </button>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {slideIndex + 1} / {SLIDE_TITLES.length}
                </span>
                <button
                  type="button"
                  disabled={slideIndex === SLIDE_TITLES.length - 1}
                  onClick={() => setSlideIndex((curr) => Math.min(SLIDE_TITLES.length - 1, curr + 1))}
                  className="min-h-[44px] px-4 rounded-2xl liquid-primary text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-35"
                >
                  Berikutnya
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </div>
            </section>
          </>
        )}
      </div>

      <NativeModalDialog
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        eyebrow="Pratinjau gambar"
        title={`Kartu Wrapped · ${wrapped.period.label}`}
        maxWidthClass="max-w-md"
      >
        {previewDataUrl && (
          <div className="space-y-4">
            <img
              src={previewDataUrl}
              alt={`Kartu ringkasan Financial Wrapped periode ${wrapped.period.label}`}
              width={1080}
              height={1350}
              className="w-full h-auto rounded-2xl border border-white/20"
            />
            <button
              type="button"
              onClick={downloadSummaryPng}
              className="w-full min-h-[44px] rounded-2xl liquid-primary text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
            >
              <Download size={15} aria-hidden="true" />
              Simpan gambar PNG
            </button>
          </div>
        )}
      </NativeModalDialog>
    </main>
  );
}
