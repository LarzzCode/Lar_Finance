import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { addMonths, endOfWeek, format, isSameMonth, startOfWeek, subMonths, subWeeks } from 'date-fns';
import { id } from 'date-fns/locale';
import {
  ArrowDownRight,
  ArrowRightLeft,
  ArrowUp,
  ArrowDown,
  ArrowUpRight,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Eye,
  EyeOff,
  Inbox,
  Moon,
  PiggyBank,
  ReceiptText,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sun,
  Target,
  WalletCards,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { usePrivacy } from '../context/PrivacyContext';
import {
  calculateWalletBalances,
  compareTransactionsChronologically,
  currentMonthRange,
  extractReceiptRef,
  extractTransactionTime,
  fetchAllUserRows,
  loadAccessibleCategories,
  rupiah,
  visibleUserTags,
  withReceiptTag,
} from '../lib/financeDataV35';
import { buildFinancialForecast } from '../lib/forecastingV33';
import { HABIT_EVENTS, loadQuickPresets } from '../lib/habitsAndPresetsV39';
import { confirmDialog } from '../lib/confirmDialogV40';
import { calculateBudgetBurnMetrics, calculateGlobalSafeToSpend } from '../lib/goalsAndBurnRateV43';
import { showDynamicIsland } from '../lib/iosMotionV42';
import { detectInboxTransferPairs } from '../lib/transferPairDetectorV43';
import {
  dispatchUiEvent,
  loadDashboardLayout,
  moveDashboardWidget,
  resetDashboardLayout,
  saveDashboardLayout,
  UI_EVENTS,
} from '../lib/uiEnhancementsV40';
import { enqueueOfflineItem, isNetworkFailure } from '../lib/offlineQueue';
import { triggerAutoSheetsSync } from '../lib/googleSheetsSyncV38';
import { triggerLightHaptic } from '../lib/iosMotionV42';
import {
  consumePendingCashflowPulse,
  SPATIAL_EVENTS,
  triggerCashflowPulse,
} from '../lib/iosSpatialV44';
import { getTabCache, setTabCache } from '../lib/tabViewCacheV43';
import AnimatedNumberV40 from '../components/AnimatedNumberV40';
import AppleWalletStackV42 from '../components/AppleWalletStackV42';
import AutoInboxSheetV41 from '../components/AutoInboxSheetV41';
import CategoryIcon from '../components/CategoryIcon';
import DashboardMiniAnalyticsV40 from '../components/DashboardMiniAnalyticsV40';
import ForecastSnapshotV33 from '../components/ForecastSnapshotV33';
import { DashboardSkeletonV40, GlassSkeletonBlock } from '../components/GlassSkeletonV40';
import NativeModalDialog from '../components/NativeModalDialog';
import QuickPresetsPanelV39 from '../components/QuickPresetsPanelV39';
import DailyHabitCardV39 from '../components/DailyHabitCardV39';
import SwipeableTxRowV40 from '../components/SwipeableTxRowV40';
import TransactionDetailDialogV42 from '../components/TransactionDetailDialogV42';
import TransactionEditDialogV38 from '../components/TransactionEditDialogV38';
import TxContextMenuV42 from '../components/TxContextMenuV42';
import { showUndoTrashToast } from '../components/UndoTrashToastV40';
import WealthScrubberV43 from '../components/WealthScrubberV43';

const percentChange = (current, previous) => {
  if (previous <= 0) return current > 0 ? 100 : 0;
  return ((current - previous) / previous) * 100;
};

export default function HomeV37() {
  const { user } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const { isStealth, toggleStealth } = usePrivacy();
  const [initialCache] = useState(() => getTabCache('home', user?.id));
  const [profile, setProfile] = useState(() => initialCache?.profile || { full_name: '', avatar_url: '' });
  const [allTx, setAllTx] = useState(() => initialCache?.allTx || []);
  const [walletsList, setWalletsList] = useState(() => initialCache?.walletsList || []);
  const [categoriesList, setCategoriesList] = useState(() => initialCache?.categoriesList || []);
  const [rulesList, setRulesList] = useState(() => initialCache?.rulesList || []);
  const [presets, setPresets] = useState(() => loadQuickPresets(user));
  const [budgets, setBudgets] = useState(() => initialCache?.budgets || []);
  const [walletCount, setWalletCount] = useState(() => initialCache?.walletCount || 0);
  const [forecastData, setForecastData] = useState(() => initialCache?.forecastData || null);
  const [loading, setLoading] = useState(() => !initialCache);
  const [summaryMode, setSummaryMode] = useState('lifetime');
  const [selectedMonthDate, setSelectedMonthDate] = useState(new Date());

  const [widgetLayout, setWidgetLayout] = useState(() => loadDashboardLayout(user?.id));
  const [layoutModalOpen, setLayoutModalOpen] = useState(false);

  const [editingTx, setEditingTx] = useState(null);
  const [detailTx, setDetailTx] = useState(null);
  const [contextTx, setContextTx] = useState(null);
  const [savingTx, setSavingTx] = useState(false);
  const [receiptViewer, setReceiptViewer] = useState({ open: false, url: '', title: '' });
  const [inboxItems, setInboxItems] = useState(() => initialCache?.inboxItems || []);
  const [inboxSheetOpen, setInboxSheetOpen] = useState(false);

  useEffect(() => {
    setWidgetLayout(loadDashboardLayout(user?.id));
  }, [user?.id]);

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
      ruleRes,
      inboxRes,
    ] = await Promise.all([
      supabase.from('profiles').select('full_name, avatar_url').eq('id', userId).single(),
      fetchAllUserRows(() =>
        supabase
          .from('transactions')
          .select('id, amount, category_id, wallet_id, payment_method, split_group_id, transaction_date, description, created_at, tags, categories(name, type, icon), wallets(name)')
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
      supabase.from('category_rules').select('*').eq('user_id', userId).eq('is_active', true).order('priority'),
      supabase.from('transaction_inbox').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
    ]);

    const prevCache = getTabCache('home', userId);
    const nextProfile = profileRes.data || prevCache?.profile || { full_name: '', avatar_url: '' };
    if (profileRes.data) setProfile(profileRes.data);

    const transactions = [...(txRes.data || [])].sort(compareTransactionsChronologically);
    const rawWallets = walletRes.data || [];
    const transfers = transferRes.data || [];
    const adjustments = adjustmentRes.data || [];
    const enrichedWallets = calculateWalletBalances(rawWallets, transactions, transfers, adjustments);
    const userBudgets = budgetRes.data || [];
    const nextCategories = categoryRes.data || [];
    const nextRules = ruleRes.data || [];
    const nextInbox = !inboxRes.error ? (inboxRes.data || []) : (prevCache?.inboxItems || []);

    setAllTx(transactions);
    setWalletsList(enrichedWallets);
    setCategoriesList(nextCategories);
    setRulesList(nextRules);
    setBudgets(userBudgets);
    setWalletCount(rawWallets.length);
    if (!inboxRes.error) setInboxItems(nextInbox);

    const hasForecastError = [txRes, walletRes, transferRes, adjustmentRes, budgetRes, subRes, recurringRes].some((r) => r.error);
    let nextForecast = prevCache?.forecastData || null;
    if (!hasForecastError) {
      const sinkingSum = (sinkingRes.data || []).reduce((sum, item) => sum + Number(item.amount || 0), 0);
      const goalSum = (goalRes.data || []).reduce((sum, item) => sum + Number(item.current_amount || 0), 0);
      nextForecast = buildFinancialForecast({
        transactions,
        wallets: rawWallets,
        transfers,
        adjustments,
        budgets: userBudgets,
        subscriptions: subRes.data || [],
        recurring: recurringRes.data || [],
        earmarkedAmount: sinkingSum + goalSum,
      });
      setForecastData(nextForecast);
    }

    setTabCache('home', userId, {
      profile: nextProfile,
      allTx: transactions,
      walletsList: enrichedWallets,
      categoriesList: nextCategories,
      rulesList: nextRules,
      budgets: userBudgets,
      walletCount: rawWallets.length,
      forecastData: nextForecast,
      inboxItems: nextInbox,
    });

    setLoading(false);
  }, [userId]);

  useEffect(() => {
    load({ silent: Boolean(getTabCache('home', userId)) });
  }, [load, userId]);

  const reloadInboxOnly = useCallback(async () => {
    if (!userId) return;
    const { data, error } = await supabase
      .from('transaction_inbox')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (!error) setInboxItems(data || []);
  }, [userId]);

  useEffect(() => {
    const refresh = () => load({ silent: true });
    const openInbox = () => {
      reloadInboxOnly();
      setInboxSheetOpen(true);
    };
    window.addEventListener(UI_EVENTS.TRANSACTIONS_CHANGED, refresh);
    window.addEventListener(UI_EVENTS.INBOX_CHANGED, reloadInboxOnly);
    window.addEventListener(UI_EVENTS.OPEN_INBOX_SHEET, openInbox);
    return () => {
      window.removeEventListener(UI_EVENTS.TRANSACTIONS_CHANGED, refresh);
      window.removeEventListener(UI_EVENTS.INBOX_CHANGED, reloadInboxOnly);
      window.removeEventListener(UI_EVENTS.OPEN_INBOX_SHEET, openInbox);
    };
  }, [load, reloadInboxOnly]);

  const handleDuplicateTx = async (tx) => {
    if (!userId || !tx || savingTx) return;
    const now = new Date();
    const cleanTags = visibleUserTags(tx.tags);
    const clonedRow = {
      user_id: userId,
      amount: Number(tx.amount || 0),
      transaction_date: format(now, 'yyyy-MM-dd'),
      description: String(tx.description || tx.categories?.name || 'Transaksi').slice(0, 180),
      category_id: tx.category_id,
      wallet_id: tx.wallet_id,
      payment_method: tx.payment_method || tx.wallets?.name || 'Manual',
      tags: withReceiptTag(cleanTags, '', format(now, 'HH:mm')),
    };

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      enqueueOfflineItem(userId, { targetTable: 'transactions', rows: [clonedRow] });
      toast.success(`Offline · Duplikat "${clonedRow.description}" masuk antrean lokal`);
      dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
      return;
    }

    setSavingTx(true);
    let result;
    try {
      result = await supabase.from('transactions').insert([clonedRow]);
    } catch (err) {
      result = { error: err };
    }
    setSavingTx(false);

    if (result?.error) {
      if (isNetworkFailure(result.error)) {
        enqueueOfflineItem(userId, { targetTable: 'transactions', rows: [clonedRow] });
        toast.success(`Koneksi terputus · Duplikat "${clonedRow.description}" masuk antrean lokal`);
        dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
        return;
      }
      toast.error(result.error.message || 'Gagal menduplikat transaksi');
      return;
    }

    triggerAutoSheetsSync(supabase, user);
    const dupType = tx.categories?.type === 'income' ? 'income' : 'expense';
    triggerCashflowPulse({
      type: dupType,
      amount: clonedRow.amount,
      walletId: clonedRow.wallet_id || null,
    });
    dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
    showDynamicIsland({
      tone: dupType,
      title: clonedRow.description,
      subtitle: 'Diduplikat ke hari ini',
      amount: clonedRow.amount,
      type: dupType,
    });
    load({ silent: true });
  };

  const handleTrashTx = async (tx) => {
    if (!userId || !tx || savingTx) return;
    const label = tx.description || tx.categories?.name || 'transaksi ini';
    const ok = await confirmDialog({
      title: 'Pindahkan ke Trash?',
      message: `"${label}" akan dipindahkan ke Trash dan masih bisa dipulihkan selama 30 hari.`,
      confirmLabel: 'Pindahkan',
      cancelLabel: 'Batal',
      tone: 'danger',
    });
    if (!ok) return;

    setSavingTx(true);
    const { data: trashId, error } = await supabase.rpc('trash_transaction', { p_transaction_id: tx.id });
    setSavingTx(false);

    if (error) {
      toast.error(error.message || 'Gagal memindahkan transaksi ke Trash');
      return;
    }

    triggerAutoSheetsSync(supabase, user);
    dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
    showDynamicIsland({
      tone: 'trash',
      title: label,
      subtitle: 'Dipindahkan ke Trash (30 hari)',
      amount: tx.amount,
      type: null,
    });
    showUndoTrashToast({
      supabase,
      user,
      trashIds: trashId ? [trashId] : [],
      message: 'Transaksi dipindahkan ke Trash',
      onRestored: () => load({ silent: true }),
    });
    load({ silent: true });
  };

  useEffect(() => {
    if (!userId) return undefined;
    const channel = supabase
      .channel(`home-inbox-${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'transaction_inbox',
          filter: `user_id=eq.${userId}`,
        },
        () => {
          reloadInboxOnly();
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, reloadInboxOnly]);

  const openReceiptViewer = async (event, tx) => {
    event.stopPropagation();
    const ref = extractReceiptRef(tx?.tags);
    if (!ref) return;
    const { resolveReceiptAttachmentUrl } = await import('../lib/receiptScannerV38');
    const url = await resolveReceiptAttachmentUrl(ref, supabase);
    if (!url) {
      toast.error('Lampiran struk tersimpan lokal di perangkat lain atau sudah dihapus');
      return;
    }
    setReceiptViewer({
      open: true,
      url,
      title: tx.description || tx.categories?.name || 'Bukti transaksi',
    });
  };

  const recent = useMemo(() => allTx.slice(0, 5), [allTx]);

  const monthTx = useMemo(() => {
    const { start, end } = currentMonthRange();
    return allTx.filter((tx) => tx.transaction_date >= start && tx.transaction_date <= end);
  }, [allTx]);

  const selectedMonthKey = format(selectedMonthDate, 'yyyy-MM');
  const selectedMonthTx = useMemo(
    () => allTx.filter((tx) => tx.transaction_date && tx.transaction_date.startsWith(selectedMonthKey)),
    [allTx, selectedMonthKey]
  );

  const lifetime = useMemo(() => allTx.reduce((acc, tx) => {
    const amount = Number(tx.amount || 0);
    if (tx.categories?.type === 'income') acc.income += amount;
    else acc.expense += amount;
    return acc;
  }, { income: 0, expense: 0 }), [allTx]);

  const monthly = useMemo(() => selectedMonthTx.reduce((acc, tx) => {
    const amount = Number(tx.amount || 0);
    if (tx.categories?.type === 'income') acc.income += amount;
    else acc.expense += amount;
    return acc;
  }, { income: 0, expense: 0 }), [selectedMonthTx]);

  const isMonthly = summaryMode === 'monthly';
  const currentSummary = isMonthly ? monthly : lifetime;
  const currentNet = currentSummary.income - currentSummary.expense;

  const [heroPulse, setHeroPulse] = useState(null);
  const heroPulseTimerRef = useRef(0);
  const prevLifetimeRef = useRef({ ready: false, income: 0, expense: 0 });

  const fireHeroPulse = useCallback((pulseType) => {
    if (heroPulseTimerRef.current) window.clearTimeout(heroPulseTimerRef.current);
    setHeroPulse({
      id: Date.now() + Math.random(),
      type: pulseType === 'income' ? 'income' : 'expense',
    });
    triggerLightHaptic(12);
    heroPulseTimerRef.current = window.setTimeout(() => {
      heroPulseTimerRef.current = 0;
      setHeroPulse(null);
    }, 760);
  }, []);

  useEffect(() => {
    const pending = consumePendingCashflowPulse(8000);
    if (pending) {
      fireHeroPulse(pending.type);
    }

    const onPulse = (event) => {
      if (event?.detail?.type) {
        fireHeroPulse(event.detail.type);
      }
    };

    window.addEventListener(SPATIAL_EVENTS.CASHFLOW_PULSE, onPulse);
    return () => {
      window.removeEventListener(SPATIAL_EVENTS.CASHFLOW_PULSE, onPulse);
      if (heroPulseTimerRef.current) {
        window.clearTimeout(heroPulseTimerRef.current);
        heroPulseTimerRef.current = 0;
      }
    };
  }, [fireHeroPulse]);

  useEffect(() => {
    if (loading) return;
    if (!prevLifetimeRef.current.ready) {
      prevLifetimeRef.current = {
        ready: true,
        income: lifetime.income,
        expense: lifetime.expense,
      };
      return;
    }

    const incomeDiff = lifetime.income - prevLifetimeRef.current.income;
    const expenseDiff = lifetime.expense - prevLifetimeRef.current.expense;
    prevLifetimeRef.current = {
      ready: true,
      income: lifetime.income,
      expense: lifetime.expense,
    };

    if (incomeDiff > 0) {
      fireHeroPulse('income');
    } else if (expenseDiff > 0) {
      fireHeroPulse('expense');
    }
  }, [loading, lifetime.income, lifetime.expense, fireHeroPulse]);
  const monthName = format(selectedMonthDate, 'MMMM yyyy', { locale: id });
  const scopeTransactions = isMonthly ? selectedMonthTx : allTx;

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
    const targetTx = isMonthly ? selectedMonthTx : monthTx;
    const spent = targetTx
      .filter((tx) => tx.categories?.type === 'expense' && String(tx.category_id) === String(budget.category_id))
      .reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
    const amount = Number(budget.amount || 0);
    const burn = calculateBudgetBurnMetrics({ budgetAmount: amount, spent });
    return { ...budget, spent, percent: burn.percent, burn };
  }).sort((a, b) => b.burn.velocity - a.burn.velocity), [budgets, monthTx, selectedMonthTx, isMonthly]);

  const globalSafe = useMemo(
    () => calculateGlobalSafeToSpend({ budgets, transactions: monthTx }),
    [budgets, monthTx]
  );
  const detectedPairCount = useMemo(
    () => detectInboxTransferPairs(inboxItems, walletsList).length,
    [inboxItems, walletsList]
  );

  const alertBudget = budgetState.find((item) => item.burn.status !== 'calm' || item.percent >= 70);
  const expenseDelta = percentChange(week.current.expense, week.previous.expense);
  const firstName = profile.full_name?.trim().split(' ')[0] || 'Boss';

  const handleToggleWidget = (widgetId) => {
    setWidgetLayout((current) => {
      const next = current.map((item) =>
        item.id === widgetId ? { ...item, visible: !item.visible } : item
      );
      return saveDashboardLayout(userId, next);
    });
  };

  const handleMoveWidget = (widgetId, direction) => {
    setWidgetLayout((current) => saveDashboardLayout(userId, moveDashboardWidget(current, widgetId, direction)));
  };

  const handleResetLayout = () => {
    setWidgetLayout(resetDashboardLayout(userId));
    toast.success('Urutan widget dikembalikan ke default');
  };

  const renderWidget = (widgetId) => {
    switch (widgetId) {
      case 'walletStack':
        return loading ? null : (
          <AppleWalletStackV42
            key={widgetId}
            wallets={walletsList}
            transactions={allTx}
            userId={userId}
            onOpenTxDetail={(tx) => setDetailTx(tx)}
            onTxLongPress={(tx) => setContextTx(tx)}
          />
        );
      case 'wealthScrubber':
        return loading ? null : (
          <WealthScrubberV43
            key={widgetId}
            wallets={walletsList}
            transactions={allTx}
            onOpenTxDetail={(tx) => setDetailTx(tx)}
          />
        );
      case 'forecast':
        return loading
          ? <div key={widgetId} className="mb-5"><DashboardSkeletonV40 /></div>
          : <ForecastSnapshotV33 key={widgetId} preloadedForecast={forecastData} loading={loading} />;
      case 'miniAnalytics':
        return loading ? null : (
          <DashboardMiniAnalyticsV40
            key={widgetId}
            transactions={allTx}
            scopeTransactions={scopeTransactions}
            scopeLabel={isMonthly ? monthName : 'Semua waktu'}
            loading={loading}
          />
        );
      case 'quickPresets':
        return (
          <QuickPresetsPanelV39
            key={widgetId}
            variant="home"
            user={user}
            wallets={walletsList}
            categories={categoriesList}
            presets={presets}
            onPresetsChange={setPresets}
            onTransactionLogged={() => load({ silent: true })}
            loadingData={loading}
          />
        );
      case 'dailyHabit':
        return <DailyHabitCardV39 key={widgetId} user={user} transactions={allTx} loading={loading} />;
      case 'weeklyAndBudget':
        return (
          <section key={widgetId} className="grid md:grid-cols-2 gap-5 mb-5">
            <div className="liquid-nav rounded-[2.2rem] p-5 md:p-6 lf-density-card">
              <div className="flex items-center justify-between mb-5">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.15em] text-slate-500 dark:text-slate-400">Weekly comparison</p>
                  <h2 className="text-xl font-semibold mt-1">Minggu ini vs minggu lalu</h2>
                </div>
                {expenseDelta <= 0
                  ? <ArrowDownRight className="text-emerald-600 dark:text-emerald-400" size={20} aria-hidden="true" />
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

            <div className="liquid-nav rounded-[2.2rem] p-5 md:p-6 lf-density-card">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.15em] text-slate-500 dark:text-slate-400">
                    {isMonthly ? `Budget ${monthName}` : 'Safe-to-Spend & Burn-Rate'}
                  </p>
                  <h2 className="text-xl font-semibold mt-1">Batas pengeluaran</h2>
                </div>
                <Target size={20} className="text-slate-600 dark:text-slate-300" aria-hidden="true" />
              </div>

              {globalSafe.totalBudget > 0 && (
                <div className="rounded-2xl bg-white/45 dark:bg-white/[.04] p-3.5 mb-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                      Safe-to-Spend hari ini
                    </p>
                    <p className={`lf-money text-xl font-semibold mt-0.5 tabular-nums ${
                      globalSafe.safeTodayRemaining < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'
                    }`}>
                      {globalSafe.safeTodayRemaining < 0
                        ? `-${rupiah(Math.abs(globalSafe.safeTodayRemaining))}`
                        : rupiah(globalSafe.safeTodayRemaining)}
                    </p>
                  </div>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 text-right tabular-nums shrink-0">
                    Jatah {rupiah(globalSafe.safePerDay)}/hari<br />
                    {globalSafe.daysRemaining} hari tersisa
                  </span>
                </div>
              )}

              {alertBudget ? (
                <>
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    <strong className="text-slate-900 dark:text-white">{alertBudget.categories?.name || 'Kategori'}</strong> · {Math.round(alertBudget.percent)}% terpakai
                  </p>
                  <p className={`text-xs font-medium mt-1 ${
                    alertBudget.burn.status === 'over'
                      ? 'text-rose-600 dark:text-rose-300'
                      : alertBudget.burn.status === 'hot'
                        ? 'text-orange-600 dark:text-orange-300'
                        : 'text-amber-700 dark:text-amber-300'
                  }`}>
                    {alertBudget.burn.projectionText}
                  </p>
                  <div className="mt-3 h-2 rounded-full bg-slate-200/60 dark:bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        alertBudget.burn.status === 'over'
                          ? 'bg-rose-500'
                          : alertBudget.burn.status === 'hot'
                            ? 'bg-orange-500'
                            : 'bg-amber-500'
                      }`}
                      style={{ width: `${Math.min(alertBudget.percent, 100)}%` }}
                    />
                  </div>
                  <Link to="/budget" className="inline-block mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200 underline underline-offset-4">Buka Budget &amp; Burn-Rate</Link>
                </>
              ) : (
                <div className="py-4 text-center">
                  <PiggyBank size={26} className="mx-auto text-slate-300 dark:text-slate-600 mb-2" aria-hidden="true" />
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                    {isMonthly ? `Belum ada budget di bulan ${monthName} yang melewati ritme.` : 'Semua budget masih aman sesuai ritme bulan ini.'}
                  </p>
                  <Link to="/budget" className="inline-block mt-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 underline underline-offset-4">Buka Budget</Link>
                </div>
              )}
            </div>
          </section>
        );
      case 'quickLinks':
        return (
          <section key={widgetId} className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 md:gap-4 mb-5">
            {[
              ['/input', 'Catat & Struk', 'Scan QRIS / struk', CircleDollarSign],
              ['/wrapped', 'Wrapped', 'Kilas balik bulan', BarChart3],
              ['/transfer', 'Transfer', 'Antar dompet', ArrowRightLeft],
              ['/rekap', 'Laporan', 'Semua waktu', ReceiptText],
              ['/wallet', 'Dompet', `${walletCount} aktif`, WalletCards],
              ['/budget', 'Budget', 'Bulanan', PiggyBank],
            ].map(([href, title, subtitle, Icon]) => (
              <Link key={href} to={href} className="liquid-nav rounded-[1.7rem] p-5 lf-density-card hover:bg-white/75 dark:hover:bg-slate-800/70 transition">
                <Icon size={18} className="text-slate-700 dark:text-slate-200" aria-hidden="true" />
                <p className="text-sm font-semibold mt-4">{title}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{subtitle}</p>
              </Link>
            ))}
          </section>
        );
      case 'recentTransactions':
        return (
          <section key={widgetId} className="liquid-nav rounded-[2.2rem] p-5 md:p-7 lf-density-card mb-5">
            <div className="flex items-center justify-between mb-5">
              <div>
                <p className="text-[10px] uppercase tracking-[0.15em] text-slate-500 dark:text-slate-400">Aktivitas terakhir</p>
                <h2 className="text-xl font-semibold mt-1">Transaksi terbaru</h2>
              </div>
              <Link to="/rekap" className="text-xs font-semibold text-slate-700 dark:text-slate-200 hover:underline underline-offset-4">Lihat semua</Link>
            </div>

            {loading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((item) => (
                  <div key={item} className="flex items-center justify-between gap-3 py-2">
                    <div className="flex items-center gap-3 flex-1">
                      <GlassSkeletonBlock className="w-10 h-10 rounded-2xl shrink-0" />
                      <div className="space-y-1.5 flex-1">
                        <GlassSkeletonBlock className="h-3.5 w-36 rounded-full" />
                        <GlassSkeletonBlock className="h-3 w-48 max-w-full rounded-full" />
                      </div>
                    </div>
                    <GlassSkeletonBlock className="h-4 w-24 rounded-full shrink-0" />
                  </div>
                ))}
              </div>
            ) : recent.length ? (
              <div className="divide-y divide-slate-200/60 dark:divide-white/10">
                {recent.map((tx) => {
                  const income = tx.categories?.type === 'income';
                  const hasReceipt = Boolean(extractReceiptRef(tx.tags));
                  const txTime = extractTransactionTime(tx.tags);
                  return (
                    <SwipeableTxRowV40
                      key={tx.id}
                      onLongPress={() => setContextTx(tx)}
                      className="lf-tx-row"
                    >
                      <div className="py-3 flex items-center justify-between gap-2 hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.04] rounded-2xl px-2 transition-colors">
                        <button
                          type="button"
                          onClick={() => setDetailTx(tx)}
                          className="flex items-center justify-between gap-3 text-left min-w-0 flex-1 py-0.5"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <span
                              className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                                income
                                  ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-rose-500/12 text-rose-600 dark:text-rose-300'
                              }`}
                            >
                              <CategoryIcon
                                name={tx.categories?.icon}
                                fallback={income ? ArrowUpRight : ArrowDownRight}
                                size={16}
                              />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold truncate text-slate-900 dark:text-slate-100">
                                {tx.description || tx.categories?.name || 'Transaksi'}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate tabular-nums">
                                {tx.categories?.name || 'Lainnya'} · {tx.wallets?.name || 'Manual'} · {tx.transaction_date}{txTime ? ` · ${txTime}` : ''}
                              </p>
                            </div>
                          </div>
                          <div className="shrink-0 text-right pl-2">
                            <p className={`lf-money text-sm sm:text-base font-semibold whitespace-nowrap tabular-nums ${income ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-500'}`}>
                              {income ? '+' : '-'}{rupiah(tx.amount)}
                            </p>
                            <span className={`block text-[10px] font-semibold tracking-wide mt-0.5 ${income ? 'text-emerald-600/85 dark:text-emerald-300/85' : 'text-rose-500/85 dark:text-rose-400/85'}`}>
                              {income ? 'Masuk' : 'Keluar'}
                            </span>
                          </div>
                        </button>

                        {hasReceipt && (
                          <button
                            type="button"
                            onClick={(e) => openReceiptViewer(e, tx)}
                            aria-label={`Lihat foto struk ${tx.description || 'transaksi'}`}
                            title="Lihat foto struk"
                            className="shrink-0 min-h-[38px] px-2.5 py-1.5 rounded-xl liquid-nav-pill text-slate-700 dark:text-slate-200 text-[10px] font-semibold inline-flex items-center gap-1"
                          >
                            <ReceiptText size={13} aria-hidden="true" />
                            <span className="hidden sm:inline">Struk</span>
                          </button>
                        )}
                      </div>
                    </SwipeableTxRowV40>
                  );
                })}
              </div>
            ) : (
              <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">Belum ada transaksi. Mulai dari Catat.</div>
            )}
          </section>
        );
      default:
        return null;
    }
  };

  return (
    <main className="min-h-screen pb-36 md:pb-16 pt-8 md:pt-32 text-slate-900 dark:text-slate-100">
      <div className="max-w-7xl mx-auto px-4 md:px-8">
        <header className="mb-6">
          <p className="text-[10px] uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
            {isMonthly ? `Dashboard · Arus kas ${monthName}` : 'Dashboard · Lifetime cashflow'}
          </p>
          <div className="mt-1 flex items-center justify-between gap-3">
            <h1 className="min-w-0 text-[2rem] md:text-[2.7rem] font-semibold tracking-[-0.04em] truncate">Hi, {firstName}</h1>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => dispatchUiEvent(UI_EVENTS.OPEN_COMMAND_PALETTE)}
                aria-label="Cari menu atau transaksi"
                title="Pencarian cepat (⌘K)"
                className="w-11 h-11 rounded-full liquid-nav text-slate-600 dark:text-slate-300 md:hidden flex items-center justify-center border border-white/60 dark:border-white/10 shadow-sm"
              >
                <Search size={17} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={toggleStealth}
                aria-pressed={isStealth}
                aria-label="Sensor nominal uang"
                title="Mode privasi (shortcut B)"
                className={`w-11 h-11 rounded-full md:hidden flex items-center justify-center border shadow-sm transition ${
                  isStealth
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 border-transparent'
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
          <div className="flex flex-wrap items-center gap-2.5">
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
                    className="liquid-nav px-3 py-1.5 rounded-xl text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:underline"
                  >
                    Bulan ini
                  </button>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setLayoutModalOpen(true)}
            className="min-h-[40px] px-3.5 py-2 rounded-2xl liquid-nav-pill text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:text-slate-950 dark:hover:text-white transition"
          >
            <SlidersHorizontal size={14} aria-hidden="true" />
            <span>Atur tampilan</span>
          </button>
        </div>

        <section
          className={`relative overflow-hidden rounded-[2.5rem] border border-white/70 dark:border-white/10 bg-white/52 dark:bg-slate-900/48 backdrop-blur-[30px] p-6 md:p-9 mb-5 ${
            heroPulse
              ? heroPulse.type === 'income'
                ? 'lf-recoil-income'
                : 'lf-recoil-expense'
              : ''
          }`}
        >
          {heroPulse && (
            <div key={heroPulse.id} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[2.5rem]">
              <span
                className={`lf-liquid-ripple-ring ${
                  heroPulse.type === 'income'
                    ? 'bg-emerald-400/18 border border-emerald-400/35'
                    : 'bg-rose-400/14 border border-rose-400/28 dark:bg-white/10 dark:border-white/25'
                }`}
              />
              <span
                className={`lf-liquid-ripple-ring lf-liquid-ripple-ring--delay ${
                  heroPulse.type === 'income'
                    ? 'bg-emerald-300/12 border border-emerald-300/25'
                    : 'bg-slate-400/12 border border-slate-400/22 dark:bg-white/8 dark:border-white/18'
                }`}
              />
            </div>
          )}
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
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 shadow-sm'
                      : 'liquid-nav-pill text-slate-700 dark:text-slate-200'
                  }`}
                  aria-label="Sensor nominal uang"
                  title="Mode privasi (shortcut B)"
                >
                  {isStealth ? <EyeOff size={18} strokeWidth={1.9} aria-hidden="true" /> : <Eye size={18} strokeWidth={1.9} aria-hidden="true" />}
                </button>
              </div>
              <p className="lf-money text-[clamp(1.85rem,9.2vw,2.8rem)] md:text-[4.5rem] leading-none font-semibold tracking-[-0.055em] mt-5 whitespace-nowrap">
                {loading ? '…' : <AnimatedNumberV40 value={currentSummary.expense} />}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="liquid-nav rounded-[1.6rem] p-4 min-w-0 overflow-hidden">
                <p className="text-[10px] uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                  {isMonthly ? 'Pemasukan bulan ini' : 'Total pemasukan'}
                </p>
                <p className="lf-money text-[clamp(.78rem,3.4vw,1.125rem)] md:text-lg font-semibold mt-2 break-words">
                  {loading ? '…' : <AnimatedNumberV40 value={currentSummary.income} />}
                </p>
              </div>
              <div className="liquid-nav rounded-[1.6rem] p-4 min-w-0 overflow-hidden">
                <p className="text-[10px] uppercase tracking-wide text-slate-600 dark:text-slate-300">
                  {isMonthly ? 'Net bulan ini' : 'Net keseluruhan'}
                </p>
                <p className={`lf-money text-[clamp(.78rem,3.4vw,1.125rem)] md:text-lg font-semibold mt-2 break-words ${currentNet < 0 ? 'text-rose-500' : ''}`}>
                  {loading ? '…' : <AnimatedNumberV40 value={currentNet} />}
                </p>
              </div>
            </div>
          </div>
        </section>

        {inboxItems.length > 0 && (
          <button
            type="button"
            onClick={() => setInboxSheetOpen(true)}
            className="w-full text-left liquid-nav rounded-[1.8rem] px-4 py-3.5 sm:px-5 sm:py-4 mb-5 flex items-center justify-between gap-3.5 hover:bg-white/75 dark:hover:bg-slate-800/70 transition"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-9 h-9 rounded-2xl bg-emerald-500/14 text-emerald-700 dark:text-emerald-300 font-semibold text-sm inline-flex items-center justify-center shrink-0 tabular-nums">
                {inboxItems.length}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {inboxItems.some((item) => item.source_app)
                    ? 'Transaksi otomatis dari HP'
                    : 'Transaksi di Kotak Masuk'}
                </p>
                <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    Cek lalu simpan, atau abaikan
                  </p>
                  {detectedPairCount > 0 && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-500/15 text-sky-800 dark:text-sky-200 tabular-nums">
                      {detectedPairCount} pasang transfer
                    </span>
                  )}
                </div>
              </div>
            </div>
            <span className="shrink-0 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <Inbox size={15} className="hidden sm:block" aria-hidden="true" />
              <span>Review</span>
              <ChevronRight size={15} aria-hidden="true" />
            </span>
          </button>
        )}

        {/* User-customizable ordered widgets */}
        {widgetLayout.filter((w) => w.visible).map((widget) => renderWidget(widget.id))}
      </div>

      {/* Dashboard Widget Customizer Modal */}
      <NativeModalDialog
        open={layoutModalOpen}
        onClose={() => setLayoutModalOpen(false)}
        title="Atur tampilan dashboard"
        description="Ubah urutan atau sembunyikan bagian yang tidak kamu butuhkan. Disimpan khusus di perangkat ini."
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-2.5">
          {widgetLayout.map((widget, idx) => (
            <div
              key={widget.id}
              className="rounded-2xl border border-slate-200/70 dark:border-white/10 bg-white/55 dark:bg-white/[0.03] p-3 flex items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                <p className={`text-sm font-semibold truncate ${widget.visible ? 'text-slate-900 dark:text-white' : 'text-slate-400 line-through'}`}>
                  {widget.label}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {widget.description}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => handleMoveWidget(widget.id, 'up')}
                  aria-label={`Naikkan ${widget.label}`}
                  className="w-8 h-8 rounded-xl liquid-nav-pill inline-flex items-center justify-center disabled:opacity-30"
                >
                  <ArrowUp size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={idx === widgetLayout.length - 1}
                  onClick={() => handleMoveWidget(widget.id, 'down')}
                  aria-label={`Turunkan ${widget.label}`}
                  className="w-8 h-8 rounded-xl liquid-nav-pill inline-flex items-center justify-center disabled:opacity-30"
                >
                  <ArrowDown size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={widget.visible}
                  aria-label={`Tampilkan ${widget.label}`}
                  onClick={() => handleToggleWidget(widget.id)}
                  className={`w-10 h-6 rounded-full p-0.5 transition-colors ml-1 ${
                    widget.visible ? 'bg-slate-900 dark:bg-white' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white dark:bg-slate-950 transition-transform ${
                      widget.visible ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>
          ))}

          <div className="pt-3 flex items-center justify-between gap-3 border-t border-slate-200/70 dark:border-white/10">
            <button
              type="button"
              onClick={handleResetLayout}
              className="min-h-[42px] px-4 rounded-xl liquid-nav-pill text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5"
            >
              <RotateCcw size={13} aria-hidden="true" /> Reset default
            </button>
            <button
              type="button"
              onClick={() => setLayoutModalOpen(false)}
              className="liquid-primary min-h-[42px] px-5 rounded-xl text-white text-xs font-semibold"
            >
              Selesai
            </button>
          </div>
        </div>
      </NativeModalDialog>

      {/* Direct edit modal from Detail / Context Menu */}
      <TransactionEditDialogV38
        open={Boolean(editingTx)}
        transaction={editingTx}
        allTransactions={allTx}
        categories={categoriesList}
        wallets={walletsList}
        rules={rulesList}
        user={user}
        onClose={() => setEditingTx(null)}
        onSaved={() => {
          load({ silent: true });
          dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
        }}
        onOpenReceiptPreview={(url, title) => setReceiptViewer({ open: true, url, title })}
      />

      <TransactionDetailDialogV42
        open={Boolean(detailTx)}
        transaction={detailTx}
        onClose={() => setDetailTx(null)}
        onEdit={(tx) => setEditingTx(tx)}
        onDuplicate={(tx) => handleDuplicateTx(tx)}
        onDelete={(tx) => handleTrashTx(tx)}
        onViewReceipt={(tx) => openReceiptViewer({ stopPropagation: () => {} }, tx)}
      />

      <TxContextMenuV42
        transaction={contextTx}
        onClose={() => setContextTx(null)}
        onViewDetail={(tx) => setDetailTx(tx)}
        onEdit={(tx) => setEditingTx(tx)}
        onDuplicate={(tx) => handleDuplicateTx(tx)}
        onViewReceipt={(tx) => openReceiptViewer({ stopPropagation: () => {} }, tx)}
        onDelete={(tx) => handleTrashTx(tx)}
      />

      {/* Receipt preview dialog */}
      <NativeModalDialog
        open={receiptViewer.open}
        onClose={() => setReceiptViewer({ open: false, url: '', title: '' })}
        title={receiptViewer.title || 'Bukti transaksi'}
        maxWidthClass="max-w-lg"
      >
        {receiptViewer.url && (
          <img
            src={receiptViewer.url}
            alt={`Foto bukti transaksi ${receiptViewer.title}`}
            width={900}
            height={1200}
            className="w-full h-auto rounded-2xl border border-slate-200/60 dark:border-white/10"
          />
        )}
      </NativeModalDialog>

      <AutoInboxSheetV41
        open={inboxSheetOpen}
        onClose={() => setInboxSheetOpen(false)}
        items={inboxItems}
        wallets={walletsList}
        categories={categoriesList}
        user={user}
        onChanged={() => {
          reloadInboxOnly();
          load({ silent: true });
        }}
      />
    </main>
  );
}
