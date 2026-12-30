import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { id } from 'date-fns/locale';
import toast from 'react-hot-toast';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  Camera,
  Check,
  Clock,
  Hash,
  ListChecks,
  Maximize2,
  MinusCircle,
  NotebookPen,
  ReceiptText,
  SplitSquareHorizontal,
  Tags,
  Trash2,
  Upload,
  WalletCards,
  WandSparkles,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  computeCategoryFrequencies,
  extractReceiptRef,
  extractTransactionTime,
  findMatchingRule,
  mergeEditedTransactionTags,
  resolveTransactionWalletId,
  rupiah,
  visibleUserTags,
} from '../lib/financeDataV35';
import { suggestSmartCategory } from '../lib/receiptScannerV38';
import { triggerAutoSheetsSync } from '../lib/googleSheetsSyncV38';
import { confirmDialog } from '../lib/confirmDialogV40';
import { computeAmountDisplayScale } from '../lib/iosCraftAndShieldV45';
import { dispatchUiEvent, UI_EVENTS } from '../lib/uiEnhancementsV40';
import CategoryIcon from './CategoryIcon';
import LiveCameraModal from './LiveCameraModal';
import NativeModalDialog from './NativeModalDialog';
import { showUndoTrashToast } from './UndoTrashToastV40';

const newSplitRow = (categoryId = '', amount = '', label = '') => ({
  id: null,
  category_id: categoryId ? String(categoryId) : '',
  amount: amount ? String(amount) : '',
  label: label || '',
});

const stripSplitItemSuffix = (desc = '', siblingCount = 0) => {
  const raw = String(desc || '').trim();
  if (siblingCount < 2 || !raw.includes(' · ')) return { base: raw, label: '' };
  const idx = raw.lastIndexOf(' · ');
  return {
    base: raw.slice(0, idx).trim(),
    label: raw.slice(idx + 3).trim(),
  };
};

