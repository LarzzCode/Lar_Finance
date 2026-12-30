import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Inbox,
  Settings2,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { usePrivacy } from '../context/PrivacyContext';
import { rupiah } from '../lib/financeDataV35';
import { triggerAutoSheetsSync } from '../lib/googleSheetsSyncV38';
import { confirmDialog } from '../lib/confirmDialogV40';
import { showDynamicIsland } from '../lib/iosMotionV42';
import { triggerCashflowPulse } from '../lib/iosSpatialV44';
import { partitionInboxWithPairs } from '../lib/transferPairDetectorV43';
import { runPostSaveAutoShield } from '../lib/autoShieldRunnerV45';
import { dispatchUiEvent, UI_EVENTS } from '../lib/uiEnhancementsV40';
import CategoryIcon from './CategoryIcon';
import NativeModalDialog from './NativeModalDialog';
import TransferPairCardV43 from './TransferPairCardV43';

function formatCapturedTimestamp(item) {
  const raw = item?.captured_at || item?.created_at;
  if (!raw) return item?.transaction_date || '';
  try {
    return format(parseISO(raw), 'd MMM, HH:mm', { locale: idLocale });
  } catch {
    return item?.transaction_date || '';
  }
}

export default function AutoInboxSheetV41({
  open,
  onClose,
  items = [],
  wallets = [],
  categories = [],
  user,
  initialItem = null,
  onChanged,
}) {
  usePrivacy();
  const userId = user?.id;

  const [activeItem, setActiveItem] = useState(null);
  const [formType, setFormType] = useState('expense');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [transactionDate, setTransactionDate] = useState('');
  const [walletId, setWalletId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [trustMerchant, setTrustMerchant] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState('');
  const [dismissedPairIds, setDismissedPairIds] = useState(() => new Set());

  const inboxPartition = useMemo(
    () => partitionInboxWithPairs(items, wallets, dismissedPairIds),
    [items, wallets, dismissedPairIds]
  );

  const hydrateForm = (item) => {
    if (!item) return;
    const nextType = item.type === 'income' ? 'income' : 'expense';
    const validWallet = wallets.some((w) => String(w.id) === String(item.wallet_id))
      ? String(item.wallet_id)
      : (wallets[0]?.id ? String(wallets[0].id) : '');
    const validCat = categories.some(
      (c) => String(c.id) === String(item.suggested_category_id) && c.type === nextType
    )
      ? String(item.suggested_category_id)
      : '';

    setActiveItem(item);
    setFormType(nextType);
    setAmount(String(item.amount || ''));
    setDescription(item.description || '');
    setTransactionDate(item.transaction_date || format(new Date(), 'yyyy-MM-dd'));
    setWalletId(validWallet);
    setCategoryId(validCat);
    setTrustMerchant(false);
  };

  useEffect(() => {
    if (!open) {
      setActiveItem(null);
      return;
    }
    if (initialItem) {
      hydrateForm(initialItem);
    } else {
      setActiveItem(null);
    }
  }, [open, initialItem]);

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.type === formType),
    [categories, formType]
  );

  const handleTypeSwitch = (nextType) => {
    setFormType(nextType);
    const stillValid = categories.some(
      (c) => String(c.id) === String(categoryId) && c.type === nextType
    );
    if (!stillValid) setCategoryId('');
  };

  const handleDismiss = async (item) => {
    if (!userId || !item?.id || deletingId) return;
    const ok = await confirmDialog({
      title: 'Abaikan notifikasi ini?',
      message: `"${item.description || 'Transaksi'}" (${rupiah(item.amount)}) akan dihapus dari Kotak Masuk tanpa memengaruhi saldo.`,
      confirmLabel: 'Abaikan',
      cancelLabel: 'Batal',
      tone: 'danger',
    });
    if (!ok) return;

    setDeletingId(item.id);
    const { error } = await supabase
      .from('transaction_inbox')
      .delete()
      .eq('id', item.id)
      .eq('user_id', userId);
    setDeletingId('');

    if (error) {
      toast.error(error.message || 'Gagal mengabaikan item');
      return;
    }

    toast.success('Notifikasi diabaikan');
    if (activeItem?.id === item.id) setActiveItem(null);
    dispatchUiEvent(UI_EVENTS.INBOX_CHANGED);
    if (onChanged) onChanged();
    if (items.length <= 1 && onClose) onClose();
  };

  const handleConfirm = async (event) => {
    event.preventDefault();
    if (!userId || !activeItem?.id || saving) return;

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      toast.error('Nominal harus lebih dari 0');
      return;
    }
    if (!walletId) {
      toast.error('Pilih rekening / dompet');
      return;
    }
    if (!categoryId) {
      toast.error('Pilih kategori dulu');
      return;
    }

    setSaving(true);
    const { data: createdTxId, error } = await supabase.rpc('confirm_inbox_item', {
      p_item_id: activeItem.id,
      p_category_id: Number(categoryId),
      p_wallet_id: walletId,
      p_amount: numericAmount,
      p_description: description.trim() || null,
      p_transaction_date: transactionDate || null,
      p_tags: Array.isArray(activeItem.tags) ? activeItem.tags : [],
      p_trust_merchant: trustMerchant,
    });
    setSaving(false);

    if (error) {
      toast.error(error.message || 'Gagal menyimpan transaksi');
      return;
    }

    const label = description.trim() || 'Transaksi';
    triggerCashflowPulse({
      type: formType,
      amount: numericAmount,
      walletId: walletId || null,
    });
    showDynamicIsland({
      tone: formType === 'income' ? 'income' : 'expense',
      title: label,
      subtitle: trustMerchant ? 'Tersimpan · Auto-Approve aktif' : 'Tersimpan dari Kotak Masuk',
      amount: numericAmount,
      type: formType,
    });
    triggerAutoSheetsSync(supabase, user);
    dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
    dispatchUiEvent(UI_EVENTS.INBOX_CHANGED);
    if (createdTxId) {
      runPostSaveAutoShield({
        supabase,
        user,
        savedTx: {
          id: createdTxId,
          amount: numericAmount,
          description: label,
          wallet_id: walletId,
          transaction_date: transactionDate,
          type: formType,
          tags: Array.isArray(activeItem.tags) ? activeItem.tags : [],
          created_at: new Date().toISOString(),
        },
      });
    }
    if (onChanged) onChanged();

    const remainingCount = items.filter((item) => item.id !== activeItem.id).length;
    setActiveItem(null);
    if (remainingCount === 0 && onClose) onClose();
  };

  const isConfirmMode = Boolean(activeItem);

  return (
    <NativeModalDialog
      open={open}
      onClose={onClose}
      eyebrow={isConfirmMode ? 'Konfirmasi Transaksi' : 'Kotak Masuk Otomatis'}
      title={
        isConfirmMode
          ? (formType === 'income' ? 'Simpan Pemasukan' : 'Simpan Pengeluaran')
          : `${items.length} Transaksi menunggu`
      }
      subtitle={
        isConfirmMode
          ? (activeItem?.source_app ? `Sumber: ${activeItem.source_app}` : 'Cek detail lalu simpan ke cashflow.')
          : 'Belum memengaruhi saldo sampai kamu menekan Catat & Simpan.'
      }
      maxWidthClass="max-w-lg"
    >
      {!isConfirmMode ? (
        <div className="space-y-3">
          {items.length === 0 ? (
            <div className="py-10 text-center">
              <Inbox size={28} className="mx-auto text-slate-300 dark:text-slate-600 mb-3" aria-hidden="true" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">Kotak masuk bersih</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Semua transaksi dari HP sudah dirapikan.
              </p>
            </div>
          ) : (
            <div className="max-h-[58vh] overflow-y-auto space-y-2.5 pr-1">
              {inboxPartition.activePairs.map((pair) => (
                <TransferPairCardV43
                  key={pair.id}
                  pair={pair}
                  wallets={wallets}
                  categories={categories}
                  user={user}
                  onMerged={() => {
                    onChanged?.();
                    if (items.length <= 2) onClose?.();
                  }}
                  onDismiss={(pairId) =>
                    setDismissedPairIds((prev) => new Set([...prev, pairId]))
                  }
                />
              ))}

              {inboxPartition.standaloneItems.map((item) => {
                const isIncome = item.type === 'income';
                const matchedWallet = wallets.find((w) => String(w.id) === String(item.wallet_id));
                return (
                  <article
                    key={item.id}
                    className="rounded-[1.45rem] bg-white/55 dark:bg-white/[.04] border border-slate-200/75 dark:border-white/10 p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          {item.source_app && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-900/[0.06] dark:bg-white/[0.09] text-slate-700 dark:text-slate-200">
                              <Smartphone size={10} aria-hidden="true" />
                              {item.source_app}
                            </span>
                          )}
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {formatCapturedTimestamp(item)}
                          </span>
                          {matchedWallet && (
                            <span className="text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                              · {matchedWallet.name}
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {item.description || (isIncome ? 'Pemasukan' : 'Pengeluaran')}
                        </p>
                        {item.raw_body && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                            {item.raw_body}
                          </p>
                        )}
                      </div>
                      <p
                        className={`lf-money text-base font-semibold whitespace-nowrap shrink-0 tabular-nums ${
                          isIncome ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-500'
                        }`}
                      >
                        {isIncome ? '+' : '-'}{rupiah(item.amount)}
                      </p>
                    </div>

                    <div className="grid grid-cols-[1fr_auto] gap-2 mt-3.5">
                      <button
                        type="button"
                        onClick={() => hydrateForm(item)}
                        className="liquid-primary min-h-[44px] rounded-xl text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                      >
                        <Check size={14} aria-hidden="true" />
                        <span>Catat</span>
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === item.id}
                        onClick={() => handleDismiss(item)}
                        aria-label={`Abaikan ${item.description || 'transaksi'}`}
                        className="min-h-[44px] px-3.5 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <Trash2 size={13} aria-hidden="true" />
                        <span>Abaikan</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
            <Link
              to="/auto-capture"
              onClick={onClose}
              className="min-h-[40px] px-3 rounded-xl liquid-nav-pill text-[11px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
            >
              <Settings2 size={13} aria-hidden="true" />
              <span>Atur auto-capture</span>
            </Link>
            <Link
              to="/inbox"
              onClick={onClose}
              className="min-h-[40px] px-3 rounded-xl text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:underline inline-flex items-center gap-1"
            >
              Buka Inbox lengkap
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleConfirm} className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setActiveItem(null)}
              className="min-h-[38px] px-3 rounded-xl liquid-nav-pill text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
            >
              <ArrowLeft size={13} aria-hidden="true" />
              <span>Kotak masuk</span>
            </button>
            {activeItem?.raw_body && (
              <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[240px]" title={activeItem.raw_body}>
                {activeItem.raw_body}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/10">
            <button
              type="button"
              onClick={() => handleTypeSwitch('expense')}
              className={`min-h-[42px] rounded-xl text-xs font-semibold transition ${
                formType === 'expense'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Pengeluaran
            </button>
            <button
              type="button"
              onClick={() => handleTypeSwitch('income')}
              className={`min-h-[42px] rounded-xl text-xs font-semibold transition ${
                formType === 'income'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Pemasukan
            </button>
          </div>

          <div className="grid sm:grid-cols-[1.2fr_.8fr] gap-3">
            <label className="block">
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                Nama / Merchant
              </span>
              <input
                type="text"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Contoh: Kopi Kenangan"
                className="w-full min-h-[46px] mt-1.5 rounded-2xl px-3.5 py-2.5 text-sm font-medium outline-none"
              />
            </label>
            <label className="block">
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                Nominal (Rp)
              </span>
              <input
                type="number"
                required
                min="1"
                step="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="lf-money w-full min-h-[46px] mt-1.5 rounded-2xl px-3.5 py-2.5 text-sm font-semibold outline-none tabular-nums"
              />
            </label>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                {formType === 'income' ? 'Masuk ke Rekening' : 'Dari Rekening'}
              </span>
              <select
                required
                value={walletId}
                onChange={(e) => setWalletId(e.target.value)}
                className="w-full min-h-[46px] mt-1.5 rounded-2xl px-3.5 py-2.5 text-xs font-semibold outline-none"
              >
                <option value="">Pilih rekening</option>
                {wallets.map((w) => (
                  <option key={w.id} value={String(w.id)}>{w.name}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                Tanggal
              </span>
              <input
                type="date"
                required
                value={transactionDate}
                onChange={(e) => setTransactionDate(e.target.value)}
                className="w-full min-h-[46px] mt-1.5 rounded-2xl px-3.5 py-2.5 text-xs font-semibold outline-none"
              />
            </label>
          </div>

          <div>
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400 block mb-2">
              Kategori {formType === 'income' ? 'pemasukan' : 'pengeluaran'}
            </span>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-[210px] overflow-y-auto pr-1">
              {filteredCategories.map((cat) => {
                const selected = String(cat.id) === String(categoryId);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setCategoryId(String(cat.id))}
                    className={`min-h-[68px] rounded-2xl p-2 flex flex-col items-center justify-center gap-1.5 text-center border transition ${
                      selected
                        ? formType === 'income'
                          ? 'bg-emerald-600 text-white border-transparent shadow-sm'
                          : 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 border-transparent shadow-sm'
                        : 'bg-white/50 dark:bg-white/[.04] border-slate-200/70 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-white/[.08]'
                    }`}
                  >
                    <CategoryIcon name={cat.icon} size={17} />
                    <span className="text-[10px] font-semibold leading-tight line-clamp-2">
                      {cat.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={trustMerchant}
            onClick={() => setTrustMerchant((prev) => !prev)}
            className={`w-full min-h-[52px] rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-3 text-left border transition ${
              trustMerchant
                ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-900 dark:text-emerald-100'
                : 'bg-white/50 dark:bg-white/[.04] border-slate-200/70 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-white/75 dark:hover:bg-white/[.07]'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                  trustMerchant
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-500 dark:text-slate-300'
                }`}
              >
                <ShieldCheck size={15} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold truncate">
                  Percayai merchant ini
                </span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  Auto-Approve notif berikutnya tanpa mampir antrean
                </span>
              </span>
            </span>
            <span
              aria-hidden="true"
              className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                trustMerchant ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                  trustMerchant ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </span>
          </button>

          <div className="grid grid-cols-[1fr_auto] gap-2 pt-2">
            <button
              type="submit"
              disabled={saving || !categoryId || !walletId}
              className="liquid-primary min-h-[48px] rounded-2xl text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-45"
            >
              <Check size={16} aria-hidden="true" />
              <span>{saving ? 'Menyimpan…' : 'Simpan'}</span>
            </button>
            <button
              type="button"
              disabled={deletingId === activeItem?.id}
              onClick={() => handleDismiss(activeItem)}
              className="min-h-[48px] px-4 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>Abaikan</span>
            </button>
          </div>
        </form>
      )}
    </NativeModalDialog>
  );
}
