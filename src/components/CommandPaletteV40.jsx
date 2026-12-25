import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  CirclePlus,
  CornerDownLeft,
  Eye,
  EyeOff,
  Moon,
  Palette,
  ReceiptText,
  Search,
  Sparkles,
  Sun,
  WalletCards,
  X,
  Zap,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { usePrivacy } from '../context/PrivacyContext';
import { loadAccessibleCategories, rupiah } from '../lib/financeDataV35';
import { buildTransactionRowFromPreset, HABIT_EVENTS, loadQuickPresets } from '../lib/habitsAndPresetsV39';
import { enqueueOfflineItem, isNetworkFailure } from '../lib/offlineQueue';
import { triggerAutoSheetsSync } from '../lib/googleSheetsSyncV38';
import { COMMAND_ROUTES, dispatchUiEvent, filterCommandItems, UI_EVENTS } from '../lib/uiEnhancementsV40';

export default function CommandPaletteV40() {
  const { user } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const { isStealth, toggleStealth } = usePrivacy();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [presets, setPresets] = useState(() => loadQuickPresets(user));
  const [wallets, setWallets] = useState([]);
  const [recentTx, setRecentTx] = useState([]);
  const [categories, setCategories] = useState([]);
  const [dataLoaded, setDataLoaded] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [loggingPresetId, setLoggingPresetId] = useState('');

  const inputRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    const syncPresets = () => setPresets(loadQuickPresets(user));
    syncPresets();
    window.addEventListener(HABIT_EVENTS.PRESETS_CHANGED, syncPresets);
    return () => window.removeEventListener(HABIT_EVENTS.PRESETS_CHANGED, syncPresets);
  }, [user?.id, user?.user_metadata?.quick_presets]);

  const closePalette = useCallback(() => {
    setOpen(false);
    setQuery('');
    setActiveIndex(0);
  }, []);

  const userId = user?.id;

  const fetchLookupData = useCallback(async () => {
    if (!userId || loadingData) return;
    setLoadingData(true);
    const [walletRes, catRes, txRes] = await Promise.all([
      supabase.from('wallets').select('id, name').eq('user_id', userId).order('created_at'),
      loadAccessibleCategories(supabase, userId),
      supabase
        .from('transactions')
        .select('id, amount, transaction_date, description, categories(name, type), wallets(name)')
        .eq('user_id', userId)
        .order('transaction_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(250),
    ]);
    if (!walletRes.error) setWallets(walletRes.data || []);
    if (!catRes.error) setCategories(catRes.data || []);
    if (!txRes.error) setRecentTx(txRes.data || []);
    setDataLoaded(true);
    setLoadingData(false);
  }, [userId, loadingData]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((prev) => !prev);
      } else if (event.key === 'Escape' && open) {
        event.preventDefault();
        closePalette();
      }
    };

    const onOpenEvent = () => setOpen(true);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener(UI_EVENTS.OPEN_COMMAND_PALETTE, onOpenEvent);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener(UI_EVENTS.OPEN_COMMAND_PALETTE, onOpenEvent);
    };
  }, [open, closePalette]);

  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
    setPresets(loadQuickPresets(user));
    if (!dataLoaded) {
      fetchLookupData();
    }
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [open, user, dataLoaded, fetchLookupData]);

  useEffect(() => {
    const invalidate = () => setDataLoaded(false);
    window.addEventListener(UI_EVENTS.TRANSACTIONS_CHANGED, invalidate);
    return () => window.removeEventListener(UI_EVENTS.TRANSACTIONS_CHANGED, invalidate);
  }, []);

  const handleQuickLogPreset = async (event, preset) => {
    event.stopPropagation();
    if (!user?.id || loggingPresetId) return;
    setLoggingPresetId(preset.id);

    let activeWallets = wallets;
    let activeCategories = categories;
    if (!dataLoaded) {
      const [wRes, cRes] = await Promise.all([
        supabase.from('wallets').select('id, name').eq('user_id', user.id),
        loadAccessibleCategories(supabase, user.id),
      ]);
      activeWallets = wRes.data || [];
      activeCategories = cRes.data || [];
      setWallets(activeWallets);
      setCategories(activeCategories);
    }

    const { row, error } = buildTransactionRowFromPreset({
      preset,
      userId: user.id,
      wallets: activeWallets,
      categories: activeCategories,
    });
    if (error || !row) {
      setLoggingPresetId('');
      toast.error(error || 'Template belum lengkap');
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      enqueueOfflineItem(user.id, { targetTable: 'transactions', rows: [row] });
      setLoggingPresetId('');
      toast.success(`Offline · "${preset.label}" masuk antrean lokal`);
      dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
      closePalette();
      return;
    }

    const { error: insertError } = await supabase.from('transactions').insert([row]);
    setLoggingPresetId('');
    if (insertError) {
      if (isNetworkFailure(insertError)) {
        enqueueOfflineItem(user.id, { targetTable: 'transactions', rows: [row] });
        toast.success(`Koneksi terputus · "${preset.label}" masuk antrean lokal`);
        dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
        closePalette();
        return;
      }
      toast.error(insertError.message || 'Gagal mencatat preset');
      return;
    }

    triggerAutoSheetsSync(supabase, user);
    dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
    toast.success(`"${preset.label}" dicatat · ${rupiah(row.amount)}`);
    closePalette();
  };

  const quickActions = useMemo(() => ([
    {
      id: 'act-quick-add',
      section: 'Aksi cepat',
      title: 'Catat Cepat (Bottom Sheet)',
      description: 'Input instan dengan chip nominal & kalkulator (shortcut N)',
      keywords: ['tambah', 'catat', 'baru', 'quick', 'kalkulator', 'cepat'],
      icon: CirclePlus,
      shortcut: 'N',
      run: () => {
        closePalette();
        window.setTimeout(() => dispatchUiEvent(UI_EVENTS.OPEN_QUICK_ADD), 40);
      },
    },
    {
      id: 'act-full-input',
      section: 'Aksi cepat',
      title: 'Catat Lengkap & Scan Struk OCR',
      description: 'Split transaksi, kamera struk, QRIS, dan lampiran WebP',
      keywords: ['scan', 'ocr', 'struk', 'qris', 'split', 'kamera'],
      icon: ReceiptText,
      run: () => {
        closePalette();
        navigate('/input');
      },
    },
    {
      id: 'act-toggle-theme',
      section: 'Aksi cepat',
      title: isDark ? 'Aktifkan Mode Terang' : 'Aktifkan Mode Gelap',
      description: 'Ganti pencahayaan antarmuka seketika',
      keywords: ['tema', 'dark', 'light', 'gelap', 'terang', 'malam'],
      icon: isDark ? Sun : Moon,
      run: () => {
        toggleTheme();
        closePalette();
      },
    },
    {
      id: 'act-toggle-stealth',
      section: 'Aksi cepat',
      title: isStealth ? 'Matikan Mode Privasi (Tampilkan Nominal)' : 'Aktifkan Mode Privasi (Sensor Nominal)',
      description: 'Sembunyikan semua angka Rupiah di layar (shortcut B)',
      keywords: ['privasi', 'stealth', 'sensor', 'hide', 'sembunyi'],
      icon: isStealth ? Eye : EyeOff,
      shortcut: 'B',
      run: () => {
        toggleStealth();
        closePalette();
      },
    },
    {
      id: 'act-appearance',
      section: 'Aksi cepat',
      title: 'Studio Tampilan & AMOLED Black',
      description: 'Pilih nuansa warna kaca, kerapatan, dan mode hemat blur',
      keywords: ['warna', 'amoled', 'accent', 'density', 'blur', 'profil'],
      icon: Palette,
      run: () => {
        closePalette();
        navigate('/profile');
      },
    },
  ]), [isDark, isStealth, toggleTheme, toggleStealth, closePalette, navigate]);

  const trimmedQuery = query.trim();

  const filteredActions = useMemo(
    () => filterCommandItems(quickActions, trimmedQuery),
    [quickActions, trimmedQuery]
  );

  const filteredPresets = useMemo(() => {
    const mapped = presets.map((preset) => ({
      id: `preset-${preset.id}`,
      section: 'Preset 1-klik',
      title: preset.label,
      description: `${preset.type === 'income' ? 'Pemasukan' : 'Pengeluaran'} · ${rupiah(preset.amount)}${preset.description ? ` · ${preset.description}` : ''}`,
      keywords: [preset.label, preset.description || '', ...(preset.tags || [])],
      preset,
      icon: Zap,
      run: () => {
        closePalette();
        navigate('/input', { state: { preset } });
      },
    }));
    return filterCommandItems(mapped, trimmedQuery).slice(0, trimmedQuery ? 6 : 4);
  }, [presets, trimmedQuery, closePalette, navigate]);

  const filteredRoutes = useMemo(() => {
    const mapped = COMMAND_ROUTES.map((route) => ({
      ...route,
      section: 'Navigasi',
      icon: ArrowRight,
      run: () => {
        closePalette();
        navigate(route.path);
      },
    }));
    return filterCommandItems(mapped, trimmedQuery).slice(0, trimmedQuery ? 12 : 10);
  }, [trimmedQuery, closePalette, navigate]);

  const matchedWallets = useMemo(() => {
    if (trimmedQuery.length < 2) return [];
    const term = trimmedQuery.toLowerCase();
    return wallets
      .filter((w) => String(w.name || '').toLowerCase().includes(term))
      .slice(0, 4)
      .map((w) => ({
        id: `wallet-${w.id}`,
        section: 'Dompet',
        title: w.name,
        description: 'Buka histori transaksi dompet ini di Laporan',
        icon: WalletCards,
        run: () => {
          closePalette();
          navigate(`/rekap?wallet=${w.id}`);
        },
      }));
  }, [wallets, trimmedQuery, closePalette, navigate]);

  const matchedTransactions = useMemo(() => {
    if (trimmedQuery.length < 2) return [];
    const term = trimmedQuery.toLowerCase();
    return recentTx
      .filter((tx) => (
        String(tx.description || '').toLowerCase().includes(term)
        || String(tx.categories?.name || '').toLowerCase().includes(term)
        || String(tx.wallets?.name || '').toLowerCase().includes(term)
      ))
      .slice(0, 5)
      .map((tx) => {
        const isIncome = tx.categories?.type === 'income';
        const label = tx.description || tx.categories?.name || 'Transaksi';
        return {
          id: `tx-${tx.id}`,
          section: 'Transaksi terbaru',
          title: label,
          description: `${tx.transaction_date} · ${tx.categories?.name || 'Lainnya'} · ${tx.wallets?.name || 'Manual'}`,
          amountLabel: `${isIncome ? '+' : '-'}${rupiah(tx.amount)}`,
          isIncome,
          icon: ReceiptText,
          run: () => {
            closePalette();
            navigate(`/rekap?q=${encodeURIComponent(tx.description || tx.categories?.name || trimmedQuery)}`);
          },
        };
      });
  }, [recentTx, trimmedQuery, closePalette, navigate]);

  const sections = useMemo(() => {
    const groups = [];
    if (filteredActions.length) groups.push({ title: 'Aksi cepat', items: filteredActions });
    if (filteredPresets.length) groups.push({ title: 'Preset 1-klik', items: filteredPresets });
    if (matchedWallets.length) groups.push({ title: 'Dompet cocok', items: matchedWallets });
    if (matchedTransactions.length) groups.push({ title: 'Transaksi cocok', items: matchedTransactions });
    if (filteredRoutes.length) groups.push({ title: 'Navigasi halaman', items: filteredRoutes });
    return groups;
  }, [filteredActions, filteredPresets, matchedWallets, matchedTransactions, filteredRoutes]);

  const flatItems = useMemo(() => sections.flatMap((group) => group.items), [sections]);

  useEffect(() => {
    setActiveIndex(0);
  }, [trimmedQuery]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const node = listRef.current.querySelector(`[data-cmd-index="${activeIndex}"]`);
    if (node && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, open]);

  const handleInputKeyDown = (event) => {
    if (!flatItems.length) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatItems.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      flatItems[activeIndex]?.run?.();
    }
  };

  let runningIndex = 0;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="fixed inset-0 z-[110] bg-slate-950/45 backdrop-blur-sm flex items-start justify-center p-3 sm:p-6 pt-[8vh] sm:pt-[12vh]"
          onClick={closePalette}
          role="dialog"
          aria-modal="true"
          aria-label="Command Palette Lar Finance"
        >
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.985 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            onClick={(e) => e.stopPropagation()}
            className="liquid-nav w-full max-w-2xl rounded-[1.85rem] overflow-hidden shadow-2xl border border-white/70 dark:border-white/15 flex flex-col max-h-[76dvh]"
          >
            {/* Search Input Header */}
            <div className="flex items-center gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-200/70 dark:border-white/10">
              <Search size={18} className="text-slate-400 shrink-0" aria-hidden="true" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleInputKeyDown}
                placeholder="Cari menu, transaksi, dompet, atau jalankan aksi…"
                className="flex-1 min-w-0 !bg-transparent !border-0 !shadow-none px-0 py-1 text-sm sm:text-[15px] font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none"
                aria-label="Cari perintah dan halaman"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="w-8 h-8 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white inline-flex items-center justify-center shrink-0"
                  aria-label="Bersihkan pencarian"
                >
                  <X size={15} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={closePalette}
                className="hidden sm:inline-flex items-center px-2 py-1 rounded-lg text-[10px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-900/[0.05] dark:bg-white/[0.06] border border-slate-200/60 dark:border-white/10 shrink-0"
              >
                ESC
              </button>
            </div>

            {/* Results */}
            <div ref={listRef} className="overflow-y-auto p-2.5 sm:p-3 space-y-4 custom-scrollbar">
              {flatItems.length === 0 ? (
                <div className="py-12 text-center">
                  <Sparkles size={22} className="mx-auto text-slate-300 dark:text-slate-600 mb-2" aria-hidden="true" />
                  <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    Tidak ada hasil untuk &ldquo;{query}&rdquo;
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    {loadingData ? 'Memuat transaksi terbaru…' : 'Coba kata kunci lain seperti budget, utang, sheets, atau amoled.'}
                  </p>
                </div>
              ) : (
                sections.map((group) => (
                  <div key={group.title}>
                    <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                      {group.title}
                    </p>
                    <div className="space-y-0.5">
                      {group.items.map((item) => {
                        const idx = runningIndex;
                        runningIndex += 1;
                        const active = idx === activeIndex;
                        const Icon = item.icon;
                        return (
                          <div
                            key={item.id}
                            data-cmd-index={idx}
                            onMouseEnter={() => setActiveIndex(idx)}
                            onClick={item.run}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                item.run();
                              }
                            }}
                            className={`w-full px-3 py-2.5 rounded-2xl flex items-center gap-3 cursor-pointer transition-colors ${
                              active
                                ? 'bg-slate-900/[0.07] dark:bg-white/[0.10] text-slate-950 dark:text-white'
                                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.05]'
                            }`}
                          >
                            <span
                              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                item.preset
                                  ? item.preset.type === 'income'
                                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-rose-500/12 text-rose-600 dark:text-rose-300'
                                  : 'bg-slate-900/[0.05] dark:bg-white/[0.06] text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              <Icon size={16} aria-hidden="true" />
                            </span>

                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold truncate">{item.title}</p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                {item.description}
                              </p>
                            </div>

                            {item.preset && (
                              <button
                                type="button"
                                disabled={loggingPresetId === item.preset.id}
                                onClick={(e) => handleQuickLogPreset(e, item.preset)}
                                className="shrink-0 px-2.5 py-1.5 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 text-[10px] font-semibold disabled:opacity-50"
                              >
                                {loggingPresetId === item.preset.id ? '…' : '1-klik'}
                              </button>
                            )}

                            {item.amountLabel && (
                              <span
                                className={`lf-money shrink-0 text-xs font-semibold ${
                                  item.isIncome ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-500'
                                }`}
                              >
                                {item.amountLabel}
                              </span>
                            )}

                            {item.shortcut && !item.preset && (
                              <kbd className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-900/[0.05] dark:bg-white/[0.06] border border-slate-200/70 dark:border-white/10 shrink-0">
                                {item.shortcut}
                              </kbd>
                            )}

                            {!item.preset && !item.amountLabel && !item.shortcut && active && (
                              <CornerDownLeft size={14} className="text-slate-400 shrink-0 hidden sm:block" aria-hidden="true" />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Footer Hints */}
            <div className="px-4 py-2.5 border-t border-slate-200/70 dark:border-white/10 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-3">
                <span>↑↓ pilih</span>
                <span>↵ buka</span>
                <span>Esc tutup</span>
              </div>
              <span>{loadingData ? 'Menyinkronkan pencarian…' : `${flatItems.length} item`}</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