export default function TransactionEditDialogV38({
  open,
  transaction,
  allTransactions = [],
  categories = [],
  wallets = [],
  rules = [],
  user,
  onClose,
  onSaved,
  onOpenReceiptPreview,
}) {
  const uid = useId();
  const amountInputRef = useRef(null);
  const hydratedTxIdRef = useRef(null);

  const [type, setType] = useState('expense');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [description, setDescription] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedWallet, setSelectedWallet] = useState('');
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [categoryManual, setCategoryManual] = useState(true);
  const [matchedRule, setMatchedRule] = useState(null);

  const [splitMode, setSplitMode] = useState(false);
  const [editingFullSplitGroup, setEditingFullSplitGroup] = useState(false);
  const [splits, setSplits] = useState([newSplitRow(), newSplitRow()]);

  const [existingReceiptRef, setExistingReceiptRef] = useState('');
  const [existingReceiptUrl, setExistingReceiptUrl] = useState('');
  const [receiptRemoved, setReceiptRemoved] = useState(false);
  const [newReceiptData, setNewReceiptData] = useState(null);
  const [scanningReceipt, setScanningReceipt] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [liveCameraOpen, setLiveCameraOpen] = useState(false);

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const siblingSplits = useMemo(() => {
    if (!transaction?.split_group_id) return [];
    return allTransactions.filter(
      (item) => String(item.split_group_id) === String(transaction.split_group_id)
    );
  }, [transaction, allTransactions]);

  const isPartOfSplitGroup = siblingSplits.length >= 2;
  const splitGroupTotal = useMemo(
    () => siblingSplits.reduce((sum, item) => sum + Number(item.amount || 0), 0),
    [siblingSplits]
  );

  const frequencies = useMemo(
    () => computeCategoryFrequencies(allTransactions),
    [allTransactions]
  );

  // Hydrate once per opened transaction ID so background wallet/session refreshes never reset user edits.
  useEffect(() => {
    if (!open || !transaction) {
      hydratedTxIdRef.current = null;
      return undefined;
    }

    const txKey = String(transaction.id);
    if (hydratedTxIdRef.current === txKey) {
      return undefined;
    }
    hydratedTxIdRef.current = txKey;

    const initialType = transaction.categories?.type === 'income' ? 'income' : 'expense';
    const ref = extractReceiptRef(transaction.tags);

    setType(initialType);
    setAmount(String(Math.round(Number(transaction.amount || 0)) || ''));
    setDate(transaction.transaction_date || format(new Date(), 'yyyy-MM-dd'));
    setTime(extractTransactionTime(transaction.tags));
    setDescription(transaction.description || '');
    setTagsText(visibleUserTags(transaction.tags).join(', '));
    setSelectedCategory(transaction.category_id ? String(transaction.category_id) : '');
    setSelectedWallet(resolveTransactionWalletId(transaction, wallets));
    setShowAllCategories(false);
    setCategoryManual(true);
    setMatchedRule(null);
    setSplitMode(false);
    setEditingFullSplitGroup(false);
    setSplits([newSplitRow(transaction.category_id), newSplitRow()]);
    setExistingReceiptRef(ref);
    setExistingReceiptUrl('');
    setReceiptRemoved(false);
    setNewReceiptData((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    setFormError('');

    let cancelled = false;
    if (ref) {
      import('../lib/receiptScannerV38').then(async ({ resolveReceiptAttachmentUrl }) => {
        const resolved = await resolveReceiptAttachmentUrl(ref, supabase);
        if (!cancelled && resolved) {
          setExistingReceiptUrl(resolved);
        }
      }).catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [open, transaction, wallets]);

  useEffect(() => {
    if (!open || !transaction || wallets.length === 0) return;
    setSelectedWallet((current) => {
      if (current && wallets.some((w) => String(w.id) === String(current))) {
        return current;
      }
      return resolveTransactionWalletId(transaction, wallets);
    });
  }, [open, transaction, wallets]);

  useEffect(() => {
    return () => {
      if (newReceiptData?.previewUrl) {
        URL.revokeObjectURL(newReceiptData.previewUrl);
      }
    };
  }, [newReceiptData?.previewUrl]);

  const sortedCategories = useMemo(
    () =>
      categories
        .filter((cat) => cat.type === type)
        .sort(
          (a, b) =>
            (frequencies[b.id] || 0) - (frequencies[a.id] || 0)
            || a.name.localeCompare(b.name)
        ),
    [categories, type, frequencies]
  );

  const visibleCategories = useMemo(() => {
    if (showAllCategories) return sortedCategories;
    const topSix = sortedCategories.slice(0, 6);
    if (!selectedCategory || topSix.some((cat) => String(cat.id) === String(selectedCategory))) {
      return topSix;
    }
    const chosen = sortedCategories.find((cat) => String(cat.id) === String(selectedCategory));
    if (!chosen) return topSix;
    return topSix.length >= 6 ? [...topSix.slice(0, 5), chosen] : [...topSix, chosen];
  }, [showAllCategories, sortedCategories, selectedCategory]);

  const suggestCategoryForInput = (nextDesc, targetType) => {
    const candidateCats = categories
      .filter((cat) => cat.type === targetType)
      .sort(
        (a, b) =>
          (frequencies[b.id] || 0) - (frequencies[a.id] || 0)
          || a.name.localeCompare(b.name)
      );
    const rule = findMatchingRule(rules, { type: targetType, description: nextDesc });
    if (rule && candidateCats.some((item) => String(item.id) === String(rule.category_id))) {
      setSelectedCategory(String(rule.category_id));
      setMatchedRule(rule);
      return;
    }
    setMatchedRule(null);
    if (!nextDesc.trim()) return;
    const smartCatId = suggestSmartCategory({
      text: nextDesc,
      type: targetType,
      categories: candidateCats,
      rules,
      historyTransactions: allTransactions,
      allowOtherFallback: false,
    });
    if (smartCatId) {
      setSelectedCategory(String(smartCatId));
    }
  };

  const numericAmount = Number(amount || 0);
  const formattedAmount = amount ? new Intl.NumberFormat('id-ID').format(numericAmount) : '';
  const editDisplayFontSize = computeAmountDisplayScale(formattedAmount || '0');
  const splitSum = splits.reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const splitDifference = numericAmount - splitSum;

  const selectedWalletData = useMemo(
    () => wallets.find((w) => String(w.id) === String(selectedWallet)),
    [wallets, selectedWallet]
  );

  const selectedCategoryData = useMemo(
    () => sortedCategories.find((c) => String(c.id) === String(selectedCategory)),
    [sortedCategories, selectedCategory]
  );

  // Calculate wallet balance after applying this edit without double-counting the existing transaction.
  const estimatedAfterEdit = useMemo(() => {
    if (!selectedWalletData) return null;
    const currentWalletBalance = Number(selectedWalletData.current_balance || 0);
    const originalWasIncome = transaction?.categories?.type === 'income';
    const originalBaseAmount = editingFullSplitGroup
      ? splitGroupTotal
      : Number(transaction?.amount || 0);
    const originalSigned = originalWasIncome ? originalBaseAmount : -originalBaseAmount;
    const nextSigned = type === 'income' ? numericAmount : -numericAmount;

    const sameWallet = String(selectedWallet) === String(transaction?.wallet_id);
    return sameWallet
      ? currentWalletBalance - originalSigned + nextSigned
      : currentWalletBalance + nextSigned;
  }, [selectedWalletData, transaction, editingFullSplitGroup, splitGroupTotal, type, numericAmount, selectedWallet]);

  const handleTypeChange = (nextType) => {
    if (nextType === type) return;
    setType(nextType);
    setFormError('');
    setMatchedRule(null);
    const nextTypeCats = categories.filter((c) => c.type === nextType);
    const stillValid = nextTypeCats.some((c) => String(c.id) === String(selectedCategory));
    if (!stillValid) {
      setSelectedCategory('');
      setCategoryManual(false);
      if (!splitMode) {
        suggestCategoryForInput(description, nextType);
      }
    }
    if (splitMode) {
      setSplits((curr) =>
        curr.map((row) => ({
          ...row,
          category_id: nextTypeCats.some((c) => String(c.id) === String(row.category_id))
            ? row.category_id
            : '',
        }))
      );
    }
  };

  const handleReceiptFile = useCallback(async (file) => {
    if (!file) return;
    setScanningReceipt(true);
    setScanProgress(10);
    setFormError('');

    try {
      const { scanReceiptFile } = await import('../lib/receiptScannerV38');
      const result = await scanReceiptFile(
        file,
        {
          wallets,
          categories: sortedCategories,
          rules,
          historyTransactions: allTransactions,
          fallbackDate: date,
        },
        (progress) => {
          setScanProgress(Math.max(14, Math.round(progress * 100)));
        }
      );

      setNewReceiptData((prev) => {
        if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
        return result;
      });
      setReceiptRemoved(false);
      toast.success('Foto bukti struk terlampir');
    } catch (err) {
      setFormError(err?.message || 'Gagal memproses gambar struk.');
    } finally {
      setScanningReceipt(false);
      setScanProgress(0);
    }
  }, [wallets, sortedCategories, rules, allTransactions, date]);

  useEffect(() => {
    if (!open) return undefined;
    const onPaste = (event) => {
      const items = event.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type && item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            event.preventDefault();
            handleReceiptFile(blob);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [open, handleReceiptFile]);

  const applyScannedFieldsToForm = () => {
    const parsed = newReceiptData?.parsed;
    if (!parsed) return;
    setFormError('');
    if (parsed.type && parsed.type !== type) {
      handleTypeChange(parsed.type);
    }
    if (parsed.amount > 0) {
      setAmount(String(parsed.amount));
    }
    if (parsed.date) {
      setDate(parsed.date);
    }
    if (parsed.time) {
      setTime(parsed.time);
    }
    if (parsed.merchant) {
      setDescription(parsed.merchant);
    }
    if (parsed.matchedWalletId) {
      setSelectedWallet(String(parsed.matchedWalletId));
    }
    if (parsed.suggestedCategoryId && !splitMode) {
      setSelectedCategory(String(parsed.suggestedCategoryId));
      setCategoryManual(true);
    }
    toast.success('Data hasil bacaan struk diterapkan ke form');
  };

  const applyScannedItemsToSplit = () => {
    const items = newReceiptData?.parsed?.items || [];
    if (items.length < 2) return;
    setFormError('');
    const fallbackCatId = String(sortedCategories[0]?.id || '');
    const mappedRows = items.map((item) => ({
      id: null,
      category_id: String(item.category_id || fallbackCatId),
      amount: String(item.amount),
      label: item.name,
    }));

    const itemsTotal = items.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const targetTotal = numericAmount > 0 ? numericAmount : itemsTotal;

    if (numericAmount === 0 && itemsTotal > 0) {
      setAmount(String(itemsTotal));
    } else if (targetTotal > itemsTotal) {
      mappedRows.push({
        id: null,
        category_id: fallbackCatId,
        amount: String(targetTotal - itemsTotal),
        label: 'Pajak / biaya lainnya',
      });
    } else if (targetTotal < itemsTotal) {
      setAmount(String(itemsTotal));
    }

    setSplitMode(true);
    setSplits(mappedRows);
  };

  const openFullSplitGroupEditor = () => {
    if (!isPartOfSplitGroup) return;
    const { base } = stripSplitItemSuffix(siblingSplits[0]?.description, siblingSplits.length);
    setEditingFullSplitGroup(true);
    setSplitMode(true);
    setAmount(String(Math.round(splitGroupTotal)));
    if (base) setDescription(base);
    setSplits(
      siblingSplits.map((item) => {
        const parsedDesc = stripSplitItemSuffix(item.description, siblingSplits.length);
        return {
          id: item.id,
          category_id: item.category_id ? String(item.category_id) : '',
          amount: String(Math.round(Number(item.amount || 0))),
          label: parsedDesc.label,
        };
      })
    );
    setFormError('');
  };

  const toggleSplitMode = () => {
    setFormError('');
    if (splitMode) {
      if (editingFullSplitGroup && transaction) {
        setEditingFullSplitGroup(false);
        setAmount(String(Math.round(Number(transaction.amount || 0))));
        setDescription(transaction.description || '');
      }
      setSplitMode(false);
      return;
    }
    setSplitMode(true);
    setSplits([
      newSplitRow(selectedCategory || sortedCategories[0]?.id || '', amount, ''),
      newSplitRow('', '', ''),
    ]);
  };

  const updateSplitRow = (index, patch) => {
    setFormError('');
    setSplits((curr) => curr.map((row, idx) => (idx === index ? { ...row, ...patch } : row)));
  };

  const removeSplitRow = (index) => {
    setFormError('');
    setSplits((curr) => (curr.length <= 2 ? curr : curr.filter((_, idx) => idx !== index)));
  };

  const removeActiveReceipt = () => {
    if (newReceiptData) {
      if (newReceiptData.previewUrl) URL.revokeObjectURL(newReceiptData.previewUrl);
      setNewReceiptData(null);
      return;
    }
    setReceiptRemoved(true);
    setExistingReceiptUrl('');
  };

  const handleMoveToTrash = async () => {
    if (!transaction || !user) return;
    const isFullSplit = editingFullSplitGroup && isPartOfSplitGroup;
    const ok = await confirmDialog({
      title: isFullSplit ? `Hapus ${siblingSplits.length} pecahan Split?` : 'Pindahkan ke Trash?',
      message: isFullSplit
        ? `Seluruh ${siblingSplits.length} pecahan transaksi Split ini akan dipindahkan ke Trash dan masih bisa dipulihkan selama 30 hari.`
        : 'Transaksi ini akan dipindahkan ke Trash dan masih bisa dipulihkan selama 30 hari.',
      confirmLabel: 'Pindahkan',
      cancelLabel: 'Batal',
      tone: 'danger',
    });
    if (!ok) return;

    setSaving(true);
    try {
      const targetIds = isFullSplit
        ? siblingSplits.map((row) => row.id)
        : [transaction.id];
      const trashIds = [];
      for (const txId of targetIds) {
        const { data: trashId, error } = await supabase.rpc('trash_transaction', { p_transaction_id: txId });
        if (error) throw error;
        if (trashId) trashIds.push(trashId);
      }
      triggerAutoSheetsSync(supabase, user);
      dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
      onSaved();
      onClose();
      showUndoTrashToast({
        supabase,
        user,
        trashIds,
        message: targetIds.length > 1
          ? `${targetIds.length} pecahan dipindahkan ke Trash`
          : 'Transaksi dipindahkan ke Trash',
        onRestored: () => {
          onSaved();
          dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
        },
      });
    } catch (err) {
      setFormError(err?.message || 'Gagal memindahkan transaksi ke Trash.');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (!transaction || !user) return;

    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFormError('Nominal transaksi harus lebih dari Rp 0.');
      amountInputRef.current?.focus();
      return;
    }

    const wallet = wallets.find((w) => String(w.id) === String(selectedWallet));
    if (!wallet) {
      setFormError('Pilih sumber dana / dompet yang valid.');
      return;
    }

    if (!date) {
      setFormError('Pilih tanggal transaksi terlebih dahulu.');
      return;
    }

    if (splitMode) {
      const validRows =
        splits.length >= 2
        && splits.every(
          (row) =>
            row.category_id
            && sortedCategories.some((c) => String(c.id) === String(row.category_id))
            && Number(row.amount || 0) > 0
        );
      if (!validRows) {
        setFormError('Lengkapi kategori dan nominal (> 0) pada setiap baris pecahan.');
        return;
      }
      if (splitSum !== numericAmount) {
        setFormError(
          `Total pecahan (${rupiah(splitSum)}) belum sama dengan nominal transaksi (${rupiah(numericAmount)}).`
        );
        return;
      }
    } else {
      const category = sortedCategories.find((c) => String(c.id) === String(selectedCategory));
      if (!category) {
        setFormError(
          `Pilih kategori ${type === 'expense' ? 'pengeluaran' : 'pemasukan'} terlebih dahulu.`
        );
        return;
      }
    }

    setFormError('');
    setSaving(true);

    try {
      let finalReceiptRef = receiptRemoved ? '' : existingReceiptRef;
      if (newReceiptData?.compressedBlob) {
        const { saveReceiptAttachment } = await import('../lib/receiptScannerV38');
        finalReceiptRef = await saveReceiptAttachment(supabase, user.id, newReceiptData.compressedBlob);
      }

      const finalTags = mergeEditedTransactionTags(
        transaction.tags,
        tagsText,
        finalReceiptRef,
        time,
      );

      if (!splitMode) {
        const category = sortedCategories.find((c) => String(c.id) === String(selectedCategory));
        const cleanDesc =
          description.trim() || (type === 'income' ? 'Pemasukan' : 'Pengeluaran');
        const { error } = await supabase
          .from('transactions')
          .update({
            amount: numericAmount,
            description: cleanDesc.slice(0, 180),
            transaction_date: date,
            category_id: category.id,
            wallet_id: wallet.id,
            payment_method: wallet.name,
            tags: finalTags,
          })
          .eq('id', transaction.id)
          .eq('user_id', user.id);

        if (error) throw error;
        toast.success('Transaksi diperbarui');
      } else if (editingFullSplitGroup && isPartOfSplitGroup) {
        const baseDesc = description.trim() || 'Split transaction';
        const activeSplitGroupId = transaction.split_group_id;
        const keptIds = new Set(splits.filter((r) => r.id != null).map((r) => String(r.id)));
        const removedSiblings = siblingSplits.filter((s) => !keptIds.has(String(s.id)));

        for (const row of splits) {
          const rowDesc = (row.label ? `${baseDesc} · ${row.label}` : baseDesc).slice(0, 180);
          const payload = {
            amount: Number(row.amount),
            description: rowDesc,
            transaction_date: date,
            category_id: Number(row.category_id),
            wallet_id: wallet.id,
            payment_method: wallet.name,
            split_group_id: activeSplitGroupId,
            tags: finalTags,
          };
          if (row.id != null) {
            const { error } = await supabase
              .from('transactions')
              .update(payload)
              .eq('id', row.id)
              .eq('user_id', user.id);
            if (error) throw error;
          } else {
            const { error } = await supabase
              .from('transactions')
              .insert([{ ...payload, user_id: user.id }]);
            if (error) throw error;
          }
        }

        for (const removed of removedSiblings) {
          await supabase.rpc('trash_transaction', { p_transaction_id: removed.id });
        }

        toast.success(`Seluruh ${splits.length} pecahan Split berhasil diperbarui`);
      } else {
        // Convert single transaction into a multi-category split transaction.
        const splitGroupId = transaction.split_group_id || crypto.randomUUID();
        const baseDesc = description.trim() || 'Split transaction';
        const formattedRows = splits.map((row) => ({
          amount: Number(row.amount),
          description: (row.label ? `${baseDesc} · ${row.label}` : baseDesc).slice(0, 180),
          transaction_date: date,
          category_id: Number(row.category_id),
          wallet_id: wallet.id,
          payment_method: wallet.name,
          split_group_id: splitGroupId,
          tags: finalTags,
        }));

        const { error: firstUpdateErr } = await supabase
          .from('transactions')
          .update(formattedRows[0])
          .eq('id', transaction.id)
          .eq('user_id', user.id);
        if (firstUpdateErr) throw firstUpdateErr;

        if (formattedRows.length > 1) {
          const extraRows = formattedRows.slice(1).map((r) => ({ ...r, user_id: user.id }));
          const { error: insertErr } = await supabase.from('transactions').insert(extraRows);
          if (insertErr) throw insertErr;
        }

        toast.success(`Transaksi dipecah menjadi ${formattedRows.length} kategori`);
      }

      triggerAutoSheetsSync(supabase, user);
      dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
      onSaved();
      onClose();
    } catch (err) {
      setFormError(err?.message || 'Gagal menyimpan perubahan transaksi.');
    } finally {
      setSaving(false);
    }
  };

  const activeReceiptPreviewUrl = newReceiptData?.previewUrl || (!receiptRemoved ? existingReceiptUrl : '');
  const hasAnyReceipt = Boolean(newReceiptData || (!receiptRemoved && existingReceiptRef));

  const subtitleText = useMemo(() => {
    if (!transaction) return '';
    try {
      const formattedDate = format(parseISO(transaction.transaction_date), 'd MMMM yyyy', { locale: id });
      const savedTime = extractTransactionTime(transaction.tags);
      const walletLabel = transaction.wallets?.name || transaction.payment_method || 'Manual';
      return `${formattedDate}${savedTime ? ` · ${savedTime}` : ''} · ${walletLabel}`;
    } catch {
      return transaction.wallets?.name || '';
    }
  }, [transaction]);

  return (
    <>
      <NativeModalDialog
        open={open}
        onClose={onClose}
        title="Edit transaksi"
        subtitle={subtitleText}
        maxWidthClass="max-w-2xl"
      >
        {transaction && (
          <form onSubmit={handleSave} noValidate className="space-y-4">
            <section className="rounded-[1.6rem] bg-white/80 dark:bg-slate-900/60 border border-slate-200/80 dark:border-white/10 p-4 sm:p-5">
              <div
                role="group"
                aria-label="Jenis transaksi"
                className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-slate-100/90 dark:bg-white/[.04] border border-slate-200/70 dark:border-white/10"
              >
                {[
                  ['expense', 'Pengeluaran', ArrowUpRight],
                  ['income', 'Pemasukan', ArrowDownLeft],
                ].map(([key, label, Icon]) => {
                  const active = type === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleTypeChange(key)}
                      className={`min-h-[44px] py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition ${
                        active
                          ? key === 'expense'
                            ? 'bg-rose-600 text-white shadow-sm'
                            : 'bg-emerald-600 text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Icon size={15} aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-5 pb-2 text-center">
                <label
                  htmlFor={`${uid}-amount`}
                  className={`text-[11px] font-semibold uppercase tracking-[0.14em] block mb-2 ${
                    type === 'expense'
                      ? 'text-rose-600 dark:text-rose-300'
                      : 'text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {editingFullSplitGroup
                    ? 'Total nominal grup split'
                    : type === 'expense'
                      ? 'Nominal Pengeluaran'
                      : 'Nominal Pemasukan'}
                </label>
                <div
                  onClick={() => amountInputRef.current?.focus?.()}
                  className="flex w-full max-w-full min-w-0 items-center justify-center gap-2 px-2 overflow-hidden"
                >
                  <span
                    aria-hidden="true"
                    className={`w-7 h-7 rounded-full text-base font-bold inline-flex items-center justify-center shrink-0 ${
                      type === 'expense'
                        ? 'bg-rose-500/14 text-rose-600 dark:text-rose-300'
                        : 'bg-emerald-500/14 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {type === 'expense' ? '−' : '+'}
                  </span>
                  <span className="text-base sm:text-lg font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                    Rp
                  </span>
                  <div className="relative inline-flex items-center justify-center min-w-[2.2rem] max-w-[calc(100%-5.25rem)] overflow-hidden">
                    <span
                      aria-hidden="true"
                      style={{ fontSize: editDisplayFontSize }}
                      className="invisible whitespace-pre px-1.5 font-semibold tracking-[-0.04em] leading-[1.15] tabular-nums pointer-events-none select-none truncate max-w-full"
                    >
                      {formattedAmount || '0'}
                    </span>
                    <input
                      ref={amountInputRef}
                      id={`${uid}-amount`}
                      name="amount"
                      size={1}
                      inputMode="numeric"
                      aria-invalid={(formError && numericAmount <= 0) || undefined}
                      value={formattedAmount}
                      onChange={(event) => {
                        setAmount(event.target.value.replace(/\D/g, ''));
                        if (formError) setFormError('');
                      }}
                      placeholder="0"
                      style={{ fontSize: editDisplayFontSize }}
                      className={`lf-amount-input absolute inset-0 w-full h-full min-w-0 text-center font-semibold tracking-[-0.04em] leading-[1.15] tabular-nums bg-transparent outline-none transition-[font-size] duration-150 ${
                        type === 'expense'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    />
                  </div>
                </div>

                {selectedWalletData && numericAmount > 0 && estimatedAfterEdit != null && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2">
                    Estimasi saldo <strong className="text-slate-800 dark:text-slate-100">{selectedWalletData.name}</strong> setelah disimpan:{' '}
                    <span className={`lf-money font-semibold ${estimatedAfterEdit < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'}`}>
                      {rupiah(estimatedAfterEdit)}
                    </span>
                  </p>
                )}
              </div>
            </section>

            <section className="rounded-[1.6rem] bg-white/80 dark:bg-slate-900/60 border border-slate-200/80 dark:border-white/10 p-4 sm:p-5 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor={`${uid}-date`}
                    className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
                  >
                    <CalendarDays size={14} aria-hidden="true" />
                    <span>Tanggal</span>
                  </label>
                  <input
                    id={`${uid}-date`}
                    name="transactionDate"
                    type="date"
                    required
                    value={date}
                    onChange={(event) => {
                      setDate(event.target.value);
                      if (formError) setFormError('');
                    }}
                    className="w-full min-h-[48px] rounded-2xl px-4 py-3 text-sm font-medium tabular-nums outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${uid}-time`}
                    className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
                  >
                    <Clock size={14} aria-hidden="true" />
                    <span>Jam · opsional</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id={`${uid}-time`}
                      name="transactionTime"
                      type="time"
                      value={time}
                      onChange={(event) => {
                        setTime(event.target.value);
                        if (formError) setFormError('');
                      }}
                      className="min-w-0 flex-1 min-h-[48px] rounded-2xl px-4 py-3 text-sm font-medium tabular-nums outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setTime(time ? '' : format(new Date(), 'HH:mm'));
                        if (formError) setFormError('');
                      }}
                      className={`min-h-[48px] px-3.5 rounded-2xl liquid-nav-pill text-xs font-semibold shrink-0 transition-colors ${
                        time
                          ? 'text-slate-700 dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-300'
                          : 'text-indigo-700 dark:text-indigo-300'
                      }`}
                    >
                      {time ? 'Kosongkan' : 'Sekarang'}
                    </button>
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor={`${uid}-wallet`}
                    className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
                  >
                    <WalletCards size={14} aria-hidden="true" />
                    <span>Sumber dana</span>
                  </label>
                  <select
                    id={`${uid}-wallet`}
                    name="walletId"
                    value={selectedWallet}
                    onChange={(event) => {
                      setSelectedWallet(event.target.value);
                      if (formError) setFormError('');
                    }}
                    className="w-full min-h-[48px] rounded-2xl px-4 py-3 text-sm font-medium outline-none"
                  >
                    {wallets.map((wallet) => (
                      <option key={wallet.id} value={String(wallet.id)}>
                        {wallet.name}
                        {wallet.current_balance != null ? ` · ${rupiah(wallet.current_balance)}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor={`${uid}-description`}
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
                >
                  <NotebookPen size={14} aria-hidden="true" />
                  <span>Catatan / merchant</span>
                </label>
                <textarea
                  id={`${uid}-description`}
                  name="description"
                  rows={2}
                  maxLength={180}
                  value={description}
                  onChange={(event) => {
                    const nextVal = event.target.value;
                    setDescription(nextVal);
                    if (!splitMode && !categoryManual) {
                      suggestCategoryForInput(nextVal, type);
                    }
                    if (formError) setFormError('');
                  }}
                  placeholder="Contoh: Indomaret, Pertamina, makan siang..."
                  className="w-full rounded-2xl px-4 py-3 text-sm font-medium outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor={`${uid}-tags`}
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
                >
                  <Hash size={14} aria-hidden="true" />
                  <span>Money tags · opsional</span>
                </label>
                <input
                  id={`${uid}-tags`}
                  name="tags"
                  value={tagsText}
                  onChange={(event) => {
                    setTagsText(event.target.value);
                    if (formError) setFormError('');
                  }}
                  aria-describedby={`${uid}-tags-hint`}
                  placeholder="kuliah, motor, liburanBandung"
                  className="w-full min-h-[48px] rounded-2xl px-4 py-3 text-sm font-medium outline-none"
                />
                <p id={`${uid}-tags-hint`} className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  Pisahkan dengan koma. Contoh: motor, mudik
                </p>
              </div>
            </section>

            <section className="rounded-[1.6rem] bg-white/80 dark:bg-slate-900/60 border border-slate-200/80 dark:border-white/10 p-4 sm:p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
                    <ReceiptText size={18} aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-xs sm:text-sm font-semibold">
                      Bukti struk belanja / QRIS
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      {hasAnyReceipt
                        ? 'Foto bukti terlampir. Kamu bisa melihat, mengganti, atau melepasnya.'
                        : 'Lampirkan foto struk lewat kamera live, galeri, atau tempel gambar (Ctrl+V).'}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={scanningReceipt}
                    onClick={() => setLiveCameraOpen(true)}
                    className="min-h-[44px] px-3.5 py-2 rounded-2xl liquid-primary text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <Camera size={14} aria-hidden="true" />
                    <span>Kamera live</span>
                  </button>

                  <div
                    className={`lf-file-trigger min-h-[44px] px-3.5 py-2 rounded-2xl liquid-nav-pill text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-1.5 ${
                      scanningReceipt ? 'opacity-50 pointer-events-none' : ''
                    }`}
                  >
                    <input
                      id={`${uid}-receipt-file`}
                      name="editReceiptFile"
                      type="file"
                      accept="image/*"
                      aria-label="Pilih foto bukti struk dari perangkat"
                      disabled={scanningReceipt}
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) handleReceiptFile(file);
                        event.target.value = '';
                      }}
                      className="lf-file-overlay-input border-0"
                    />
                    <Upload size={14} aria-hidden="true" />
                    <span>{hasAnyReceipt ? 'Ganti foto' : 'Pilih galeri'}</span>
                  </div>
                </div>
              </div>

              {scanningReceipt && (
                <div role="status" className="pt-2 border-t border-slate-200/70 dark:border-white/10">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                    <span>Memproses &amp; membaca teks struk…</span>
                    <span>{scanProgress}%</span>
                  </div>
                  <progress
                    value={scanProgress}
                    max={100}
                    className="w-full h-2 rounded-full overflow-hidden accent-indigo-600"
                  />
                </div>
              )}

              {hasAnyReceipt && !scanningReceipt && (
                <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {activeReceiptPreviewUrl ? (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenReceiptPreview?.(
                            activeReceiptPreviewUrl,
                            description || transaction.description || 'Bukti transaksi'
                          )
                        }
                        aria-label="Perbesar foto bukti struk"
                        className="relative w-14 h-14 rounded-xl overflow-hidden border border-slate-300/70 dark:border-white/15 shrink-0 group"
                      >
                        <img
                          src={activeReceiptPreviewUrl}
                          alt="Pratinjau foto struk transaksi"
                          width={newReceiptData?.width || 160}
                          height={newReceiptData?.height || 200}
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute inset-0 bg-slate-950/45 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white">
                          <Maximize2 size={13} aria-hidden="true" />
                        </span>
                      </button>
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                        <ReceiptText size={18} aria-hidden="true" />
                      </div>
                    )}

                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                        {newReceiptData
                          ? 'Foto struk baru siap disimpan (WebP terkompresi)'
                          : 'Bukti struk tersimpan pada transaksi ini'}
                      </p>
                      {newReceiptData?.parsed && (newReceiptData.parsed.amount > 0 || newReceiptData.parsed.merchant) && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                          Terbaca:{' '}
                          {newReceiptData.parsed.merchant ? `${newReceiptData.parsed.merchant} · ` : ''}
                          {newReceiptData.parsed.amount > 0 ? rupiah(newReceiptData.parsed.amount) : ''}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {newReceiptData?.parsed && (newReceiptData.parsed.amount > 0 || newReceiptData.parsed.merchant) && (
                      <button
                        type="button"
                        onClick={applyScannedFieldsToForm}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                      >
                        Pakai data struk
                      </button>
                    )}
                    {newReceiptData?.parsed?.items?.length >= 2 && (
                      <button
                        type="button"
                        onClick={applyScannedItemsToSplit}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl liquid-nav-pill text-indigo-700 dark:text-indigo-300 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <SplitSquareHorizontal size={13} aria-hidden="true" />
                        <span>Pecah {newReceiptData.parsed.items.length} item</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={removeActiveReceipt}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 text-xs font-semibold"
                    >
                      Lepas bukti
                    </button>
                  </div>
                </div>
              )}
            </section>

            <section className="rounded-[1.6rem] bg-white/80 dark:bg-slate-900/60 border border-slate-200/80 dark:border-white/10 p-4 sm:p-5 space-y-4">
              {isPartOfSplitGroup && !editingFullSplitGroup && (
                <div className="rounded-2xl bg-sky-500/10 border border-sky-500/25 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-sky-800 dark:text-sky-300">
                      Bagian dari Split Transaction ({siblingSplits.length} pecahan · Total {rupiah(splitGroupTotal)})
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      Saat ini kamu mengedit 1 baris pecahan. Kamu juga bisa mengedit seluruh grup sekaligus.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={openFullSplitGroupEditor}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold shrink-0"
                  >
                    Edit seluruh grup ({siblingSplits.length})
                  </button>
                </div>
              )}

              {(!isPartOfSplitGroup || editingFullSplitGroup) && (
                <div className="rounded-2xl bg-slate-100/80 dark:bg-white/[.03] border border-slate-200/70 dark:border-white/10 p-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-sky-500/12 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                      <SplitSquareHorizontal size={16} aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold">
                        {editingFullSplitGroup ? 'Mode edit seluruh grup Split aktif' : 'Split transaction'}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Bagi satu pembayaran ke beberapa kategori sekaligus.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={toggleSplitMode}
                    aria-pressed={splitMode}
                    aria-label="Aktifkan split transaction"
                    className={`min-h-[44px] px-3 rounded-xl inline-flex items-center gap-2 transition shrink-0 ${
                      splitMode
                        ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                        : 'liquid-nav-pill text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <span className="text-xs font-semibold">{splitMode ? 'Aktif' : 'Nonaktif'}</span>
                  </button>
                </div>
              )}

              {!splitMode && matchedRule && (
                <div className="rounded-2xl bg-indigo-500/10 border border-indigo-500/20 p-3.5 flex gap-2.5">
                  <WandSparkles size={16} className="text-indigo-600 dark:text-indigo-300 shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="text-xs text-slate-700 dark:text-slate-200">
                    Rule otomatis memilih <strong>{selectedCategoryData?.name || 'kategori'}</strong>. Kamu tetap bisa memilih kartu kategori lain.
                  </p>
                </div>
              )}

              {splitMode ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                      <ListChecks size={14} aria-hidden="true" />
                      <span>Pecahan kategori ({splits.length})</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setSplits((curr) => [...curr, newSplitRow()])}
                      className="min-h-[40px] px-3 rounded-xl liquid-nav-pill text-xs font-semibold text-indigo-700 dark:text-indigo-300"
                    >
                      + Tambah baris
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {splits.map((row, index) => (
                      <div
                        key={row.id || `split-${index}`}
                        className="rounded-2xl bg-slate-50/90 dark:bg-white/[.03] p-3 border border-slate-200/80 dark:border-white/10 space-y-2"
                      >
                        <input
                          type="text"
                          maxLength={80}
                          aria-label={`Catatan sub-item pecahan ${index + 1}`}
                          value={row.label}
                          onChange={(e) => updateSplitRow(index, { label: e.target.value })}
                          placeholder={`Label item pecahan ${index + 1} (opsional)`}
                          className="w-full min-h-[40px] rounded-xl px-3 py-2 text-xs font-medium outline-none"
                        />
                        <div className="grid grid-cols-[minmax(0,1fr)_44px] sm:grid-cols-[minmax(0,1fr)_145px_44px] gap-2 items-center">
                          <select
                            aria-label={`Kategori pecahan ${index + 1}`}
                            value={row.category_id}
                            onChange={(e) => updateSplitRow(index, { category_id: e.target.value })}
                            className="col-span-2 sm:col-span-1 min-w-0 w-full min-h-[44px] rounded-xl px-3 py-2.5 text-sm font-medium outline-none"
                          >
                            <option value="">Pilih kategori</option>
                            {sortedCategories.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {cat.name}
                              </option>
                            ))}
                          </select>
                          <input
                            aria-label={`Nominal pecahan ${index + 1}`}
                            inputMode="numeric"
                            value={row.amount ? new Intl.NumberFormat('id-ID').format(Number(row.amount)) : ''}
                            onChange={(e) => updateSplitRow(index, { amount: e.target.value.replace(/\D/g, '') })}
                            placeholder="Nominal"
                            className="min-w-0 min-h-[44px] rounded-xl px-3 py-2.5 text-sm font-medium outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => removeSplitRow(index)}
                            disabled={splits.length <= 2}
                            aria-label={`Hapus pecahan ${index + 1}`}
                            className="w-11 h-11 rounded-xl text-slate-600 dark:text-slate-300 hover:text-rose-600 disabled:opacity-30 inline-flex items-center justify-center"
                          >
                            <MinusCircle size={17} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div
                    className={`rounded-2xl p-3.5 text-xs font-semibold ${
                      splitDifference === 0 && numericAmount > 0
                        ? 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300'
                        : 'bg-amber-500/12 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    Total pecahan {rupiah(splitSum)}
                    {numericAmount > 0 && (
                      <span>
                        {' · '}
                        {splitDifference === 0
                          ? 'sudah pas dengan total nominal'
                          : `selisih ${rupiah(Math.abs(splitDifference))}`}
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                      <Tags size={14} aria-hidden="true" />
                      <span>Kategori ({type === 'expense' ? 'Pengeluaran' : 'Pemasukan'})</span>
                    </span>
                    <div className="flex items-center gap-3">
                      <Link
                        to="/rules"
                        onClick={onClose}
                        className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:underline"
                      >
                        Atur rule
                      </Link>
                      {sortedCategories.length > 6 && (
                        <button
                          type="button"
                          onClick={() => setShowAllCategories((curr) => !curr)}
                          className="min-h-[36px] px-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:underline"
                        >
                          {showAllCategories ? 'Ringkas' : `Lihat semua (${sortedCategories.length})`}
                        </button>
                      )}
                    </div>
                  </div>

                  {sortedCategories.length === 0 ? (
                    <div className="rounded-2xl p-5 text-center text-xs text-slate-600 dark:text-slate-300 bg-slate-100/70 dark:bg-white/[.03]">
                      Belum ada kategori untuk jenis ini. Tambahkan melalui halaman{' '}
                      <Link to="/categories" onClick={onClose} className="font-semibold text-indigo-700 dark:text-indigo-300 underline">
                        Kategori
                      </Link>
                      .
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {visibleCategories.map((category) => {
                        const active = String(selectedCategory) === String(category.id);
                        return (
                          <button
                            key={category.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              setSelectedCategory(String(category.id));
                              setCategoryManual(true);
                              setMatchedRule(null);
                              if (formError) setFormError('');
                            }}
                            className={`min-h-[84px] p-3.5 rounded-2xl border text-left transition ${
                              active
                                ? type === 'expense'
                                  ? 'border-rose-500/65 bg-rose-500/10'
                                  : 'border-emerald-500/65 bg-emerald-500/10'
                                : 'border-slate-200/80 dark:border-white/10 bg-white/75 dark:bg-white/[.03] hover:bg-white dark:hover:bg-white/[.06]'
                            }`}
                          >
                            <div
                              className={`w-9 h-9 rounded-xl flex items-center justify-center mb-2.5 ${
                                active
                                  ? type === 'expense'
                                    ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                                  : 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                                  : 'bg-slate-500/10 text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              <CategoryIcon name={category.icon} size={17} />
                            </div>
                            <p className="font-semibold text-xs sm:text-sm truncate">{category.name}</p>
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                              Dipakai {frequencies[category.id] || 0}x
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </section>

            {formError && (
              <div
                role="alert"
                className="rounded-2xl bg-rose-500/12 border border-rose-500/30 p-3.5 text-xs sm:text-sm font-medium text-rose-800 dark:text-rose-200"
              >
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-2.5 pt-1">
              <button
                type="button"
                disabled={saving || scanningReceipt}
                onClick={handleMoveToTrash}
                className="min-h-[48px] px-4 py-3 rounded-2xl bg-rose-500/10 hover:bg-rose-500/20 active:scale-[0.99] transition text-rose-700 dark:text-rose-300 font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Trash2 size={16} aria-hidden="true" />
                <span>{editingFullSplitGroup ? 'Trash grup split' : 'Pindahkan ke Trash'}</span>
              </button>

              <button
                type="submit"
                disabled={saving || scanningReceipt}
                className={`min-h-[48px] px-5 py-3 rounded-2xl text-white font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2 active:scale-[0.99] transition disabled:opacity-50 ${
                  type === 'expense'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                <Check size={16} aria-hidden="true" />
                <span>
                  {saving
                    ? 'Menyimpan perubahan…'
                    : splitMode
                      ? `Simpan ${splits.length} pecahan Split`
                      : 'Simpan perubahan'}
                </span>
              </button>
            </div>
          </form>
        )}
      </NativeModalDialog>

      <LiveCameraModal
        open={liveCameraOpen}
        onClose={() => setLiveCameraOpen(false)}
        onCapture={(file) => handleReceiptFile(file)}
      />
    </>
  );
}
