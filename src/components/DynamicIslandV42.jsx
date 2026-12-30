import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  ArrowDownLeft,
  ArrowRightLeft,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Inbox,
  Minus,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
  WalletCards,
  X,
} from 'lucide-react';
import { endOfMonth, format, getDate, startOfMonth } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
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
  inbox: { icon: Inbox, badge: 'bg-emerald-500/18 text-emerald-300', bar: 'bg-emerald-400' },
  auto: { icon: Sparkles, badge: 'bg-sky-500/18 text-sky-300', bar: 'bg-sky-400' },
  income: { icon: ArrowDownLeft, badge: 'bg-emerald-500/18 text-emerald-300', bar: 'bg-emerald-400' },
  expense: { icon: ArrowUpRight, badge: 'bg-rose-500/18 text-rose-300', bar: 'bg-rose-400' },
  transfer: { icon: ArrowRightLeft, badge: 'bg-sky-500/18 text-sky-300', bar: 'bg-sky-400' },
  trash: { icon: Trash2, badge: 'bg-amber-500/18 text-amber-300', bar: 'bg-amber-400' },
  shield: { icon: ShieldAlert, badge: 'bg-amber-500/18 text-amber-300', bar: 'bg-amber-400' },
  refund: { icon: RotateCcw, badge: 'bg-emerald-500/18 text-emerald-300', bar: 'bg-emerald-400' },
  success: { icon: CheckCircle2, badge: 'bg-emerald-500/18 text-emerald-300', bar: 'bg-emerald-400' },
};

