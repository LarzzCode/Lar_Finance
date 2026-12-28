import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDownRight,
  ArrowRightLeft,
  ArrowUpRight,
  CheckCircle2,
  Inbox,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { usePrivacy } from '../context/PrivacyContext';
import { rupiah } from '../lib/financeDataV35';
import { detectInboxTransferPairs } from '../lib/transferPairDetectorV43';
import { dispatchUiEvent, UI_EVENTS } from '../lib/uiEnhancementsV40';

const TONE_META = {
  inbox: { icon: Inbox, badge: 'bg-emerald-500/20 text-emerald-300', bar: 'bg-emerald-400' },
  auto: { icon: Sparkles, badge: 'bg-sky-500/20 text-sky-300', bar: 'bg-sky-400' },
  income: { icon: ArrowUpRight, badge: 'bg-emerald-500/20 text-emerald-300', bar: 'bg-emerald-400' },
  expense: { icon: ArrowDownRight, badge: 'bg-rose-500/20 text-rose-300', bar: 'bg-rose-400' },
  transfer: { icon: ArrowRightLeft, badge: 'bg-sky-500/20 text-sky-300', bar: 'bg-sky-400' },
  trash: { icon: Trash2, badge: 'bg-amber-500/20 text-amber-300', bar: 'bg-amber-400' },
  success: { icon: CheckCircle2, badge: 'bg-emerald-500/20 text-emerald-300', bar: 'bg-emerald-400' },
};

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

  useEffect(() => {
    locationPathRef.current = location.pathname;
  }, [location.pathname]);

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
    setPill({
      id,
      tone: detail.tone || 'success',
      title: String(detail.title || ''),
      subtitle: detail.subtitle ? String(detail.subtitle) : '',
      amount: detail.amount != null ? Number(detail.amount) : null,
      type: detail.type || null,
      actionLabel: detail.actionLabel || '',
      onAction: typeof detail.onAction === 'function' ? detail.onAction : null,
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
    const handler = (event) => present(event?.detail || {});
    window.addEventListener(UI_EVENTS.DYNAMIC_ISLAND, handler);
    return () => window.removeEventListener(UI_EVENTS.DYNAMIC_ISLAND, handler);
  }, [present]);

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
        (payload) => {
          const row = payload?.new;
          if (!row?.id) return;
          const isAutoApproved = Array.isArray(row.tags) && row.tags.includes('auto-approved');
          if (!isAutoApproved) return;
          dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
          present({
            tone: 'auto',
            title: row.description || 'Transaksi tercatat',
            subtitle: 'Auto-Approved · Langsung masuk cashflow',
            amount: row.amount,
            type: null,
            actionLabel: 'Lihat',
            routeTo: row.description ? `/rekap?q=${encodeURIComponent(row.description)}` : '/rekap',
            durationMs: 12000,
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, present]);

  const handleAction = () => {
    if (!pill) return;
    const current = pill;
    dismiss();
    if (current.onAction) {
      current.onAction();
      return;
    }
    if (current.openInbox) {
      if (locationPathRef.current !== '/') {
        navigate('/');
        window.setTimeout(() => dispatchUiEvent(UI_EVENTS.OPEN_INBOX_SHEET), 220);
      } else {
        dispatchUiEvent(UI_EVENTS.OPEN_INBOX_SHEET);
      }
      return;
    }
    if (current.routeTo) {
      navigate(current.routeTo);
    }
  };

  const meta = TONE_META[pill?.tone] || TONE_META.success;
  const Icon = meta.icon;
  const progressRatio = pill ? Math.min(1, Math.max(0, remainingMs / pill.durationMs)) : 0;

  return (
    <div
      className="fixed z-[10050] top-[max(0.75rem,env(safe-area-inset-top))] md:top-[4.85rem] left-1/2 -translate-x-1/2 w-[min(94vw,430px)] pointer-events-none flex justify-center"
      aria-live="polite"
    >
      <AnimatePresence>
        {pill && (
          <motion.div
            key={pill.id}
            initial={{ opacity: 0, y: -18, scale: 0.72 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -14, scale: 0.78 }}
            transition={{ type: 'spring', stiffness: 300, damping: 28, mass: 0.95 }}
            onMouseEnter={pauseTimer}
            onMouseLeave={resumeTimer}
            onFocusCapture={pauseTimer}
            onBlurCapture={resumeTimer}
            style={{ backgroundColor: 'rgba(9, 13, 24, 0.96)' }}
            className="pointer-events-auto relative overflow-hidden w-full rounded-[26px] bg-[#090d18]/[0.96] text-white border border-white/15 ring-1 ring-black/40 shadow-[0_20px_54px_rgba(2,6,23,0.62)] backdrop-blur-xl px-4 py-3 flex items-center gap-3"
          >
            <span className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${meta.badge}`}>
              <Icon size={16} aria-hidden="true" />
            </span>

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13px] font-semibold truncate text-white">{pill.title}</p>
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

            {pill.actionLabel && (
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

            {/* Progress hairline */}
            <motion.span
              key={`${pill.id}-${timerKey}-${paused ? 'p' : 'r'}`}
              aria-hidden="true"
              initial={{ scaleX: progressRatio }}
              animate={{ scaleX: paused ? progressRatio : 0 }}
              transition={{ duration: paused ? 0 : remainingMs / 1000, ease: 'linear' }}
              className={`absolute bottom-0 left-3 right-3 h-[2px] origin-left rounded-full opacity-75 ${meta.bar}`}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
