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
  const timerRef = useRef(null);

  useEffect(() => {
    locationPathRef.current = location.pathname;
  }, [location.pathname]);

  const dismiss = useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    setPill(null);
    setPaused(false);
  }, []);

  const present = useCallback((detail = {}) => {
    if (!detail?.title && !detail?.subtitle) return;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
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
      durationMs: Math.max(2200, Number(detail.durationMs || 4600)),
    });
  }, []);

  useEffect(() => {
    if (!pill || paused) return undefined;
    timerRef.current = window.setTimeout(() => setPill(null), pill.durationMs);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [pill, paused]);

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
        (payload) => {
          const row = payload?.new;
          if (!row?.id) return;
          dispatchUiEvent(UI_EVENTS.INBOX_CHANGED);
          present({
            tone: 'inbox',
            title: row.description || 'Notifikasi transaksi baru',
            subtitle: row.source_app ? `${row.source_app} · Masuk Kotak Masuk` : 'Masuk Kotak Masuk',
            amount: row.amount,
            type: row.type,
            actionLabel: 'Catat',
            openInbox: true,
            durationMs: 6500,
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
            durationMs: 6000,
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

  return (
    <div
      className="fixed z-[60] top-3 md:top-[4.85rem] left-1/2 -translate-x-1/2 w-[min(94vw,430px)] pointer-events-none flex justify-center"
      aria-live="polite"
    >
      <AnimatePresence>
        {pill && (
          <motion.div
            key={pill.id}
            initial={{ opacity: 0, y: -18, scale: 0.72 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -14, scale: 0.78 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30, mass: 0.85 }}
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            className="pointer-events-auto relative overflow-hidden w-full rounded-[26px] bg-slate-950/92 text-white border border-white/12 shadow-[0_18px_50px_rgba(2,6,23,0.46)] backdrop-blur-2xl px-3.5 py-2.5 flex items-center gap-3"
          >
            <span className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${meta.badge}`}>
              <Icon size={16} aria-hidden="true" />
            </span>

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold truncate text-white">{pill.title}</p>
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
                <p className="text-[10.5px] text-slate-300/90 truncate mt-0.5">{pill.subtitle}</p>
              )}
            </div>

            {pill.actionLabel && (
              <button
                type="button"
                onClick={handleAction}
                className="shrink-0 min-h-[34px] px-3 rounded-full bg-white text-slate-950 text-[11px] font-semibold hover:bg-slate-200 transition active:scale-[0.96]"
              >
                {pill.actionLabel}
              </button>
            )}

            <button
              type="button"
              onClick={dismiss}
              aria-label="Tutup notifikasi"
              className="shrink-0 w-7 h-7 rounded-full text-slate-400 hover:text-white hover:bg-white/10 inline-flex items-center justify-center transition"
            >
              <X size={13} aria-hidden="true" />
            </button>

            {/* Progress hairline */}
            <motion.span
              aria-hidden="true"
              initial={{ scaleX: 1 }}
              animate={{ scaleX: paused ? 1 : 0 }}
              transition={{ duration: paused ? 0.1 : pill.durationMs / 1000, ease: 'linear' }}
              className={`absolute bottom-0 left-3 right-3 h-[2px] origin-left rounded-full opacity-75 ${meta.bar}`}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