const ACTIVITY_STATUS_META = {
  inbox: { icon: Inbox, color: 'text-emerald-300', chip: 'bg-emerald-500/16 text-emerald-200', bar: 'bg-emerald-400', label: 'Antrean' },
  over: { icon: AlertTriangle, color: 'text-rose-300', chip: 'bg-rose-500/18 text-rose-200', bar: 'bg-rose-400', label: 'Budget Over' },
  tight: { icon: AlertTriangle, color: 'text-amber-300', chip: 'bg-amber-500/16 text-amber-200', bar: 'bg-amber-400', label: 'Ketat' },
  bill: { icon: CalendarClock, color: 'text-sky-300', chip: 'bg-sky-500/16 text-sky-200', bar: 'bg-sky-400', label: 'Tagihan' },
  calm: { icon: Activity, color: 'text-emerald-300', chip: 'bg-white/[0.08] text-slate-300', bar: 'bg-emerald-400', label: 'Aman' },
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
  const refreshTimerRef = useRef(null);
  const startedAtRef = useRef(0);
  const remainingMsRef = useRef(0);

  // Live Activity 2.0 state
  const [expanded, setExpanded] = useState(false);
  const [activityHidden, setActivityHidden] = useState(readLiveActivityHidden);
  const [todayKey, setTodayKey] = useState(() => format(new Date(), 'yyyy-MM-dd'));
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
      const now = new Date();
      const monthStart = format(startOfMonth(now), 'yyyy-MM-dd');
      const monthEnd = format(endOfMonth(now), 'yyyy-MM-dd');
      setTodayKey(format(now, 'yyyy-MM-dd'));

      const [inboxRes, budgetRes, subRes, txRes] = await Promise.all([
        supabase.from('transaction_inbox').select('id').eq('user_id', userId),
        supabase.from('budgets').select('id, amount, category_id, categories(name)').eq('user_id', userId),
        supabase.from('subscriptions').select('id, name, amount, due_date, category_id').eq('user_id', userId),
        fetchAllUserRows(() =>
          supabase
            .from('transactions')
            .select('id, amount, category_id, transaction_date, description, tags, categories(type)')
            .eq('user_id', userId)
            .gte('transaction_date', monthStart)
            .lte('transaction_date', monthEnd)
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

  const scheduleLiveRefresh = useCallback(() => {
    if (refreshTimerRef.current) window.clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = window.setTimeout(() => {
      refreshTimerRef.current = null;
      loadLiveActivity();
    }, 250);
  }, [loadLiveActivity]);

  useEffect(() => () => {
    if (refreshTimerRef.current) {
      window.clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    loadLiveActivity();
  }, [loadLiveActivity]);

  useEffect(() => {
    if (!userId) return undefined;
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        setTodayKey(format(new Date(), 'yyyy-MM-dd'));
        loadLiveActivity();
      }
    };
    const onFocus = () => {
      setTodayKey(format(new Date(), 'yyyy-MM-dd'));
      loadLiveActivity();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
    };
  }, [userId, loadLiveActivity]);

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
    const onDataChange = () => scheduleLiveRefresh();
    window.addEventListener(UI_EVENTS.DYNAMIC_ISLAND, onIsland);
    window.addEventListener(UI_EVENTS.TRANSACTIONS_CHANGED, onDataChange);
    window.addEventListener(UI_EVENTS.INBOX_CHANGED, onDataChange);
    return () => {
      window.removeEventListener(UI_EVENTS.DYNAMIC_ISLAND, onIsland);
      window.removeEventListener(UI_EVENTS.TRANSACTIONS_CHANGED, onDataChange);
      window.removeEventListener(UI_EVENTS.INBOX_CHANGED, onDataChange);
    };
  }, [present, scheduleLiveRefresh]);

  useEffect(() => {
    if (!userId) return undefined;
    const channel = supabase
      .channel(`dynamic-island-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'transaction_inbox', filter: `user_id=eq.${userId}` },
        async (payload) => {
          scheduleLiveRefresh();
          if (payload?.eventType !== 'INSERT') return;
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
        { event: '*', schema: 'public', table: 'transactions', filter: `user_id=eq.${userId}` },
        async (payload) => {
          scheduleLiveRefresh();
          if (payload?.eventType !== 'INSERT') return;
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
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'budgets', filter: `user_id=eq.${userId}` },
        () => scheduleLiveRefresh()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'subscriptions', filter: `user_id=eq.${userId}` },
        () => scheduleLiveRefresh()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, present, scheduleLiveRefresh]);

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
    loadLiveActivity();
  };

  const openExpanded = () => {
    triggerLightHaptic(8);
    setExpanded(true);
    loadLiveActivity();
  };

  const nowDate = useMemo(() => {
    const [year, month, day] = todayKey.split('-').map(Number);
    return new Date(year, month - 1, day, 12, 0, 0);
  }, [todayKey]);
  const liveSummary = useMemo(
    () => buildLiveActivitySummary({ ...activityData, now: nowDate }),
    [activityData, nowDate],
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
  const nextBillDaysLeft = nextBill ? Math.max(0, Number(nextBill.due_date) - getDate(nowDate)) : 0;
  const headerDateLabel = format(nowDate, 'd MMM', { locale: idLocale });
  const monthNameLabel = format(nowDate, 'MMMM', { locale: idLocale });

  if (typeof document === 'undefined') return null;

  return createPortal(
    <>
      {expanded && !pill && (
        <button
          type="button"
          onClick={() => setExpanded(false)}
          aria-label="Tutup Live Activity"
          className="fixed inset-0 z-[10040] bg-slate-950/28 backdrop-blur-[2px]"
        />
      )}

      <div
        className="fixed z-[10050] top-[max(0.5rem,env(safe-area-inset-top))] md:top-[5.45rem] left-1/2 -translate-x-1/2 w-[min(92vw,396px)] pointer-events-none flex justify-center"
        aria-live="polite"
      >
        <AnimatePresence mode="wait">
          {pill ? (
            <motion.div
              key={pill.id}
              initial={{ opacity: 0, y: -16, scale: 0.78 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.82 }}
              transition={{ type: 'spring', stiffness: 360, damping: 30, mass: 0.9 }}
              onMouseEnter={pauseTimer}
              onMouseLeave={resumeTimer}
              onFocusCapture={pauseTimer}
              onBlurCapture={resumeTimer}
              style={{ backgroundColor: 'rgba(6, 8, 13, 0.96)' }}
              className="pointer-events-auto relative overflow-hidden w-full rounded-[26px] text-white border border-white/[0.11] shadow-[0_22px_56px_-10px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-2xl px-4 py-3 space-y-2.5"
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
                              ? 'bg-emerald-500/20 text-emerald-200'
                              : 'bg-rose-500/20 text-rose-200'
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
                    <p className="text-[11px] text-slate-300 truncate mt-0.5">{pill.subtitle}</p>
                  )}
                </div>

                {!pill.secondaryActionLabel && pill.actionLabel && (
                  <button
                    type="button"
                    onClick={handleAction}
                    className="shrink-0 min-h-[34px] px-3.5 rounded-full bg-white text-[#06080d] text-xs font-semibold hover:bg-slate-200 transition active:scale-[0.96]"
                  >
                    {pill.actionLabel}
                  </button>
                )}

                <button
                  type="button"
                  onClick={dismiss}
                  aria-label="Tutup notifikasi"
                  className="shrink-0 w-7 h-7 rounded-full text-slate-400 hover:text-white hover:bg-white/[0.10] inline-flex items-center justify-center transition"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>

              {pill.secondaryActionLabel && pill.actionLabel && (
                <div className="flex items-center justify-end gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={handleSecondaryAction}
                    className="min-h-[36px] px-3.5 rounded-full bg-white/[0.10] text-slate-100 text-xs font-semibold hover:bg-white/[0.18] transition active:scale-[0.96]"
                  >
                    {pill.secondaryActionLabel}
                  </button>
                  <button
                    type="button"
                    onClick={handleAction}
                    className="min-h-[36px] px-4 rounded-full bg-white text-[#06080d] text-xs font-semibold hover:bg-slate-200 transition active:scale-[0.96]"
                  >
                    {pill.actionLabel}
                  </button>
                </div>
              )}

              <motion.span
                key={`${pill.id}-${timerKey}-${paused ? 'p' : 'r'}`}
                aria-hidden="true"
                initial={{ scaleX: progressRatio }}
                animate={{ scaleX: paused ? progressRatio : 0 }}
                transition={{ duration: paused ? 0 : remainingMs / 1000, ease: 'linear' }}
                className={`block absolute bottom-0 left-4 right-4 h-[2px] origin-left rounded-full opacity-75 ${meta.bar}`}
              />
            </motion.div>
          ) : expanded ? (
            <motion.div
              key="live-activity-expanded"
              layout
              initial={{ opacity: 0, scale: 0.88, y: -8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: -6 }}
              transition={{ type: 'spring', stiffness: 440, damping: 34 }}
              style={{ backgroundColor: 'rgba(6, 8, 13, 0.96)' }}
              role="dialog"
              aria-label="Ringkasan Live Activity Lar Finance"
              className="pointer-events-auto w-full rounded-[28px] text-white border border-white/[0.11] shadow-[0_24px_64px_-12px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-2xl p-4 space-y-3"
            >
              {/* Header */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-semibold tracking-tight text-white whitespace-nowrap">
                    Hari ini · {headerDateLabel}
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${
                    liveSummary.status === 'calm' ? 'bg-white/[0.08] text-slate-300' : actMeta.chip
                  }`}
                  >
                    {liveSummary.status === 'calm' ? `${liveSummary.todayTxCount} tx` : actMeta.label}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={minimizeCapsule}
                    aria-label="Kecilkan Dynamic Island"
                    title="Kecilkan"
                    className="w-[30px] h-[30px] rounded-full text-slate-400 hover:text-white hover:bg-white/[0.10] inline-flex items-center justify-center transition"
                  >
                    <Minus size={14} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpanded(false)}
                    aria-label="Tutup panel Live Activity"
                    className="w-[30px] h-[30px] rounded-full text-slate-400 hover:text-white hover:bg-white/[0.10] inline-flex items-center justify-center transition"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Today Cashflow Split (hairline divider, no nested boxes) */}
              <div className="grid grid-cols-2 divide-x divide-white/[0.08] py-0.5">
                <div className="pr-3 min-w-0">
                  <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-white/45 flex items-center gap-1">
                    <ArrowDownLeft size={11} className="text-emerald-400/90" aria-hidden="true" />
                    <span>Pemasukan</span>
                  </p>
                  <p className={`lf-money text-[17px] font-semibold mt-1 truncate tabular-nums ${
                    liveSummary.todayIncome > 0 ? 'text-emerald-300' : 'text-white/40'
                  }`}
                  >
                    +{rupiah(liveSummary.todayIncome)}
                  </p>
                </div>
                <div className="pl-3.5 min-w-0">
                  <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-white/45 flex items-center gap-1">
                    <ArrowUpRight size={11} className="text-rose-400/90" aria-hidden="true" />
                    <span>Pengeluaran</span>
                  </p>
                  <p className={`lf-money text-[17px] font-semibold mt-1 truncate tabular-nums ${
                    liveSummary.todayExpense > 0 ? 'text-rose-300' : 'text-white/40'
                  }`}
                  >
                    -{rupiah(liveSummary.todayExpense)}
                  </p>
                </div>
              </div>

              {/* Monthly Net Cashflow Line */}
              <div className="border-t border-white/[0.08] pt-2.5 flex items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-400 truncate">
                  Net {monthNameLabel} · {liveSummary.monthTxCount} tx
                </span>
                <span className={`lf-money font-semibold tabular-nums shrink-0 ${
                  liveSummary.monthNet >= 0 ? 'text-emerald-300' : 'text-rose-300'
                }`}
                >
                  {liveSummary.monthNet >= 0 ? '+' : '-'}{rupiah(Math.abs(liveSummary.monthNet))}
                </span>
              </div>

              {/* Accurate Budget Strip */}
              {liveSummary.totalBudget > 0 && (
                <div className="border-t border-white/[0.08] pt-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-300 truncate">
                      {liveSummary.isMonthlyOverBudget
                        ? `Budget ${liveSummary.topBudgetName || 'bulan ini'} · ${liveSummary.budgetMonthPct}%`
                        : 'Sisa jatah harian'}
                    </span>
                    <span className={`lf-money font-semibold tabular-nums shrink-0 ${
                      liveSummary.isMonthlyOverBudget || liveSummary.safeTodayRemaining < 0
                        ? 'text-rose-300'
                        : 'text-emerald-300'
                    }`}
                    >
                      {liveSummary.isMonthlyOverBudget
                        ? `Lewat ${rupiah(liveSummary.budgetOverAmount)}`
                        : `${liveSummary.safeTodayRemaining < 0 ? '-' : ''}${rupiah(Math.abs(liveSummary.safeTodayRemaining))}`}
                    </span>
                  </div>
                  <div className="h-[3px] rounded-full bg-white/[0.12] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        liveSummary.isMonthlyOverBudget ? 'bg-rose-400' : actMeta.bar
                      }`}
                      style={{ width: `${Math.min(100, liveSummary.pacingPct)}%` }}
                    />
                  </div>
                  <p className="text-[10px] text-white/45 tabular-nums">
                    {liveSummary.isMonthlyOverBudget
                      ? `Terpakai ${rupiah(liveSummary.budgetSpentMonth)} dari ${rupiah(liveSummary.budgetTotalMonth)} · ${liveSummary.daysRemaining} hari tersisa`
                      : `Budget bulan ini ${rupiah(liveSummary.budgetSpentMonth)} / ${rupiah(liveSummary.budgetTotalMonth)} · ${liveSummary.daysRemaining} hari tersisa`}
                  </p>
                </div>
              )}

              {/* Inline Pending Inbox */}
              {liveSummary.pendingInboxCount > 0 && (
                <div className="border-t border-white/[0.08] pt-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-6 h-6 rounded-full bg-emerald-500/18 text-emerald-300 inline-flex items-center justify-center shrink-0">
                      <Inbox size={12} aria-hidden="true" />
                    </span>
                    <p className="text-xs font-medium text-white truncate">
                      {liveSummary.pendingInboxCount} antrean bank menunggu
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={openInboxSheetGlobal}
                    className="shrink-0 min-h-[32px] px-3 rounded-full bg-white text-[#06080d] text-[11px] font-semibold active:scale-[0.96]"
                  >
                    Buka
                  </button>
                </div>
              )}

              {/* Inline Upcoming Bill */}
              {nextBill && (
                <div className="border-t border-white/[0.08] pt-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-white truncate">{nextBill.name}</p>
                    <p className="text-[10px] text-white/50 truncate tabular-nums">
                      {nextBillDaysLeft === 0 ? 'Jatuh tempo hari ini' : `Jatuh tempo H-${nextBillDaysLeft}`} · {rupiah(nextBill.amount)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setExpanded(false);
                      navigate('/subscription');
                    }}
                    className="shrink-0 min-h-[32px] px-3 rounded-full bg-white/[0.12] text-white text-[11px] font-semibold hover:bg-white/[0.20] active:scale-[0.96]"
                  >
                    Bayar
                  </button>
                </div>
              )}

              {/* Pill Action Footer */}
              <div className="border-t border-white/[0.08] pt-3 grid grid-cols-[1fr_1fr_auto] gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setExpanded(false);
                    navigate('/input?type=income');
                  }}
                  className="min-h-[40px] rounded-full bg-emerald-500/18 hover:bg-emerald-500/28 text-emerald-200 text-xs font-semibold inline-flex items-center justify-center gap-1 active:scale-[0.96] transition-colors"
                >
                  <span>+ Masuk</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExpanded(false);
                    navigate('/input?type=expense');
                  }}
                  className="min-h-[40px] rounded-full bg-rose-500/18 hover:bg-rose-500/28 text-rose-200 text-xs font-semibold inline-flex items-center justify-center gap-1 active:scale-[0.96] transition-colors"
                >
                  <span>− Keluar</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExpanded(false);
                    navigate('/wallet');
                  }}
                  className="min-h-[40px] px-3.5 rounded-full bg-white/[0.09] hover:bg-white/[0.16] text-slate-200 text-xs font-medium inline-flex items-center justify-center gap-1.5 active:scale-[0.96] transition-colors"
                >
                  <WalletCards size={13} aria-hidden="true" />
                  <span>Dompet</span>
                </button>
              </div>
            </motion.div>
          ) : showNotchMiniPill ? (
            <motion.button
              key="live-activity-mini"
              layout
              type="button"
              onClick={expandFromMiniPill}
              initial={{ opacity: 0, y: -6, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -4, scale: 0.9 }}
              transition={{ type: 'spring', stiffness: 460, damping: 34 }}
              style={{ backgroundColor: 'rgba(6, 8, 13, 0.9)' }}
              aria-label="Buka kembali Dynamic Island"
              className="pointer-events-auto h-[20px] px-3 rounded-full border border-white/[0.12] shadow-[0_6px_16px_rgba(0,0,0,0.38)] inline-flex items-center justify-center hover:scale-[1.06] active:scale-[0.96] transition-transform"
            >
              <span className="block w-6 h-[3px] rounded-full bg-white/40" aria-hidden="true" />
            </motion.button>
          ) : (
            <motion.button
              key="live-activity-compact"
              layout
              type="button"
              onClick={openExpanded}
              initial={{ opacity: 0, y: -8, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.92 }}
              transition={{ type: 'spring', stiffness: 440, damping: 34 }}
              style={{ backgroundColor: 'rgba(6, 8, 13, 0.94)' }}
              aria-label={`Live Activity: ${liveSummary.compactLabel}. Ketuk untuk membuka ringkasan`}
              className="pointer-events-auto h-[34px] px-3 rounded-full text-white border border-white/[0.11] shadow-[0_10px_28px_-6px_rgba(2,6,23,0.46),inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-2xl inline-flex items-center gap-2 hover:scale-[1.03] active:scale-[0.96] transition-transform"
            >
              {liveSummary.pendingInboxCount > 0 ? (
                <>
                  <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-300 inline-flex items-center justify-center shrink-0">
                    <Inbox size={11} aria-hidden="true" />
                  </span>
                  <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap tabular-nums">
                    {liveSummary.pendingInboxCount} antrean
                  </span>
                </>
              ) : hasTodayCashflow ? (
                <>
                  <span className="text-[10px] font-medium text-white/45 hidden min-[370px]:inline whitespace-nowrap">
                    Hari ini
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-tight whitespace-nowrap tabular-nums">
                    {liveSummary.todayIncome > 0 && (
                      <span className="inline-flex items-center gap-0.5 text-emerald-300">
                        <ArrowDownLeft size={11} aria-hidden="true" />
                        <span>+{rupiah(liveSummary.todayIncome)}</span>
                      </span>
                    )}
                    {liveSummary.todayIncome > 0 && liveSummary.todayExpense > 0 && (
                      <span className="text-white/22" aria-hidden="true">·</span>
                    )}
                    {liveSummary.todayExpense > 0 && (
                      <span className="inline-flex items-center gap-0.5 text-rose-300">
                        <ArrowUpRight size={11} aria-hidden="true" />
                        <span>-{rupiah(liveSummary.todayExpense)}</span>
                      </span>
                    )}
                  </span>
                  {liveSummary.isMonthlyOverBudget && (
                    <span className="px-1.5 py-[1px] rounded-full bg-rose-500/22 text-rose-200 text-[9px] font-semibold whitespace-nowrap">
                      Over
                    </span>
                  )}
                </>
              ) : (
                <>
                  <span className={`w-5 h-5 rounded-full inline-flex items-center justify-center shrink-0 ${
                    liveSummary.isMonthlyOverBudget
                      ? 'bg-rose-500/20 text-rose-300'
                      : liveSummary.upcomingBills.length > 0
                        ? 'bg-sky-500/20 text-sky-300'
                        : 'bg-white/[0.08] text-emerald-300'
                  }`}
                  >
                    <ActIcon size={11} aria-hidden="true" />
                  </span>
                  <span className={`text-[11px] font-semibold tracking-tight whitespace-nowrap tabular-nums ${
                    liveSummary.isMonthlyOverBudget ? 'text-rose-200' : 'text-white'
                  }`}
                  >
                    {liveSummary.isMonthlyOverBudget
                      ? `Budget ${liveSummary.budgetMonthPct}%`
                      : liveSummary.upcomingBills.length > 0
                        ? liveSummary.compactLabel
                        : `Hari ini ${rupiah(0)}`}
                  </span>
                  {liveSummary.totalBudget > 0 && (
                    <span className="w-7 h-[3px] rounded-full bg-white/[0.14] overflow-hidden shrink-0" aria-hidden="true">
                      <span
                        className={`block h-full rounded-full ${liveSummary.isMonthlyOverBudget ? 'bg-rose-400' : actMeta.bar}`}
                        style={{ width: `${Math.min(100, liveSummary.pacingPct)}%` }}
                      />
                    </span>
                  )}
                </>
              )}
            </motion.button>
          )}
        </AnimatePresence>
      </div>
    </>,
    document.body,
  );
}
