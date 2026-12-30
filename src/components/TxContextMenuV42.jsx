import { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { format, parseISO } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import {
  ArrowDownRight,
  ArrowUpRight,
  Copy,
  FileText,
  Pencil,
  ReceiptText,
  Trash2,
} from 'lucide-react';
import { usePrivacy } from '../context/PrivacyContext';
import { extractReceiptRef, extractTransactionTime, rupiah } from '../lib/financeDataV35';
import { triggerLightHaptic } from '../lib/iosMotionV42';
import CategoryIcon from './CategoryIcon';

function safeFormatDate(dateStr) {
  if (!dateStr) return '';
  try {
    return format(parseISO(dateStr), 'd MMM yyyy', { locale: idLocale });
  } catch {
    return dateStr;
  }
}

export default function TxContextMenuV42({
  transaction,
  onClose,
  onViewDetail,
  onEdit,
  onDuplicate,
  onViewReceipt,
  onDelete,
}) {
  usePrivacy();
  const dialogRef = useRef(null);
  const open = Boolean(transaction);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    const handleClose = () => {
      if (onClose) onClose();
    };
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [onClose]);

  const handleBackdropClick = (event) => {
    if (event.target === dialogRef.current) {
      dialogRef.current?.close();
    }
  };

  const runAction = (fn) => {
    triggerLightHaptic(8);
    const tx = transaction;
    dialogRef.current?.close();
    if (fn && tx) window.setTimeout(() => fn(tx), 40);
  };

  const isIncome = transaction?.categories?.type === 'income';
  const hasReceipt = Boolean(extractReceiptRef(transaction?.tags));
  const txTime = extractTransactionTime(transaction?.tags);

  return (
    <dialog
      ref={dialogRef}
      onClick={handleBackdropClick}
      aria-label="Menu aksi cepat transaksi"
      className="lf-no-select lf-peek-dialog bg-transparent p-4 max-w-sm w-full m-auto backdrop:bg-slate-950/40 backdrop:backdrop-blur-md open:flex open:flex-col open:gap-3"
    >
      {transaction && (
        <>
          <motion.div
            initial={{ opacity: 0, scale: 0.86, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 520, damping: 28, mass: 0.72 }}
            className="liquid-nav rounded-[1.7rem] p-4 border border-white/75 dark:border-white/15 shadow-2xl text-slate-900 dark:text-slate-100"
          >
            <div className="flex items-center gap-3">
              <div
                className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                  isIncome
                    ? 'bg-emerald-500/14 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/14 text-rose-600 dark:text-rose-300'
                }`}
              >
                <CategoryIcon
                  name={transaction.categories?.icon}
                  fallback={isIncome ? ArrowUpRight : ArrowDownRight}
                  size={18}
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold truncate">
                  {transaction.description || transaction.categories?.name || 'Transaksi'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 tabular-nums">
                  {safeFormatDate(transaction.transaction_date)}{txTime ? ` · ${txTime}` : ''} · {transaction.wallets?.name || transaction.payment_method || 'Manual'}
                </p>
              </div>
              <p className={`lf-money text-sm font-semibold whitespace-nowrap shrink-0 tabular-nums ${isIncome ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-500'}`}>
                {isIncome ? '+' : '-'}{rupiah(transaction.amount)}
              </p>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            style={{ transformOrigin: 'top center' }}
            transition={{ type: 'spring', stiffness: 500, damping: 30, delay: 0.04 }}
            className="liquid-nav rounded-[1.5rem] overflow-hidden border border-white/75 dark:border-white/15 shadow-2xl divide-y divide-slate-200/70 dark:divide-white/10 text-slate-900 dark:text-slate-100"
          >
            {onViewDetail && (
              <button
                type="button"
                onClick={() => runAction(onViewDetail)}
                className="w-full min-h-[48px] px-4 flex items-center justify-between gap-3 text-sm font-medium hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.06] active:scale-[0.985] transition"
              >
                <span>Lihat detail</span>
                <FileText size={16} className="text-slate-500 dark:text-slate-300" aria-hidden="true" />
              </button>
            )}
            {onEdit && (
              <button
                type="button"
                onClick={() => runAction(onEdit)}
                className="w-full min-h-[48px] px-4 flex items-center justify-between gap-3 text-sm font-medium hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.06] active:scale-[0.985] transition"
              >
                <span>Edit transaksi</span>
                <Pencil size={16} className="text-slate-500 dark:text-slate-300" aria-hidden="true" />
              </button>
            )}
            {onDuplicate && (
              <button
                type="button"
                onClick={() => runAction(onDuplicate)}
                className="w-full min-h-[48px] px-4 flex items-center justify-between gap-3 text-sm font-medium hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.06] active:scale-[0.985] transition"
              >
                <span>Duplikat ke hari ini</span>
                <Copy size={16} className="text-slate-500 dark:text-slate-300" aria-hidden="true" />
              </button>
            )}
            {hasReceipt && onViewReceipt && (
              <button
                type="button"
                onClick={() => runAction(onViewReceipt)}
                className="w-full min-h-[48px] px-4 flex items-center justify-between gap-3 text-sm font-medium hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.06] active:scale-[0.985] transition"
              >
                <span>Lihat foto struk</span>
                <ReceiptText size={16} className="text-slate-500 dark:text-slate-300" aria-hidden="true" />
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={() => runAction(onDelete)}
                className="w-full min-h-[48px] px-4 flex items-center justify-between gap-3 text-sm font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 active:scale-[0.985] transition"
              >
                <span>Pindahkan ke Trash</span>
                <Trash2 size={16} aria-hidden="true" />
              </button>
            )}
          </motion.div>
        </>
      )}
    </dialog>
  );
}
