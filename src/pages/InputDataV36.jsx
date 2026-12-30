import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import {
  ArrowDownLeft,
  ArrowLeft,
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
  PlusCircle,
  ReceiptText,
  SplitSquareHorizontal,
  Tags,
  Trash2,
  Upload,
  WalletCards,
  WandSparkles,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { usePrivacy } from '../context/PrivacyContext';
import {
  calculateWalletBalances,
  computeCategoryFrequencies,
  fetchAllUserRows,
  findMatchingRule,
  loadAccessibleCategories,
  parseUserTagsInput,
  rupiah,
  withReceiptTag,
} from '../lib/financeDataV35';
import { enqueueOfflineItem, isNetworkFailure } from '../lib/offlineQueue';
import { triggerAutoSheetsSync } from '../lib/googleSheetsSyncV38';
import { HABIT_EVENTS, loadQuickPresets } from '../lib/habitsAndPresetsV39';
import { showDynamicIsland } from '../lib/iosMotionV42';
import { triggerCashflowPulse } from '../lib/iosSpatialV44';
import { recordMerchantMemory } from '../lib/merchantMemoryV42';
import { suggestSmartCategory } from '../lib/receiptScannerV38';
import { dispatchUiEvent, evaluateAmountExpression, UI_EVENTS } from '../lib/uiEnhancementsV40';
import { runPostSaveAutoShield } from '../lib/autoShieldRunnerV45';
import { computeAmountDisplayScale } from '../lib/iosCraftAndShieldV45';
import AmountCalculatorBarV40 from '../components/AmountCalculatorBarV40';
import CategoryIcon from '../components/CategoryIcon';
import NativeModalDialog from '../components/NativeModalDialog';
import LiveCameraModal from '../components/LiveCameraModal';
import QuickPresetsPanelV39 from '../components/QuickPresetsPanelV39';

const newSplitRow = () => ({ category_id: '', amount: '', label: '' });

export default function InputDataV36() {
  const { user } = useAuth();
  usePrivacy();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const initialNavPreset = location.state?.preset || null;
  const pendingPresetRef = useRef(initialNavPreset);
  const queryWalletRef = useRef(searchParams.get('wallet') || '');
  const queryType = searchParams.get('type');
  const queryScan = searchParams.get('scan') === '1';
  const lastTypeNavKeyRef = useRef(location.key);
  const lastScanNavKeyRef = useRef('');
  const amountInputRef = useRef(null);

  const [loading, setLoading] = useState(false);
  const [dataLoading, setDataLoading] = useState(true);
  const [type, setType] = useState(
    initialNavPreset?.type === 'income' || queryType === 'income' ? 'income' : 'expense'
  );
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [time, setTime] = useState('');
  const [description, setDescription] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedWallet, setSelectedWallet] = useState('');
  const [allCategories, setAllCategories] = useState([]);
  const [wallets, setWallets] = useState([]);
  const [presets, setPresets] = useState(() => loadQuickPresets(user));
  const [rules, setRules] = useState([]);
  const [historyTransactions, setHistoryTransactions] = useState([]);
  const [frequencies, setFrequencies] = useState({});
  const [showAll, setShowAll] = useState(false);
  const [categoryManual, setCategoryManual] = useState(false);
  const [walletManual, setWalletManual] = useState(() => Boolean(searchParams.get('wallet')));
  const [matchedRule, setMatchedRule] = useState(null);
  const [splitMode, setSplitMode] = useState(false);
  const [splits, setSplits] = useState([newSplitRow(), newSplitRow()]);

  const [scanningReceipt, setScanningReceipt] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [receiptData, setReceiptData] = useState(null);
  const [receiptZoomOpen, setReceiptZoomOpen] = useState(false);
  const [liveCameraOpen, setLiveCameraOpen] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  useEffect(() => {
    if (lastTypeNavKeyRef.current === location.key) return;
    lastTypeNavKeyRef.current = location.key;
    if (queryType === 'income' || queryType === 'expense') {
      setType(queryType);
      setSelectedCategory('');
      setCategoryManual(false);
      setMatchedRule(null);
    }
  }, [queryType, location.key]);

  useEffect(() => {
    if (!queryScan) return;
    if (lastScanNavKeyRef.current === location.key) return;
    lastScanNavKeyRef.current = location.key;
    setLiveCameraOpen(true);
  }, [queryScan, location.key]);

  const categories = useMemo(
    () => allCategories.filter((cat) => cat.type === type),
    [allCategories, type]
  );

  useEffect(() => {
    const syncPresets = () => setPresets(loadQuickPresets(user));
    syncPresets();
    window.addEventListener(HABIT_EVENTS.PRESETS_CHANGED, syncPresets);
    return () => window.removeEventListener(HABIT_EVENTS.PRESETS_CHANGED, syncPresets);
  }, [user?.id, user?.user_metadata?.quick_presets]);

  const applyPresetFields = useCallback((preset, availableWallets, availableCategories) => {
    if (!preset) return;
    setSplitMode(false);
    setMatchedRule(null);
    setCategoryManual(true);
    setAmount(preset.amount ? String(Math.round(Number(preset.amount))) : '');
    setDescription(preset.description || preset.label || '');
    setTagsText(Array.isArray(preset.tags) ? preset.tags.join(', ') : '');
    setTime(preset.includeCurrentTime !== false ? format(new Date(), 'HH:mm') : '');

    if (
      preset.wallet_id
      && availableWallets.some((wallet) => String(wallet.id) === String(preset.wallet_id))
    ) {
      setSelectedWallet(String(preset.wallet_id));
      setWalletManual(true);
    }

    const targetType = preset.type === 'income' ? 'income' : 'expense';
    if (
      preset.category_id
      && availableCategories.some(
        (cat) => String(cat.id) === String(preset.category_id) && cat.type === targetType
      )
    ) {
      setSelectedCategory(String(preset.category_id));
    } else {
      setSelectedCategory('');
    }
  }, []);

  const loadData = async (preserveCategory = false) => {
    if (!user) return;
    setDataLoading(true);
    const [categoryRes, walletRes, txRes, transferRes, adjustmentRes, ruleRes] = await Promise.all([
      loadAccessibleCategories(supabase, user.id),
      supabase.from('wallets').select('*').eq('user_id', user.id).order('created_at'),
      fetchAllUserRows(() =>
        supabase
          .from('transactions')
          .select('amount, wallet_id, category_id, description, transaction_date, created_at, categories(type)')
          .eq('user_id', user.id)
      ),
      fetchAllUserRows(() =>
        supabase
          .from('transfers')
          .select('amount, from_wallet_id, to_wallet_id, transfer_date, created_at')
          .eq('user_id', user.id)
      ),
      supabase
        .from('wallet_adjustments')
        .select('amount, wallet_id, adjustment_date, actual_balance, created_at')
        .eq('user_id', user.id),
      supabase
        .from('category_rules')
        .select('*')
        .eq('user_id', user.id)
        .eq('is_active', true)
        .order('priority')
        .order('created_at'),
    ]);

    const error =
      categoryRes.error
      || walletRes.error
      || txRes.error
      || transferRes.error
      || adjustmentRes.error
      || ruleRes.error;

    if (error) {
      toast.error(error.message || 'Gagal memuat form');
      setDataLoading(false);
      return;
    }

    const txData = txRes.data || [];
    const freq = computeCategoryFrequencies(txData);
    const loadedCategories = categoryRes.data || [];

    const calculated = calculateWalletBalances(
      walletRes.data || [],
      txData,
      transferRes.data || [],
      adjustmentRes.data || [],
    );

    setAllCategories(loadedCategories);
    setWallets(calculated);
    setRules(ruleRes.data || []);
    setHistoryTransactions(txData);
    setFrequencies(freq);

    if (pendingPresetRef.current) {
      const pending = pendingPresetRef.current;
      pendingPresetRef.current = null;
      applyPresetFields(pending, calculated, loadedCategories);
      toast.success(`Template "${pending.label}" diterapkan`);
    } else {
      if (!preserveCategory) {
        setSelectedCategory('');
        setCategoryManual(false);
        setMatchedRule(null);
      }
      const requestedWallet = queryWalletRef.current;
      queryWalletRef.current = '';
      setSelectedWallet((current) =>
        requestedWallet && calculated.some((wallet) => String(wallet.id) === String(requestedWallet))
          ? String(requestedWallet)
          : calculated.some((wallet) => String(wallet.id) === String(current))
            ? current
            : calculated[0]?.id || ''
      );
    }

    setDataLoading(false);
  };

  useEffect(() => { loadData(); }, [user?.id]);

  useEffect(() => {
    return () => {
      if (receiptData?.previewUrl) {
        URL.revokeObjectURL(receiptData.previewUrl);
      }
    };
  }, [receiptData?.previewUrl]);

  useEffect(() => {
    if (splitMode || categoryManual || dataLoading) return;
    const rule = findMatchingRule(rules, { type, description });
    if (rule && categories.some((item) => String(item.id) === String(rule.category_id))) {
      setSelectedCategory(rule.category_id);
      setMatchedRule(rule);
      if (!walletManual && rule.wallet_id && wallets.some((wallet) => String(wallet.id) === String(rule.wallet_id))) {
        setSelectedWallet(rule.wallet_id);
      }
      return;
    }

    setMatchedRule(null);
    if (!description.trim()) return;

    const smartCatId = suggestSmartCategory({
      text: description,
      type,
      categories,
      rules,
      historyTransactions,
      allowOtherFallback: false,
    });
    if (smartCatId) {
      setSelectedCategory(smartCatId);
    }
  }, [description, rules, type, splitMode, categoryManual, walletManual, categories, wallets, historyTransactions, dataLoading]);

  const sortedCategories = useMemo(
    () => [...categories].sort(
      (a, b) =>
        (frequencies[b.id] || 0) - (frequencies[a.id] || 0)
        || a.name.localeCompare(b.name)
    ),
    [categories, frequencies],
  );

  const visibleCategories = useMemo(() => {
    if (showAll) return sortedCategories;
    const topSix = sortedCategories.slice(0, 6);
    if (!selectedCategory || topSix.some((cat) => String(cat.id) === String(selectedCategory))) {
      return topSix;
    }
    const chosen = sortedCategories.find((cat) => String(cat.id) === String(selectedCategory));
    if (!chosen) return topSix;
    return topSix.length >= 6 ? [...topSix.slice(0, 5), chosen] : [...topSix, chosen];
  }, [showAll, sortedCategories, selectedCategory]);
  const selectedWalletData = wallets.find((wallet) => String(wallet.id) === String(selectedWallet));
  const selectedCategoryData = categories.find((category) => String(category.id) === String(selectedCategory));
  const amountEval = useMemo(() => evaluateAmountExpression(amount), [amount]);
  const numericAmount = amountEval.valid ? amountEval.value : 0;
  const formattedAmount = amountEval.isExpression
    ? amount
    : amount
      ? new Intl.NumberFormat('id-ID').format(amount.replace(/\D/g, ''))
      : '';
  const amountDisplayFontSize = computeAmountDisplayScale(formattedAmount || '0');

  const splitSum = splits.reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const splitDifference = numericAmount - splitSum;
  const splitsValid =
    splitMode
    && splits.length >= 2
    && splits.every((row) => row.category_id && Number(row.amount || 0) > 0)
    && splitSum === numericAmount;

  const previewAmount = numericAmount > 0
    ? `${type === 'expense' ? '-' : '+'}${rupiah(numericAmount)}`
    : rupiah(0);

  const canSubmit =
    numericAmount > 0
    && selectedWallet
    && !loading
    && !dataLoading
    && (splitMode ? splitsValid : Boolean(selectedCategory));

  const handleReceiptFile = useCallback(async (file) => {
    if (!file) return;
    setScanningReceipt(true);
    setScanProgress(8);

    try {
      const { scanReceiptFile } = await import('../lib/receiptScannerV38');
      const result = await scanReceiptFile(
        file,
        {
          wallets,
          categories: sortedCategories,
          rules,
          historyTransactions,
          fallbackDate: date,
        },
        (progress) => {
          setScanProgress(Math.max(12, Math.round(progress * 100)));
        },
      );

      setReceiptData((prev) => {
        if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
        return result;
      });

      if (result.ocrError) {
        toast('Foto struk terlampir. Teks belum terbaca otomatis, silakan isi nominal di form.', {
          duration: 3200,
        });
        return;
      }

      const parsed = result.parsed;
      if (parsed) {
        if (parsed.type && parsed.type !== type) {
          setType(parsed.type);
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
        if (!walletManual && parsed.matchedWalletId) {
          setSelectedWallet(parsed.matchedWalletId);
        }
        if (parsed.suggestedCategoryId && !splitMode && parsed.type === type) {
          setSelectedCategory(parsed.suggestedCategoryId);
          setCategoryManual(true);
        }

        if (parsed.amount > 0) {
          toast.success(
            `Struk terbaca · ${parsed.merchant ? `${parsed.merchant} · ` : ''}${rupiah(parsed.amount)}`
          );
        } else {
          toast('Struk terlampir, namun total nominal perlu dicek manual.');
        }
      }
    } catch (err) {
      toast.error(err?.message || 'Gagal memproses foto struk');
    } finally {
      setScanningReceipt(false);
      setScanProgress(0);
    }
  }, [wallets, sortedCategories, rules, historyTransactions, date, type, splitMode, walletManual]);

  useEffect(() => {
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
  }, [handleReceiptFile]);

  const applyReceiptSplitItems = () => {
    const items = receiptData?.parsed?.items || [];
    if (items.length < 2) return;

    const fallbackCatId = String(sortedCategories[0]?.id || '');
    const mappedRows = items.map((item) => ({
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
        category_id: fallbackCatId,
        amount: String(targetTotal - itemsTotal),
        label: 'Pajak / biaya lainnya',
      });
    } else if (targetTotal < itemsTotal && mappedRows.length > 0) {
      // Scale last row or update total so split validation succeeds cleanly.
      setAmount(String(itemsTotal));
    }

    setSplitMode(true);
    setSplits(mappedRows);
    toast.success(`${mappedRows.length} baris item struk dimasukkan ke Split Transaction`);
  };

  const clearReceipt = () => {
    if (receiptData?.previewUrl) {
      URL.revokeObjectURL(receiptData.previewUrl);
    }
    setReceiptData(null);
  };

  const applyPresetFromPanel = (preset) => {
    const nextType = preset?.type === 'income' ? 'income' : 'expense';
    if (nextType !== type) {
      setType(nextType);
    }
    applyPresetFields(preset, wallets, allCategories);
    toast.success(`Template "${preset.label}" diterapkan`);
  };

  const changeType = (nextType) => {
    setType(nextType);
    setCategoryManual(false);
    setMatchedRule(null);
    setSelectedCategory('');
    setSplitMode(false);
    setSplits([newSplitRow(), newSplitRow()]);
  };

  const toggleSplit = () => {
    setSplitMode((current) => {
      const next = !current;
      setMatchedRule(null);
      setCategoryManual(false);
      setSelectedCategory('');
      setSplits([newSplitRow(), newSplitRow()]);
      return next;
    });
  };

  const updateSplit = (index, patch) => {
    setSplits((current) => current.map((row, rowIndex) =>
      rowIndex === index ? { ...row, ...patch } : row
    ));
  };

  const removeSplit = (index) => {
    setSplits((current) => current.length <= 2 ? current : current.filter((_, rowIndex) => rowIndex !== index));
  };

  const resetFormFields = () => {
    setAmount('');
    setTime('');
    setDescription('');
    setTagsText('');
    setSplits([newSplitRow(), newSplitRow()]);
    clearReceipt();
  };

  const saveTransaction = async (keepOpen = false) => {
    const wallet = wallets.find((item) => String(item.id) === String(selectedWallet));

    if (amountEval.isExpression && !amountEval.valid) {
      return toast.error(amountEval.error || 'Rumus nominal belum valid');
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return toast.error('Nominal harus lebih dari 0');
    }
    if (!wallet) return toast.error('Pilih dompet yang valid');

    setLoading(true);

    let receiptRef = '';
    if (receiptData?.compressedBlob) {
      try {
        const { saveReceiptAttachment } = await import('../lib/receiptScannerV38');
        receiptRef = await saveReceiptAttachment(supabase, user.id, receiptData.compressedBlob);
      } catch {
        // Proceed without blocking transaction save if storage & IndexedDB are both unavailable.
      }
    }

    const finalTags = withReceiptTag(parseUserTagsInput(tagsText), receiptRef, time);
    let rowsToInsert = [];

    if (splitMode) {
      if (!splitsValid) {
        setLoading(false);
        return toast.error('Total pecahan harus sama persis dengan nominal transaksi');
      }

      const splitGroupId = crypto.randomUUID();
      rowsToInsert = splits.map((row) => {
        const baseDesc = description.trim() || 'Split transaction';
        const rowDesc = row.label ? `${baseDesc} · ${row.label}` : baseDesc;
        return {
          user_id: user.id,
          amount: Number(row.amount),
          transaction_date: date,
          description: rowDesc.slice(0, 180),
          category_id: Number(row.category_id),
          wallet_id: wallet.id,
          payment_method: wallet.name || 'Manual',
          split_group_id: splitGroupId,
          tags: finalTags,
        };
      });
    } else {
      const category = categories.find((item) => String(item.id) === String(selectedCategory));
      if (!category || category.type !== type) {
        setLoading(false);
        return toast.error('Pilih kategori yang valid');
      }

      rowsToInsert = [{
        user_id: user.id,
        amount: numericAmount,
        transaction_date: date,
        description: description.trim() || (type === 'expense' ? 'Pengeluaran' : 'Pemasukan'),
        category_id: category.id,
        wallet_id: wallet.id,
        payment_method: wallet.name || 'Manual',
        tags: finalTags,
      }];
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      enqueueOfflineItem(user.id, { targetTable: 'transactions', rows: rowsToInsert });
      const offlineAmount = rowsToInsert.reduce((s, r) => s + Number(r.amount || 0), 0);
      triggerCashflowPulse({
        type,
        amount: offlineAmount,
        walletId: rowsToInsert[0]?.wallet_id || null,
      });
      dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
      setLoading(false);
      toast.success('Offline · Disimpan ke antrean lokal & akan disinkronkan otomatis');
      if (keepOpen) {
        resetFormFields();
        setTimeout(() => document.getElementById('transaction-amount')?.focus(), 50);
      } else {
        navigate('/');
      }
      return;
    }

    let result;
    try {
      result = await supabase
        .from('transactions')
        .insert(rowsToInsert)
        .select('id, amount, description, wallet_id, category_id, transaction_date, created_at, tags');
    } catch (networkErr) {
      result = { error: networkErr };
    }

    setLoading(false);

    if (result?.error) {
      if (isNetworkFailure(result.error)) {
        enqueueOfflineItem(user.id, { targetTable: 'transactions', rows: rowsToInsert });
        const fallbackAmount = rowsToInsert.reduce((s, r) => s + Number(r.amount || 0), 0);
        triggerCashflowPulse({
          type,
          amount: fallbackAmount,
          walletId: rowsToInsert[0]?.wallet_id || null,
        });
        dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
        toast.success('Koneksi terputus · Disimpan ke antrean lokal & disinkronkan saat online');
        if (keepOpen) {
          resetFormFields();
        } else {
          navigate('/');
        }
        return;
      }
      return toast.error(result.error.message || 'Gagal menyimpan transaksi');
    }

    const insertedRow = Array.isArray(result?.data) ? result.data[0] : null;
    const savedRow = insertedRow || rowsToInsert[0];
    const savedTotal = splitMode
      ? rowsToInsert.reduce((s, r) => s + Number(r.amount || 0), 0)
      : Number(savedRow?.amount || 0);
    triggerCashflowPulse({
      type,
      amount: savedTotal,
      walletId: savedRow?.wallet_id || null,
    });
    triggerAutoSheetsSync(supabase, user);
    dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);

    if (!splitMode && savedRow?.description) {
      recordMerchantMemory(supabase, user.id, {
        description: savedRow.description,
        type,
        categoryId: savedRow.category_id,
        walletId: savedRow.wallet_id,
      }).catch(() => {
        // Non-blocking merchant learning
      });
    }

    showDynamicIsland({
      tone: type === 'income' ? 'income' : 'expense',
      title: splitMode
        ? `Split ${splits.length} kategori tersimpan`
        : savedRow?.description || (type === 'income' ? 'Pemasukan tersimpan' : 'Pengeluaran tersimpan'),
      subtitle: keepOpen
        ? 'Tersimpan · Silakan catat transaksi berikutnya'
        : (splitMode ? 'Tersimpan ke cashflow' : 'Dicatat & saldo diperbarui'),
      amount: savedTotal,
      type,
    });

    if (!splitMode && insertedRow?.id) {
      runPostSaveAutoShield({
        supabase,
        user,
        savedTx: { ...insertedRow, type },
      });
    }

    if (keepOpen) {
      resetFormFields();
      loadData(true);
      setTimeout(() => {
        document.getElementById('transaction-amount')?.focus();
      }, 50);
      return;
    }

    navigate('/');
  };

  const submit = (event) => {
    event.preventDefault();
    saveTransaction(false);
  };

  return (
    <main className="min-h-screen overflow-x-clip pb-32 md:pb-16 pt-8 md:pt-32 text-slate-900 dark:text-slate-100">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <header className="mb-7 md:mb-9 max-w-3xl">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-2 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white mb-4"
          >
            <ArrowLeft size={15} aria-hidden="true" /> Kembali
          </button>
          <h1 className="text-[2rem] md:text-[2.7rem] font-semibold tracking-[-0.04em]">Catat arus kas</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5">
            Scan foto struk belanja atau bukti QRIS/transfer, pecah multi-kategori, dan lampirkan foto bukti transaksi.
          </p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)] gap-6 lg:gap-8 items-start">
          <form onSubmit={submit} className="space-y-5 min-w-0 w-full">
            <QuickPresetsPanelV39
              variant="input"
              user={user}
              wallets={wallets}
              categories={allCategories}
              presets={presets}
              onPresetsChange={setPresets}
              onApplyToForm={applyPresetFromPanel}
              draftFromForm={{
                type,
                amount: numericAmount,
                wallet_id: selectedWallet,
                category_id: selectedCategory,
                description,
                tags: parseUserTagsInput(tagsText),
                includeCurrentTime: true,
              }}
              loadingData={dataLoading}
            />

            <section
              onDragOver={(event) => {
                event.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragActive(false);
                const droppedFile = event.dataTransfer?.files?.[0];
                if (droppedFile) handleReceiptFile(droppedFile);
              }}
              className={`liquid-nav rounded-[2.2rem] p-5 md:p-6 border transition ${
                dragActive
                  ? 'border-indigo-500 bg-indigo-500/[.06]'
                  : 'border-white/70 dark:border-white/10'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-indigo-500/12 text-indigo-600 dark:text-indigo-300 flex items-center justify-center shrink-0">
                    <ReceiptText size={20} aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-semibold">
                      Scan struk belanja atau bukti QRIS
                    </h2>
                    <p id="receipt-upload-hint" className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      Foto struk langsung lewat kamera live, pilih screenshot dari galeri, atau tekan <kbd className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-[11px] font-semibold">Ctrl+V</kbd>.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 shrink-0 w-full sm:w-auto">
                  <button
                    type="button"
                    disabled={scanningReceipt}
                    onClick={() => setLiveCameraOpen(true)}
                    className="min-h-[44px] px-3.5 py-2.5 rounded-2xl liquid-primary text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <Camera size={15} aria-hidden="true" />
                    <span>Kamera live</span>
                  </button>

                  <div
                    className={`lf-file-trigger min-h-[44px] px-3.5 py-2.5 rounded-2xl liquid-nav-pill text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-1.5 ${
                      scanningReceipt ? 'opacity-50 pointer-events-none' : ''
                    }`}
                  >
                    <input
                      id="receipt-file-input"
                      name="receiptFile"
                      type="file"
                      accept="image/*"
                      aria-label="Pilih foto struk atau screenshot dari perangkat"
                      aria-describedby="receipt-upload-hint"
                      disabled={scanningReceipt}
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) handleReceiptFile(file);
                        event.target.value = '';
                      }}
                      className="lf-file-overlay-input border-0"
                    />
                    <Upload size={15} aria-hidden="true" />
                    <span>{receiptData ? 'Ganti file' : 'Pilih galeri'}</span>
                  </div>
                </div>
              </div>

              {scanningReceipt && (
                <div className="mt-4 pt-4 border-t border-slate-200/70 dark:border-white/10">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
                    <span>Mengekstrak nominal, tanggal, dan daftar belanja…</span>
                    <span>{scanProgress}%</span>
                  </div>
                  <progress
                    value={scanProgress}
                    max={100}
                    className="w-full h-2 rounded-full overflow-hidden accent-indigo-600"
                  />
                </div>
              )}

              {receiptData && !scanningReceipt && (
                <div className="mt-4 pt-4 border-t border-slate-200/70 dark:border-white/10 flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => setReceiptZoomOpen(true)}
                      aria-label="Perbesar foto struk"
                      className="relative w-16 h-16 rounded-2xl overflow-hidden border border-slate-300/70 dark:border-white/15 shrink-0 group"
                    >
                      <img
                        src={receiptData.previewUrl}
                        alt="Pratinjau lampiran struk"
                        width={receiptData.width}
                        height={receiptData.height}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute inset-0 bg-slate-950/45 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white">
                        <Maximize2 size={14} aria-hidden="true" />
                      </span>
                    </button>

                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                        Lampiran bukti siap disimpan (WebP terkompresi)
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 truncate">
                        {receiptData.parsed?.merchant
                          ? `Merchant: ${receiptData.parsed.merchant}`
                          : 'Merchant dapat dilengkapi di kolom catatan'}
                        {receiptData.parsed?.items?.length >= 2
                          ? ` · ${receiptData.parsed.items.length} baris item terdeteksi`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {receiptData.parsed?.items?.length >= 2 && (
                      <button
                        type="button"
                        onClick={applyReceiptSplitItems}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <SplitSquareHorizontal size={14} aria-hidden="true" />
                        Pecah {receiptData.parsed.items.length} item ke Split
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={clearReceipt}
                      aria-label="Hapus lampiran struk"
                      className="min-h-[40px] px-3 py-2 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      Hapus
                    </button>
                  </div>
                </div>
              )}
            </section>

            <section
              className={`liquid-nav rounded-[2.3rem] p-5 md:p-6 transition-colors duration-200 ${
                type === 'expense'
                  ? 'bg-rose-500/[0.04] dark:bg-rose-500/[0.06]'
                  : 'bg-emerald-500/[0.045] dark:bg-emerald-500/[0.07]'
              }`}
            >
              <div className="grid grid-cols-2 gap-2 p-1.5 rounded-[1.35rem] bg-white/45 dark:bg-white/[.04] border border-white/65 dark:border-white/10">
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
                      onClick={() => changeType(key)}
                      className={`min-h-[44px] py-3 px-4 rounded-2xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
                        active
                          ? key === 'expense'
                            ? 'bg-rose-600 text-white shadow-sm'
                            : 'bg-emerald-600 text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Icon size={15} aria-hidden="true" /> {label}
                    </button>
                  );
                })}
              </div>

              <div className="pt-7 pb-3 text-center space-y-4 w-full min-w-0">
                <div>
                  <label
                    htmlFor="transaction-amount"
                    className={`text-[10px] font-semibold uppercase tracking-[0.16em] block mb-2.5 ${
                      type === 'expense'
                        ? 'text-rose-600 dark:text-rose-300'
                        : 'text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {type === 'expense'
                      ? 'Nominal Pengeluaran · uang keluar'
                      : 'Nominal Pemasukan · uang masuk'}
                  </label>
                  <div
                    onClick={() => amountInputRef.current?.focus?.()}
                    className="flex w-full max-w-full min-w-0 items-center justify-center gap-2 px-2 overflow-hidden cursor-text"
                  >
                    <span
                      aria-hidden="true"
                      className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full text-lg font-bold inline-flex items-center justify-center shrink-0 ${
                        type === 'expense'
                          ? 'bg-rose-500/14 text-rose-600 dark:text-rose-300'
                          : 'bg-emerald-500/14 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {type === 'expense' ? '−' : '+'}
                    </span>
                    <span
                      className={`text-base sm:text-lg font-semibold shrink-0 ${
                        type === 'expense'
                          ? 'text-rose-500/80 dark:text-rose-300/80'
                          : 'text-emerald-600/80 dark:text-emerald-300/80'
                      }`}
                    >
                      Rp
                    </span>
                    <div className="relative inline-flex items-center justify-center min-w-[2.2rem] max-w-[calc(100%-5.5rem)] overflow-hidden">
                      <span
                        aria-hidden="true"
                        style={{ fontSize: amountDisplayFontSize }}
                        className="invisible whitespace-pre px-1.5 font-semibold tracking-[-0.05em] leading-[1.15] tabular-nums pointer-events-none select-none truncate max-w-full"
                      >
                        {formattedAmount || '0'}
                      </span>
                      <input
                        ref={amountInputRef}
                        id="transaction-amount"
                        name="amount"
                        size={1}
                        autoFocus
                        inputMode="text"
                        autoComplete="off"
                        value={formattedAmount}
                        onChange={(e) => setAmount(e.target.value)}
                        placeholder="0"
                        style={{ fontSize: amountDisplayFontSize }}
                        className={`lf-amount-input absolute inset-0 w-full h-full min-w-0 text-center font-semibold tracking-[-0.05em] leading-[1.15] tabular-nums bg-transparent outline-none transition-[font-size] duration-150 ${
                          type === 'expense'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      />
                    </div>
                  </div>
                </div>

                <AmountCalculatorBarV40
                  rawInput={amount}
                  onRawInputChange={setAmount}
                  onCommitNumeric={(val) => setAmount(String(val))}
                  accentType={type}
                />
              </div>
            </section>

            <section className="liquid-nav rounded-[2.3rem] p-6 md:p-8 space-y-7">
              <div className="grid sm:grid-cols-2 gap-5">
                <div>
                  <label htmlFor="tx-date" className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                    <CalendarDays size={14} aria-hidden="true" /> Tanggal
                  </label>
                  <input
                    id="tx-date"
                    name="transactionDate"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full min-h-[48px] mt-2 rounded-2xl px-4 py-3 font-medium text-sm tabular-nums outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="tx-time" className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                    <Clock size={14} aria-hidden="true" /> Jam · opsional
                  </label>
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      id="tx-time"
                      name="transactionTime"
                      type="time"
                      value={time}
                      onChange={(e) => setTime(e.target.value)}
                      className="min-w-0 flex-1 min-h-[48px] rounded-2xl px-4 py-3 font-medium text-sm tabular-nums outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setTime(time ? '' : format(new Date(), 'HH:mm'))}
                      className={`min-h-[48px] px-3.5 rounded-2xl liquid-nav-pill text-xs font-semibold shrink-0 transition-colors ${
                        time
                          ? 'text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-300'
                          : 'text-indigo-600 dark:text-indigo-300'
                      }`}
                    >
                      {time ? 'Kosongkan' : 'Sekarang'}
                    </button>
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="tx-wallet" className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                    <WalletCards size={14} aria-hidden="true" /> Sumber dana
                  </label>
                  <select
                    id="tx-wallet"
                    name="walletId"
                    value={selectedWallet}
                    onChange={(e) => {
                      setSelectedWallet(e.target.value);
                      setWalletManual(true);
                    }}
                    className="w-full min-h-[48px] mt-2 rounded-2xl px-4 py-3 font-medium text-sm outline-none"
                  >
                    {wallets.map((wallet) => (
                      <option key={wallet.id} value={wallet.id}>
                        {wallet.name} · {rupiah(wallet.current_balance)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="tx-description" className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                  <NotebookPen size={14} aria-hidden="true" /> Catatan / merchant
                </label>
                <textarea
                  id="tx-description"
                  name="description"
                  rows={3}
                  maxLength={180}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Contoh: Pertamina, Indomaret, makan siang..."
                  className="w-full mt-2 rounded-2xl px-4 py-4 font-medium text-sm outline-none"
                />
              </div>

              <div>
                <label htmlFor="tx-tags" className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                  <Hash size={14} aria-hidden="true" /> Money tags · opsional
                </label>
                <input
                  id="tx-tags"
                  name="tags"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  aria-describedby="tx-tags-hint"
                  placeholder="kuliah, motor, liburanBandung"
                  className="w-full mt-2 rounded-2xl px-4 py-4 font-medium text-sm outline-none"
                />
                <p id="tx-tags-hint" className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Pisahkan dengan koma. Contoh: motor, mudik
                </p>
              </div>

              {!splitMode && matchedRule && (
                <div className="rounded-2xl bg-indigo-500/[.07] border border-indigo-500/15 p-4 flex gap-3">
                  <WandSparkles size={17} className="text-indigo-500 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">Auto-category aktif</p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                      Rule “{matchedRule.name || matchedRule.match_value}” memilih {selectedCategoryData?.name || 'kategori'}.
                      Kamu tetap bisa menggantinya manual.
                    </p>
                  </div>
                </div>
              )}

              <div className="rounded-[1.7rem] bg-white/30 dark:bg-white/[.025] border border-white/60 dark:border-white/10 p-4 flex items-center justify-between gap-4">
                <div className="flex gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-sky-500/10 text-sky-600 dark:text-sky-300 flex items-center justify-center shrink-0">
                    <SplitSquareHorizontal size={17} aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">Split transaction</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Satu pembayaran bisa dibagi ke beberapa kategori sekaligus.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleSplit}
                  aria-label="Aktifkan split transaction"
                  className={`w-12 h-7 rounded-full p-1 transition shrink-0 ${
                    splitMode ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-white/15'
                  }`}
                  aria-pressed={splitMode}
                >
                  <span className={`block w-5 h-5 rounded-full bg-white transition-transform ${splitMode ? 'translate-x-5' : ''}`} />
                </button>
              </div>

              {splitMode ? (
                <div>
                  <div className="flex items-center justify-between gap-3 mb-3">
                    <span className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                      <ListChecks size={14} aria-hidden="true" /> Pecahan kategori
                    </span>
                    <button
                      type="button"
                      onClick={() => setSplits((current) => [...current, newSplitRow()])}
                      className="min-h-[36px] px-2 text-xs font-semibold text-indigo-600 dark:text-indigo-300"
                    >
                      + Tambah baris
                    </button>
                  </div>

                  <div className="space-y-3">
                    {splits.map((row, index) => (
                      <div key={index} className="rounded-2xl bg-white/35 dark:bg-white/[.02] p-3 border border-slate-200/70 dark:border-white/10 space-y-2">
                        {row.label && (
                          <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">
                            Item struk: {row.label}
                          </p>
                        )}
                        <div className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_140px_auto] gap-2 items-center">
                          <select
                            aria-label={`Kategori pecahan ${index + 1}`}
                            value={row.category_id}
                            onChange={(e) => updateSplit(index, { category_id: e.target.value })}
                            className="col-span-2 sm:col-span-1 min-w-0 w-full rounded-2xl px-3 py-3 text-sm font-medium outline-none"
                          >
                            <option value="">Pilih kategori</option>
                            {sortedCategories.map((category) => (
                              <option key={category.id} value={category.id}>{category.name}</option>
                            ))}
                          </select>
                          <input
                            aria-label={`Nominal pecahan ${index + 1}`}
                            inputMode="numeric"
                            value={row.amount}
                            onChange={(e) => updateSplit(index, { amount: e.target.value.replace(/\D/g, '') })}
                            placeholder="Nominal"
                            className="min-w-0 rounded-2xl px-3 py-3 text-sm font-medium outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => removeSplit(index)}
                            disabled={splits.length <= 2}
                            className="w-11 h-11 rounded-xl text-slate-500 hover:text-rose-500 disabled:opacity-25 inline-flex items-center justify-center"
                            aria-label={`Hapus pecahan ${index + 1}`}
                          >
                            <MinusCircle size={17} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className={`mt-4 rounded-2xl p-4 text-xs font-medium ${
                    splitDifference === 0 && numericAmount > 0
                      ? 'bg-emerald-500/[.09] text-emerald-800 dark:text-emerald-300'
                      : 'bg-amber-500/[.09] text-amber-800 dark:text-amber-300'
                  }`}>
                    Total pecahan {rupiah(splitSum)}
                    {numericAmount > 0 && (
                      <span> · {splitDifference === 0 ? 'sudah pas dengan total nominal' : `selisih ${rupiah(Math.abs(splitDifference))}`}</span>
                    )}
                  </div>
                </div>
              ) : (
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                      <Tags size={14} aria-hidden="true" /> Kategori
                    </span>
                    <div className="flex items-center gap-3">
                      <Link to="/rules" className="text-xs font-medium text-indigo-600 dark:text-indigo-300">Atur rule</Link>
                      {sortedCategories.length > 6 && (
                        <button
                          type="button"
                          onClick={() => setShowAll((value) => !value)}
                          className="text-xs font-medium text-slate-500 dark:text-slate-400"
                        >
                          {showAll ? 'Ringkas' : 'Lihat semua'}
                        </button>
                      )}
                    </div>
                  </div>

                  {dataLoading ? (
                    <div className="p-6 text-center text-sm text-slate-500 dark:text-slate-400">Memuat daftar kategori…</div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {visibleCategories.map((category) => {
                        const active = String(selectedCategory) === String(category.id);
                        return (
                          <button
                            key={category.id}
                            type="button"
                            onClick={() => {
                              setSelectedCategory(category.id);
                              setCategoryManual(true);
                              setMatchedRule(null);
                            }}
                            className={`p-4 rounded-2xl border text-left transition ${
                              active
                                ? type === 'expense'
                                  ? 'border-rose-400/60 bg-rose-500/[.09]'
                                  : 'border-emerald-400/60 bg-emerald-500/[.09]'
                                : 'border-white/60 dark:border-white/10 bg-white/[.38] dark:bg-white/[.025]'
                            }`}
                          >
                            <div className={`w-10 h-10 rounded-xl flex items-center justify-center mb-3 ${
                              active
                                ? type === 'expense'
                                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                                  : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                                : 'bg-slate-500/[.08] text-slate-600 dark:text-slate-300'
                            }`}>
                              <CategoryIcon name={category.icon} size={18} />
                            </div>
                            <p className="font-semibold text-sm truncate">{category.name}</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                              Dipakai {frequencies[category.id] || 0}x
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div className="grid sm:grid-cols-2 gap-3 pt-2">
                <button
                  type="button"
                  disabled={!canSubmit}
                  onClick={() => saveTransaction(true)}
                  className="min-h-[48px] liquid-nav-pill rounded-2xl py-3.5 px-4 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 hover:bg-white/70 dark:hover:bg-white/10 transition disabled:opacity-40 inline-flex items-center justify-center gap-2"
                >
                  <PlusCircle size={16} aria-hidden="true" />
                  {loading ? 'Menyimpan…' : 'Simpan & Catat Lagi'}
                </button>

                <button
                  type="submit"
                  disabled={!canSubmit}
                  className={`min-h-[48px] rounded-2xl py-3.5 px-4 text-xs sm:text-sm font-semibold text-white disabled:opacity-40 inline-flex items-center justify-center gap-2 ${
                    type === 'expense' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-700 hover:bg-emerald-800'
                  }`}
                >
                  <Check size={16} aria-hidden="true" />
                  {loading
                    ? 'Menyimpan…'
                    : splitMode
                      ? `Simpan split (${splits.length})`
                      : `Simpan ${type === 'expense' ? 'Pengeluaran' : 'Pemasukan'}`}
                </button>
              </div>
            </section>
          </form>

          <aside className="lg:sticky lg:top-28 space-y-4 min-w-0 w-full">
            <section className="liquid-nav rounded-[2.2rem] p-6 md:p-7">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-[10px] uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">Preview transaksi</p>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${
                    type === 'expense'
                      ? 'bg-rose-500/12 text-rose-600 dark:text-rose-300'
                      : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {type === 'expense' ? 'Pengeluaran · Uang keluar' : 'Pemasukan · Uang masuk'}
                </span>
              </div>
              <p className={`lf-money text-3xl font-semibold mt-2 ${
                numericAmount === 0
                  ? 'text-slate-400'
                  : type === 'expense'
                    ? 'text-rose-500'
                    : 'text-emerald-600'
              }`}>
                {previewAmount}
              </p>

              <div className="mt-5 space-y-3 text-sm">
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500 dark:text-slate-400">Mode</span>
                  <span className="font-medium">{splitMode ? `Split ${splits.length} kategori` : 'Satu kategori'}</span>
                </div>
                {!splitMode && (
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500 dark:text-slate-400">Kategori</span>
                    <span className="font-medium">{selectedCategoryData?.name || 'Belum dipilih'}</span>
                  </div>
                )}
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500 dark:text-slate-400">Waktu</span>
                  <span className="font-medium tabular-nums">{date}{time ? ` · ${time}` : ''}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500 dark:text-slate-400">Dompet</span>
                  <span className="font-medium">{selectedWalletData?.name || 'Belum dipilih'}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500 dark:text-slate-400">Bukti struk</span>
                  <span className="font-medium">{receiptData ? 'Terlampir' : 'Tidak ada'}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500 dark:text-slate-400">Saldo saat ini</span>
                  <span className="lf-money font-medium">{selectedWalletData ? rupiah(selectedWalletData.current_balance) : '-'}</span>
                </div>
              </div>
            </section>

            {selectedWalletData && numericAmount > 0 && (
              <section className="liquid-nav rounded-[1.8rem] p-5">
                <p className="text-[10px] uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">Estimasi setelah transaksi</p>
                <p className={`lf-money text-2xl font-semibold mt-2 ${
                  selectedWalletData.current_balance + (type === 'income' ? numericAmount : -numericAmount) < 0
                    ? 'text-rose-500'
                    : ''
                }`}>
                  {rupiah(selectedWalletData.current_balance + (type === 'income' ? numericAmount : -numericAmount))}
                </p>
              </section>
            )}
          </aside>
        </div>
      </div>

      <LiveCameraModal
        open={liveCameraOpen}
        onClose={() => setLiveCameraOpen(false)}
        onCapture={(file) => handleReceiptFile(file)}
      />

      <NativeModalDialog
        open={receiptZoomOpen}
        onClose={() => setReceiptZoomOpen(false)}
        eyebrow="Lampiran transaksi"
        title={receiptData?.parsed?.merchant || 'Foto struk / bukti transaksi'}
        maxWidthClass="max-w-lg"
      >
        {receiptData?.previewUrl && (
          <img
            src={receiptData.previewUrl}
            alt="Foto struk transaksi ukuran penuh"
            width={receiptData.width}
            height={receiptData.height}
            className="w-full h-auto rounded-2xl border border-slate-200/60 dark:border-white/10"
          />
        )}
      </NativeModalDialog>
    </main>
  );
}
