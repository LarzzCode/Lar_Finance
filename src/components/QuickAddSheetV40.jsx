import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { format } from 'date-fns';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Clock,
  WalletCards,
  WandSparkles,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { usePrivacy } from '../context/PrivacyContext';
import {
  calculateWalletBalances,
  computeCategoryFrequencies,
  fetchAllUserRows,
  findMatchingRule,
  loadAccessibleCategories,
  rupiah,
  withReceiptTag,
} from '../lib/financeDataV35';
import { enqueueOfflineItem, isNetworkFailure } from '../lib/offlineQueue';
import { triggerAutoSheetsSync } from '../lib/googleSheetsSyncV38';
import { dispatchUiEvent, evaluateAmountExpression, UI_EVENTS } from '../lib/uiEnhancementsV40';
import AmountCalculatorBarV40 from './AmountCalculatorBarV40';
import CategoryIcon from './CategoryIcon';

const isEditableElement = (target) => {
  if (!target || typeof target !== 'object') return false;
  const tagName = String(target.tagName || '').toLowerCase();
  if (tagName === 'input' || tagName === 'textarea' || tagName === 'select') return true;
  return Boolean(target.isContentEditable);
};

export default function QuickAddSheetV40() {
  const { user } = useAuth();
  usePrivacy();
  const location = useLocation();
  const amountInputRef = useRef(null);

  const [open, setOpen] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [saving, setSaving] = useState(false);

  const [type, setType] = useState('expense');
  const [rawAmount, setRawAmount] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedWallet, setSelectedWallet] = useState('');
  const [description, setDescription] = useState('');
  const [includeCurrentTime, setIncludeCurrentTime] = useState(true);
  const [showAllCats, setShowAllCats] = useState(false);
  const [categoryManual, setCategoryManual] = useState(false);

  const [wallets, setWallets] = useState([]);
  const [allCategories, setAllCategories] = useState([]);
  const [rules, setRules] = useState([]);
  const [frequencies, setFrequencies] = useState({});
  const [matchedRule, setMatchedRule] = useState(null);

  const evalResult = useMemo(() => evaluateAmountExpression(rawAmount), [rawAmount]);
  const categories = useMemo(
    () => allCategories
      .filter((cat) => cat.type === type)
      .sort((a, b) => (frequencies[b.id] || 0) - (frequencies[a.id] || 0) || a.name.localeCompare(b.name)),
    [allCategories, type, frequencies]
  );

  const visibleCategories = showAllCats ? categories : categories.slice(0, 8);

  const userId = user?.id;

  const loadLookup = useCallback(async ({ silent = false } = {}) => {
    if (!userId) return;
    if (!silent) setLoadingData(true);

    const [catRes, walletRes, txRes, transferRes, adjRes, ruleRes] = await Promise.all([
      loadAccessibleCategories(supabase, userId),
      supabase.from('wallets').select('*').eq('user_id', userId).order('created_at'),
      fetchAllUserRows(() =>
        supabase
          .from('transactions')
          .select('amount, wallet_id, category_id, transaction_date, created_at, categories(type)')
          .eq('user_id', userId)
      ),
      fetchAllUserRows(() =>
        supabase
          .from('transfers')
          .select('amount, from_wallet_id, to_wallet_id, transfer_date, created_at')
          .eq('user_id', userId)
      ),
      supabase
        .from('wallet_adjustments')
        .select('amount, wallet_id, adjustment_date, actual_balance, created_at')
        .eq('user_id', userId),
      supabase
        .from('category_rules')
        .select('*')
        .eq('user_id', userId)
        .eq('is_active', true)
        .order('priority'),
    ]);

    if (!catRes.error) setAllCategories(catRes.data || []);
    if (!ruleRes.error) setRules(ruleRes.data || []);

    const txData = txRes.data || [];
    setFrequencies(computeCategoryFrequencies(txData));

    if (!walletRes.error) {
      const enriched = calculateWalletBalances(
        walletRes.data || [],
        txData,
        transferRes.data || [],
        adjRes.data || []
      );
      setWallets(enriched);
      setSelectedWallet((current) =>
        enriched.some((w) => String(w.id) === String(current))
          ? current
          : enriched[0]?.id ? String(enriched[0].id) : ''
      );
    }

    setLoadingData(false);
  }, [userId]);

  const closeSheet = useCallback(() => {
    setOpen(false);
  }, []);

  const resetForm = useCallback(() => {
    setRawAmount('');
    setDescription('');
    setMatchedRule(null);
    setCategoryManual(false);
    setSelectedCategory('');
  }, []);

  useEffect(() => {
    const onOpen = () => {
      if (location.pathname === '/input') {
        document.getElementById('transaction-amount')?.focus();
        return;
      }
      setOpen(true);
    };

    const onKeyDown = (event) => {
      if (event.key === 'Escape' && open) {
        event.preventDefault();
        closeSheet();
        return;
      }
      if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditableElement(event.target)) return;
      if (event.key === 'n' || event.key === 'N') {
        event.preventDefault();
        onOpen();
      }
    };

    window.addEventListener(UI_EVENTS.OPEN_QUICK_ADD, onOpen);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener(UI_EVENTS.OPEN_QUICK_ADD, onOpen);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [location.pathname, open, closeSheet]);

  useEffect(() => {
    if (!open) return;
    loadLookup({ silent: wallets.length > 0 && allCategories.length > 0 });
    const timer = window.setTimeout(() => {
      amountInputRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [open]);

  // Auto-match category rule from short description when user hasn't manually picked one.
  useEffect(() => {
    if (!open || categoryManual || !description.trim()) return;
    const rule = findMatchingRule(rules, { type, description });
    if (rule && categories.some((c) => String(c.id) === String(rule.category_id))) {
      setSelectedCategory(String(rule.category_id));
      setMatchedRule(rule);
      if (rule.wallet_id && wallets.some((w) => String(w.id) === String(rule.wallet_id))) {
        setSelectedWallet(String(rule.wallet_id));
      }
    } else {
      setMatchedRule(null);
    }
  }, [open, description, type, categoryManual, rules, categories, wallets]);

  const handleSwitchType = (nextType) => {
    setType(nextType);
    setSelectedCategory('');
    setCategoryManual(false);
    setMatchedRule(null);
    setShowAllCats(false);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!user?.id || saving) return;

    if (!evalResult.valid || evalResult.value <= 0) {
      toast.error(evalResult.error || 'Nominal harus lebih dari Rp 0');
      amountInputRef.current?.focus();
      return;
    }

    const wallet = wallets.find((w) => String(w.id) === String(selectedWallet));
    if (!wallet) {
      toast.error('Pilih dompet terlebih dahulu');
      return;
    }

    const category = categories.find((c) => String(c.id) === String(selectedCategory));
    if (!category) {
      toast.error('Pilih kategori transaksi');
      return;
    }

    const now = new Date();
    const txTime = includeCurrentTime ? format(now, 'HH:mm') : '';
    const row = {
      user_id: user.id,
      amount: evalResult.value,
      transaction_date: format(now, 'yyyy-MM-dd'),
      description: (description.trim() || category.name || (type === 'income' ? 'Pemasukan' : 'Pengeluaran')).slice(0, 180),
      category_id: category.id,
      wallet_id: wallet.id,
      payment_method: wallet.name || 'Manual',
      tags: withReceiptTag([], '', txTime),
    };

    setSaving(true);

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      enqueueOfflineItem(user.id, { targetTable: 'transactions', rows: [row] });
      setSaving(false);
      toast.success(`Offline · ${rupiah(row.amount)} masuk antrean lokal`);
      resetForm();
      dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
      closeSheet();
      return;
    }

    let result;
    try {
      result = await supabase.from('transactions').insert([row]);
    } catch (err) {
      result = { error: err };
    }

    setSaving(false);

    if (result?.error) {
      if (isNetworkFailure(result.error)) {
        enqueueOfflineItem(user.id, { targetTable: 'transactions', rows: [row] });
        toast.success(`Koneksi terputus · ${rupiah(row.amount)} masuk antrean lokal`);
        resetForm();
        dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
        closeSheet();
        return;
      }
      toast.error(result.error.message || 'Gagal menyimpan transaksi');
      return;
    }

    triggerAutoSheetsSync(supabase, user);
    dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
    toast.success(`Tercatat · ${category.name} · ${rupiah(row.amount)}`);
    resetForm();
    closeSheet();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-[105] bg-slate-950/45 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={closeSheet}
          role="dialog"
          aria-modal="true"
          aria-label="Catat transaksi cepat"
        >
          <motion.form
            onSubmit={handleSubmit}
            initial={{ opacity: 0, y: 36 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 36 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="lf-mobile-sheet liquid-nav w-full sm:max-w-lg rounded-t-[2rem] sm:rounded-[2rem] p-5 sm:p-6 max-h-[90dvh] overflow-y-auto shadow-2xl border border-white/75 dark:border-white/15"
          >
            {/* Mobile drag affordance */}
            <div className="sm:hidden w-10 h-1 rounded-full bg-slate-400/40 mx-auto mb-3" aria-hidden="true" />

            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Catat cepat</h2>
                <Link
                  to="/input"
                  onClick={closeSheet}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white mt-0.5"
                >
                  Form lengkap & Scan Struk <ArrowRight size={12} aria-hidden="true" />
                </Link>
              </div>
              <button
                type="button"
                onClick={closeSheet}
                className="w-9 h-9 rounded-full liquid-nav-pill flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0"
                aria-label="Tutup catat cepat"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            {/* Type switch */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/10 mb-4">
              {[
                { key: 'expense', label: 'Pengeluaran', icon: ArrowUpRight },
                { key: 'income', label: 'Pemasukan', icon: ArrowDownLeft },
              ].map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSwitchType(key)}
                  className={`min-h-[40px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                    type === key
                      ? 'liquid-primary text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Icon size={14} aria-hidden="true" /> {label}
                </button>
              ))}
            </div>

            {/* Amount input + inline calculator */}
            <div className="mb-4 text-center">
              <label htmlFor="quick-add-amount" className="sr-only">Nominal transaksi cepat</label>
              <div className="flex items-baseline justify-center gap-1.5 mb-2.5">
                <span className="text-base text-slate-400 font-medium">Rp</span>
                <input
                  ref={amountInputRef}
                  id="quick-add-amount"
                  inputMode="text"
                  autoComplete="off"
                  value={rawAmount}
                  onChange={(e) => setRawAmount(e.target.value)}
                  placeholder="0 atau 15k+5k"
                  className={`lf-amount-input w-full max-w-[280px] text-center text-[2.2rem] sm:text-[2.6rem] font-semibold tracking-[-0.04em] bg-transparent border-0 outline-none ${
                    type === 'expense' ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                />
              </div>

              <AmountCalculatorBarV40
                rawInput={rawAmount}
                onRawInputChange={setRawAmount}
                onCommitNumeric={(val) => setRawAmount(String(val))}
                accentType={type}
                compact
              />
            </div>

            {/* Categories */}
            <div className="mb-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] uppercase tracking-[0.14em] font-semibold text-slate-500 dark:text-slate-400">
                  Kategori
                </span>
                {categories.length > 8 && (
                  <button
                    type="button"
                    onClick={() => setShowAllCats((prev) => !prev)}
                    className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:underline"
                  >
                    {showAllCats ? 'Ringkas' : `Semua (${categories.length})`}
                  </button>
                )}
              </div>
              {loadingData && categories.length === 0 ? (
                <div className="h-12 rounded-2xl lf-shimmer bg-slate-200/50 dark:bg-white/[0.05]" />
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {visibleCategories.map((cat) => {
                    const active = String(selectedCategory) === String(cat.id);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setSelectedCategory(String(cat.id));
                          setCategoryManual(true);
                          setMatchedRule(null);
                        }}
                        className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 border transition ${
                          active
                            ? 'liquid-primary text-white border-transparent shadow-sm'
                            : 'bg-white/60 dark:bg-white/[0.04] border-slate-200/70 dark:border-white/10 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <CategoryIcon name={cat.icon} size={13} />
                        <span>{cat.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              {matchedRule && (
                <p className="mt-1.5 text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                  <WandSparkles size={12} aria-hidden="true" /> Auto-rule: &ldquo;{matchedRule.keyword}&rdquo;
                </p>
              )}
            </div>

            {/* Wallets */}
            <div className="mb-4">
              <span className="text-[10px] uppercase tracking-[0.14em] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mb-2">
                <WalletCards size={12} aria-hidden="true" /> Dompet
              </span>
              <div className="flex gap-1.5 overflow-x-auto pb-1 custom-scrollbar">
                {wallets.map((wallet) => {
                  const active = String(selectedWallet) === String(wallet.id);
                  return (
                    <button
                      key={wallet.id}
                      type="button"
                      onClick={() => setSelectedWallet(String(wallet.id))}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium shrink-0 border transition ${
                        active
                          ? 'liquid-primary text-white border-transparent'
                          : 'bg-white/60 dark:bg-white/[0.04] border-slate-200/70 dark:border-white/10 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {wallet.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Description + current time */}
            <div className="flex items-center gap-2 mb-5">
              <input
                type="text"
                maxLength={180}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Catatan singkat (mis. Kopi susu)"
                aria-label="Catatan transaksi"
                className="flex-1 min-w-0 min-h-[44px] rounded-2xl px-3.5 py-2.5 text-sm font-medium outline-none"
              />
              <button
                type="button"
                aria-pressed={includeCurrentTime}
                onClick={() => setIncludeCurrentTime((prev) => !prev)}
                title="Simpan jam saat ini"
                className={`min-h-[44px] px-3 rounded-2xl border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition ${
                  includeCurrentTime
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 border-transparent'
                    : 'liquid-nav-pill text-slate-600 dark:text-slate-300 border-slate-200/70 dark:border-white/10'
                }`}
              >
                <Clock size={14} aria-hidden="true" />
                <span className="hidden sm:inline">Jam</span>
              </button>
            </div>

            <button
              type="submit"
              disabled={saving || loadingData}
              className="liquid-primary w-full min-h-[48px] rounded-2xl text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-55"
            >
              <Check size={16} aria-hidden="true" />
              <span>
                {saving
                  ? 'Menyimpan…'
                  : evalResult.valid && evalResult.value > 0
                    ? `Simpan ${rupiah(evalResult.value)}`
                    : 'Simpan transaksi'}
              </span>
            </button>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
