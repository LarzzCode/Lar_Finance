import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BarChart3,
  BookOpenText,
  CalendarClock,
  CalendarDays,
  Coins,
  FileSpreadsheet,
  HandCoins,
  Inbox,
  Landmark,
  LayoutGrid,
  List,
  PiggyBank,
  Repeat2,
  Scale,
  Search,
  SearchCheck,
  Smartphone,
  Star,
  Tags,
  Target,
  TrendingUp,
  Undo2,
  UserRound,
  WandSparkles,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { fetchActiveCaptureKey } from '../lib/autoCaptureV41';
import { currentMonthRange } from '../lib/financeDataV35';
import { isBillPaidInMonth } from '../lib/forecastingV33';
import { loadSheetsConfig } from '../lib/googleSheetsSyncV38';
import {
  buildPlanningLiveBadges,
  loadPlanningViewMode,
  savePlanningViewMode,
  UI_EVENTS,
} from '../lib/uiEnhancementsV40';

const DEFAULT_PINNED = ['/budget', '/subscription', '/debts', '/savings'];
const PIN_STORAGE_KEY = 'lar-finance-pinned-planning';

const sections = [
  {
    key: 'planning',
    shortLabel: 'Planning',
    eyebrow: 'Planning & Intelligence',
    title: 'Rencanakan dan baca pola uang',
    description: 'Budget, jadwal, forecast, dan insight untuk memahami arah cashflow.',
    items: [
      { title: 'Budget Bulanan', description: 'Atur batas pengeluaran per kategori dan pantau realisasinya.', path: '/budget', icon: Target, tone: 'slate' },
      { title: 'Langganan Rutin', description: 'Pantau tagihan bulanan, jatuh tempo, dan pembayaran rutin.', path: '/subscription', icon: CalendarClock, tone: 'amber' },
      { title: 'Transaksi Rutin', description: 'Simpan template gaji atau pengeluaran berulang.', path: '/recurring', icon: Repeat2, tone: 'sky' },
      { title: 'Kalender Cashflow', description: 'Lihat heatmap belanja, hari hemat, dan jadwal per tanggal.', path: '/calendar', icon: CalendarDays, tone: 'teal' },
      { title: 'Financial Forecast', description: 'Lihat proyeksi akhir bulan, safe-to-spend, dan future cashflow.', path: '/forecast', icon: TrendingUp, tone: 'emerald' },
      { title: 'Spending Insights', description: 'Bandingkan pengeluaran bulan berjalan dengan median 6 bulan sebelumnya.', path: '/insights', icon: SearchCheck, tone: 'orange' },
      { title: 'Financial Wrapped', description: 'Kilas balik arus kas, hari terboros, merchant favorit, dan kartu PNG.', path: '/wrapped', icon: BarChart3, tone: 'slate' },
    ],
  },
  {
    key: 'quality',
    shortLabel: 'Data Quality',
    eyebrow: 'Data Quality',
    title: 'Bikin data makin rapi dan bisa dipercaya',
    description: 'Kurangi salah kategori, transaksi hilang, dan selisih saldo.',
    items: [
      { title: 'Auto-Capture Bank', description: 'Notifikasi QRIS, VA & transfer bank otomatis masuk Kotak Masuk.', path: '/auto-capture', icon: Smartphone, tone: 'emerald' },
      { title: 'Google Sheets Mirror', description: 'Sinkronkan seluruh histori transaksi ke Google Drive pribadimu.', path: '/sheets', icon: FileSpreadsheet, tone: 'emerald' },
      { title: 'Transaction Inbox', description: 'Catat cepat sementara, rapikan kategori dan dompet belakangan.', path: '/inbox', icon: Inbox, tone: 'slate' },
      { title: 'Auto Categorization', description: 'Rule seperti Pertamina → Bensin untuk isi kategori otomatis.', path: '/rules', icon: WandSparkles, tone: 'sky' },
      { title: 'Money Tags', description: 'Kelompokkan transaksi berdasarkan konteks seperti #motor atau #kuliah.', path: '/tags', icon: Tags, tone: 'teal' },
      { title: 'Cocokkan Saldo', description: 'Bandingkan saldo aplikasi dengan saldo nyata dan simpan audit.', path: '/reconcile', icon: Scale, tone: 'emerald' },
      { title: 'Trash Transaksi', description: 'Pulihkan transaksi yang tidak sengaja dihapus dalam 30 hari.', path: '/trash', icon: Undo2, tone: 'slate' },
    ],
  },
  {
    key: 'wealth',
    shortLabel: 'Wealth',
    eyebrow: 'Wealth',
    title: 'Lihat lebih jauh dari sekadar cashflow',
    description: 'Target, kewajiban, dan kekayaan bersih dalam satu area.',
    items: [
      { title: 'Tabungan Impian', description: 'Buat target finansial dan pantau progres tabungan.', path: '/savings', icon: PiggyBank, tone: 'emerald' },
      { title: 'Sinking Funds', description: 'Pecah pengeluaran besar seperti pajak atau servis menjadi cicilan kecil.', path: '/sinking-funds', icon: Coins, tone: 'amber' },
      { title: 'Utang & Piutang', description: 'Pantau sisa tagihan dan histori pembayaran utang/piutang.', path: '/debts', icon: HandCoins, tone: 'rose' },
      { title: 'Net Worth', description: 'Gabungkan saldo, aset, piutang, dan utang untuk kekayaan bersih.', path: '/net-worth', icon: Landmark, tone: 'slate' },
      { title: 'Money Journal', description: 'Simpan cerita di balik angka setiap bulan agar grafik punya konteks.', path: '/notes', icon: BookOpenText, tone: 'slate' },
    ],
  },
  {
    key: 'master',
    shortLabel: 'Pengaturan',
    eyebrow: 'Master & Account',
    title: 'Pengaturan dasar',
    description: 'Master kategori, tema AMOLED, dan identitas akun.',
    items: [
      { title: 'Kategori', description: 'Kelola kategori pemasukan dan pengeluaran.', path: '/categories', icon: LayoutGrid, tone: 'rose' },
      { title: 'Profil & Tampilan', description: 'Perbarui profil, nuansa Liquid Glass, AMOLED Black, dan kerapatan.', path: '/profile', icon: UserRound, tone: 'slate' },
    ],
  },
];

