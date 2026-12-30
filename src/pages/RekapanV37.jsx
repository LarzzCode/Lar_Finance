import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDownRight,
  ArrowUp,
  ArrowUpRight,
  BarChart3,
  Calendar,
  CalendarRange,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Filter,
  Layers,
  Moon,
  PieChart,
  ReceiptText,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sun,
  TrendingUp,
  Upload,
  WalletCards,
  Workflow,
  X,
} from 'lucide-react';
import { endOfMonth, endOfWeek, format, parseISO, startOfMonth, startOfWeek, subDays } from 'date-fns';
import { id } from 'date-fns/locale';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { usePrivacy } from '../context/PrivacyContext';
import {
  calculateWalletBalances,
  compareTransactionsChronologically,
  extractReceiptRef,
  extractTransactionTime,
  fetchAllUserRows,
  loadAccessibleCategories,
  rupiah,
  visibleUserTags,
  withReceiptTag,
} from '../lib/financeDataV35';
import { enqueueOfflineItem, isNetworkFailure } from '../lib/offlineQueue';
import { triggerAutoSheetsSync } from '../lib/googleSheetsSyncV38';
import { dispatchUiEvent, UI_EVENTS } from '../lib/uiEnhancementsV40';
import { confirmDialog } from '../lib/confirmDialogV40';
import { showDynamicIsland } from '../lib/iosMotionV42';
import { getTabCache, setTabCache } from '../lib/tabViewCacheV43';
import { buildTimelineScrubBuckets } from '../lib/iosCraftAndShieldV45';
import AnimatedNumberV40 from '../components/AnimatedNumberV40';
import CashflowSankeyV41 from '../components/CashflowSankeyV41';
import CategoryIcon from '../components/CategoryIcon';
import CoverFlowMonthCarouselV44 from '../components/CoverFlowMonthCarouselV44';
import { ReportListSkeletonV40 } from '../components/GlassSkeletonV40';
import InteractiveDonutChartV41 from '../components/InteractiveDonutChartV41';
import NativeModalDialog from '../components/NativeModalDialog';
import SwipeableTxRowV40 from '../components/SwipeableTxRowV40';
import TimelineScrubRailV45 from '../components/TimelineScrubRailV45';
import TransactionDetailDialogV42 from '../components/TransactionDetailDialogV42';
import TransactionEditDialogV38 from '../components/TransactionEditDialogV38';
import TxContextMenuV42 from '../components/TxContextMenuV42';
import { showUndoTrashToast } from '../components/UndoTrashToastV40';
import WealthScrubberV43 from '../components/WealthScrubberV43';

const getGroupMeta = (dateString, timeframe) => {
  const d = parseISO(dateString);
  if (timeframe === 'day') {
    const key = format(d, 'yyyy-MM-dd');
    const label = format(d, 'EEEE, d MMMM yyyy', { locale: id });
    return { key, label };
  }
  if (timeframe === 'week') {
    const start = startOfWeek(d, { weekStartsOn: 1 });
    const end = endOfWeek(d, { weekStartsOn: 1 });
    const key = format(start, 'yyyy-MM-dd');
    const sameYear = format(start, 'yyyy') === format(end, 'yyyy');
    const sameMonth = format(start, 'MM yyyy') === format(end, 'MM yyyy');
    let label;
    if (sameMonth) {
      label = `${format(start, 'd', { locale: id })} – ${format(end, 'd MMMM yyyy', { locale: id })}`;
    } else if (sameYear) {
      label = `${format(start, 'd MMM', { locale: id })} – ${format(end, 'd MMM yyyy', { locale: id })}`;
    } else {
      label = `${format(start, 'd MMM yyyy', { locale: id })} – ${format(end, 'd MMM yyyy', { locale: id })}`;
    }
    return { key, label };
  }
  // timeframe === 'month'
  const key = format(d, 'yyyy-MM');
  const label = format(parseISO(`${key}-01`), 'MMMM yyyy', { locale: id });
  return { key, label };
};

const StatCard = ({ label, value, rawNumeric = null, loading = false, tone = 'slate', icon: Icon }) => {
  const toneClass = {
    emerald: 'text-emerald-600 dark:text-emerald-300 bg-emerald-500/8',
    rose: 'text-rose-500 dark:text-rose-300 bg-rose-500/8',
    indigo: 'text-slate-700 dark:text-slate-200 bg-slate-500/10',
    slate: 'text-slate-600 dark:text-slate-300 bg-slate-500/8',
  }[tone];

  return (
    <div className="liquid-nav rounded-[1.8rem] p-5 md:p-6 lf-density-card">
      <div className="flex items-center justify-between gap-3 mb-4">
        <span className="text-[10px] uppercase tracking-[0.14em] font-medium text-slate-400">{label}</span>
        <span className={`w-9 h-9 rounded-2xl inline-flex items-center justify-center ${toneClass}`}><Icon size={16} aria-hidden="true" /></span>
      </div>
      <p className="lf-money text-lg sm:text-xl md:text-2xl font-semibold tracking-[-0.03em] whitespace-nowrap">
        {loading
          ? '…'
          : rawNumeric !== null
            ? <AnimatedNumberV40 value={rawNumeric} />
            : value}
      </p>
    </div>
  );
};

