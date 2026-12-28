import { useMemo, useState } from 'react';
import { ArrowRightLeft, Check, Split, Smartphone } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { usePrivacy } from '../context/PrivacyContext';
import { rupiah } from '../lib/financeDataV35';
import { triggerAutoSheetsSync } from '../lib/googleSheetsSyncV38';
import { showDynamicIsland } from '../lib/iosMotionV42';
import { pickDefaultAdminFeeCategoryId } from '../lib/transferPairDetectorV43';
import { dispatchUiEvent, UI_EVENTS } from '../lib/uiEnhancementsV40';

export default function TransferPairCardV43({
  pair,
  wallets = [],
  categories = [],
  user,
  onMerged,
  onDismiss,
}) {
  usePrivacy();
  const expenseCategories = useMemo(
    () => categories.filter((c) => c?.type === 'expense'),
    [categories]
  );

  const [fromWalletId, setFromWalletId] = useState(
    () => pair?.fromWalletId || (wallets[0]?.id ? String(wallets[0].id) : '')
  );
  const [toWalletId, setToWalletId] = useState(() => {
    if (pair?.toWalletId && String(pair.toWalletId) !== String(pair.fromWalletId)) {
      return String(pair.toWalletId);
    }
    const other = wallets.find((w) => String(w.id) !== String(pair?.fromWalletId || wallets[0]?.id || ''));
    return other?.id ? String(other.id) : '';
  });
  const [feeCategoryId, setFeeCategoryId] = useState(
    () => pickDefaultAdminFeeCategoryId(categories)
  );
  const [merging, setMerging] = useState(false);

  if (!pair) return null;

  const sameWallet = Boolean(fromWalletId && toWalletId && String(fromWalletId) === String(toWalletId));
  const needsFeeCategory = pair.adminFee > 0;
  const canSubmit = Boolean(
    user?.id
    && fromWalletId
    && toWalletId
    && !sameWallet
    && (!needsFeeCategory || feeCategoryId)
  );

  const fromName = wallets.find((w) => String(w.id) === String(fromWalletId))?.name || pair.outgoing?.source_app || 'Dompet asal';
  const toName = wallets.find((w) => String(w.id) === String(toWalletId))?.name || pair.incoming?.source_app || 'Dompet tujuan';

  const handleMerge = async () => {
    if (!canSubmit || merging) return;
    setMerging(true);
    const { error } = await supabase.rpc('confirm_inbox_transfer_pair', {
      p_outgoing_item_id: pair.outgoing.id,
      p_incoming_item_id: pair.incoming.id,
      p_from_wallet_id: fromWalletId,
      p_to_wallet_id: toWalletId,
      p_transfer_amount: pair.transferAmount,
      p_admin_fee: pair.adminFee,
      p_fee_category_id: needsFeeCategory ? Number(feeCategoryId) : null,
      p_transfer_date: pair.transferDate || null,
      p_note: pair.note || null,
    });
    setMerging(false);

    if (error) {
      toast.error(error.message || 'Gagal menggabungkan pasangan transfer');
      return;
    }

    toast.success(`Transfer ${fromName} → ${toName} dicatat (tanpa double-count)`);
    showDynamicIsland({
      tone: 'transfer',
      title: `${fromName} → ${toName}`,
      subtitle: pair.adminFee > 0
        ? `Transfer digabung · Admin ${rupiah(pair.adminFee)}`
        : 'Transfer digabung tanpa double-count',
      amount: pair.transferAmount,
      type: null,
      durationMs: 9000,
    });
    triggerAutoSheetsSync(supabase, user);
    dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
    dispatchUiEvent(UI_EVENTS.INBOX_CHANGED);
    onMerged?.(pair);
  };

  return (
    <article
      className="rounded-[1.6rem] bg-sky-500/10 border border-sky-500/30 p-4 space-y-3.5"
      aria-label={`Pasangan transfer terdeteksi ${fromName} ke ${toName}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="w-9 h-9 rounded-2xl bg-sky-600 text-white inline-flex items-center justify-center shrink-0">
            <ArrowRightLeft size={16} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Terdeteksi Transfer / Top-Up
              </p>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-500/15 text-sky-800 dark:text-sky-200 tabular-nums">
                {pair.confidence}% cocok
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
              2 notifikasi keluar-masuk digabung jadi 1 transfer agar cashflow tidak double-count.
            </p>
          </div>
        </div>
        <p className="lf-money text-sm sm:text-base font-semibold text-sky-800 dark:text-sky-200 whitespace-nowrap shrink-0 tabular-nums">
          {rupiah(pair.transferAmount)}
        </p>
      </div>

      {/* Compact preview of the two matched notifications */}
      <div className="grid sm:grid-cols-2 gap-2 text-[11px]">
        <div className="rounded-xl bg-white/65 dark:bg-slate-950/45 px-3 py-2 flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0 flex items-center gap-1.5">
            <Smartphone size={11} className="text-rose-500 shrink-0" aria-hidden="true" />
            <span className="truncate font-medium text-slate-700 dark:text-slate-200">
              {pair.outgoing?.source_app || pair.outgoing?.description || 'Keluar'}
            </span>
          </div>
          <span className="lf-money font-semibold text-rose-600 dark:text-rose-300 shrink-0 tabular-nums">
            -{rupiah(pair.outgoing?.amount)}
          </span>
        </div>

        <div className="rounded-xl bg-white/65 dark:bg-slate-950/45 px-3 py-2 flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0 flex items-center gap-1.5">
            <Smartphone size={11} className="text-emerald-600 shrink-0" aria-hidden="true" />
            <span className="truncate font-medium text-slate-700 dark:text-slate-200">
              {pair.incoming?.source_app || pair.incoming?.description || 'Masuk'}
            </span>
          </div>
          <span className="lf-money font-semibold text-emerald-700 dark:text-emerald-300 shrink-0 tabular-nums">
            +{rupiah(pair.incoming?.amount)}
          </span>
        </div>
      </div>

      {/* Wallet mapping */}
      <div className="grid sm:grid-cols-2 gap-2.5">
        <label className="block">
          <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300">
            Dari dompet
          </span>
          <select
            value={fromWalletId}
            onChange={(e) => setFromWalletId(e.target.value)}
            className="w-full min-h-[42px] mt-1 rounded-xl px-3 text-xs font-semibold outline-none"
          >
            <option value="">Pilih asal</option>
            {wallets.map((w) => (
              <option key={w.id} value={String(w.id)}>{w.name}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300">
            Ke dompet
          </span>
          <select
            value={toWalletId}
            onChange={(e) => setToWalletId(e.target.value)}
            className="w-full min-h-[42px] mt-1 rounded-xl px-3 text-xs font-semibold outline-none"
          >
            <option value="">Pilih tujuan</option>
            {wallets.map((w) => (
              <option key={w.id} value={String(w.id)}>{w.name}</option>
            ))}
          </select>
        </label>
      </div>

      {sameWallet && (
        <p className="text-[11px] font-medium text-rose-600 dark:text-rose-300">
          Dompet asal dan tujuan harus berbeda untuk menggabungkan transfer.
        </p>
      )}

      {needsFeeCategory && (
        <div className="rounded-xl bg-amber-500/12 border border-amber-500/25 px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-200 tabular-nums">
            Biaya admin terdeteksi: {rupiah(pair.adminFee)}
          </p>
          <select
            aria-label="Kategori biaya admin"
            value={feeCategoryId}
            onChange={(e) => setFeeCategoryId(e.target.value)}
            className="min-h-[38px] rounded-xl px-2.5 text-xs font-semibold outline-none sm:max-w-[200px]"
          >
            <option value="">Pilih kategori admin</option>
            {expenseCategories.map((cat) => (
              <option key={cat.id} value={String(cat.id)}>{cat.name}</option>
            ))}
          </select>
        </div>
      )}

      <div className="grid grid-cols-[1fr_auto] gap-2">
        <button
          type="button"
          disabled={!canSubmit || merging}
          onClick={handleMerge}
          className="min-h-[44px] px-4 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition disabled:opacity-45"
        >
          <Check size={14} aria-hidden="true" />
          <span>{merging ? 'Menggabungkan…' : 'Gabung jadi Transfer'}</span>
        </button>
        <button
          type="button"
          disabled={merging}
          onClick={() => onDismiss?.(pair.id)}
          className="min-h-[44px] px-3.5 rounded-xl liquid-nav-pill text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 hover:bg-white/85 dark:hover:bg-white/15 transition"
        >
          <Split size={13} aria-hidden="true" />
          <span>Catat terpisah</span>
        </button>
      </div>
    </article>
  );
}
