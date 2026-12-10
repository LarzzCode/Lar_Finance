import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { addMonths, endOfWeek, format, isSameMonth, startOfWeek, subMonths, subWeeks } from 'date-fns';
import { id } from 'date-fns/locale';
import {
  ArrowDownRight,
  ArrowRightLeft,
  ArrowUpRight,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Eye,
  EyeOff,
  Moon,
  PiggyBank,
  ReceiptText,
  Sun,
  Target,
  WalletCards,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { usePrivacy } from '../context/PrivacyContext';
import {
  compareTransactionsChronologically,
  currentMonthRange,
  extractReceiptRef,
  extractTransactionTime,
  fetchAllUserRows,
  loadAccessibleCategories,
  rupiah,
} from '../lib/financeDataV35';
import { buildFinancialForecast } from '../lib/forecastingV33';
import { HABIT_EVENTS, loadQuickPresets } from '../lib/habitsAndPresetsV39';
import ForecastSnapshotV33 from '../components/ForecastSnapshotV33';
import QuickPresetsPanelV39 from '../components/QuickPresetsPanelV39';
import DailyHabitCardV39 from '../components/DailyHabitCardV39';

const percentChange = (current, previous) => {
  if (previous <= 0) return current > 0 ? 100 : 0;
  return ((current - previous) / previous) * 100;
};

export default function HomeV37() {
  const { user } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const { isStealth, toggleStealth } = usePrivacy();
  const [profile, setProfile] = useState({ full_name: '', avatar_url: '' });
  const [allTx, setAllTx] = useState([]);
  const [walletsList, setWalletsList] = useState([]);
  const [categoriesList, setCategoriesList] = useState([]);
  const [presets, setPresets] = useState(() => loadQuickPresets(user));
  const [budgets, setBudgets] = useState([]);
  const [walletCount, setWalletCount] = useState(0);
  const [forecastData, setForecastData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [summaryMode, setSummaryMode] = useState('lifetime');
  const [selectedMonthDate, setSelectedMonthDate] = useState(new Date());

  useEffect(() => {
    const syncPresets = () => setPresets(loadQuickPresets(user));
    syncPresets();
    window.addEventListener(HABIT_EVENTS.PRESETS_CHANGED, syncPresets);
    return () => window.removeEventListener(HABIT_EVENTS.PRESETS_CHANGED, syncPresets);
  }, [user?.id, user?.user_metadata?.quick_presets]);

  const userId = user?.id;

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!userId) return;
    if (!silent) setLoading(true);

    const [
      profileRes,
      txRes,
      walletRes,
      categoryRes,
      transferRes,
      adjustmentRes,
      budgetRes,
      subRes,
      recurringRes,
      sinkingRes,
      goalRes,
    ] = await Promise.all([
      supabase.from('profiles').select('full_name, avatar_url').eq('id', userId).single(),
      fetchAllUserRows(() =>
        supabase
          .from('transactions')
          .select('id, amount, category_id, wallet_id, transaction_date, description, created_at, tags, categories(name, type), wallets(name)')
          .eq('user_id', userId)
          .order('transaction_date', { ascending: false })
          .order('created_at', { ascending: false })
      ),
      supabase.from('wallets').select('*').eq('user_id', userId).order('created_at'),
      loadAccessibleCategories(supabase, userId),
      fetchAllUserRows(() =>
        supabase.from('transfers').select('amount, from_wallet_id, to_wallet_id, transfer_date, created_at').eq('user_id', userId)
      ),
      supabase.from('wallet_adjustments').select('amount, wallet_id, adjustment_date, actual_balance, created_at').eq('user_id', userId),
      supabase.from('budgets').select('id, amount, category_id, categories(name)').eq('user_id', userId),
      supabase.from('subscriptions').select('id, name, amount, due_date, category_id').eq('user_id', userId),
      supabase.from('recurring_transactions').select('id, name, type, amount, day_of_month, category_id, is_active, last_posted_month').eq('user_id', userId),
      supabase.from('sinking_fund_contributions').select('amount').eq('user_id', userId),
      supabase.from('goals').select('current_amount').eq('user_id', userId),
    ]);

    if (profileRes.data) setProfile(profileRes.data);

    const transactions = [...(txRes.data || [])].sort(compareTransactionsChronologically);
    const wallets = walletRes.data || [];
    const userBudgets = budgetRes.data || [];

    setAllTx(transactions);
    setWalletsList(wallets);
    setCategoriesList(categoryRes.data || []);
    setBudgets(userBudgets);
    setWalletCount(wallets.length);

    const hasForecastError = [txRes, walletRes, transferRes, adjustmentRes, budgetRes, subRes, recurringRes].some((r) => r.error);
    if (!hasForecastError) {
      const sinkingSum = (sinkingRes.data || []).reduce((sum, item) => sum + Number(item.amount || 0), 0);
      const goalSum = (goalRes.data || []).reduce((sum, item) => sum + Number(item.current_amount || 0), 0);
      setForecastData(buildFinancialForecast({
        transactions,
        wallets,
        transfers: transferRes.data || [],
        adjustments: adjustmentRes.data || [],
        budgets: userBudgets,
        subscriptions: subRes.data || [],
        recurring: recurringRes.data || [],
        earmarkedAmount: sinkingSum + goalSum,
      }));
    }

    setLoading(false);
  }, [userId]);

  useEffect(() => {
    load();
  }, [load]);

  const recent = useMemo(() => allTx.slice(0, 5), [allTx]);

  const monthTx = useMemo(() => {
    const { start, end } = currentMonthRange();
    return allTx.filter((tx) => tx.transaction_date >= start && tx.transaction_date <= end);
  }, [allTx]);

  const lifetime = useMemo(() => allTx.reduce((acc, tx) => {
    const amount = Number(tx.amount || 0);
    if (tx.categories?.type === 'income') acc.income += amount;
    else acc.expense += amount;
    return acc;
  }, { income: 0, expense: 0 }), [allTx]);

  const monthly = useMemo(() => {
    const monthKey = format(selectedMonthDate, 'yyyy-MM');
    let income = 0;
    let expense = 0;

    allTx.forEach((tx) => {
      if (tx.transaction_date && tx.transaction_date.startsWith(monthKey)) {
        const amount = Number(tx.amount || 0);
        if (tx.categories?.type === 'income') income += amount;
        else expense += amount;
      }
    });

    return { income, expense, net: income - expense };
  }, [allTx, selectedMonthDate]);

  const isMonthly = summaryMode === 'monthly';
  const currentSummary = isMonthly ? monthly : lifetime;
  const currentNet = currentSummary.income - currentSummary.expense;
  const monthName = format(selectedMonthDate, 'MMMM yyyy', { locale: id });

  const week = useMemo(() => {
    const now = new Date();
    const thisStart = format(startOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd');
    const thisEnd = format(endOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd');
    const prevStart = format(startOfWeek(subWeeks(now, 1), { weekStartsOn: 1 }), 'yyyy-MM-dd');
    const prevEnd = format(endOfWeek(subWeeks(now, 1), { weekStartsOn: 1 }), 'yyyy-MM-dd');

    const sum = (from, to) => allTx
      .filter((tx) => tx.transaction_date >= from && tx.transaction_date <= to)
      .reduce((acc, tx) => {
        const amount = Number(tx.amount || 0);
        if (tx.categories?.type === 'income') acc.income += amount;
        else acc.expense += amount;
        return acc;
      }, { income: 0, expense: 0 });

    return { current: sum(thisStart, thisEnd), previous: sum(prevStart, prevEnd) };
  }, [allTx]);

  const budgetState = useMemo(() => budgets.map((budget) => {
    const targetTx = isMonthly
      ? allTx.filter((tx) => tx.transaction_date && tx.transaction_date.startsWith(format(selectedMonthDate, 'yyyy-MM')))
      : monthTx;
    const spent = targetTx
      .filter((tx) => tx.categories?.type === 'expense' && String(tx.category_id) === String(budget.category_id))
      .reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
    const amount = Number(budget.amount || 0);
    return { ...budget, spent, percent: amount > 0 ? (spent / amount) * 100 : 0 };
  }).sort((a, b) => b.percent - a.percent), [budgets, monthTx, allTx, isMonthly, selectedMonthDate]);

  const alertBudget = budgetState.find((item) => item.percent >= 70);
  const expenseDelta = percentChange(week.current.expense, week.previous.expense);
  const firstName = profile.full_name?.trim().split(' ')[0] || 'Boss';
  const display = (value) => (loading ? '…' : rupiah(value));

  return (
    <main className="min-h-screen pb-36 md:pb-16 pt-8 md:pt-32 text-slate-900 dark:text-slate-100">
      <div className="max-w-7xl mx-auto px-4 md:px-8">
        <header className="mb-6">
          <p className="text-[10px] uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
            {isMonthly ? `Dashboard · Arus kas ${monthName}` : 'Dashboard · Lifetime cashflow'}
          </p>
          <div className="mt-1 flex items-center justify-between gap-4">
            <h1 className="min-w-0 text-[2rem] md:text-[2.7rem] font-semibold tracking-[-0.04em]">Hi, {firstName}</h1>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={toggleStealth}
                aria-pressed={isStealth}
                aria-label="Sensor nominal uang"
                title="Mode privasi (shortcut B)"
                className={`w-11 h-11 rounded-full md:hidden flex items-center justify-center border shadow-sm transition ${
                  isStealth
                    ? 'bg-indigo-600 text-white border-indigo-500'
                    : 'liquid-nav text-slate-600 dark:text-slate-300 border-white/60 dark:border-white/10'
                }`}
              >
                {isStealth ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                className="w-11 h-11 rounded-full liquid-nav text-slate-600 dark:text-slate-300 md:hidden flex items-center justify-center border border-white/60 dark:border-white/10 shadow-sm"
                aria-label={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
                title={isDark ? 'Mode terang' : 'Mode gelap'}
              >
                {isDark ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
              </button>
              <Link to="/profile" className="shrink-0 block rounded-full overflow-hidden" aria-label="Buka profil">
                <img
                  src={profile.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(firstName)}&background=111827&color=fff`}
                  alt="Profil pengguna"
                  width={44}
                  height={44}
                  fetchPriority="high"
                  className="lf-avatar w-11 h-11 aspect-square rounded-full object-cover object-center block shrink-0"
                />
              </Link>
            </div>
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
            {isMonthly
              ? `Menampilkan ringkasan keuangan untuk bulan ${monthName}.`
              : 'Angka utama dihitung kumulatif sejak kamu mulai memakai Lar Finance, bukan di-reset tiap bulan.'}
          </p>
        </header>

        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div className="grid grid-cols-2 sm:inline-flex liquid-nav-pill rounded-2xl p-1 gap-1">
            <button
              type="button"
              onClick={() => setSummaryMode('lifetime')}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all text-center ${
                summaryMode === 'lifetime'
                  ? 'liquid-primary text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Semua waktu
            </button>
            <button
              type="button"
              onClick={() => setSummaryMode('monthly')}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all text-center ${
                summaryMode === 'monthly'
                  ? 'liquid-primary text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Per bulan
            </button>
          </div>

          {isMonthly && (
            <div className="flex items-center gap-2">
              <div className="liquid-nav-pill rounded-2xl px-2 py-1 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedMonthDate((prev) => subMonths(prev, 1))}
                  className="w-8 h-8 rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 transition"
                  aria-label="Bulan sebelumnya"
                >
                  <ChevronLeft size={16} aria-hidden="true" />
                </button>
                <span className="text-xs font-semibold capitalize px-2 min-w-[110px] text-center select-none">
                  {monthName}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedMonthDate((prev) => addMonths(prev, 1))}
                  className="w-8 h-8 rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 transition"
                  aria-label="Bulan berikutnya"
                >
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </div>
              {!isSameMonth(selectedMonthDate, new Date()) && (
                <button
                  type="button"
                  onClick={() => setSelectedMonthDate(new Date())}
                  className="liquid-nav px-3 py-1.5 rounded-xl text-[11px] font-semibold text-indigo-600 dark:text-indigo-300 hover:underline"
                >
                  Bulan ini
                </button>
              )}
            </div>
          )}
        </div>

        <section className="relative overflow-hidden rounded-[2.5rem] border border-white/70 dark:border-white/10 bg-white/52 dark:bg-slate-900/48 backdrop-blur-[30px] p-6 md:p-9 mb-5">
          <div className="absolute -right-20 -top-20 w-64 h-64 rounded-full bg-rose-300/20 blur-3xl pointer-events-none" />
          <div className="relative grid lg:grid-cols-[1.2fr_.8fr] gap-7 lg:items-end">
            <div>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
                    {isMonthly ? `Pengeluaran ${monthName}` : 'Total pengeluaran'}
                  </p>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                    {isMonthly
                      ? `Akumulasi transaksi pengeluaran bulan ${monthName}.`
                      : 'Akumulasi seluruh transaksi sejak mulai digunakan.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={toggleStealth}
                  aria-pressed={isStealth}
                  className={`w-11 h-11 rounded-2xl inline-flex items-center justify-center transition ${
                    isStealth
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'liquid-nav-pill text-slate-700 dark:text-slate-200'
                  }`}
                  aria-label="Sensor nominal uang"
                  title="Mode privasi (shortcut B)"
                >
                  {isStealth ? <EyeOff size={18} strokeWidth={1.9} aria-hidden="true" /> : <Eye size={18} strokeWidth={1.9} aria-hidden="true" />}
                </button>
              </div>
              <p className="lf-money text-[clamp(1.85rem,9.2vw,2.8rem)] md:text-[4.5rem] leading-none font-semibold tracking-[-0.055em] mt-5 whitespace-nowrap">
                {display(currentSummary.expense)}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="liquid-nav rounded-[1.6rem] p-4 min-w-0 overflow-hidden">
                <p className="text-[10px] uppercase tracking-wide text-emerald-600">
                  {isMonthly ? 'Pemasukan bulan ini' : 'Total pemasukan'}
                </p>
                <p className="lf-money text-[clamp(.78rem,3.4vw,1.125rem)] md:text-lg font-semibold mt-2 break-words">
                  {display(currentSummary.income)}
                </p>
              </div>
              <div className="liquid-nav rounded-[1.6rem] p-4 min-w-0 overflow-hidden">
                <p className="text-[10px] uppercase tracking-wide text-indigo-600 dark:text-indigo-300">
                  {isMonthly ? 'Net bulan ini' : 'Net keseluruhan'}
                </p>
                <p className={`lf-money text-[clamp(.78rem,3.4vw,1.125rem)] md:text-lg font-semibold mt-2 break-words ${currentNet < 0 ? 'text-rose-500' : ''}`}>
                  {display(currentNet)}
                </p>
              </div>
            </div>
          </div>
        </section>

        <ForecastSnapshotV33 preloadedForecast={forecastData} loading={loading} />

        <QuickPresetsPanelV39
          variant="home"
          user={user}
          wallets={walletsList}
          categories={categoriesList}
          presets={presets}
          onPresetsChange={setPresets}
          onTransactionLogged={() => load({ silent: true })}
          loadingData={loading}
        />

        <DailyHabitCardV39 user={user} transactions={allTx} loading={loading} />

        <section className="grid md:grid-cols-2 gap-5 mb-5">
          <div className="liquid-nav rounded-[2.2rem] p-5 md:p-6">
            <div className="flex items-center justify-between mb-5">
              <div>
                <p className="text-[10px] uppercase tracking-[0.15em] text-slate-500 dark:text-slate-400">Weekly comparison</p>
                <h2 className="text-xl font-semibold mt-1">Minggu ini vs minggu lalu</h2>
              </div>
              {expenseDelta <= 0
                ? <ArrowDownRight className="text-emerald-500" size={20} aria-hidden="true" />
                : <ArrowUpRight className="text-rose-500" size={20} aria-hidden="true" />}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-white/40 dark:bg-white/[.04] p-4">
                <p className="text-[10px] text-slate-500 dark:text-slate-400">Minggu ini</p>
                <p className="lf-money text-lg font-semibold mt-1">{rupiah(week.current.expense)}</p>
              </div>
              <div className="rounded-2xl bg-white/40 dark:bg-white/[.04] p-4">
                <p className="text-[10px] text-slate-500 dark:text-slate-400">Minggu lalu</p>
                <p className="lf-money text-lg font-semibold mt-1">{rupiah(week.previous.expense)}</p>
              </div>
            </div>
            <p className={`text-sm mt-4 ${expenseDelta <= 0 ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-500'}`}>
              {Math.abs(Math.round(expenseDelta))}% {expenseDelta <= 0 ? 'lebih hemat' : 'lebih tinggi'} dibanding minggu lalu.
            </p>
          </div>

          <div className="liquid-nav rounded-[2.2rem] p-5 md:p-6">
            <div className="flex items-center justify-between mb-5">
              <div>
                <p className="text-[10px] uppercase tracking-[0.15em] text-slate-500 dark:text-slate-400">
                  {isMonthly ? `Budget ${monthName}` : 'Budget bulan berjalan'}
                </p>
                <h2 className="text-xl font-semibold mt-1">Batas pengeluaran</h2>
              </div>
              <Target size={20} className="text-indigo-500" aria-hidden="true" />
            </div>

            {alertBudget ? (
              <>
                <p className="text-sm text-slate-500 dark:text-slate-400">{alertBudget.categories?.name || 'Kategori'} sudah terpakai</p>
                <p className={`text-4xl font-semibold tracking-[-0.04em] mt-2 ${
                  alertBudget.percent >= 100 ? 'text-rose-500' : alertBudget.percent >= 90 ? 'text-orange-500' : 'text-amber-500'
                }`}>
                  {Math.round(alertBudget.percent)}%
                </p>
                <div className="mt-4 h-2 rounded-full bg-slate-200/60 dark:bg-white/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${alertBudget.percent >= 100 ? 'bg-rose-500' : alertBudget.percent >= 90 ? 'bg-orange-500' : 'bg-amber-500'}`}
                    style={{ width: `${Math.min(alertBudget.percent, 100)}%` }}
                  />
                </div>
                <Link to="/budget" className="inline-block mt-4 text-sm font-medium text-indigo-600 dark:text-indigo-300">Buka Budget</Link>
              </>
            ) : (
              <div className="py-7 text-center">
                <PiggyBank size={28} className="mx-auto text-slate-300 mb-3" aria-hidden="true" />
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {isMonthly ? `Belum ada budget di bulan ${monthName} yang melewati 70%.` : 'Belum ada budget bulan ini yang melewati 70%.'}
                </p>
              </div>
            )}
          </div>
        </section>

        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 md:gap-4 mb-5">
          {[
            ['/input', 'Catat & Struk', 'Scan QRIS / struk', CircleDollarSign],
            ['/wrapped', 'Wrapped', 'Kilas balik bulan', BarChart3],
            ['/transfer', 'Transfer', 'Antar dompet', ArrowRightLeft],
            ['/rekap', 'Laporan', 'Semua waktu', ReceiptText],
            ['/wallet', 'Dompet', `${walletCount} aktif`, WalletCards],
            ['/budget', 'Budget', 'Bulanan', PiggyBank],
          ].map(([href, title, subtitle, Icon]) => (
            <Link key={href} to={href} className="liquid-nav rounded-[1.7rem] p-5 hover:bg-white/75 dark:hover:bg-slate-800/70 transition">
              <Icon size={18} className="text-indigo-500" aria-hidden="true" />
              <p className="text-sm font-semibold mt-4">{title}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{subtitle}</p>
            </Link>
          ))}
        </section>

        <section className="liquid-nav rounded-[2.2rem] p-5 md:p-7">
          <div className="flex items-center justify-between mb-5">
            <div>
              <p className="text-[10px] uppercase tracking-[0.15em] text-slate-500 dark:text-slate-400">Aktivitas terakhir</p>
              <h2 className="text-xl font-semibold mt-1">Transaksi terbaru</h2>
            </div>
            <Link to="/rekap" className="text-xs font-medium text-indigo-600 dark:text-indigo-300">Lihat semua</Link>
          </div>

          {loading ? <div className="h-32 animate-pulse" /> : recent.length ? (
            <div className="divide-y divide-white/50 dark:divide-white/10">
              {recent.map((tx) => {
                const income = tx.categories?.type === 'income';
                const hasReceipt = Boolean(extractReceiptRef(tx.tags));
                const txTime = extractTransactionTime(tx.tags);
                return (
                  <div key={tx.id} className="py-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <p className="text-sm font-semibold truncate">{tx.description || tx.categories?.name || 'Transaksi'}</p>
                        {hasReceipt && (
                          <span className="shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-600 dark:text-indigo-300">
                            Struk
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate tabular-nums">
                        {tx.categories?.name || 'Lainnya'} · {tx.wallets?.name || 'Manual'} · {tx.transaction_date}{txTime ? ` · ${txTime}` : ''}
                      </p>
                    </div>
                    <p className={`lf-money shrink-0 text-right text-sm sm:text-base font-semibold whitespace-nowrap pl-2 tabular-nums ${income ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-500'}`}>
                      {income ? '+' : '-'}{rupiah(tx.amount)}
                    </p>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">Belum ada transaksi. Mulai dari Catat.</div>
          )}
        </section>
      </div>
    </main>
  );
}
