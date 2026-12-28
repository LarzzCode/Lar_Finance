import { format, parseISO } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import {
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  Copy,
  Pencil,
  ReceiptText,
  Sparkles,
  Tag,
  Trash2,
  WalletCards,
} from 'lucide-react';
import { usePrivacy } from '../context/PrivacyContext';
import {
  extractReceiptRef,
  extractTransactionTime,
  rupiah,
  visibleUserTags,
} from '../lib/financeDataV35';
import CategoryIcon from './CategoryIcon';
import NativeModalDialog from './NativeModalDialog';

function formatFullDate(dateStr) {
  if (!dateStr) return '-';
  try {
    return format(parseISO(dateStr), 'EEEE, d MMMM yyyy', { locale: idLocale });
  } catch {
    return dateStr;
  }
}

export default function TransactionDetailDialogV42({
  open,
  transaction,
  onClose,
  onEdit,
  onDelete,
  onDuplicate,
  onViewReceipt,
}) {
  usePrivacy();

  const tx = transaction;
  const isIncome = tx?.categories?.type === 'income';
  const txTime = extractTransactionTime(tx?.tags);
  const userTags = visibleUserTags(tx?.tags);
  const hasReceipt = Boolean(extractReceiptRef(tx?.tags));
  const isAutoApproved = Array.isArray(tx?.tags) && tx.tags.includes('auto-approved');

  return (
    <NativeModalDialog
      open={Boolean(open && tx)}
      onClose={onClose}
      eyebrow="Detail Transaksi"
      title={tx?.description || tx?.categories?.name || 'Transaksi'}
      subtitle={tx ? formatFullDate(tx.transaction_date) : ''}
      maxWidthClass="max-w-md"
    >
      {tx && (
        <div className="space-y-5">
          {/* Amount Summary Hero */}
          <div className="rounded-[1.6rem] bg-white/55 dark:bg-white/[.04] border border-slate-200/75 dark:border-white/10 p-5 text-center">
            <div
              className={`w-12 h-12 rounded-2xl mx-auto flex items-center justify-center mb-3 ${
                isIncome
                  ? 'bg-emerald-500/14 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-500/14 text-rose-600 dark:text-rose-300'
              }`}
            >
              <CategoryIcon
                name={tx.categories?.icon}
                fallback={isIncome ? ArrowUpRight : ArrowDownRight}
                size={22}
              />
            </div>

            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-[0.12em] bg-slate-900/[0.06] dark:bg-white/[0.09] text-slate-700 dark:text-slate-200">
              <span>{isIncome ? 'Pemasukan' : 'Pengeluaran'}</span>
            </div>

            <p
              className={`lf-money text-[2rem] leading-none font-semibold tracking-[-0.04em] mt-3 tabular-nums ${
                isIncome ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-500'
              }`}
            >
              {isIncome ? '+' : '-'}{rupiah(tx.amount)}
            </p>

            {(tx.split_group_id || isAutoApproved) && (
              <div className="flex flex-wrap items-center justify-center gap-1.5 mt-3">
                {tx.split_group_id && (
                  <span className="text-[10px] font-semibold text-sky-700 dark:text-sky-300 bg-sky-500/12 px-2 py-0.5 rounded-full">
                    Bagian dari Split
                  </span>
                )}
                {isAutoApproved && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/12 px-2 py-0.5 rounded-full">
                    <Sparkles size={10} aria-hidden="true" />
                    Auto-Approved
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Structured Metadata */}
          <dl className="divide-y divide-slate-200/70 dark:divide-white/10 rounded-[1.5rem] bg-white/40 dark:bg-white/[.03] border border-slate-200/65 dark:border-white/10 px-4">
            <div className="py-3 flex items-center justify-between gap-3 text-xs">
              <dt className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-2">
                <Tag size={14} aria-hidden="true" />
                <span>Kategori</span>
              </dt>
              <dd className="font-semibold text-slate-900 dark:text-slate-100 text-right truncate">
                {tx.categories?.name || 'Lainnya'}
              </dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-3 text-xs">
              <dt className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-2">
                <WalletCards size={14} aria-hidden="true" />
                <span>Dompet / Rekening</span>
              </dt>
              <dd className="font-semibold text-slate-900 dark:text-slate-100 text-right truncate">
                {tx.wallets?.name || tx.payment_method || 'Manual'}
              </dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-3 text-xs">
              <dt className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-2">
                <Calendar size={14} aria-hidden="true" />
                <span>Tanggal & Waktu</span>
              </dt>
              <dd className="font-semibold text-slate-900 dark:text-slate-100 text-right tabular-nums">
                {format(parseISO(tx.transaction_date), 'd MMM yyyy', { locale: idLocale })}
                {txTime ? ` · ${txTime}` : ''}
              </dd>
            </div>
            {userTags.length > 0 && (
              <div className="py-3 flex items-start justify-between gap-3 text-xs">
                <dt className="text-slate-500 dark:text-slate-400 pt-0.5 shrink-0">Tag</dt>
                <dd className="flex flex-wrap justify-end gap-1">
                  {userTags.map((tag) => (
                    <span
                      key={tag}
                      className="text-[10.5px] font-medium text-slate-700 dark:text-slate-200 bg-slate-900/[0.06] dark:bg-white/[0.09] px-2 py-0.5 rounded-lg"
                    >
                      #{tag}
                    </span>
                  ))}
                </dd>
              </div>
            )}
          </dl>

          {hasReceipt && onViewReceipt && (
            <button
              type="button"
              onClick={() => onViewReceipt(tx)}
              className="w-full min-h-[44px] rounded-2xl liquid-nav-pill text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-2"
            >
              <ReceiptText size={15} aria-hidden="true" />
              <span>Lihat foto struk</span>
            </button>
          )}

          {/* Action Bar: Edit, Duplicate, Delete */}
          <div className="grid grid-cols-[1fr_auto_auto] gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                onClose?.();
                onEdit?.(tx);
              }}
              className="liquid-primary min-h-[46px] rounded-2xl text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
            >
              <Pencil size={15} aria-hidden="true" />
              <span>Edit transaksi</span>
            </button>

            {onDuplicate && (
              <button
                type="button"
                onClick={() => {
                  onClose?.();
                  onDuplicate(tx);
                }}
                aria-label="Duplikat ke hari ini"
                title="Duplikat ke hari ini"
                className="liquid-nav-pill min-h-[46px] px-3.5 rounded-2xl text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Copy size={15} aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onClose?.();
                onDelete?.(tx);
              }}
              className="min-h-[46px] px-4 rounded-2xl bg-rose-500/12 text-rose-600 dark:text-rose-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-rose-500/20 transition"
            >
              <Trash2 size={15} aria-hidden="true" />
              <span>Hapus</span>
            </button>
          </div>
        </div>
      )}
    </NativeModalDialog>
  );
}
