import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowDownLeft,
  ArrowDownRight,
  ArrowRight,
  ArrowRightLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  WalletCards,
} from 'lucide-react';
import { usePrivacy } from '../context/PrivacyContext';
import { extractTransactionTime, rupiah } from '../lib/financeDataV35';
import { loadWalletStyles, resolveWalletVisual } from '../lib/uiEnhancementsV40';
import { computeWalletStackLayout, triggerLightHaptic } from '../lib/iosMotionV42';
import { SPATIAL_EVENTS } from '../lib/iosSpatialV44';
import AnimatedNumberV40 from './AnimatedNumberV40';
import CategoryIcon from './CategoryIcon';
import SwipeableTxRowV40 from './SwipeableTxRowV40';

const MAX_PEEK = 4;
const CARD_HEIGHT = 176;

export default function AppleWalletStackV42({
  wallets = [],
  transactions = [],
  userId,
  onOpenTxDetail,
  onTxLongPress,
}) {
  usePrivacy();
  const [activeIndex, setActiveIndex] = useState(0);
  const [walletStyles, setWalletStyles] = useState(() => loadWalletStyles(userId));
  const [walletPulse, setWalletPulse] = useState(null);
  const dragStartXRef = useRef(null);
  const pulseTimerRef = useRef(0);

  useEffect(() => {
    setWalletStyles(loadWalletStyles(userId));
  }, [userId]);

  useEffect(() => {
    if (wallets.length > 0 && activeIndex >= wallets.length) {
      setActiveIndex(0);
    }
  }, [wallets.length, activeIndex]);

  const stackLayout = useMemo(
    () => computeWalletStackLayout(wallets.length, activeIndex, MAX_PEEK),
    [wallets.length, activeIndex]
  );

  const activeWallet = wallets[activeIndex] || wallets[0] || null;

  useEffect(() => {
    const onPulse = (event) => {
      const detail = event?.detail;
      if (!detail) return;
      const pulseWalletId = detail.walletId != null ? String(detail.walletId) : null;
      const currentWalletId = activeWallet?.id != null ? String(activeWallet.id) : null;
      if (pulseWalletId && currentWalletId && pulseWalletId !== currentWalletId) return;

      if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
      setWalletPulse({
        id: Date.now(),
        type: detail.type === 'income' ? 'income' : 'expense',
      });
      pulseTimerRef.current = window.setTimeout(() => {
        pulseTimerRef.current = 0;
        setWalletPulse(null);
      }, 760);
    };

    window.addEventListener(SPATIAL_EVENTS.CASHFLOW_PULSE, onPulse);
    return () => {
      window.removeEventListener(SPATIAL_EVENTS.CASHFLOW_PULSE, onPulse);
      if (pulseTimerRef.current) {
        window.clearTimeout(pulseTimerRef.current);
        pulseTimerRef.current = 0;
      }
    };
  }, [activeWallet?.id]);

  const activeMutations = useMemo(() => {
    if (!activeWallet) return [];
    return (Array.isArray(transactions) ? transactions : [])
      .filter((tx) => String(tx.wallet_id) === String(activeWallet.id))
      .slice(0, 3);
  }, [transactions, activeWallet]);

  const totalPeekCount = Math.min(MAX_PEEK - 1, Math.max(0, wallets.length - 1));
  const deckHeight = CARD_HEIGHT + totalPeekCount * 28;

  const selectWallet = (nextIdx) => {
    if (!wallets.length) return;
    const wrapped = ((nextIdx % wallets.length) + wallets.length) % wallets.length;
    if (wrapped === activeIndex) return;
    triggerLightHaptic(8);
    setActiveIndex(wrapped);
  };

  const handlePointerDown = (event) => {
    if (wallets.length < 2) return;
    dragStartXRef.current = event.clientX;
  };

  const handlePointerUp = (event) => {
    if (dragStartXRef.current == null || wallets.length < 2) return;
    const dx = event.clientX - dragStartXRef.current;
    dragStartXRef.current = null;
    if (Math.abs(dx) >= 48) {
      selectWallet(dx < 0 ? activeIndex + 1 : activeIndex - 1);
    }
  };

  if (!wallets.length) {
    return (
      <section className="liquid-nav rounded-[2.2rem] p-6 mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
            <WalletCards size={20} aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-semibold">Apple Wallet Card Stack</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Tambahkan rekening atau e-wallet pertamamu untuk mengaktifkan tumpukan kartu 3D.
            </p>
          </div>
        </div>
        <Link
          to="/wallet"
          className="liquid-primary min-h-[44px] px-4 rounded-2xl text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0"
        >
          <span>Buat dompet</span>
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </section>
    );
  }

  return (
    <section
      className="liquid-nav rounded-[2.3rem] p-5 md:p-6 mb-5"
      aria-label="Apple Wallet Card Stack"
    >
      <div className="flex items-center justify-between gap-3 mb-4">
        <div>
          <p className="text-[10px] uppercase tracking-[0.15em] font-medium text-slate-500 dark:text-slate-400">
            Dompet Interaktif · {activeIndex + 1} / {wallets.length}
          </p>
          <h2 className="text-lg sm:text-xl font-semibold mt-0.5">Kartu Rekening</h2>
        </div>

        <div className="flex items-center gap-1.5">
          {wallets.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => selectWallet(activeIndex - 1)}
                aria-label="Kartu sebelumnya"
                className="w-9 h-9 rounded-full liquid-nav-pill inline-flex items-center justify-center text-slate-700 dark:text-slate-200"
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => selectWallet(activeIndex + 1)}
                aria-label="Kartu berikutnya"
                className="w-9 h-9 rounded-full liquid-nav-pill inline-flex items-center justify-center text-slate-700 dark:text-slate-200"
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </>
          )}
          <Link
            to="/wallet"
            className="hidden sm:inline-flex items-center gap-1 px-3 min-h-[36px] rounded-full liquid-nav-pill text-[11px] font-semibold text-slate-700 dark:text-slate-200"
          >
            <span>Kelola</span>
            <ArrowRight size={12} aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div className="grid lg:grid-cols-[1.08fr_.92fr] gap-5 items-start">
        {/* 3D Stacked Deck Stage */}
        <div className="space-y-3.5">
          <div
            data-no-tab-swipe="true"
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            onPointerCancel={() => { dragStartXRef.current = null; }}
            className="lf-no-select relative select-none touch-pan-y"
            style={{ height: deckHeight, perspective: 1100 }}
          >
            {stackLayout.map((slot) => {
              const wallet = wallets[slot.index];
              if (!wallet || !slot.visible) return null;
              const visual = resolveWalletVisual(wallet.name, walletStyles?.[String(wallet.id)]);
              const monthNet = Number(wallet.month_net || 0);

              return (
                <motion.button
                  key={wallet.id}
                  type="button"
                  onClick={() => selectWallet(slot.index)}
                  animate={{
                    y: slot.y,
                    scale: slot.scale,
                    opacity: slot.opacity,
                    rotateX: slot.isActive ? 0 : -4,
                  }}
                  whileTap={{ scale: slot.isActive ? 0.99 : slot.scale * 0.985 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 29, mass: 0.9 }}
                  style={{
                    zIndex: slot.zIndex,
                    background: visual.cardBg,
                    height: CARD_HEIGHT,
                    transformOrigin: 'top center',
                  }}
                  aria-pressed={slot.isActive}
                  aria-label={`Kartu ${wallet.name}, saldo ${rupiah(wallet.current_balance)}`}
                  className={`absolute inset-x-0 top-0 w-full text-left rounded-[1.75rem] p-5 text-white border border-white/20 shadow-[0_18px_40px_rgba(2,6,23,0.28)] overflow-hidden flex flex-col justify-between ${
                    slot.isActive && walletPulse
                      ? walletPulse.type === 'income'
                        ? 'lf-recoil-income'
                        : 'lf-recoil-expense'
                      : ''
                  }`}
                >
                  {slot.isActive && walletPulse && (
                    <span
                      key={walletPulse.id}
                      aria-hidden="true"
                      className={`lf-liquid-ripple-ring ${
                        walletPulse.type === 'income'
                          ? 'bg-emerald-300/24 border border-emerald-200/45'
                          : 'bg-white/18 border border-white/35'
                      }`}
                    />
                  )}
                  {/* Specular top edge sheen */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/55 to-transparent"
                  />

                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[9.5px] font-semibold tracking-[0.12em] uppercase bg-white/16 text-white/95 border border-white/15">
                        {visual.badge}
                      </span>
                      <p className="text-sm font-semibold text-white truncate mt-1.5">
                        {wallet.name}
                      </p>
                    </div>
                    <p className={`lf-money text-xs font-semibold whitespace-nowrap shrink-0 tabular-nums ${slot.isActive ? 'text-white/75' : 'text-white/90'}`}>
                      {slot.isActive ? 'Aktif' : rupiah(wallet.current_balance)}
                    </p>
                  </div>

                  {slot.isActive && (
                    <div className="flex items-end justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[10px] uppercase tracking-[0.14em] text-white/65">
                          Saldo tersedia
                        </p>
                        <p className="lf-money text-[1.65rem] sm:text-[1.95rem] leading-none font-semibold tracking-[-0.04em] mt-1.5 tabular-nums whitespace-nowrap">
                          <AnimatedNumberV40 value={wallet.current_balance} />
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-[9.5px] uppercase tracking-[0.1em] text-white/60">
                          Net bln ini
                        </p>
                        <p className={`lf-money text-xs font-semibold mt-0.5 tabular-nums ${monthNet < 0 ? 'text-rose-200' : 'text-emerald-200'}`}>
                          {monthNet >= 0 ? '+' : ''}{rupiah(monthNet)}
                        </p>
                      </div>
                    </div>
                  )}
                </motion.button>
              );
            })}
          </div>

          {/* 3 Tactile Quick Actions bound to Active Wallet */}
          {activeWallet && (
            <div className="grid grid-cols-3 gap-2">
              <Link
                to={`/input?type=income&wallet=${encodeURIComponent(String(activeWallet.id))}`}
                className="min-h-[46px] rounded-2xl bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border border-emerald-500/20 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-emerald-500/18 transition"
              >
                <ArrowDownLeft size={14} aria-hidden="true" />
                <span>Masuk</span>
              </Link>
              <Link
                to={`/input?type=expense&wallet=${encodeURIComponent(String(activeWallet.id))}`}
                className="min-h-[46px] rounded-2xl bg-rose-500/12 text-rose-700 dark:text-rose-300 border border-rose-500/20 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-rose-500/18 transition"
              >
                <ArrowUpRight size={14} aria-hidden="true" />
                <span>Keluar</span>
              </Link>
              <Link
                to={`/transfer?from=${encodeURIComponent(String(activeWallet.id))}`}
                className="min-h-[46px] rounded-2xl bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-800 dark:text-slate-100 border border-slate-300/40 dark:border-white/10 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-slate-900/[0.1] dark:hover:bg-white/[0.14] transition"
              >
                <ArrowRightLeft size={14} aria-hidden="true" />
                <span>Transfer</span>
              </Link>
            </div>
          )}
        </div>

        {/* Active Wallet Mini Mutations */}
        <div className="rounded-[1.75rem] bg-white/40 dark:bg-white/[.03] border border-slate-200/65 dark:border-white/10 p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 truncate">
              Mutasi terakhir · {activeWallet?.name}
            </p>
            <Link
              to={`/rekap?wallet=${encodeURIComponent(String(activeWallet?.id || ''))}`}
              className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:underline shrink-0"
            >
              Semua
            </Link>
          </div>

          {!activeMutations.length ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Belum ada transaksi di dompet ini.
            </div>
          ) : (
            <div className="divide-y divide-slate-200/60 dark:divide-white/10">
              {activeMutations.map((tx) => {
                const isIncome = tx.categories?.type === 'income';
                const txTime = extractTransactionTime(tx.tags);
                return (
                  <SwipeableTxRowV40
                    key={tx.id}
                    onLongPress={onTxLongPress ? () => onTxLongPress(tx) : undefined}
                  >
                    <button
                      type="button"
                      onClick={() => onOpenTxDetail?.(tx)}
                      className="w-full py-2.5 flex items-center justify-between gap-2.5 text-left hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.04] rounded-xl px-1.5 transition"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span
                          className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                            isIncome
                              ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                              : 'bg-rose-500/12 text-rose-600 dark:text-rose-300'
                          }`}
                        >
                          <CategoryIcon
                            name={tx.categories?.icon}
                            fallback={isIncome ? ArrowUpRight : ArrowDownRight}
                            size={14}
                          />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold truncate text-slate-900 dark:text-slate-100">
                            {tx.description || tx.categories?.name || 'Transaksi'}
                          </p>
                          <p className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                            {tx.transaction_date}{txTime ? ` · ${txTime}` : ''}
                          </p>
                        </div>
                      </div>
                      <span className={`lf-money text-xs font-semibold whitespace-nowrap shrink-0 tabular-nums ${isIncome ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-500'}`}>
                        {isIncome ? '+' : '-'}{rupiah(tx.amount)}
                      </span>
                    </button>
                  </SwipeableTxRowV40>
                );
              })}
            </div>
          )}
          <p className="text-[10px] text-slate-400 mt-2.5 sm:hidden">
            Ketuk kartu di belakang atau geser kartu untuk ganti rekening.
          </p>
        </div>
      </div>
    </section>
  );
}
