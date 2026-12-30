import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowRightLeft,
  ArrowUpRight,
  Check,
  MoreHorizontal,
  Pencil,
  Plus,
  ReceiptText,
  Scale,
  ShieldCheck,
  Trash2,
  WalletCards,
  X,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { id } from 'date-fns/locale';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { usePrivacy } from '../context/PrivacyContext';
import { calculateWalletBalances, fetchAllUserRows, rupiah } from '../lib/financeDataV35';
import { triggerAutoSheetsSync } from '../lib/googleSheetsSyncV38';
import { confirmDialog } from '../lib/confirmDialogV40';
import {
  computeWalletAllocations,
  dispatchUiEvent,
  loadWalletStyles,
  resolveWalletVisual,
  saveWalletStyle,
  UI_EVENTS,
  WALLET_FINISHES,
} from '../lib/uiEnhancementsV40';
import AnimatedNumberV40 from '../components/AnimatedNumberV40';
import { WalletGridSkeletonV40 } from '../components/GlassSkeletonV40';

export default function DompetV35() {
  const { user } = useAuth();
  usePrivacy();
  const navigate = useNavigate();
  const [wallets, setWallets] = useState([]);
  const [allTransactions, setAllTransactions] = useState([]);
  const [allTransfers, setAllTransfers] = useState([]);
  const [walletStyles, setWalletStyles] = useState(() => loadWalletStyles(user?.id));
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editData, setEditData] = useState(null);
  const [selectedWalletHistory, setSelectedWalletHistory] = useState(null);
  const [historyFilter, setHistoryFilter] = useState('all'); // 'all' | 'in' | 'out' | 'transfer'
  const [highlightedWalletId, setHighlightedWalletId] = useState(null);
  const [openMenu, setOpenMenu] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: '', saldo_awal: '', finishId: 'auto' });

  useEffect(() => {
    setWalletStyles(loadWalletStyles(user?.id));
  }, [user?.id]);

  const userId = user?.id;

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!userId) return;
    if (!silent) setLoading(true);
    const [walletRes, txRes, transferRes, adjustmentRes] = await Promise.all([
      supabase.from('wallets').select('*').eq('user_id', userId).order('created_at'),
      fetchAllUserRows(() =>
        supabase
          .from('transactions')
          .select('id, amount, wallet_id, transaction_date, description, created_at, categories(name, type)')
          .eq('user_id', userId)
          .order('transaction_date', { ascending: false })
          .order('created_at', { ascending: false })
      ),
      fetchAllUserRows(() =>
        supabase
          .from('transfers')
          .select('id, amount, from_wallet_id, to_wallet_id, transfer_date, note, created_at')
          .eq('user_id', userId)
          .order('transfer_date', { ascending: false })
      ),
      supabase
        .from('wallet_adjustments')
        .select('amount, wallet_id, adjustment_date, actual_balance, created_at')
        .eq('user_id', userId),
    ]);
    const error = walletRes.error || txRes.error || transferRes.error || adjustmentRes.error;
    if (error) {
      toast.error(error.message || 'Gagal memuat dompet');
      setLoading(false);
      return;
    }
    const txData = txRes.data || [];
    const transferData = transferRes.data || [];
    setAllTransactions(txData);
    setAllTransfers(transferData);
    setWallets(calculateWalletBalances(walletRes.data || [], txData, transferData, adjustmentRes.data || []));
    setLoading(false);
  }, [userId]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const refresh = () => load({ silent: true });
    window.addEventListener(UI_EVENTS.TRANSACTIONS_CHANGED, refresh);
    return () => window.removeEventListener(UI_EVENTS.TRANSACTIONS_CHANGED, refresh);
  }, [load]);

  const summary = useMemo(() => wallets.reduce((acc, wallet) => ({
    balance: acc.balance + Number(wallet.current_balance || 0),
    totalIncome: acc.totalIncome + Number(wallet.total_income || 0),
    totalExpense: acc.totalExpense + Number(wallet.total_expense || 0),
    transferIn: acc.transferIn + Number(wallet.total_transfer_in || 0),
    transferOut: acc.transferOut + Number(wallet.total_transfer_out || 0),
  }), { balance: 0, totalIncome: 0, totalExpense: 0, transferIn: 0, transferOut: 0 }), [wallets]);

  const allocation = useMemo(
    () => computeWalletAllocations(wallets, walletStyles),
    [wallets, walletStyles]
  );

  const allocationMap = useMemo(() => {
    const map = new Map();
    allocation.segments.forEach((seg) => map.set(String(seg.id), seg.percent));
    return map;
  }, [allocation]);

  const walletHistoryItems = useMemo(() => {
    if (!selectedWalletHistory) return [];
    const wid = String(selectedWalletHistory.id);
    const walletMap = Object.fromEntries(wallets.map((w) => [String(w.id), w.name]));

    const txItems = allTransactions
      .filter((tx) => String(tx.wallet_id) === wid)
      .map((tx) => ({
        id: `tx-${tx.id}`,
        date: tx.transaction_date,
        createdAt: tx.created_at || tx.transaction_date,
        title: tx.description || tx.categories?.name || 'Transaksi',
        subtitle: tx.categories?.name || 'Kategori',
        amount: Number(tx.amount || 0),
        direction: tx.categories?.type === 'income' ? 'in' : 'out',
        kind: 'tx',
      }));

    const transferItems = allTransfers
      .filter((tr) => String(tr.from_wallet_id) === wid || String(tr.to_wallet_id) === wid)
      .map((tr) => {
        const isIncoming = String(tr.to_wallet_id) === wid;
        const otherName = isIncoming
          ? walletMap[String(tr.from_wallet_id)] || 'Dompet lain'
          : walletMap[String(tr.to_wallet_id)] || 'Dompet lain';
        return {
          id: `tr-${tr.id}`,
          date: tr.transfer_date,
          createdAt: tr.created_at || tr.transfer_date,
          title: tr.note || (isIncoming ? `Transfer dari ${otherName}` : `Transfer ke ${otherName}`),
          subtitle: isIncoming ? `Transfer masuk · dari ${otherName}` : `Transfer keluar · ke ${otherName}`,
          amount: Number(tr.amount || 0),
          direction: isIncoming ? 'in' : 'out',
          kind: 'transfer',
        };
      });

    const sorted = [...txItems, ...transferItems]
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));

    return sorted
      .filter((item) => {
        if (historyFilter === 'all') return true;
        if (historyFilter === 'transfer') return item.kind === 'transfer';
        if (historyFilter === 'in') return item.direction === 'in';
        if (historyFilter === 'out') return item.direction === 'out';
        return true;
      })
      .slice(0, 40);
  }, [selectedWalletHistory, allTransactions, allTransfers, wallets, historyFilter]);

  const openHistoryDrawer = (wallet) => {
    setHistoryFilter('all');
    setSelectedWalletHistory(wallet);
  };

  const openCreate = () => {
    setEditData(null);
    setForm({ name: '', saldo_awal: '', finishId: 'auto' });
    setModalOpen(true);
  };

  const openEdit = (wallet) => {
    setEditData(wallet);
    setForm({
      name: wallet.name || '',
      saldo_awal: String(wallet.saldo_awal ?? ''),
      finishId: walletStyles[String(wallet.id)] || 'auto',
    });
    setOpenMenu(null);
    setModalOpen(true);
  };

  const close = () => {
    setModalOpen(false);
    setEditData(null);
    setForm({ name: '', saldo_awal: '', finishId: 'auto' });
  };

  const save = async (event) => {
    event.preventDefault();
    const name = form.name.trim();
    const startingBalance = Number(form.saldo_awal || 0);
    if (!name) return toast.error('Nama dompet wajib diisi');
    if (!Number.isFinite(startingBalance)) return toast.error('Saldo awal tidak valid');
    setSaving(true);

    let result;
    if (editData) {
      result = await supabase
        .from('wallets')
        .update({ name, saldo_awal: startingBalance })
        .eq('id', editData.id)
        .eq('user_id', user.id);
      if (!result.error) {
        const nextStyles = saveWalletStyle(user.id, editData.id, form.finishId);
        setWalletStyles(nextStyles);
      }
    } else {
      result = await supabase
        .from('wallets')
        .insert([{ name, saldo_awal: startingBalance, user_id: user.id }])
        .select('id')
        .single();
      if (!result.error && result.data?.id) {
        const nextStyles = saveWalletStyle(user.id, result.data.id, form.finishId);
        setWalletStyles(nextStyles);
      }
    }

    setSaving(false);
    if (result.error) return toast.error(result.error.message);
    toast.success(editData ? 'Dompet diperbarui' : 'Dompet ditambahkan');
    triggerAutoSheetsSync(supabase, user);
    dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
    close();
    load({ silent: true });
  };

  const remove = async (wallet) => {
    setOpenMenu(null);
    const [txRes, transferOutRes, transferInRes, adjustmentRes, trashRes] = await Promise.all([
      supabase.from('transactions').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('wallet_id', wallet.id),
      supabase.from('transfers').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('from_wallet_id', wallet.id),
      supabase.from('transfers').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('to_wallet_id', wallet.id),
      supabase.from('wallet_adjustments').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('wallet_id', wallet.id),
      supabase.from('transaction_trash').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('wallet_id', wallet.id),
    ]);
    const error = txRes.error || transferOutRes.error || transferInRes.error || adjustmentRes.error || trashRes.error;
    if (error) return toast.error(error.message);
    const refs = (txRes.count || 0) + (transferOutRes.count || 0) + (transferInRes.count || 0) + (adjustmentRes.count || 0) + (trashRes.count || 0);
    if (refs > 0) return toast.error(`Dompet masih punya ${refs} histori transaksi/transfer dan tidak bisa dihapus.`);
    const ok = await confirmDialog({
      title: `Hapus dompet "${wallet.name}"?`,
      message: 'Dompet ini tidak memiliki histori transaksi dan akan dihapus permanen.',
      confirmLabel: 'Hapus',
      cancelLabel: 'Batal',
      tone: 'danger',
    });
    if (!ok) return;
    const { error: deleteError } = await supabase.from('wallets').delete().eq('id', wallet.id).eq('user_id', user.id);
    if (deleteError) return toast.error(deleteError.message);
    toast.success('Dompet dihapus');
    triggerAutoSheetsSync(supabase, user);
    dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
    load({ silent: true });
  };

  const previewVisual = resolveWalletVisual(form.name || 'Dompet', form.finishId);

  return (
    <main className="min-h-screen pb-32 md:pb-16 pt-8 md:pt-32 text-slate-900 dark:text-slate-100">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-5 mb-8">
          <div>
            <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-slate-400 mb-2">Wallet portfolio</p>
            <h1 className="text-[2rem] md:text-[2.6rem] font-semibold tracking-[-0.04em]">Dompet saya</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
              Pilih kartu dompet untuk membuka laci mutasi, atau ubah tampilan kartu lewat menu opsi.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/reconcile" className="liquid-nav min-h-[44px] inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-xs font-semibold">
              <Scale size={15} aria-hidden="true" /> Cocokkan saldo
            </Link>
            <Link to="/transfer" className="liquid-nav min-h-[44px] inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-xs font-semibold">
              <ArrowRightLeft size={15} aria-hidden="true" /> Transfer
            </Link>
            <button onClick={openCreate} className="liquid-primary min-h-[44px] inline-flex items-center justify-center gap-2 text-white rounded-2xl px-5 py-3 text-xs font-semibold">
              <Plus size={15} aria-hidden="true" /> Tambah dompet
            </button>
          </div>
        </header>

        <section className="grid lg:grid-cols-[1.25fr_.75fr] gap-4 mb-7">
          <div className="relative overflow-hidden rounded-[2.2rem] border border-white/10 bg-slate-950 text-white p-6 md:p-8 shadow-xl">
            <div className="relative flex flex-col justify-between h-full gap-6">
              <div>
                <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-slate-400 mb-2.5">Total saldo likuid</p>
                <p className={`lf-money text-4xl md:text-5xl font-semibold tracking-[-0.04em] ${summary.balance < 0 ? 'text-rose-300' : 'text-white'}`}>
                  {loading ? '…' : <AnimatedNumberV40 value={summary.balance} />}
                </p>
                <p className="text-xs text-slate-400 mt-2.5">
                  Dihitung kumulatif dari saldo awal, transaksi, transfer, dan rekonsiliasi.
                </p>
              </div>

              {/* Stacked Portfolio Allocation Bar */}
              {!loading && allocation.segments.length > 0 && (
                <div className="space-y-2.5 pt-4 border-t border-white/10">
                  <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.14em] text-slate-400">
                    <span>Distribusi saldo</span>
                    <span className="tabular-nums">{allocation.segments.length} dompet positif</span>
                  </div>
                  <div className="h-3 rounded-full overflow-hidden flex gap-0.5 bg-white/10" role="img" aria-label="Distribusi porsi saldo antar dompet">
                    {allocation.segments.map((seg) => {
                      const isActive = highlightedWalletId && String(highlightedWalletId) === String(seg.id);
                      return (
                        <button
                          key={seg.id}
                          type="button"
                          onMouseEnter={() => setHighlightedWalletId(seg.id)}
                          onMouseLeave={() => setHighlightedWalletId(null)}
                          onClick={() => {
                            const target = wallets.find((w) => String(w.id) === String(seg.id));
                            if (target) openHistoryDrawer(target);
                          }}
                          style={{
                            width: `${Math.max(seg.percent, 2.5)}%`,
                            backgroundColor: seg.barColor,
                          }}
                          title={`${seg.name}: ${seg.percent}% (${rupiah(seg.balance)})`}
                          aria-label={`${seg.name}: ${seg.percent}%`}
                          className={`h-full first:rounded-l-full last:rounded-r-full transition-all ${
                            isActive ? 'brightness-125' : highlightedWalletId ? 'opacity-50' : 'opacity-100'
                          }`}
                        />
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                    {allocation.segments.map((seg) => {
                      const isActive = highlightedWalletId && String(highlightedWalletId) === String(seg.id);
                      return (
                        <button
                          key={seg.id}
                          type="button"
                          onMouseEnter={() => setHighlightedWalletId(seg.id)}
                          onMouseLeave={() => setHighlightedWalletId(null)}
                          onClick={() => {
                            const target = wallets.find((w) => String(w.id) === String(seg.id));
                            if (target) openHistoryDrawer(target);
                          }}
                          className={`inline-flex items-center gap-1.5 text-[11px] font-medium transition-opacity ${
                            isActive ? 'text-white' : highlightedWalletId ? 'text-slate-400 opacity-50' : 'text-slate-300'
                          }`}
                        >
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: seg.barColor }} aria-hidden="true" />
                          <span>{seg.name}</span>
                          <span className="text-slate-400 tabular-nums">{seg.percent}%</span>
                        </button>
                      );
                    })}
                  </div>
                  {allocation.deficitTotal < 0 && (
                    <p className="text-[11px] text-rose-300">
                      Catatan: terdapat saldo defisit sebesar <span className="lf-money font-semibold">{rupiah(allocation.deficitTotal)}</span>.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="liquid-nav rounded-[1.8rem] p-5">
              <p className="text-[9px] font-medium uppercase tracking-[0.15em] text-emerald-600 dark:text-emerald-400">Total pemasukan</p>
              <p className="lf-money text-lg font-semibold mt-2 text-emerald-600 dark:text-emerald-400">
                {loading ? '…' : <AnimatedNumberV40 value={summary.totalIncome} prefix="+" />}
              </p>
            </div>
            <div className="liquid-nav rounded-[1.8rem] p-5">
              <p className="text-[9px] font-medium uppercase tracking-[0.15em] text-rose-500">Total pengeluaran</p>
              <p className="lf-money text-lg font-semibold mt-2 text-rose-500">
                {loading ? '…' : <AnimatedNumberV40 value={summary.totalExpense} prefix="-" />}
              </p>
            </div>
            <div className="col-span-2 liquid-nav rounded-[1.8rem] p-5 flex gap-3">
              <ShieldCheck size={18} className="text-slate-700 dark:text-slate-200 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold text-sm">Safe wallet guard</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  Dompet dengan histori transaksi atau transfer tetap terlindungi dari penghapusan tidak sengaja.
                </p>
              </div>
            </div>
          </div>
        </section>

        {loading ? (
          <WalletGridSkeletonV40 />
        ) : !wallets.length ? (
          <div className="liquid-nav rounded-[2rem] py-16 text-center">
            <WalletCards size={30} className="mx-auto text-slate-300 dark:text-slate-600 mb-4" aria-hidden="true" />
            <p className="font-semibold">Belum ada dompet.</p>
            <button onClick={openCreate} className="mt-4 text-sm font-semibold text-slate-800 dark:text-slate-200 underline underline-offset-4">+ Tambah dompet pertama</button>
          </div>
        ) : (
          <section className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {wallets.map((wallet, index) => {
              const visual = resolveWalletVisual(wallet.name, walletStyles[String(wallet.id)]);
              const sharePct = allocationMap.get(String(wallet.id)) || 0;
              const isHighlighted = highlightedWalletId && String(highlightedWalletId) === String(wallet.id);

              return (
                <motion.article
                  key={wallet.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.03, duration: 0.22 }}
                  onClick={() => openHistoryDrawer(wallet)}
                  onMouseEnter={() => setHighlightedWalletId(wallet.id)}
                  onMouseLeave={() => setHighlightedWalletId(null)}
                  style={{ background: visual.cardBg }}
                  className={`rounded-[2rem] p-6 relative cursor-pointer text-white border transition-all duration-200 hover:-translate-y-0.5 group shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_16px_40px_rgba(15,23,42,0.16)] ${
                    isHighlighted ? 'border-white/50' : 'border-white/15'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-10 h-10 rounded-2xl bg-white/12 border border-white/15 flex items-center justify-center font-semibold text-sm uppercase shrink-0">
                        {wallet.name?.charAt(0) || 'W'}
                      </span>
                      <div className="min-w-0">
                        <span className="inline-block text-[9px] font-semibold uppercase tracking-[0.16em] px-2 py-0.5 rounded-md bg-white/12 text-white/85">
                          {visual.badge}
                        </span>
                        <p className="text-sm font-semibold text-white truncate mt-1">{wallet.name}</p>
                      </div>
                    </div>

                    <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => setOpenMenu((current) => current === wallet.id ? null : wallet.id)}
                        className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition text-white"
                        aria-label={`Opsi dompet ${wallet.name}`}
                      >
                        <MoreHorizontal size={18} aria-hidden="true" />
                      </button>
                      <AnimatePresence>
                        {openMenu === wallet.id && (
                          <motion.div
                            initial={{ opacity: 0, y: -6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -6 }}
                            className="absolute right-0 top-11 z-20 w-44 rounded-2xl p-1.5 bg-slate-900/95 backdrop-blur-xl border border-white/15 text-slate-100 shadow-2xl"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenu(null);
                                navigate(`/rekap?wallet=${wallet.id}`);
                              }}
                              className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-medium hover:bg-white/10"
                            >
                              <ReceiptText size={14} aria-hidden="true" /> Buka di Laporan
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(wallet)}
                              className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-medium hover:bg-white/10"
                            >
                              <Pencil size={14} aria-hidden="true" /> Edit & warna kartu
                            </button>
                            <button
                              type="button"
                              onClick={() => remove(wallet)}
                              className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-medium text-rose-300 hover:bg-rose-500/20"
                            >
                              <Trash2 size={14} aria-hidden="true" /> Hapus aman
                            </button>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>

                  <div className="mt-6">
                    <div className="flex items-center justify-between gap-2 text-[10px] uppercase tracking-[0.14em] text-white/65">
                      <span>Saldo saat ini</span>
                      {wallet.current_balance > 0 && <span className="tabular-nums">{sharePct}% porsi</span>}
                    </div>
                    <p className={`lf-money text-2xl md:text-[1.7rem] font-semibold tracking-[-0.03em] mt-1 ${wallet.current_balance < 0 ? 'text-rose-300' : 'text-white'}`}>
                      {rupiah(wallet.current_balance)}
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 mt-5 pt-4 border-t border-white/12">
                    <div>
                      <p className="text-[9px] uppercase tracking-wider text-white/55">Tf masuk</p>
                      <p className="lf-money text-[11px] font-semibold text-emerald-300 mt-0.5 truncate">+{rupiah(wallet.total_transfer_in)}</p>
                    </div>
                    <div>
                      <p className="text-[9px] uppercase tracking-wider text-white/55">Tf keluar</p>
                      <p className="lf-money text-[11px] font-semibold text-white/80 mt-0.5 truncate">-{rupiah(wallet.total_transfer_out)}</p>
                    </div>
                    <div>
                      <p className="text-[9px] uppercase tracking-wider text-white/55">Audit</p>
                      <p className="text-[11px] font-semibold mt-0.5 text-white/90">
                        {wallet.latest_reconciliation ? 'Cocok' : 'Belum'}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3.5 pt-3 border-t border-white/10 flex items-center justify-between text-[11px] font-semibold text-white/85">
                    <span>Lihat mutasi dompet</span>
                    <ArrowRight size={13} className="group-hover:translate-x-1 transition-transform" aria-hidden="true" />
                  </div>
                </motion.article>
              );
            })}
          </section>
        )}
      </div>

      {/* Slide-over Drawer (Desktop) / Bottom Sheet (Mobile) for Mutasi Dompet */}
      <AnimatePresence>
        {selectedWalletHistory && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-[95] flex items-end sm:items-stretch sm:justify-end bg-slate-950/40 backdrop-blur-sm"
            onClick={() => setSelectedWalletHistory(null)}
            role="dialog"
            aria-modal="true"
            aria-label={`Mutasi dompet ${selectedWalletHistory.name}`}
          >
            <motion.aside
              initial={{ y: 40, x: 0, opacity: 0.9 }}
              animate={{ y: 0, x: 0, opacity: 1 }}
              exit={{ y: 40, x: 0, opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="lf-mobile-sheet liquid-nav w-full sm:max-w-md sm:h-full rounded-t-[2rem] sm:rounded-none sm:rounded-l-[2rem] p-6 md:p-7 max-h-[88dvh] sm:max-h-full flex flex-col border-l border-white/20 shadow-2xl"
            >
              <div className="sm:hidden w-10 h-1 rounded-full bg-slate-400/40 mx-auto mb-3" aria-hidden="true" />

              <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200/70 dark:border-white/10">
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-[0.16em] text-slate-400">Mutasi dompet</p>
                  <h2 className="text-xl font-semibold mt-0.5 truncate">{selectedWalletHistory.name}</h2>
                  <p className="lf-money text-sm font-semibold text-slate-700 dark:text-slate-200 mt-0.5">
                    Saldo: {rupiah(selectedWalletHistory.current_balance)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedWalletHistory(null)}
                  className="liquid-nav-pill w-9 h-9 rounded-full flex items-center justify-center shrink-0"
                  aria-label="Tutup mutasi dompet"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5 my-4">
                <div className="rounded-2xl bg-emerald-500/8 border border-emerald-500/15 p-3.5">
                  <p className="text-[10px] uppercase tracking-wider text-emerald-700 dark:text-emerald-300">Total Masuk</p>
                  <p className="lf-money text-sm font-semibold mt-1 text-emerald-700 dark:text-emerald-300">
                    +{rupiah(Number(selectedWalletHistory.total_income || 0) + Number(selectedWalletHistory.total_transfer_in || 0))}
                  </p>
                </div>
                <div className="rounded-2xl bg-rose-500/8 border border-rose-500/15 p-3.5">
                  <p className="text-[10px] uppercase tracking-wider text-rose-600 dark:text-rose-300">Total Keluar</p>
                  <p className="lf-money text-sm font-semibold mt-1 text-rose-600 dark:text-rose-300">
                    -{rupiah(Number(selectedWalletHistory.total_expense || 0) + Number(selectedWalletHistory.total_transfer_out || 0))}
                  </p>
                </div>
              </div>

              {/* Direction Filter Pills */}
              <div className="flex flex-wrap gap-1.5 mb-3">
                {[
                  { id: 'all', label: 'Semua' },
                  { id: 'in', label: 'Masuk' },
                  { id: 'out', label: 'Keluar' },
                  { id: 'transfer', label: 'Transfer' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={historyFilter === opt.id}
                    onClick={() => setHistoryFilter(opt.id)}
                    className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-semibold transition ${
                      historyFilter === opt.id
                        ? 'liquid-primary text-white shadow-sm'
                        : 'liquid-nav-pill text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-slate-200/60 dark:divide-white/10 pr-1 custom-scrollbar">
                {walletHistoryItems.length === 0 ? (
                  <div className="py-12 text-center text-sm text-slate-400">
                    Tidak ada mutasi untuk filter ini.
                  </div>
                ) : (
                  walletHistoryItems.map((item) => {
                    const isIncoming = item.direction === 'in';
                    return (
                      <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            item.kind === 'transfer'
                              ? 'bg-sky-500/12 text-sky-700 dark:text-sky-300'
                              : isIncoming
                                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                : 'bg-rose-500/12 text-rose-500'
                          }`}>
                            {item.kind === 'transfer' ? (
                              <ArrowRightLeft size={15} aria-hidden="true" />
                            ) : isIncoming ? (
                              <ArrowUpRight size={16} aria-hidden="true" />
                            ) : (
                              <ArrowDownRight size={16} aria-hidden="true" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold truncate">{item.title}</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {item.date ? format(parseISO(item.date), 'd MMM yyyy', { locale: id }) : '-'} · {item.subtitle}
                            </p>
                          </div>
                        </div>
                        <p className={`lf-money text-sm font-semibold shrink-0 pl-2 ${
                          isIncoming ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-500'
                        }`}>
                          {isIncoming ? '+' : '-'}{rupiah(item.amount)}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="pt-4 mt-4 border-t border-slate-200/70 dark:border-white/10 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedWalletHistory(null)}
                  className="h-11 rounded-2xl bg-slate-900/[0.05] dark:bg-white/[0.06] text-xs font-semibold"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={() => navigate(`/rekap?wallet=${selectedWalletHistory.id}`)}
                  className="liquid-primary h-11 rounded-2xl text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  Filter di Laporan <ArrowRight size={14} aria-hidden="true" />
                </button>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal Buat / Edit Dompet + Card Finish Picker */}
      <AnimatePresence>
        {modalOpen && (
          <div className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/40 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 30 }}
              className="lf-mobile-sheet liquid-nav w-full max-w-md rounded-t-[2rem] sm:rounded-[2rem] p-6 md:p-7"
            >
              <div className="flex items-center justify-between mb-5">
                <div>
                  <p className="text-lg font-semibold">{editData ? 'Edit dompet' : 'Dompet baru'}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Saldo awal menjadi titik awal perhitungan kumulatif.</p>
                </div>
                <button onClick={close} className="w-9 h-9 rounded-full liquid-nav-pill flex items-center justify-center" aria-label="Tutup modal dompet">
                  <X size={17} aria-hidden="true" />
                </button>
              </div>

              {/* Live card finish preview */}
              <div
                style={{ background: previewVisual.cardBg }}
                className="rounded-2xl p-4 text-white mb-5 border border-white/15 flex items-center justify-between"
              >
                <div>
                  <span className="text-[9px] uppercase tracking-[0.16em] text-white/70">{previewVisual.badge}</span>
                  <p className="text-sm font-semibold mt-0.5">{form.name.trim() || 'Nama dompet'}</p>
                </div>
                <span className="text-[11px] font-medium text-white/75">{previewVisual.label}</span>
              </div>

              <form onSubmit={save} className="space-y-4">
                <label className="block">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">Nama dompet</span>
                  <input
                    autoFocus
                    required
                    maxLength={40}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="BCA, Tunai, SeaBank, GoPay..."
                    className="w-full mt-2 rounded-2xl px-4 py-3.5 font-medium outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">Saldo awal</span>
                  <input
                    required
                    type="number"
                    value={form.saldo_awal}
                    onChange={(e) => setForm({ ...form, saldo_awal: e.target.value })}
                    placeholder="0"
                    className="w-full mt-2 rounded-2xl px-4 py-3.5 font-medium outline-none"
                  />
                </label>

                <div>
                  <span className="text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-2">
                    Warna kartu virtual
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      aria-pressed={form.finishId === 'auto'}
                      onClick={() => setForm({ ...form, finishId: 'auto' })}
                      className={`min-h-[34px] px-3 rounded-xl text-[11px] font-semibold border transition ${
                        form.finishId === 'auto'
                          ? 'liquid-primary text-white border-transparent'
                          : 'liquid-nav-pill text-slate-700 dark:text-slate-200 border-slate-200/70 dark:border-white/10'
                      }`}
                    >
                      Otomatis
                    </button>
                    {WALLET_FINISHES.map((finish) => {
                      const active = form.finishId === finish.id;
                      return (
                        <button
                          key={finish.id}
                          type="button"
                          aria-pressed={active}
                          aria-label={finish.label}
                          title={finish.label}
                          onClick={() => setForm({ ...form, finishId: finish.id })}
                          style={{ background: finish.cardBg }}
                          className={`w-8 h-8 rounded-xl border flex items-center justify-center text-white transition ${
                            active ? 'border-white ring-2 ring-slate-900 dark:ring-white scale-105' : 'border-white/20 opacity-85 hover:opacity-100'
                          }`}
                        >
                          {active && <Check size={14} strokeWidth={2.5} aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2">
                  <button type="button" onClick={close} className="h-12 rounded-2xl bg-slate-900/[0.05] dark:bg-white/[0.06] font-medium text-sm">
                    Batal
                  </button>
                  <button disabled={saving} className="liquid-primary h-12 rounded-2xl text-white font-semibold text-sm disabled:opacity-60">
                    {saving ? 'Menyimpan…' : 'Simpan'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </main>
  );
}