export default function RekapanV37() {
  const { user } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const { isStealth, toggleStealth } = usePrivacy();
  const [searchParams, setSearchParams] = useSearchParams();
  const summaryRef = useRef(null);
  const [showStickySummary, setShowStickySummary] = useState(false);
  const [initialCache] = useState(() => getTabCache('rekap', user?.id));
  const [transactions, setTransactions] = useState(() => initialCache?.transactions || []);
  const [categories, setCategories] = useState(() => initialCache?.categories || []);
  const [wallets, setWallets] = useState(() => initialCache?.wallets || []);
  const [rules, setRules] = useState(() => initialCache?.rules || []);
  const [query, setQuery] = useState(() => searchParams.get('q') || '');
  const [timeframe, setTimeframe] = useState('month'); // 'month' | 'week' | 'day'
  const [typeFilter, setTypeFilter] = useState('all'); // 'all' | 'expense' | 'income'
  const [walletFilter, setWalletFilter] = useState(() => searchParams.get('wallet') || 'all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [activePreset, setActivePreset] = useState('all'); // 'all' | '7d' | '30d' | 'month' | 'payday' | 'custom'
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(() => !initialCache);
  const [selected, setSelected] = useState(null);
  const [detailTx, setDetailTx] = useState(null);
  const [contextTx, setContextTx] = useState(null);
  const [saving, setSaving] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [showCharts, setShowCharts] = useState(() => {
    try {
      const saved = window.localStorage.getItem('lar-finance-rekap-show-charts');
      if (saved === '0') return false;
      if (saved === '1') return true;
    } catch {
      // ignore storage errors
    }
    return true;
  });
  const [chartTab, setChartTab] = useState('donut'); // 'donut' | 'sankey' | 'rhythm'
  const [donutMode, setDonutMode] = useState('expense'); // 'expense' | 'income'
  const [categoryFilter, setCategoryFilter] = useState(null); // { name, type, id } | null
  const [receiptViewer, setReceiptViewer] = useState({ open: false, url: '', title: '' });

  const toggleShowCharts = () => {
    setShowCharts((curr) => {
      const next = !curr;
      try {
        window.localStorage.setItem('lar-finance-rekap-show-charts', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const resetAllFilters = () => {
    setTimeframe('month');
    setTypeFilter('all');
    setWalletFilter('all');
    setCategoryFilter(null);
    setDateFrom('');
    setDateTo('');
    setActivePreset('all');
    setQuery('');
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('wallet');
    nextParams.delete('q');
    setSearchParams(nextParams, { replace: true });
  };

  const activeFilterChips = useMemo(() => {
    const chips = [];
    if (timeframe !== 'month') {
      chips.push({
        key: 'timeframe',
        label: `Kelompok: ${timeframe === 'week' ? 'Mingguan' : 'Harian'}`,
        clear: () => setTimeframe('month'),
      });
    }
    if (typeFilter !== 'all') {
      chips.push({
        key: 'type',
        label: typeFilter === 'expense' ? 'Jenis: Pengeluaran' : 'Jenis: Pemasukan',
        clear: () => setTypeFilter('all'),
      });
    }
    if (walletFilter !== 'all') {
      const wName = wallets.find((w) => String(w.id) === String(walletFilter))?.name || 'Dompet dipilih';
      chips.push({
        key: 'wallet',
        label: `Dompet: ${wName}`,
        clear: () => changeWalletFilter('all'),
      });
    }
    if (categoryFilter?.name) {
      chips.push({
        key: 'category',
        label: `Kategori: ${categoryFilter.name}`,
        clear: () => setCategoryFilter(null),
      });
    }
    if (activePreset !== 'all' || dateFrom || dateTo) {
      const presetNames = {
        '7d': '7 Hari Terakhir',
        '30d': '30 Hari Terakhir',
        month: 'Bulan Ini',
        payday: 'Siklus Tgl 25',
      };
      const rangeText = presetNames[activePreset]
        || `${dateFrom || 'Awal'} s/d ${dateTo || 'Sekarang'}`;
      chips.push({
        key: 'date',
        label: `Rentang: ${rangeText}`,
        clear: () => {
          setActivePreset('all');
          setDateFrom('');
          setDateTo('');
        },
      });
    }
    return chips;
  }, [timeframe, typeFilter, walletFilter, wallets, categoryFilter, activePreset, dateFrom, dateTo]);

  const openReceiptViewer = async (tx) => {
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

  const changeWalletFilter = (nextWalletId) => {
    setWalletFilter(nextWalletId);
    const nextParams = new URLSearchParams(searchParams);
    if (nextWalletId === 'all') nextParams.delete('wallet');
    else nextParams.set('wallet', nextWalletId);
    setSearchParams(nextParams, { replace: true });
  };

  const applyDatePreset = (preset) => {
    const now = new Date();
    setActivePreset(preset);
    if (preset === 'all') {
      setDateFrom('');
      setDateTo('');
    } else if (preset === '7d') {
      setDateFrom(format(subDays(now, 6), 'yyyy-MM-dd'));
      setDateTo(format(now, 'yyyy-MM-dd'));
    } else if (preset === '30d') {
      setDateFrom(format(subDays(now, 29), 'yyyy-MM-dd'));
      setDateTo(format(now, 'yyyy-MM-dd'));
    } else if (preset === 'month') {
      setDateFrom(format(startOfMonth(now), 'yyyy-MM-dd'));
      setDateTo(format(endOfMonth(now), 'yyyy-MM-dd'));
    } else if (preset === 'payday') {
      const day = now.getDate();
      const start = day >= 25
        ? new Date(now.getFullYear(), now.getMonth(), 25)
        : new Date(now.getFullYear(), now.getMonth() - 1, 25);
      const end = day >= 25
        ? new Date(now.getFullYear(), now.getMonth() + 1, 24)
        : new Date(now.getFullYear(), now.getMonth(), 24);
      setDateFrom(format(start, 'yyyy-MM-dd'));
      setDateTo(format(end, 'yyyy-MM-dd'));
    }
  };

  const load = async ({ silent = false } = {}) => {
    if (!user?.id) return;
    if (!silent) setLoading(true);

    const [txRes, catRes, walletRes, transferRes, adjustmentRes, ruleRes] = await Promise.all([
      fetchAllUserRows(() =>
        supabase.from('transactions')
          .select('id, amount, transaction_date, description, category_id, wallet_id, payment_method, split_group_id, created_at, tags, categories(name, type, icon), wallets(name)')
          .eq('user_id', user.id)
          .order('transaction_date', { ascending: false })
          .order('created_at', { ascending: false })
      ),
      loadAccessibleCategories(supabase, user.id),
      supabase.from('wallets').select('*').eq('user_id', user.id).order('name'),
      fetchAllUserRows(() =>
        supabase.from('transfers')
          .select('amount, from_wallet_id, to_wallet_id, transfer_date, created_at')
          .eq('user_id', user.id)
      ),
      supabase.from('wallet_adjustments')
        .select('amount, wallet_id, adjustment_date, actual_balance, created_at')
        .eq('user_id', user.id),
      supabase.from('category_rules')
        .select('*')
        .eq('user_id', user.id)
        .eq('is_active', true)
        .order('priority'),
    ]);

    const error = txRes.error || catRes.error || walletRes.error || transferRes.error || adjustmentRes.error;
    if (error) toast.error(error.message || 'Gagal memuat laporan');

    const txRows = [...(txRes.data || [])].sort(compareTransactionsChronologically);
    const enrichedWallets = calculateWalletBalances(
      walletRes.data || [],
      txRows,
      transferRes.data || [],
      adjustmentRes.data || [],
    );

    const nextCategories = catRes.data || [];
    const nextRules = ruleRes.data || [];

    setTransactions(txRows);
    setCategories(nextCategories);
    setWallets(enrichedWallets);
    setRules(nextRules);
    setTabCache('rekap', user.id, {
      transactions: txRows,
      categories: nextCategories,
      wallets: enrichedWallets,
      rules: nextRules,
    });
    setLoading(false);
  };

  useEffect(() => { load({ silent: Boolean(getTabCache('rekap', user?.id)) }); }, [user?.id]);

  useEffect(() => {
    const refresh = () => load({ silent: true });
    window.addEventListener(UI_EVENTS.TRANSACTIONS_CHANGED, refresh);
    return () => window.removeEventListener(UI_EVENTS.TRANSACTIONS_CHANGED, refresh);
  }, [user?.id]);

  useEffect(() => {
    const qParam = searchParams.get('q');
    if (qParam !== null && qParam !== query) {
      setQuery(qParam);
    }
    const dateParam = searchParams.get('date');
    if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
      setDateFrom(dateParam);
      setDateTo(dateParam);
      setActivePreset('custom');
    }
  }, [searchParams]);

  useEffect(() => {
    const el = summaryRef.current;
    if (!el || typeof IntersectionObserver !== 'function') return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => setShowStickySummary(!entry.isIntersecting),
      { threshold: 0, rootMargin: '-88px 0px 0px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const handleDuplicateTx = async (tx) => {
    if (!user?.id || !tx || saving) return;
    const now = new Date();
    const cleanTags = visibleUserTags(tx.tags);
    const clonedRow = {
      user_id: user.id,
      amount: Number(tx.amount || 0),
      transaction_date: format(now, 'yyyy-MM-dd'),
      description: String(tx.description || tx.categories?.name || 'Transaksi').slice(0, 180),
      category_id: tx.category_id,
      wallet_id: tx.wallet_id,
      payment_method: tx.payment_method || tx.wallets?.name || 'Manual',
      tags: withReceiptTag(cleanTags, '', format(now, 'HH:mm')),
    };

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      enqueueOfflineItem(user.id, { targetTable: 'transactions', rows: [clonedRow] });
      toast.success(`Offline · Duplikat "${clonedRow.description}" masuk antrean lokal`);
      dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
      return;
    }

    setSaving(true);
    let result;
    try {
      result = await supabase.from('transactions').insert([clonedRow]);
    } catch (err) {
      result = { error: err };
    }
    setSaving(false);

    if (result?.error) {
      if (isNetworkFailure(result.error)) {
        enqueueOfflineItem(user.id, { targetTable: 'transactions', rows: [clonedRow] });
        toast.success(`Koneksi terputus · Duplikat "${clonedRow.description}" masuk antrean lokal`);
        dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
        return;
      }
      toast.error(result.error.message || 'Gagal menduplikat transaksi');
      return;
    }

    triggerAutoSheetsSync(supabase, user);
    dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
    showDynamicIsland({
      tone: tx.categories?.type === 'income' ? 'income' : 'expense',
      title: clonedRow.description,
      subtitle: 'Diduplikat ke hari ini',
      amount: clonedRow.amount,
      type: tx.categories?.type === 'income' ? 'income' : 'expense',
    });
    load({ silent: true });
  };

  const handleTrashTx = async (tx) => {
    if (!user?.id || !tx || saving) return;
    const label = tx.description || tx.categories?.name || 'transaksi ini';
    const ok = await confirmDialog({
      title: 'Pindahkan ke Trash?',
      message: `"${label}" akan dipindahkan ke Trash dan masih bisa dipulihkan selama 30 hari.`,
      confirmLabel: 'Pindahkan',
      cancelLabel: 'Batal',
      tone: 'danger',
    });
    if (!ok) return;

    setSaving(true);
    const { data: trashId, error } = await supabase.rpc('trash_transaction', { p_transaction_id: tx.id });
    setSaving(false);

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

  // Reset to first page when filtering or searching
  useEffect(() => {
    setPage(1);
  }, [query, timeframe, typeFilter, walletFilter, categoryFilter, dateFrom, dateTo]);

  useEffect(() => {
    if (typeFilter === 'income') setDonutMode('income');
    else if (typeFilter === 'expense') setDonutMode('expense');
  }, [typeFilter]);

  const effectiveRange = useMemo(() => {
    if (dateFrom && dateTo && dateFrom > dateTo) {
      return { from: dateTo, to: dateFrom };
    }
    return { from: dateFrom, to: dateTo };
  }, [dateFrom, dateTo]);

  const baseFiltered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return transactions.filter((tx) => {
      const isIncome = tx.categories?.type === 'income';
      if (typeFilter === 'income' && !isIncome) return false;
      if (typeFilter === 'expense' && isIncome) return false;
      if (walletFilter !== 'all' && String(tx.wallet_id) !== String(walletFilter)) return false;

      if (effectiveRange.from && tx.transaction_date < effectiveRange.from) return false;
      if (effectiveRange.to && tx.transaction_date > effectiveRange.to) return false;

      if (!term) return true;
      return (
        (tx.description || '').toLowerCase().includes(term) ||
        (tx.categories?.name || '').toLowerCase().includes(term) ||
        (tx.wallets?.name || '').toLowerCase().includes(term) ||
        (tx.tags || []).some((tag) => String(tag).toLowerCase().includes(term))
      );
    });
  }, [transactions, query, typeFilter, walletFilter, effectiveRange]);

  const filtered = useMemo(() => {
    if (!categoryFilter?.name) return baseFiltered;
    return baseFiltered.filter((tx) => {
      const catName = String(tx.categories?.name || 'Lainnya').trim() || 'Lainnya';
      const txType = tx.categories?.type === 'income' ? 'income' : 'expense';
      if (categoryFilter.type && txType !== categoryFilter.type) return false;
      return catName === categoryFilter.name;
    });
  }, [baseFiltered, categoryFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));

  // Safety check if page exceeds totalPages
  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [totalPages, page]);

  const paginatedTransactions = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  const paginatedGroups = useMemo(() => {
    const map = {};

    paginatedTransactions.forEach((tx) => {
      const { key, label } = getGroupMeta(tx.transaction_date, timeframe);
      if (!map[key]) {
        map[key] = { key, label, income: 0, expense: 0, items: [] };
      }
      const amount = Number(tx.amount || 0);
      if (tx.categories?.type === 'income') {
        map[key].income += amount;
      } else {
        map[key].expense += amount;
      }
      map[key].items.push(tx);
    });

    return Object.values(map)
      .map((group) => ({ ...group, net: group.income - group.expense }))
      .sort((a, b) => b.key.localeCompare(a.key));
  }, [paginatedTransactions, timeframe]);

  const scrubBuckets = useMemo(
    () => buildTimelineScrubBuckets(filtered, pageSize, timeframe),
    [filtered, pageSize, timeframe],
  );
  const [activeVisibleGroupKey, setActiveVisibleGroupKey] = useState('');
  const pendingScrollGroupKeyRef = useRef('');

  useEffect(() => {
    const pendingKey = pendingScrollGroupKeyRef.current;
    if (!pendingKey) return undefined;
    const existsOnPage = paginatedGroups.some((g) => g.key === pendingKey);
    if (!existsOnPage) return undefined;

    pendingScrollGroupKeyRef.current = '';
    const raf = window.requestAnimationFrame(() => {
      const target = document.querySelector(`[data-group-key="${CSS.escape ? CSS.escape(pendingKey) : pendingKey}"]`);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setActiveVisibleGroupKey(pendingKey);
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [page, paginatedGroups]);

  useEffect(() => {
    if (typeof window === 'undefined' || !paginatedGroups.length) return undefined;
    const onScroll = () => {
      const nodes = document.querySelectorAll('[data-group-key]');
      if (!nodes.length) return;
      const offsetThreshold = window.innerWidth >= 768 ? 175 : 108;
      let currentKey = nodes[0].getAttribute('data-group-key') || '';
      for (const node of nodes) {
        const rect = node.getBoundingClientRect();
        if (rect.top <= offsetThreshold) {
          currentKey = node.getAttribute('data-group-key') || currentKey;
        } else {
          break;
        }
      }
      if (currentKey) setActiveVisibleGroupKey(currentKey);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [paginatedGroups]);

  const handleScrubBucket = (bucket) => {
    if (!bucket) return;
    setActiveVisibleGroupKey(bucket.key);
    if (bucket.page !== page) {
      pendingScrollGroupKeyRef.current = bucket.key;
      setPage(bucket.page);
      return;
    }
    const target = document.querySelector(`[data-group-key="${CSS.escape ? CSS.escape(bucket.key) : bucket.key}"]`);
    if (target) {
      target.scrollIntoView({ behavior: 'auto', block: 'start' });
    }
  };

  const paginationPages = useMemo(() => {
    if (totalPages <= 5) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    if (page <= 3) {
      return [1, 2, 3, '...', totalPages];
    }
    if (page >= totalPages - 2) {
      return [1, '...', totalPages - 2, totalPages - 1, totalPages];
    }
    return [1, '...', page, '...', totalPages];
  }, [totalPages, page]);

  const filteredSummary = useMemo(() => {
    let income = 0;
    let expense = 0;

    filtered.forEach((tx) => {
      const amount = Number(tx.amount || 0);
      if (tx.categories?.type === 'income') income += amount;
      else expense += amount;
    });

    return {
      income,
      expense,
      net: income - expense,
      count: filtered.length,
    };
  }, [filtered]);

  const categoryRankings = useMemo(() => {
    const isIncomeTarget = typeFilter === 'income';
    const map = {};
    let total = 0;

    filtered.forEach((tx) => {
      const isIncome = tx.categories?.type === 'income';
      if (isIncomeTarget ? isIncome : !isIncome) {
        const amount = Number(tx.amount || 0);
        const name = tx.categories?.name || 'Lainnya';
        map[name] = (map[name] || 0) + amount;
        total += amount;
      }
    });

    const items = Object.entries(map)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);

    return {
      title: isIncomeTarget ? 'Kategori pemasukan' : 'Kategori pengeluaran',
      total,
      items,
    };
  }, [filtered, typeFilter]);

  const groupedTransactions = useMemo(() => {
    const map = {};

    filtered.forEach((tx) => {
      const { key, label } = getGroupMeta(tx.transaction_date, timeframe);
      if (!map[key]) {
        map[key] = { key, label, income: 0, expense: 0, items: [] };
      }
      const amount = Number(tx.amount || 0);
      if (tx.categories?.type === 'income') {
        map[key].income += amount;
      } else {
        map[key].expense += amount;
      }
      map[key].items.push(tx);
    });

    return Object.values(map)
      .map((group) => ({ ...group, net: group.income - group.expense }))
      .sort((a, b) => b.key.localeCompare(a.key));
  }, [filtered, timeframe]);

  const maxGroup = useMemo(() => {
    const values = groupedTransactions.flatMap((group) => {
      if (typeFilter === 'income') return [group.income];
      if (typeFilter === 'expense') return [group.expense];
      return [group.income, group.expense];
    });
    return Math.max(1, ...values);
  }, [groupedTransactions, typeFilter]);

  const rhythmGroups = useMemo(() => {
    const limit = timeframe === 'day' ? 14 : timeframe === 'week' ? 10 : 12;
    return [...groupedTransactions].slice(0, limit).reverse();
  }, [groupedTransactions, timeframe]);

  const openEdit = (tx) => {
    setSelected(tx);
  };

  const closeEdit = () => {
    setSelected(null);
  };

  const exportExcel = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const { exportFinanceBackup } = await import('../lib/excelBackupV38');
      const result = await exportFinanceBackup({ supabase, user });
      toast.success(`Backup selesai · ${result.transactionCount} transaksi · ${result.monthCount} bulan`);
    } catch (error) {
      toast.error(error?.message || 'Backup Excel gagal dibuat');
    } finally {
      setSaving(false);
    }
  };

  const handleImportExcel = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !user) return;

    setSaving(true);
    try {
      const { importFinanceBackup } = await import('../lib/excelBackupV38');
      const result = await importFinanceBackup({ supabase, user, file });
      if (result.importedCount === 0 && result.skippedCount > 0) {
        toast.success(`Semua ${result.skippedCount} baris sudah ada (tidak ada duplikasi)`);
      } else {
        toast.success(
          `Import berhasil · +${result.importedCount} transaksi baru${result.skippedCount ? ` (${result.skippedCount} duplikat dilewati)` : ''}`
        );
        triggerAutoSheetsSync(supabase, user);
      }
      await load();
    } catch (error) {
      toast.error(error?.message || 'Gagal mengimpor file Excel/CSV');
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="min-h-screen pb-36 md:pb-16 pt-8 md:pt-32 text-slate-900 dark:text-slate-100">
      <div className="max-w-7xl mx-auto px-4 md:px-8">
        <header className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-5 mb-6 md:mb-8">
          <div>
            <p className="text-[10px] uppercase tracking-[0.16em] font-medium text-slate-500 dark:text-slate-400">Reports · Lifetime</p>
            <h1 className="text-[2rem] md:text-[2.7rem] leading-tight font-semibold tracking-[-0.04em] mt-1">Laporan transaksi</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5 max-w-2xl">
              Daftar seluruh transaksi tersusun langsung di bawah ringkasan. Buka panel Filter atau Grafik hanya saat kamu membutuhkannya.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
            <button
              type="button"
              onClick={() => dispatchUiEvent(UI_EVENTS.OPEN_COMMAND_PALETTE)}
              className="liquid-nav w-11 h-11 rounded-2xl md:hidden flex items-center justify-center text-slate-600 dark:text-slate-300"
              aria-label="Cari cepat menu atau transaksi"
              title="Pencarian cepat (⌘K)"
            >
              <Search size={17} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={toggleStealth}
              aria-pressed={isStealth}
              className={`w-11 h-11 rounded-2xl md:hidden flex items-center justify-center transition ${
                isStealth ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950' : 'liquid-nav text-slate-600 dark:text-slate-300'
              }`}
              aria-label="Sensor nominal uang"
              title="Mode privasi (shortcut B)"
            >
              {isStealth ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="liquid-nav w-11 h-11 rounded-2xl md:hidden flex items-center justify-center text-slate-600 dark:text-slate-300"
              aria-label={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
              title={isDark ? 'Mode terang' : 'Mode gelap'}
            >
              {isDark ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
            </button>
            <Link
              to="/sheets"
              className="liquid-nav min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-semibold text-emerald-800 dark:text-emerald-300"
            >
              <FileSpreadsheet size={15} aria-hidden="true" />
              <span>Google Sheets</span>
            </Link>
            <div
              className={`lf-file-trigger liquid-nav min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-semibold ${
                saving ? 'opacity-50 pointer-events-none' : ''
              }`}
            >
              <input
                id="import-excel-input"
                name="importExcelFile"
                type="file"
                accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,text/comma-separated-values"
                aria-label="Import file Excel atau CSV"
                onChange={handleImportExcel}
                disabled={saving}
                className="lf-file-overlay-input border-0"
              />
              <Upload size={15} aria-hidden="true" />
              <span>Import Excel</span>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={exportExcel}
              className="liquid-nav min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-semibold disabled:opacity-50"
            >
              <Download size={15} aria-hidden="true" /> {saving ? 'Memproses…' : 'Backup Excel'}
            </button>
          </div>
        </header>

        {/* Feature 7: Compact Sticky Summary Bar */}
        <AnimatePresence>
          {showStickySummary && !loading && (
            <motion.div
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              className="fixed z-40 left-3 right-3 md:left-1/2 md:right-auto md:-translate-x-1/2 md:w-[min(94vw,1080px)] top-3 md:top-24 liquid-nav rounded-2xl px-3.5 py-2.5 shadow-xl flex items-center justify-between gap-3"
              aria-label="Ringkasan transaksi saat digulir"
            >
              <div className="flex items-center gap-3 sm:gap-5 min-w-0 overflow-x-auto text-xs">
                <div className="shrink-0">
                  <span className="text-[9px] uppercase tracking-wider text-slate-400 block">Masuk</span>
                  <span className="lf-money font-semibold text-emerald-600 dark:text-emerald-300">+{rupiah(filteredSummary.income)}</span>
                </div>
                <div className="shrink-0">
                  <span className="text-[9px] uppercase tracking-wider text-slate-400 block">Keluar</span>
                  <span className="lf-money font-semibold text-rose-500">-{rupiah(filteredSummary.expense)}</span>
                </div>
                <div className="hidden sm:block shrink-0">
                  <span className="text-[9px] uppercase tracking-wider text-slate-400 block">Net</span>
                  <span className={`lf-money font-semibold ${filteredSummary.net < 0 ? 'text-rose-500' : 'text-slate-900 dark:text-white'}`}>
                    {rupiah(filteredSummary.net)}
                  </span>
                </div>
                <span className="hidden md:inline-block text-[11px] text-slate-400 shrink-0">
                  {filteredSummary.count} transaksi
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setShowFilters(true);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="min-h-[34px] px-2.5 py-1 rounded-xl liquid-nav-pill text-[11px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                >
                  <SlidersHorizontal size={12} aria-hidden="true" />
                  <span className="hidden sm:inline">Filter</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                  className="min-h-[34px] px-2.5 py-1 rounded-xl liquid-primary text-white text-[11px] font-semibold inline-flex items-center gap-1"
                  aria-label="Kembali ke atas"
                >
                  <ArrowUp size={12} aria-hidden="true" />
                  <span className="hidden sm:inline">Atas</span>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <CoverFlowMonthCarouselV44
          transactions={transactions}
          activeMonthKey={(() => {
            if (!dateFrom && !dateTo && activePreset === 'all') return 'all';
            if (
              /^\d{4}-\d{2}-01$/.test(dateFrom)
              && dateTo.startsWith(dateFrom.slice(0, 7))
            ) {
              const [yStr, mStr] = dateFrom.split('-');
              const lastDay = String(new Date(Number(yStr), Number(mStr), 0).getDate()).padStart(2, '0');
              if (dateTo === `${yStr}-${mStr}-${lastDay}`) {
                return dateFrom.slice(0, 7);
              }
            }
            return '';
          })()}
          onSelectMonth={(card) => {
            if (!card) return;
            if (card.isAll) {
              setActivePreset('all');
              setDateFrom('');
              setDateTo('');
            } else {
              setActivePreset('custom');
              setDateFrom(card.startDate);
              setDateTo(card.endDate);
            }
            setPage(1);
          }}
          loading={loading}
        />

        <section ref={summaryRef} className="grid sm:grid-cols-3 gap-3 md:gap-4 mb-5">
          {typeFilter === 'expense' ? (
            <>
              <StatCard label="Total pengeluaran" rawNumeric={filteredSummary.expense} loading={loading} tone="rose" icon={ArrowDownRight} />
              <StatCard label="Transaksi pengeluaran" value={`${filteredSummary.count} transaksi`} loading={loading} tone="slate" icon={Layers} />
              <StatCard
                label="Rata-rata transaksi"
                rawNumeric={filteredSummary.count ? Math.round(filteredSummary.expense / filteredSummary.count) : 0}
                loading={loading}
                tone="indigo"
                icon={ArrowDownRight}
              />
            </>
          ) : typeFilter === 'income' ? (
            <>
              <StatCard label="Total pemasukan" rawNumeric={filteredSummary.income} loading={loading} tone="emerald" icon={ArrowUpRight} />
              <StatCard label="Transaksi pemasukan" value={`${filteredSummary.count} transaksi`} loading={loading} tone="slate" icon={Layers} />
              <StatCard
                label="Rata-rata transaksi"
                rawNumeric={filteredSummary.count ? Math.round(filteredSummary.income / filteredSummary.count) : 0}
                loading={loading}
                tone="indigo"
                icon={ArrowUpRight}
              />
            </>
          ) : (
            <>
              <StatCard label="Total pemasukan" rawNumeric={filteredSummary.income} loading={loading} tone="emerald" icon={ArrowUpRight} />
              <StatCard label="Total pengeluaran" rawNumeric={filteredSummary.expense} loading={loading} tone="rose" icon={ArrowDownRight} />
              <StatCard
                label="Net keseluruhan"
                rawNumeric={filteredSummary.net}
                loading={loading}
                tone={filteredSummary.net < 0 ? 'rose' : 'indigo'}
                icon={filteredSummary.net < 0 ? ArrowDownRight : ArrowUpRight}
              />
            </>
          )}
        </section>

        <div className="liquid-nav rounded-[1.8rem] p-3 sm:p-3.5 mb-4 space-y-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <search className="relative flex-1">
              <label htmlFor="rekap-search-input" className="visually-hidden">
                Cari transaksi, merchant, atau tag
              </label>
              <Search size={15} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" aria-hidden="true" />
              <input
                id="rekap-search-input"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Cari transaksi, toko, atau #tag..."
                className="w-full min-h-[44px] rounded-2xl pl-10 pr-10 py-2.5 text-sm font-medium outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-xl inline-flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  aria-label="Bersihkan pencarian"
                >
                  <X size={15} aria-hidden="true" />
                </button>
              )}
            </search>

            <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowFilters((curr) => !curr)}
                aria-expanded={showFilters}
                className={`min-h-[44px] px-4 py-2.5 rounded-2xl text-xs font-semibold inline-flex items-center justify-center gap-2 transition ${
                  showFilters || activeFilterChips.length > 0
                    ? 'liquid-primary text-white shadow-sm'
                    : 'liquid-nav-pill text-slate-700 dark:text-slate-200'
                }`}
              >
                <SlidersHorizontal size={15} aria-hidden="true" />
                <span>Filter{activeFilterChips.length > 0 ? ` (${activeFilterChips.length})` : ''}</span>
                <ChevronDown size={14} aria-hidden="true" className={`transition-transform ${showFilters ? 'rotate-180' : ''}`} />
              </button>

              <button
                type="button"
                onClick={toggleShowCharts}
                aria-expanded={showCharts}
                className={`min-h-[44px] px-4 py-2.5 rounded-2xl text-xs font-semibold inline-flex items-center justify-center gap-2 transition ${
                  showCharts
                    ? 'liquid-primary text-white shadow-sm'
                    : 'liquid-nav-pill text-slate-700 dark:text-slate-200'
                }`}
              >
                <PieChart size={15} aria-hidden="true" />
                <span>{showCharts ? 'Tutup visual' : 'Grafik & Sankey'}</span>
              </button>
            </div>
          </div>

          {activeFilterChips.length > 0 && (
            <div className="pt-2.5 border-t border-slate-200/70 dark:border-white/10 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">Aktif:</span>
              {activeFilterChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={chip.clear}
                  className="min-h-[32px] px-2.5 py-1 rounded-xl bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-indigo-500/20 transition"
                >
                  <span>{chip.label}</span>
                  <X size={12} aria-hidden="true" />
                </button>
              ))}
              <button
                type="button"
                onClick={resetAllFilters}
                className="min-h-[32px] px-2.5 py-1 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 inline-flex items-center gap-1 ml-auto"
              >
                <RotateCcw size={12} aria-hidden="true" /> Reset semua
              </button>
            </div>
          )}
        </div>

        <AnimatePresence initial={false}>
          {showFilters && (
            <motion.section
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.16 }}
              className="liquid-nav rounded-[2rem] p-4 sm:p-5 mb-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200/70 dark:border-white/10">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Pengaturan filter & pengelompokan laporan
                </p>
                <button
                  type="button"
                  onClick={() => setShowFilters(false)}
                  className="text-xs font-semibold text-indigo-600 dark:text-indigo-300"
                >
                  Sembunyikan
                </button>
              </div>

              <div className="grid md:grid-cols-3 gap-4">
                <div>
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-2">
                    <Calendar size={13} aria-hidden="true" /> Kelompok tampilan
                  </span>
                  <div className="grid grid-cols-3 liquid-nav-pill rounded-2xl p-1 gap-1">
                    {[
                      { key: 'month', label: 'Bulanan' },
                      { key: 'week', label: 'Mingguan' },
                      { key: 'day', label: 'Harian' },
                    ].map((tab) => (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setTimeframe(tab.key)}
                        className={`min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all text-center ${
                          timeframe === tab.key
                            ? 'liquid-primary text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-2">
                    <Filter size={13} aria-hidden="true" /> Jenis arus kas
                  </span>
                  <div className="grid grid-cols-3 liquid-nav-pill rounded-2xl p-1 gap-1">
                    {[
                      { key: 'all', label: 'Semua' },
                      { key: 'expense', label: 'Keluar' },
                      { key: 'income', label: 'Masuk' },
                    ].map((tab) => (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setTypeFilter(tab.key)}
                        className={`min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all text-center ${
                          typeFilter === tab.key
                            ? 'liquid-primary text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="rekap-wallet-select" className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-2">
                    <WalletCards size={13} aria-hidden="true" /> Sumber dompet
                  </label>
                  <select
                    id="rekap-wallet-select"
                    value={walletFilter}
                    onChange={(e) => changeWalletFilter(e.target.value)}
                    className="w-full min-h-[46px] rounded-2xl px-3.5 py-2.5 text-xs font-semibold outline-none"
                  >
                    <option value="all">Semua dompet</option>
                    {wallets.map((w) => (
                      <option key={w.id} value={String(w.id)}>{w.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="pt-3.5 border-t border-slate-200/70 dark:border-white/10 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
                <div>
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-2">
                    <CalendarRange size={13} aria-hidden="true" /> Pintasan rentang waktu
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { key: 'all', label: 'Semua waktu' },
                      { key: 'month', label: 'Bulan ini' },
                      { key: 'payday', label: 'Siklus tgl 25' },
                      { key: '7d', label: '7 hari' },
                      { key: '30d', label: '30 hari' },
                    ].map((preset) => (
                      <button
                        key={preset.key}
                        type="button"
                        onClick={() => applyDatePreset(preset.key)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                          activePreset === preset.key
                            ? 'liquid-primary text-white shadow-sm'
                            : 'liquid-nav-pill text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:flex sm:items-end">
                  <div>
                    <label htmlFor="rekap-date-from" className="block text-[10px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Dari tanggal
                    </label>
                    <input
                      id="rekap-date-from"
                      type="date"
                      value={dateFrom}
                      onChange={(e) => {
                        setDateFrom(e.target.value);
                        setActivePreset('custom');
                      }}
                      className="w-full min-h-[42px] rounded-xl px-3 py-2 text-xs font-semibold outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="rekap-date-to" className="block text-[10px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Sampai tanggal
                    </label>
                    <input
                      id="rekap-date-to"
                      type="date"
                      value={dateTo}
                      onChange={(e) => {
                        setDateTo(e.target.value);
                        setActivePreset('custom');
                      }}
                      className="w-full min-h-[42px] rounded-xl px-3 py-2 text-xs font-semibold outline-none"
                    />
                  </div>
                </div>
              </div>
            </motion.section>
          )}
        </AnimatePresence>

        <AnimatePresence initial={false}>
          {showCharts && (
            <motion.section
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.16 }}
              className="mb-5 space-y-3"
              aria-label="Visualisasi analitik laporan"
            >
              <div className="flex flex-wrap items-center justify-between gap-2.5 px-1">
                <div className="inline-flex liquid-nav-pill rounded-2xl p-1 gap-1 overflow-x-auto max-w-full" data-no-tab-swipe="true">
                  {[
                    { key: 'donut', label: 'Donat Interaktif', icon: PieChart },
                    { key: 'sankey', label: 'Aliran Uang (Sankey)', icon: Workflow },
                    { key: 'wealth', label: 'Time-Machine', icon: TrendingUp },
                    { key: 'rhythm', label: 'Ritme Arus Kas', icon: BarChart3 },
                  ].map(({ key, label, icon: Icon }) => {
                    const active = chartTab === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setChartTab(key)}
                        className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition ${
                          active
                            ? 'liquid-primary text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <Icon size={14} aria-hidden="true" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={toggleShowCharts}
                  className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:underline"
                >
                  Sembunyikan visual
                </button>
              </div>

              {chartTab === 'wealth' && (
                <WealthScrubberV43
                  wallets={wallets}
                  transactions={transactions}
                  onOpenTxDetail={(tx) => setDetailTx(tx)}
                  onSelectDate={(dateStr) => {
                    setDateFrom(dateStr);
                    setDateTo(dateStr);
                    setActivePreset('custom');
                    setPage(1);
                    toast.success(`Difilter ke tanggal ${dateStr}`, { id: 'rekap-date-filter' });
                  }}
                  className=""
                />
              )}

              {chartTab === 'donut' && (
                <InteractiveDonutChartV41
                  transactions={baseFiltered}
                  mode={donutMode}
                  onModeChange={(nextMode) => {
                    setDonutMode(nextMode);
                    if (categoryFilter && categoryFilter.type !== nextMode) {
                      setCategoryFilter(null);
                    }
                  }}
                  selectedCategoryName={categoryFilter?.type === donutMode ? categoryFilter.name : ''}
                  onSelectCategory={(nextCat) => {
                    setCategoryFilter(nextCat);
                    if (nextCat) {
                      toast.success(`Difilter ke kategori "${nextCat.name}"`, { id: 'rekap-cat-filter' });
                    }
                  }}
                  allowModeToggle={typeFilter === 'all'}
                />
              )}

              {chartTab === 'sankey' && (
                <CashflowSankeyV41
                  transactions={baseFiltered}
                  activeWalletId={walletFilter}
                  activeCategoryName={categoryFilter?.name || ''}
                  onFilterWallet={(nextWallet) => {
                    changeWalletFilter(nextWallet);
                    if (nextWallet !== 'all') {
                      const name = wallets.find((w) => String(w.id) === String(nextWallet))?.name || 'dompet';
                      toast.success(`Difilter ke dompet "${name}"`, { id: 'rekap-wallet-filter' });
                    }
                  }}
                  onFilterCategory={(nextCat) => {
                    setCategoryFilter(nextCat);
                    if (nextCat) {
                      toast.success(`Difilter ke kategori "${nextCat.name}"`, { id: 'rekap-cat-filter' });
                    }
                  }}
                />
              )}

              {chartTab === 'rhythm' && (
                <div className="grid lg:grid-cols-[.76fr_1.24fr] gap-5">
                  <div className="liquid-nav rounded-[2.2rem] p-5 md:p-6">
                    <p className="text-[10px] uppercase tracking-[0.15em] font-medium text-slate-400">{categoryRankings.title}</p>
                    <h2 className="text-lg md:text-xl font-semibold mt-1 mb-5">Terbesar di histori</h2>

                    {categoryRankings.items.length ? (
                      <div className="space-y-4">
                        {categoryRankings.items.slice(0, 7).map((item, index) => {
                          const percent = categoryRankings.total > 0 ? (item.value / categoryRankings.total) * 100 : 0;
                          return (
                            <div key={item.name}>
                              <div className="flex items-center justify-between gap-3 text-sm">
                                <span className="font-medium text-slate-600 dark:text-slate-300 truncate">{index + 1}. {item.name}</span>
                                <span className="font-semibold lf-money">{rupiah(item.value)}</span>
                              </div>
                              <div className="mt-2 h-1.5 rounded-full bg-slate-200/60 dark:bg-white/10 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${typeFilter === 'income' ? 'bg-emerald-500' : 'bg-slate-800 dark:bg-slate-200'}`}
                                  style={{ width: `${Math.min(percent, 100)}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="py-14 text-center text-sm text-slate-400">
                        {typeFilter === 'income' ? 'Belum ada data pemasukan.' : 'Belum ada data pengeluaran.'}
                      </div>
                    )}
                  </div>

                  <div className="liquid-nav rounded-[2.2rem] p-5 md:p-6">
                    <p className="text-[10px] uppercase tracking-[0.15em] font-medium text-slate-400">
                      {timeframe === 'day' ? 'Daily rhythm' : timeframe === 'week' ? 'Weekly rhythm' : 'Monthly rhythm'}
                    </p>
                    <h2 className="text-lg md:text-xl font-semibold mt-1">
                      Arus kas {timeframe === 'day' ? 'per hari' : timeframe === 'week' ? 'per minggu' : 'per bulan'}
                    </h2>
                    <p className="text-xs text-slate-400 mt-1 mb-6">
                      Visualisasi ritme arus kas {timeframe === 'day' ? 'harian' : timeframe === 'week' ? 'mingguan' : 'bulanan'}, dengan total utama tetap kumulatif.
                    </p>

                    <div className="space-y-5">
                      {rhythmGroups.map((group) => (
                        <div key={group.key}>
                          <div className="flex items-center justify-between gap-3 mb-2">
                            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate capitalize">{group.label}</span>
                            <span className={`text-xs font-medium lf-money shrink-0 ${group.net < 0 ? 'text-rose-500' : 'text-slate-500 dark:text-slate-300'}`}>
                              Net {group.net >= 0 ? '+' : ''}{rupiah(group.net)}
                            </span>
                          </div>

                          <div className="space-y-2">
                            {(typeFilter === 'all' || typeFilter === 'income') && (
                              <div className="grid grid-cols-[56px_minmax(0,1fr)_minmax(76px,auto)] sm:grid-cols-[82px_minmax(0,1fr)_auto] items-center gap-2 sm:gap-3">
                                <span className="text-[10px] uppercase tracking-wide text-emerald-600 dark:text-emerald-300">Masuk</span>
                                <div className="h-2 rounded-full bg-emerald-500/10 overflow-hidden">
                                  <div
                                    className="h-full rounded-full bg-emerald-500"
                                    style={{ width: `${Math.max(group.income ? 4 : 0, (group.income / maxGroup) * 100)}%` }}
                                  />
                                </div>
                                <span className="lf-money text-[10px] sm:text-xs font-medium text-right whitespace-nowrap">{rupiah(group.income)}</span>
                              </div>
                            )}
                            {(typeFilter === 'all' || typeFilter === 'expense') && (
                              <div className="grid grid-cols-[56px_minmax(0,1fr)_minmax(76px,auto)] sm:grid-cols-[82px_minmax(0,1fr)_auto] items-center gap-2 sm:gap-3">
                                <span className="text-[10px] uppercase tracking-wide text-rose-500">Keluar</span>
                                <div className="h-2 rounded-full bg-rose-500/10 overflow-hidden">
                                  <div
                                    className="h-full rounded-full bg-rose-500"
                                    style={{ width: `${Math.max(group.expense ? 4 : 0, (group.expense / maxGroup) * 100)}%` }}
                                  />
                                </div>
                                <span className="lf-money text-[10px] sm:text-xs font-medium text-right whitespace-nowrap">{rupiah(group.expense)}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}

                      {!rhythmGroups.length && <div className="py-16 text-center text-sm text-slate-400">Belum ada data.</div>}
                    </div>
                  </div>
                </div>
              )}
            </motion.section>
          )}
        </AnimatePresence>

        {/* Grouped Transactions List with Pagination */}
        <section id="transactions-section" className="liquid-nav rounded-[2.3rem] p-5 md:p-7">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-5">
            <div>
              <h2 className="text-xl md:text-2xl font-semibold">
                Riwayat transaksi {timeframe === 'day' ? 'harian' : timeframe === 'week' ? 'mingguan' : 'bulanan'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {filtered.length} transaksi
                {query ? ` cocok dengan "${query}"` : ''}
                {effectiveRange.from || effectiveRange.to
                  ? ` · ${effectiveRange.from ? format(parseISO(effectiveRange.from), 'd MMM yyyy', { locale: id }) : 'Awal'} s/d ${effectiveRange.to ? format(parseISO(effectiveRange.to), 'd MMM yyyy', { locale: id }) : 'Sekarang'}`
                  : ''}
                {` · Halaman ${page} dari ${totalPages}`}
              </p>
            </div>
          </div>

          {loading ? (
            <ReportListSkeletonV40 />
          ) : !paginatedGroups.length ? (
            <div className="py-14 text-center text-sm text-slate-400">
              {query || typeFilter !== 'all' || dateFrom || dateTo ? 'Tidak ada transaksi yang cocok dengan filter.' : 'Belum ada transaksi.'}
            </div>
          ) : (
            <div className="space-y-5">
              {paginatedGroups.map((group) => (
                <article
                  key={group.key}
                  data-group-key={group.key}
                  className="scroll-mt-28 md:scroll-mt-40 rounded-[1.9rem] border border-white/65 dark:border-white/10 bg-white/32 dark:bg-white/[.025] overflow-x-clip"
                >
                  <div className="sticky top-[4.75rem] md:top-[9.5rem] z-20 rounded-t-[1.85rem] px-4 md:px-5 py-3.5 md:py-4 backdrop-blur-xl bg-white/88 dark:bg-[#0d1424]/90 border-b border-slate-200/60 dark:border-white/10 shadow-[0_6px_18px_rgba(15,23,42,0.06)] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold capitalize">{group.label}</p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">{group.items.length} transaksi di halaman ini</p>
                    </div>
                    <div className="grid grid-cols-3 gap-2 sm:gap-6 py-0.5">
                      <div className="min-w-0">
                        <p className="text-[9px] uppercase tracking-wide text-slate-400">Pemasukan</p>
                        <p className="text-xs sm:text-sm font-semibold text-emerald-600 dark:text-emerald-300 mt-0.5 whitespace-nowrap truncate tabular-nums">+{rupiah(group.income)}</p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[9px] uppercase tracking-wide text-slate-400">Pengeluaran</p>
                        <p className="text-xs sm:text-sm font-semibold text-rose-500 mt-0.5 whitespace-nowrap truncate tabular-nums">-{rupiah(group.expense)}</p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[9px] uppercase tracking-wide text-slate-400">Net</p>
                        <p className={`text-xs sm:text-sm font-semibold mt-0.5 whitespace-nowrap truncate tabular-nums ${group.net < 0 ? 'text-rose-500' : 'text-slate-800 dark:text-slate-100'}`}>
                          {group.net >= 0 ? '+' : ''}{rupiah(group.net)}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="divide-y divide-white/50 dark:divide-white/10 px-2 md:px-3">
                    {group.items.map((tx) => {
                      const income = tx.categories?.type === 'income';
                      const userTags = visibleUserTags(tx.tags);
                      const hasReceipt = Boolean(extractReceiptRef(tx.tags));
                      const txTime = extractTransactionTime(tx.tags);
                      return (
                        <SwipeableTxRowV40
                          key={tx.id}
                          disabled={saving}
                          onDuplicate={() => handleDuplicateTx(tx)}
                          onDelete={() => handleTrashTx(tx)}
                          onLongPress={() => setContextTx(tx)}
                          className="lf-tx-row"
                        >
                          <div className="w-full py-2.5 px-2 sm:px-3 flex items-center justify-between gap-2 hover:bg-white/35 dark:hover:bg-white/[.03] rounded-2xl transition-colors">
                            <button
                              type="button"
                              onClick={() => setDetailTx(tx)}
                              className="py-1 flex items-center justify-between gap-3 text-left min-w-0 flex-1"
                            >
                              <div className="flex items-center gap-3 min-w-0 flex-1">
                                <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${income ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/10 text-rose-600 dark:text-rose-300'}`}>
                                  <CategoryIcon
                                    name={tx.categories?.icon}
                                    fallback={income ? ArrowUpRight : ArrowDownRight}
                                    size={17}
                                  />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <p className="font-semibold text-sm text-slate-800 dark:text-slate-100 truncate">
                                      {tx.description || tx.categories?.name || 'Transaksi'}
                                    </p>
                                    {tx.split_group_id && (
                                      <span className="shrink-0 text-[10px] font-semibold text-sky-700 dark:text-sky-300 bg-sky-500/12 px-1.5 py-0.5 rounded-md">
                                        Split
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate tabular-nums">
                                    {format(parseISO(tx.transaction_date), 'd MMM yyyy', { locale: id })}{txTime ? ` · ${txTime}` : ''} · {tx.categories?.name || 'Lainnya'} · {tx.wallets?.name || tx.payment_method || 'Manual'}
                                  </p>
                                  {userTags.length > 0 && (
                                    <div className="flex flex-wrap gap-1 mt-1">
                                      {userTags.map((tag) => {
                                        const isRefundTag = /^(refund|refunded)$/i.test(String(tag));
                                        return (
                                          <span
                                            key={tag}
                                            className={`text-[10px] font-medium px-1.5 py-0.5 rounded-md ${
                                              isRefundTag
                                                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 font-semibold'
                                                : 'text-slate-700 dark:text-slate-300 bg-slate-900/[0.06] dark:bg-white/[0.08]'
                                            }`}
                                          >
                                            #{tag}
                                          </span>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              </div>
                              <div className="shrink-0 text-right pl-2">
                                <p className={`lf-money font-semibold text-sm sm:text-base whitespace-nowrap tabular-nums ${income ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-500'}`}>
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
                                onClick={() => openReceiptViewer(tx)}
                                aria-label={`Lihat foto struk ${tx.description || 'transaksi'}`}
                                title="Lihat foto struk"
                                className="shrink-0 min-h-[40px] px-2.5 py-2 rounded-xl liquid-nav-pill text-slate-700 dark:text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <ReceiptText size={14} aria-hidden="true" />
                                <span className="hidden sm:inline">Struk</span>
                              </button>
                            )}
                          </div>
                        </SwipeableTxRowV40>
                      );
                    })}
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* Pagination Controls */}
          {!loading && filtered.length > 0 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-6 border-t border-white/50 dark:border-white/10 mt-6">
              <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                <span>
                  Menampilkan <strong className="text-slate-700 dark:text-slate-200">{filtered.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, filtered.length)}</strong> dari <strong className="text-slate-700 dark:text-slate-200">{filtered.length}</strong> transaksi
                </span>
                {filtered.length > 10 && (
                  <>
                    <span className="text-slate-300 dark:text-slate-600">·</span>
                    <label className="inline-flex items-center gap-1.5">
                      <span>Baris:</span>
                      <select
                        value={pageSize}
                        onChange={(e) => {
                          setPageSize(Number(e.target.value));
                          setPage(1);
                        }}
                        className="liquid-nav-pill px-2 py-1 rounded-xl text-xs font-semibold outline-none cursor-pointer"
                      >
                        <option value={10}>10</option>
                        <option value={20}>20</option>
                        <option value={50}>50</option>
                      </select>
                    </label>
                  </>
                )}
              </div>

              {totalPages > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => {
                      setPage((p) => Math.max(1, p - 1));
                      document.getElementById('transactions-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    className="liquid-nav-pill px-3 py-2 rounded-xl text-xs font-semibold disabled:opacity-30 disabled:cursor-not-allowed hover:bg-black/5 dark:hover:bg-white/5 transition flex items-center gap-1"
                    aria-label="Halaman sebelumnya"
                  >
                    <ChevronLeft size={15} /> Prev
                  </button>

                  <div className="flex items-center gap-1">
                    {paginationPages.map((p, idx) =>
                      p === '...' ? (
                        <span key={`ellipsis-${idx}`} className="w-7 text-center text-xs text-slate-400 select-none">…</span>
                      ) : (
                        <button
                          key={p}
                          type="button"
                          onClick={() => {
                            setPage(p);
                            document.getElementById('transactions-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                          }}
                          className={`w-8 h-8 rounded-xl text-xs font-semibold transition-all ${
                            page === p
                              ? 'liquid-primary text-white shadow-sm'
                              : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-black/5 dark:hover:bg-white/5'
                          }`}
                        >
                          {p}
                        </button>
                      )
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => {
                      setPage((p) => Math.min(totalPages, p + 1));
                      document.getElementById('transactions-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    className="liquid-nav-pill px-3 py-2 rounded-xl text-xs font-semibold disabled:opacity-30 disabled:cursor-not-allowed hover:bg-black/5 dark:hover:bg-white/5 transition flex items-center gap-1"
                    aria-label="Halaman berikutnya"
                  >
                    Next <ChevronRight size={15} />
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      <TransactionEditDialogV38
        open={Boolean(selected)}
        transaction={selected}
        allTransactions={transactions}
        categories={categories}
        wallets={wallets}
        rules={rules}
        user={user}
        onClose={closeEdit}
        onSaved={() => load({ silent: true })}
        onOpenReceiptPreview={(url, title) => setReceiptViewer({ open: true, url, title })}
      />

      <TransactionDetailDialogV42
        open={Boolean(detailTx)}
        transaction={detailTx}
        onClose={() => setDetailTx(null)}
        onEdit={(tx) => openEdit(tx)}
        onDuplicate={(tx) => handleDuplicateTx(tx)}
        onDelete={(tx) => handleTrashTx(tx)}
        onViewReceipt={(tx) => openReceiptViewer(tx)}
      />

      <TxContextMenuV42
        transaction={contextTx}
        onClose={() => setContextTx(null)}
        onViewDetail={(tx) => setDetailTx(tx)}
        onEdit={(tx) => openEdit(tx)}
        onDuplicate={(tx) => handleDuplicateTx(tx)}
        onViewReceipt={(tx) => openReceiptViewer(tx)}
        onDelete={(tx) => handleTrashTx(tx)}
      />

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
      <TimelineScrubRailV45
        buckets={scrubBuckets}
        activeKey={activeVisibleGroupKey || paginatedGroups[0]?.key || ''}
        visible={!loading && scrubBuckets.length >= 2}
        onScrubBucket={handleScrubBucket}
      />
    </main>
  );
}