const allItems = sections.flatMap((sec) => sec.items);

const toneClass = {
  amber: 'bg-amber-500/12 text-amber-700 dark:text-amber-300',
  emerald: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
  rose: 'bg-rose-500/12 text-rose-600 dark:text-rose-300',
  sky: 'bg-sky-500/12 text-sky-700 dark:text-sky-300',
  orange: 'bg-orange-500/12 text-orange-700 dark:text-orange-300',
  teal: 'bg-teal-500/12 text-teal-700 dark:text-teal-300',
  slate: 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-700 dark:text-slate-200',
};

const badgeToneClass = {
  emerald: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/20',
  amber: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/20',
  rose: 'bg-rose-500/12 text-rose-600 dark:text-rose-300 border-rose-500/20',
  neutral: 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 border-slate-300/40 dark:border-white/10',
};

function StatusBadge({ badge }) {
  if (!badge) return null;
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap ${
        badgeToneClass[badge.tone] || badgeToneClass.neutral
      }`}
    >
      {badge.text}
    </span>
  );
}

export default function PlanningV36() {
  const { user } = useAuth();
  const userId = user?.id;

  const [query, setQuery] = useState('');
  const [activeSection, setActiveSection] = useState('all');
  const [viewMode, setViewMode] = useState(() => loadPlanningViewMode());
  const [liveBadges, setLiveBadges] = useState({});
  const [pinnedPaths, setPinnedPaths] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PIN_STORAGE_KEY));
      if (Array.isArray(saved) && saved.length) return saved;
    } catch {
      // ignore invalid localStorage
    }
    return DEFAULT_PINNED;
  });

  useEffect(() => {
    try {
      localStorage.setItem(PIN_STORAGE_KEY, JSON.stringify(pinnedPaths));
    } catch {
      // ignore storage errors
    }
  }, [pinnedPaths]);

  const handleChangeViewMode = (mode) => {
    setViewMode(savePlanningViewMode(mode));
  };

  const loadBadges = useCallback(async () => {
    if (!userId) return;
    const { start, end } = currentMonthRange();
    const [
      budgetRes,
      txRes,
      subRes,
      inboxRes,
      goalRes,
      debtRes,
      paymentRes,
      trashRes,
      captureKeyRes,
    ] = await Promise.all([
      supabase.from('budgets').select('id, amount, category_id').eq('user_id', userId),
      supabase
        .from('transactions')
        .select('id, amount, category_id, description, tags, categories(type)')
        .eq('user_id', userId)
        .gte('transaction_date', start)
        .lte('transaction_date', end),
      supabase.from('subscriptions').select('id, name, amount, due_date, category_id').eq('user_id', userId),
      supabase.from('transaction_inbox').select('id', { count: 'exact', head: true }).eq('user_id', userId),
      supabase.from('goals').select('current_amount, target_amount').eq('user_id', userId),
      supabase.from('debts').select('id, kind, original_amount').eq('user_id', userId),
      supabase.from('debt_payments').select('debt_id, amount').eq('user_id', userId),
      supabase.from('transaction_trash').select('id', { count: 'exact', head: true }).eq('user_id', userId),
      fetchActiveCaptureKey(supabase, userId),
    ]);

    const monthTx = txRes.data || [];
    const subscriptions = subRes.data || [];
    const unpaidSubscriptionsCount = subscriptions.filter((sub) => !isBillPaidInMonth(sub, monthTx)).length;
    const sheetsConfig = loadSheetsConfig(user);
    const sheetsConnected = Boolean(sheetsConfig.webhookUrl && sheetsConfig.lastSyncedAt);
    const baseBadges = buildPlanningLiveBadges({
      budgets: budgetRes.data || [],
      monthTx,
      subscriptions,
      unpaidSubscriptionsCount,
      inboxCount: inboxRes.count || 0,
      goals: goalRes.data || [],
      debts: debtRes.data || [],
      debtPayments: paymentRes.data || [],
      trashCount: trashRes.count || 0,
      sheetsConnected,
    });

    const activeKey = captureKeyRes.data;
    baseBadges['/auto-capture'] = activeKey
      ? { text: `Aktif · ${activeKey.capture_count || 0}×`, tone: 'emerald' }
      : { text: 'Belum aktif', tone: 'neutral' };

    setLiveBadges(baseBadges);
  }, [userId, user]);

  useEffect(() => {
    loadBadges();
  }, [loadBadges]);

  useEffect(() => {
    const refresh = () => loadBadges();
    window.addEventListener(UI_EVENTS.TRANSACTIONS_CHANGED, refresh);
    window.addEventListener(UI_EVENTS.INBOX_CHANGED, refresh);
    return () => {
      window.removeEventListener(UI_EVENTS.TRANSACTIONS_CHANGED, refresh);
      window.removeEventListener(UI_EVENTS.INBOX_CHANGED, refresh);
    };
  }, [loadBadges]);

  const togglePin = (event, path) => {
    event.preventDefault();
    event.stopPropagation();
    setPinnedPaths((current) =>
      current.includes(path) ? current.filter((item) => item !== path) : [...current, path]
    );
  };

  const pinnedItems = useMemo(
    () => pinnedPaths.map((p) => allItems.find((item) => item.path === p)).filter(Boolean),
    [pinnedPaths]
  );

  const filteredSections = useMemo(() => {
    const term = query.trim().toLowerCase();
    return sections
      .filter((section) => activeSection === 'all' || section.key === activeSection)
      .map((section) => ({
        ...section,
        items: section.items.filter(
          (item) =>
            !term
            || item.title.toLowerCase().includes(term)
            || item.description.toLowerCase().includes(term)
        ),
      }))
      .filter((section) => section.items.length > 0);
  }, [query, activeSection]);

  return (
    <main className="min-h-screen pb-32 md:pb-16 pt-8 md:pt-32 text-slate-900 dark:text-slate-100">
      <div className="max-w-6xl mx-auto px-4 md:px-8">
        <motion.header
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-7 md:mb-9"
        >
          <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-slate-400 mb-2">Planning Hub · V4.0</p>
          <h1 className="text-[2rem] md:text-[2.8rem] leading-tight font-semibold tracking-[-0.04em] mb-3">
            Planning, data quality, dan wealth
          </h1>
          <p className="text-sm md:text-base text-slate-500 dark:text-slate-400 max-w-3xl leading-relaxed">
            Pantau status penting langsung dari kartu, sematkan fitur favoritmu, atau beralih ke tampilan daftar ringkas.
          </p>
        </motion.header>

        {/* Search, Section Tabs & Grid/List Switcher */}
        <section className="liquid-nav rounded-[2rem] p-4 md:p-5 mb-7 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { key: 'all', label: 'Semua' },
              ...sections.map((s) => ({ key: s.key, label: s.shortLabel })),
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveSection(tab.key)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
                  activeSection === tab.key
                    ? 'liquid-primary text-white shadow-sm'
                    : 'liquid-nav-pill text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <label className="relative flex-1 lg:w-64">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" aria-hidden="true" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari menu…"
                className="w-full min-h-[42px] rounded-2xl pl-9 pr-9 py-2 text-xs sm:text-sm font-medium outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                  aria-label="Bersihkan pencarian"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </label>

            <div className="liquid-nav-pill rounded-2xl p-1 flex items-center gap-0.5 shrink-0" role="group" aria-label="Mode tampilan menu">
              <button
                type="button"
                aria-pressed={viewMode === 'grid'}
                aria-label="Tampilan grid"
                title="Tampilan grid"
                onClick={() => handleChangeViewMode('grid')}
                className={`w-9 h-9 rounded-xl flex items-center justify-center transition ${
                  viewMode === 'grid'
                    ? 'liquid-primary text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <LayoutGrid size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'list'}
                aria-label="Tampilan daftar ringkas"
                title="Tampilan daftar ringkas"
                onClick={() => handleChangeViewMode('list')}
                className={`w-9 h-9 rounded-xl flex items-center justify-center transition ${
                  viewMode === 'list'
                    ? 'liquid-primary text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <List size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>

        {/* Pinned / Quick Access Section */}
        {!query && activeSection === 'all' && pinnedItems.length > 0 && (
          <section className="mb-9">
            <div className="flex items-center justify-between gap-2 mb-3.5">
              <div className="flex items-center gap-2">
                <Star size={14} className="text-amber-500 fill-amber-500" aria-hidden="true" />
                <p className="text-[10px] uppercase tracking-[0.16em] font-semibold text-slate-400">
                  Akses Cepat · Disematkan
                </p>
              </div>
              <span className="hidden sm:inline text-[11px] text-slate-400">Ketuk bintang pada kartu untuk mengatur</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
              {pinnedItems.map(({ title, path, icon: Icon, tone }) => (
                <Link
                  key={`pinned-${path}`}
                  to={path}
                  className="liquid-nav group rounded-[1.7rem] p-4 flex items-center gap-3.5 transition-transform hover:-translate-y-0.5"
                >
                  <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${toneClass[tone]}`}>
                    <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs sm:text-sm font-semibold truncate">{title}</p>
                    <div className="mt-1 flex items-center gap-1.5">
                      {liveBadges[path] ? (
                        <StatusBadge badge={liveBadges[path]} />
                      ) : (
                        <span className="text-[10px] text-slate-400 flex items-center gap-1">
                          Buka <ArrowRight size={11} className="group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
                        </span>
                      )}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Categorized Sections */}
        {filteredSections.length === 0 ? (
          <div className="liquid-nav rounded-[2rem] py-14 text-center text-sm text-slate-400">
            Tidak ada menu yang cocok dengan pencarian &ldquo;{query}&rdquo;.
          </div>
        ) : (
          <div className="space-y-9 md:space-y-12">
            {filteredSections.map((section, sectionIndex) => (
              <section key={section.eyebrow}>
                <div className="mb-4 md:mb-5">
                  <p className="text-[10px] uppercase tracking-[0.16em] font-medium text-slate-400">{section.eyebrow}</p>
                  <h2 className="text-xl md:text-2xl font-semibold tracking-[-0.025em] mt-1">{section.title}</h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{section.description}</p>
                </div>

                {viewMode === 'list' ? (
                  <div className="liquid-nav rounded-[2rem] overflow-hidden divide-y divide-slate-200/60 dark:divide-white/10">
                    {section.items.map(({ title, description, path, icon: Icon, tone }) => {
                      const isPinned = pinnedPaths.includes(path);
                      return (
                        <Link
                          key={path}
                          to={path}
                          className="group flex items-center gap-3.5 px-4 sm:px-5 py-3.5 hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.04] transition-colors"
                        >
                          <span className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${toneClass[tone]}`}>
                            <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm font-semibold truncate">{title}</h3>
                              <StatusBadge badge={liveBadges[path]} />
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">{description}</p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => togglePin(e, path)}
                              className={`w-9 h-9 rounded-xl flex items-center justify-center transition ${
                                isPinned
                                  ? 'bg-amber-500/15 text-amber-500'
                                  : 'text-slate-300 dark:text-slate-600 hover:text-amber-500'
                              }`}
                              title={isPinned ? 'Lepas dari akses cepat' : 'Sematkan ke akses cepat'}
                              aria-label={isPinned ? 'Lepas dari akses cepat' : 'Sematkan ke akses cepat'}
                            >
                              <Star size={14} className={isPinned ? 'fill-amber-500' : ''} aria-hidden="true" />
                            </button>
                            <ArrowRight size={15} className="text-slate-400 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                ) : (
                  <div className="grid md:grid-cols-2 gap-4 md:gap-5">
                    {section.items.map(({ title, description, path, icon: Icon, tone }, index) => {
                      const isPinned = pinnedPaths.includes(path);
                      return (
                        <motion.div
                          key={path}
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: sectionIndex * 0.03 + index * 0.025 }}
                        >
                          <Link
                            to={path}
                            className="liquid-nav group block h-full rounded-[2rem] p-5 md:p-6 lf-density-card transition-transform hover:-translate-y-0.5"
                          >
                            <div className="flex items-start justify-between gap-4">
                              <div className="flex items-center gap-2.5">
                                <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${toneClass[tone]}`}>
                                  <Icon size={19} strokeWidth={1.9} aria-hidden="true" />
                                </div>
                                <StatusBadge badge={liveBadges[path]} />
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={(e) => togglePin(e, path)}
                                  className={`w-8 h-8 rounded-xl flex items-center justify-center transition ${
                                    isPinned
                                      ? 'bg-amber-500/15 text-amber-500'
                                      : 'bg-white/40 dark:bg-white/[.04] text-slate-300 hover:text-amber-500'
                                  }`}
                                  title={isPinned ? 'Lepas dari akses cepat' : 'Sematkan ke akses cepat'}
                                  aria-label={isPinned ? 'Lepas dari akses cepat' : 'Sematkan ke akses cepat'}
                                >
                                  <Star size={14} className={isPinned ? 'fill-amber-500' : ''} aria-hidden="true" />
                                </button>
                                <ArrowRight size={15} className="text-slate-300 group-hover:text-slate-500 group-hover:translate-x-1 transition-all" aria-hidden="true" />
                              </div>
                            </div>
                            <h3 className="text-base md:text-lg font-semibold mt-5">{title}</h3>
                            <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed mt-2">{description}</p>
                          </Link>
                        </motion.div>
                      );
                    })}
                  </div>
                )}
              </section>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
