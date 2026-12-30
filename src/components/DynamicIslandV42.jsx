import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  ArrowDownLeft,
  ArrowDownRight,
  ArrowRightLeft,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  EyeOff,
  Inbox,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
  WalletCards,
  X,
} from 'lucide-react';
import { format, getDate, startOfMonth } from 'date-fns';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { usePrivacy } from '../context/PrivacyContext';
import { fetchAllUserRows, rupiah } from '../lib/financeDataV35';
import { detectInboxTransferPairs } from '../lib/transferPairDetectorV43';
import {
  buildLiveActivitySummary,
  LIVE_ACTIVITY_PREF_KEY,
} from '../lib/iosCraftAndShieldV45';
import { runPostSaveAutoShield } from '../lib/autoShieldRunnerV45';
import { triggerLightHaptic } from '../lib/iosMotionV42';
import { dispatchUiEvent, UI_EVENTS } from '../lib/uiEnhancementsV40';

const TONE_META = {
  inbox: { icon: Inbox, badge: 'bg-emerald-500/20 text-emerald-300', bar: 'bg-emerald-400' },
  auto: { icon: Sparkles, badge: 'bg-sky-500/20 text-sky-300', bar: 'bg-sky-400' },
  income: { icon: ArrowDownLeft, badge: 'bg-emerald-500/20 text-emerald-300', bar: 'bg-emerald-400' },
  expense: { icon: ArrowUpRight, badge: 'bg-rose-500/20 text-rose-300', bar: 'bg-rose-400' },
  transfer: { icon: ArrowRightLeft, badge: 'bg-sky-500/20 text-sky-300', bar: 'bg-sky-400' },
  trash: { icon: Trash2, badge: 'bg-amber-500/20 text-amber-300', bar: 'bg-amber-400' },
  shield: { icon: ShieldAlert, badge: 'bg-amber-500/20 text-amber-300', bar: 'bg-amber-400' },
  refund: { icon: RotateCcw, badge: 'bg-emerald-500/20 text-emerald-300', bar: 'bg-emerald-400' },
  success: { icon: CheckCircle2, badge: 'bg-emerald-500/20 text-emerald-300', bar: 'bg-emerald-400' },
};

const ACTIVITY_STATUS_META = {
  inbox: { icon: Inbox, color: 'text-emerald-300', badge: 'bg-emerald-500/20 text-emerald-200', bar: 'bg-emerald-400', label: 'Antrean' },
  over: { icon: AlertTriangle, color: 'text-rose-300', badge: 'bg-rose-500/20 text-rose-200', bar: 'bg-rose-400', label: 'Over' },
  tight: { icon: AlertTriangle, color: 'text-amber-300', badge: 'bg-amber-500/20 text-amber-200', bar: 'bg-amber-400', label: 'Ketat' },
  bill: { icon: CalendarClock, color: 'text-sky-300', badge: 'bg-sky-500/20 text-sky-200', bar: 'bg-sky-400', label: 'Tagihan' },
  calm: { icon: Activity, color: 'text-emerald-300', badge: 'bg-white/12 text-slate-200', bar: 'bg-emerald-400', label: 'Aman' },
};

function readLiveActivityHidden() {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(LIVE_ACTIVITY_PREF_KEY) === 'hidden';
  } catch {
    return false;
  }
}

function writeLiveActivityHidden(hidden) {
  if (typeof window === 'undefined') return;
  try {
    if (hidden) {
      window.localStorage.setItem(LIVE_ACTIVITY_PREF_KEY, 'hidden');
    } else {
      window.localStorage.removeItem(LIVE_ACTIVITY_PREF_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export default function DynamicIslandV42() {
  const { user } = useAuth();
  const userId = user?.id;
  usePrivacy();
  const navigate = useNavigate();
  const location = useLocation();
  const locationPathRef = useRef(location.pathname);

  const [pill, setPill] = useState(null);
  const [paused, setPaused] = useState(false);
  const [remainingMs, setRemainingMs] = useState(0);
  const [timerKey, setTimerKey] = useState(0);
  const timerRef = useRef(null);
  const startedAtRef = useRef(0);
  const remainingMsRef = useRef(0);

  // Live Activity 2.0 state
  const [expanded, setExpanded] = useState(false);
  const [activityHidden, setActivityHidden] = useState(readLiveActivityHidden);
  const [activityData, setActivityData] = useState({
    inboxItems: [],
    budgets: [],
    transactions: [],
    subscriptions: [],
  });

  useEffect(() => {
    locationPathRef.current = location.pathname;
    setExpanded(false);
  }, [location.pathname]);

  const loadLiveActivity = useCallback(async () => {
    if (!userId) return;
    try {
      const monthStart = format(startOfMonth(new Date()), 'yyyy-MM-dd');
      const [inboxRes, budgetRes, subRes, txRes] = await Promise.all([
        supabase.from('transaction_inbox').select('id').eq('user_id', userId),
        supabase.from('budgets').select('id, amount, category_id').eq('user_id', userId),
        supabase.from('subscriptions').select('id, name, amount, due_date, category_id').eq('user_id', userId),
        fetchAllUserRows(() =>
          supabase
            .from('transactions')
            .select('id, amount, category_id, transaction_date, description, tags, categories(type)')
            .eq('user_id', userId)
            .gte('transaction_date', monthStart)
        ),
      ]);
      setActivityData({
        inboxItems: !inboxRes.error ? (inboxRes.data || []) : [],
        budgets: !budgetRes.error ? (budgetRes.data || []) : [],
        subscriptions: !subRes.error ? (subRes.data || []) : [],
        transactions: !txRes.error ? (txRes.data || []) : [],
      });
    } catch {
      // Non-blocking telemetry load
    }
  }, [userId]);

  useEffect(() => {
    loadLiveActivity();
  }, [loadLiveActivity]);

  useEffect(() => {
    if (!expanded) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded]);

  const dismiss = useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    remainingMsRef.current = 0;
    setRemainingMs(0);
    setPill(null);
    setPaused(false);
  }, []);

  const pauseTimer = useCallback(() => {
    if (!pill || paused) return;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    const elapsed = Math.max(0, Date.now() - startedAtRef.current);
    const nextRemaining = Math.max(2500, remainingMsRef.current - elapsed);
    remainingMsRef.current = nextRemaining;
    setRemainingMs(nextRemaining);
    setPaused(true);
  }, [pill, paused]);

  const resumeTimer = useCallback(() => {
    if (!pill || !paused) return;
    setPaused(false);
    setTimerKey((k) => k + 1);
  }, [pill, paused]);

  const present = useCallback((detail = {}) => {
    if (!detail?.title && !detail?.subtitle) return;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const durationMs = Math.max(3000, Number(detail.durationMs || 7000));
    remainingMsRef.current = durationMs;
    setRemainingMs(durationMs);
    setTimerKey((k) => k + 1);
    setPaused(false);
    setExpanded(false);
    setPill({
      id,
      tone: detail.tone || 'success',
      title: String(detail.title || ''),
      subtitle: detail.subtitle ? String(detail.subtitle) : '',
      amount: detail.amount != null ? Number(detail.amount) : null,
      type: detail.type || null,
      actionLabel: detail.actionLabel || '',
      onAction: typeof detail.onAction === 'function' ? detail.onAction : null,
      secondaryActionLabel: detail.secondaryActionLabel || '',
      onSecondaryAction: typeof detail.onSecondaryAction === 'function' ? detail.onSecondaryAction : null,
      routeTo: detail.routeTo || '',
      openInbox: Boolean(detail.openInbox),
      durationMs,
    });
  }, []);

  useEffect(() => {
    if (!pill || paused) return undefined;
    startedAtRef.current = Date.now();
    timerRef.current = window.setTimeout(() => setPill(null), remainingMsRef.current);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [pill, paused, timerKey]);

  useEffect(() => {
    const onIsland = (event) => present(event?.detail || {});
    const onDataChange = () => loadLiveActivity();
    window.addEventListener(UI_EVENTS.DYNAMIC_ISLAND, onIsland);
    window.addEventListener(UI_EVENTS.TRANSACTIONS_CHANGED, onDataChange);
    window.addEventListener(UI_EVENTS.INBOX_CHANGED, onDataChange);
    return () => {
      window.removeEventListener(UI_EVENTS.DYNAMIC_ISLAND, onIsland);
      window.removeEventListener(UI_EVENTS.TRANSACTIONS_CHANGED, onDataChange);
      window.removeEventListener(UI_EVENTS.INBOX_CHANGED, onDataChange);
    };
  }, [present, loadLiveActivity]);

  useEffect(() => {
    if (!userId) return undefined;
    const channel = supabase
      .channel(`dynamic-island-${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'transaction_inbox', filter: `user_id=eq.${userId}` },
        async (payload) => {
          const row = payload?.new;
          if (!row?.id) return;
          dispatchUiEvent(UI_EVENTS.INBOX_CHANGED);

          try {
            const [inboxRes, walletRes] = await Promise.all([
              supabase
                .from('transaction_inbox')
                .select('id, type, amount, description, source_app, raw_title, raw_body, wallet_id, transaction_date, captured_at, created_at')
                .eq('user_id', userId)
                .order('created_at', { ascending: false })
                .limit(8),
              supabase
                .from('wallets')
                .select('id, name')
                .eq('user_id', userId),
            ]);
            const pairs = detectInboxTransferPairs(inboxRes.data || [], walletRes.data || []);
            const matchedPair = pairs.find(
              (p) => String(p.outgoing?.id) === String(row.id) || String(p.incoming?.id) === String(row.id)
            );
            if (matchedPair) {
              const walletList = walletRes.data || [];
              const fromName = walletList.find((w) => String(w.id) === String(matchedPair.fromWalletId))?.name
                || matchedPair.outgoing?.source_app
                || 'Asal';
              const toName = walletList.find((w) => String(w.id) === String(matchedPair.toWalletId))?.name
                || matchedPair.incoming?.source_app
                || 'Tujuan';
              present({
                tone: 'transfer',
                title: `Transfer terdeteksi · ${fromName} → ${toName}`,
                subtitle: matchedPair.adminFee > 0
                  ? `Gabung 2 notif (admin ${rupiah(matchedPair.adminFee)})`
                  : 'Gabung 2 notif agar tidak double-count',
                amount: matchedPair.transferAmount,
                type: null,
                actionLabel: 'Gabung',
                openInbox: true,
                durationMs: 16000,
              });
              return;
            }
          } catch {
            // Fall through to standard inbox notification
          }

          present({
            tone: 'inbox',
            title: row.description || 'Notifikasi transaksi baru',
            subtitle: row.source_app ? `${row.source_app} · Masuk Kotak Masuk` : 'Masuk Kotak Masuk',
            amount: row.amount,
            type: row.type,
            actionLabel: 'Catat',
            openInbox: true,
            durationMs: 15000,
          });
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'transactions', filter: `user_id=eq.${userId}` },
        async (payload) => {
          const row = payload?.new;
          if (!row?.id) return;
          const isAutoApproved = Array.isArray(row.tags) && row.tags.includes('auto-approved');
          if (!isAutoApproved) return;
          dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);

          let txType = 'expense';
          if (row.category_id != null) {
            try {
              const { data: cat } = await supabase
                .from('categories')
                .select('type')
                .eq('id', row.category_id)
                .maybeSingle();
              if (cat?.type === 'income') txType = 'income';
            } catch {
              // Default to expense if lookup fails
            }
          }

          present({
            tone: 'auto',
            title: row.description || 'Transaksi tercatat',
            subtitle: 'Auto-Approved · Langsung masuk cashflow',
            amount: row.amount,
            type: txType,
            actionLabel: 'Lihat',
            routeTo: row.description ? `/rekap?q=${encodeURIComponent(row.description)}` : '/rekap',
            durationMs: 12000,
          });

          runPostSaveAutoShield({
            supabase,
            user: { id: userId },
            savedTx: { ...row, type: txType },
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, present]);

  const openInboxSheetGlobal = () => {
    setExpanded(false);
    if (locationPathRef.current !== '/') {
      navigate('/');
      window.setTimeout(() => dispatchUiEvent(UI_EVENTS.OPEN_INBOX_SHEET), 220);
    } else {
      dispatchUiEvent(UI_EVENTS.OPEN_INBOX_SHEET);
    }
  };

  const handleAction = () => {
    if (!pill) return;
    const current = pill;
    dismiss();
    if (current.onAction) {
      current.onAction();
      return;
    }
    if (current.openInbox) {
      openInboxSheetGlobal();
      return;
    }
    if (current.routeTo) {
      navigate(current.routeTo);
    }
  };

  const handleSecondaryAction = () => {
    if (!pill) return;
    const current = pill;
    dismiss();
    if (current.onSecondaryAction) {
      current.onSecondaryAction();
    }
  };

  const minimizeCapsule = () => {
    triggerLightHaptic(8);
    writeLiveActivityHidden(true);
    setActivityHidden(true);
    setExpanded(false);
  };

  const expandFromMiniPill = () => {
    triggerLightHaptic(8);
    writeLiveActivityHidden(false);
    setActivityHidden(false);
    setExpanded(true);
  };

  const liveSummary = useMemo(
    () => buildLiveActivitySummary({ ...activityData, now: new Date() }),
    [activityData],
  );

  const showNotchMiniPill =
    !pill
    && activityHidden
    && liveSummary.pendingInboxCount === 0;

  const hasTodayCashflow = liveSummary.todayIncome > 0 || liveSummary.todayExpense > 0;

  const meta = TONE_META[pill?.tone] || TONE_META.success;
  const Icon = meta.icon;
  const progressRatio = pill ? Math.min(1, Math.max(0, remainingMs / pill.durationMs)) : 0;

  const actMeta = ACTIVITY_STATUS_META[liveSummary.status] || ACTIVITY_STATUS_META.calm;
  const ActIcon = actMeta.icon;
  const nextBill = liveSummary.upcomingBills[0] || null;
  const nextBillDaysLeft = nextBill ? Math.max(0, Number(nextBill.due_date) - getDate(new Date())) : 0;

  if (typeof document === 'undefined') return null;

  return createPortal(
    <>
      {expanded && !pill && (
        <button
          type="button"
          onClick={() => setExpanded(false)}
          aria-label="Tutup Live Activity"
          className="fixed inset-0 z-[10040] bg-slate-950/25 backdrop-blur-[2px]"
        />
      )}

      <div
        className="fixed z-[10050] top-[max(0.6rem,env(safe-area-inset-top))] md:top-[5.6rem] left-1/2 -translate-x-1/2 w-[min(94vw,430px)] pointer-events-none flex justify-center"
        aria-live="polite"
      >
        <AnimatePresence mode="wait">
          {pill ? (
            <motion.div
              key={pill.id}
              initial={{ opacity: 0, y: -18, scale: 0.72 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -14, scale: 0.78 }}
              transition={{ type: 'spring', stiffness: 320, damping: 28, mass: 0.92 }}
              onMouseEnter={pauseTimer}
              onMouseLeave={resumeTimer}
              onFocusCapture={pauseTimer}
              onBlurCapture={resumeTimer}
              style={{ backgroundColor: 'rgba(9, 13, 24, 0.96)' }}
              className="pointer-events-auto relative overflow-hidden w-full rounded-[26px] text-white border border-white/25 dark:border-white/30 ring-1 ring-black/40 shadow-[0_20px_54px_rgba(2,6,23,0.62),inset_0_1px_0_rgba(255,255,255,0.22)] backdrop-blur-xl px-4 py-3 space-y-2.5"
            >
              <div className="flex items-center gap-3">
                <span className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${meta.badge}`}>
                  <Icon size={16} aria-hidden="true" />
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p className="text-[13px] font-semibold truncate text-white">{pill.title}</p>
                      {(pill.type === 'income' || pill.type === 'expense') && (
                        <span
                          className={`shrink-0 px-1.5 py-0.5 rounded-full text-[9px] font-semibold tracking-wide ${
                            pill.type === 'income'
                              ? 'bg-emerald-500/22 text-emerald-200'
                              : 'bg-rose-500/22 text-rose-200'
                          }`}
                        >
                          {pill.type === 'income' ? 'Masuk' : 'Keluar'}
                        </span>
                      )}
                    </div>
                    {pill.amount != null && Number.isFinite(pill.amount) && (
                      <span
                        className={`lf-money text-xs font-semibold whitespace-nowrap shrink-0 tabular-nums ${
                          pill.type === 'income' ? 'text-emerald-300' : pill.type === 'expense' ? 'text-rose-300' : 'text-slate-200'
                        }`}
                      >
                        {pill.type === 'income' ? '+' : pill.type === 'expense' ? '-' : ''}
                        {rupiah(pill.amount)}
                      </span>
                    )}
                  </div>
                  {pill.subtitle && (
                    <p className="text-[11px] text-slate-200 truncate mt-0.5">{pill.subtitle}</p>
                  )}
                </div>

                {!pill.secondaryActionLabel && pill.actionLabel && (
                  <button
                    type="button"
                    onClick={handleAction}
                    className="shrink-0 min-h-[38px] px-3.5 rounded-full bg-[#ffffff] text-[#090d18] text-xs font-semibold hover:bg-[#e2e8f0] transition active:scale-[0.96]"
                  >
                    {pill.actionLabel}
                  </button>
                )}

                <button
                  type="button"
                  onClick={dismiss}
                  aria-label="Tutup notifikasi"
                  className="shrink-0 w-8 h-8 rounded-full text-slate-300 hover:text-white hover:bg-white/15 inline-flex items-center justify-center transition"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>

              {pill.secondaryActionLabel && pill.actionLabel && (
                <div className="flex items-center justify-end gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={handleSecondaryAction}
                    className="min-h-[38px] px-3.5 rounded-full bg-white/12 text-slate-100 text-xs font-semibold hover:bg-white/20 transition active:scale-[0.96]"
                  >
                    {pill.secondaryActionLabel}
                  </button>
                  <button
                    type="button"
                    onClick={handleAction}
                    className="min-h-[38px] px-4 rounded-full bg-[#ffffff] text-[#090d18] text-xs font-semibold hover:bg-[#e2e8f0] transition active:scale-[0.96]"
                  >
                    {pill.actionLabel}
                  </button>
                </div>
              )}

              {/* Progress hairline */}
              <motion.span
                key={`${pill.id}-${timerKey}-${paused ? 'p' : 'r'}`}
                aria-hidden="true"
                initial={{ scaleX: progressRatio }}
                animate={{ scaleX: paused ? progressRatio : 0 }}
                transition={{ duration: paused ? 0 : remainingMs / 1000, ease: 'linear' }}
                className={`block absolute bottom-0 left-3 right-3 h-[2px] origin-left rounded-full opacity-75 ${meta.bar}`}
              />
            </motion.div>
          ) : expanded ? (
            <motion.div
              key="live-activity-expanded"
              layout
              initial={{ opacity: 0, scale: 0.86, y: -8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.88, y: -8 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              style={{ backgroundColor: 'rgba(9, 13, 24, 0.96)' }}
              role="dialog"
              aria-label="Kontrol Live Activity Lar Finance"
              className="pointer-events-auto w-full rounded-[28px] text-white border border-white/25 dark:border-white/30 ring-1 ring-black/40 shadow-[0_22px_54px_rgba(2,6,23,0.62),inset_0_1px_0_rgba(255,255,255,0.22)] backdrop-blur-xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <ActIcon size={15} className={actMeta.color} aria-hidden="true" />
                  <span className="text-xs font-semibold tracking-tight text-white">Live Activity</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${actMeta.badge}`}>
                    {actMeta.label}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  aria-label="Tutup panel Live Activity"
                  className="w-8 h-8 rounded-full text-slate-300 hover:text-white hover:bg-white/15 inline-flex items-center justify-center transition"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>

              {/* Today's Pemasukan vs Pengeluaran */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl bg-emerald-500/12 border border-emerald-400/20 p-3 min-w-0">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold text-emerald-200 uppercase tracking-wide">
                    <ArrowDownLeft size={12} aria-hidden="true" />
                    <span>Pemasukan</span>
                  </div>
                  <p className="lf-money text-sm font-semibold text-emerald-300 mt-1 truncate tabular-nums">
                    +{rupiah(liveSummary.todayIncome)}
                  </p>
                </div>
                <div className="rounded-2xl bg-rose-500/12 border border-rose-400/20 p-3 min-w-0">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold text-rose-200 uppercase tracking-wide">
                    <ArrowUpRight size={12} aria-hidden="true" />
                    <span>Pengeluaran</span>
                  </div>
                  <p className="lf-money text-sm font-semibold text-rose-300 mt-1 truncate tabular-nums">
                    -{rupiah(liveSummary.todayExpense)}
                  </p>
                </div>
              </div>

              {liveSummary.totalBudget > 0 && (
                <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-300">Sisa jatah hari ini</span>
                    <span className={`lf-money font-semibold tabular-nums ${
                      liveSummary.safeTodayRemaining < 0 ? 'text-rose-300' : 'text-emerald-300'
                    }`}
                    >
                      {liveSummary.safeTodayRemaining < 0
                        ? `-${rupiah(Math.abs(liveSummary.safeTodayRemaining))}`
                        : rupiah(liveSummary.safeTodayRemaining)}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/12 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${actMeta.bar}`}
                      style={{ width: `${Math.min(100, liveSummary.pacingPct)}%` }}
                    />
                  </div>
                  <p className="text-[10px] text-slate-300 tabular-nums">
                    Terpakai budget {rupiah(liveSummary.spentToday)} · {liveSummary.daysRemaining} hari tersisa bulan ini
                  </p>
                </div>
              )}

              {liveSummary.pendingInboxCount > 0 && (
                <div className="rounded-2xl bg-emerald-500/12 border border-emerald-400/20 p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">
                      {liveSummary.pendingInboxCount} transaksi menunggu
                    </p>
                    <p className="text-[10px] text-emerald-200 truncate">
                      Dari notifikasi bank / Kotak Masuk
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={openInboxSheetGlobal}
                    className="shrink-0 min-h-[38px] px-3 rounded-full bg-[#ffffff] text-[#090d18] text-[11px] font-semibold active:scale-[0.96]"
                  >
                    Buka
                  </button>
                </div>
              )}

              {nextBill && (
                <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">{nextBill.name}</p>
                    <p className="text-[10px] text-slate-300 truncate tabular-nums">
                      {nextBillDaysLeft === 0 ? 'Jatuh tempo hari ini' : `Jatuh tempo H-${nextBillDaysLeft}`} · {rupiah(nextBill.amount)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setExpanded(false);
                      navigate('/subscription');
                    }}
                    className="shrink-0 min-h-[38px] px-3 rounded-full bg-white/15 text-white text-[11px] font-semibold hover:bg-white/25 active:scale-[0.96]"
                  >
                    Bayar
                  </button>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setExpanded(false);
                    navigate('/input?type=income');
                  }}
                  className="min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1 active:scale-[0.96] transition-colors"
                >
                  <span>+ Masuk</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExpanded(false);
                    navigate('/input?type=expense');
                  }}
                  className="min-h-[40px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1 active:scale-[0.96] transition-colors"
                >
                  <span>− Keluar</span>
                </button>
                <button
                  type="button"
                  onClick={minimizeCapsule}
                  className="min-h-[40px] rounded-xl bg-white/12 text-slate-200 text-[11px] font-medium inline-flex items-center justify-center gap-1 hover:bg-white/20 hover:text-white active:scale-[0.96] transition-colors"
                  title="Kecilkan ke mini pill"
                >
                  <EyeOff size={12} aria-hidden="true" />
                  <span>Kecilkan</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setExpanded(false);
                  navigate('/wallet');
                }}
                className="w-full min-h-[38px] rounded-xl bg-white/[0.06] border border-white/10 text-slate-200 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-white/12 transition-colors"
              >
                <WalletCards size={13} aria-hidden="true" />
                <span>Lihat Saldo Semua Dompet</span>
              </button>
            </motion.div>
          ) : showNotchMiniPill ? (
            <motion.button
              key="live-activity-mini"
              layout
              type="button"
              onClick={expandFromMiniPill}
              initial={{ opacity: 0, y: -8, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.9 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              style={{ backgroundColor: 'rgba(9, 13, 24, 0.92)' }}
              aria-label="Buka kembali Dynamic Island"
              className="pointer-events-auto h-6 px-3 rounded-full border border-white/25 text-slate-200 text-[10px] font-semibold shadow-[0_10px_24px_rgba(2,6,23,0.45),inset_0_1px_0_rgba(255,255,255,0.2)] inline-flex items-center gap-1.5 hover:scale-[1.04] active:scale-[0.96] transition-transform"
            >
              <span>Dynamic</span>
              <ChevronDown size={11} aria-hidden="true" />
            </motion.button>
          ) : (
            <motion.button
              key="live-activity-compact"
              layout
              type="button"
              onClick={() => {
                triggerLightHaptic(8);
                setExpanded(true);
              }}
              initial={{ opacity: 0, y: -10, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.9 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              style={{ backgroundColor: 'rgba(9, 13, 24, 0.94)' }}
              aria-label={`Live Activity: ${liveSummary.compactLabel}. Ketuk untuk membuka ringkasan`}
              className="pointer-events-auto min-h-[36px] px-3.5 rounded-full text-white border border-white/25 dark:border-white/30 shadow-[0_14px_36px_rgba(2,6,23,0.52),inset_0_1px_0_rgba(255,255,255,0.22)] backdrop-blur-xl inline-flex items-center gap-2 hover:scale-[1.03] active:scale-[0.96] transition-transform"
            >
              {liveSummary.pendingInboxCount > 0 ? (
                <>
                  <Inbox size={13} className="text-emerald-300 shrink-0" aria-hidden="true" />
                  <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap tabular-nums">
                    {liveSummary.pendingInboxCount} antrean bank
                  </span>
                </>
              ) : hasTodayCashflow ? (
                <span className="inline-flex items-center gap-2 text-[11px] font-semibold tracking-tight whitespace-nowrap tabular-nums">
                  {liveSummary.todayIncome > 0 && (
                    <span className="inline-flex items-center gap-1 text-emerald-300">
                      <ArrowDownLeft size={12} aria-hidden="true" />
                      <span>+{rupiah(liveSummary.todayIncome)}</span>
                    </span>
                  )}
                  {liveSummary.todayIncome > 0 && liveSummary.todayExpense > 0 && (
                    <span className="text-white/25" aria-hidden="true">·</span>
                  )}
                  {liveSummary.todayExpense > 0 && (
                    <span className="inline-flex items-center gap-1 text-rose-300">
                      <ArrowUpRight size={12} aria-hidden="true" />
                      <span>-{rupiah(liveSummary.todayExpense)}</span>
                    </span>
                  )}
                </span>
              ) : (
                <>
                  <ActIcon size={13} className={actMeta.color} aria-hidden="true" />
                  <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap tabular-nums">
                    {liveSummary.compactLabel}
                  </span>
                  {liveSummary.totalBudget > 0 && (
                    <span className="w-9 h-1 rounded-full bg-white/18 overflow-hidden shrink-0" aria-hidden="true">
                      <span
                        className={`block h-full rounded-full ${actMeta.bar}`}
                        style={{ width: `${Math.min(100, liveSummary.pacingPct)}%` }}
                      />
                    </span>
                  )}
                </>
              )}
              <ChevronDown size={12} className="text-slate-300 shrink-0" aria-hidden="true" />
            </motion.button>
          )}
        </AnimatePresence>
      </div>
    </>,
    document.body,
  );
}
