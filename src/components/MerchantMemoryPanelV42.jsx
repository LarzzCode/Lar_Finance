import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { confirmDialog } from '../lib/confirmDialogV40';
import {
  deleteMerchantMemory,
  fetchMerchantMemories,
  recordMerchantMemory,
  toggleMerchantAutoApprove,
} from '../lib/merchantMemoryV42';

export default function MerchantMemoryPanelV42({ user, wallets = [], categories = [] }) {
  const userId = user?.id;
  const [memories, setMemories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [togglingId, setTogglingId] = useState('');
  const [adding, setAdding] = useState(false);

  const [newMerchant, setNewMerchant] = useState('');
  const [newType, setNewType] = useState('expense');
  const [newCategoryId, setNewCategoryId] = useState('');
  const [newWalletId, setNewWalletId] = useState('');

  const loadMemories = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    const { data, error } = await fetchMerchantMemories(supabase, userId);
    if (error) toast.error(error.message || 'Gagal memuat memori merchant');
    setMemories(data || []);
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    loadMemories();
  }, [loadMemories]);

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.type === newType),
    [categories, newType]
  );

  useEffect(() => {
    if (newCategoryId && !filteredCategories.some((c) => String(c.id) === String(newCategoryId))) {
      setNewCategoryId('');
    }
  }, [filteredCategories, newCategoryId]);

  const handleToggle = async (item) => {
    if (!userId || togglingId) return;
    const nextEnabled = !item.auto_approve;
    setTogglingId(item.id);
    const { error } = await toggleMerchantAutoApprove(supabase, userId, item.id, nextEnabled);
    setTogglingId('');
    if (error) {
      toast.error(error.message || 'Gagal mengubah status Auto-Approve');
      return;
    }
    setMemories((curr) =>
      curr.map((m) => (m.id === item.id ? { ...m, auto_approve: nextEnabled } : m))
    );
    toast.success(
      nextEnabled
        ? `Auto-Approve aktif untuk "${item.merchant_label}"`
        : `Auto-Approve dimatikan untuk "${item.merchant_label}"`
    );
  };

  const handleDelete = async (item) => {
    if (!userId) return;
    const ok = await confirmDialog({
      title: 'Hapus memori merchant?',
      message: `"${item.merchant_label}" akan dihapus dari daftar pembelajaran otomatis.`,
      confirmLabel: 'Hapus',
      cancelLabel: 'Batal',
      tone: 'danger',
    });
    if (!ok) return;

    const { error } = await deleteMerchantMemory(supabase, userId, item.id);
    if (error) {
      toast.error(error.message || 'Gagal menghapus memori merchant');
      return;
    }
    setMemories((curr) => curr.filter((m) => m.id !== item.id));
    toast.success('Memori merchant dihapus');
  };

  const handleAddTrusted = async (event) => {
    event.preventDefault();
    if (!userId || adding) return;
    const label = newMerchant.trim();
    if (label.length < 2) return toast.error('Nama merchant minimal 2 huruf');
    if (!newCategoryId) return toast.error('Pilih kategori default');
    if (!newWalletId) return toast.error('Pilih dompet default');

    setAdding(true);
    const { error } = await recordMerchantMemory(supabase, userId, {
      description: label,
      type: newType,
      categoryId: Number(newCategoryId),
      walletId: newWalletId,
      autoApprove: true,
    });
    setAdding(false);

    if (error) {
      toast.error(error.message || 'Gagal menambahkan merchant terpercaya');
      return;
    }
    toast.success(`"${label}" ditambahkan sebagai Merchant Terpercaya`);
    setNewMerchant('');
    loadMemories();
  };

  const trustedCount = memories.filter((m) => m.auto_approve).length;

  return (
    <section className="liquid-nav rounded-[2.2rem] p-5 sm:p-7 space-y-5" aria-labelledby="merchant-memory-heading">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
            <Sparkles size={18} aria-hidden="true" />
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-[0.15em] font-semibold text-slate-500 dark:text-slate-400">
              Self-Learning Automation
            </p>
            <h2 id="merchant-memory-heading" className="text-lg sm:text-xl font-semibold mt-0.5">
              Merchant Memory & Trusted Auto-Approve
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed max-w-2xl">
              Setiap kali kamu mencatat atau mengonfirmasi merchant, sistem otomatis mempelajari kategori & dompetnya. Aktifkan <strong>Auto-Approve</strong> agar notif bank/QRIS merchant tersebut langsung tercatat tanpa mampir antrean.
            </p>
          </div>
        </div>
        <span className="self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 shrink-0 tabular-nums">
          <ShieldCheck size={13} aria-hidden="true" />
          {trustedCount} dipercaya
        </span>
      </div>

      {/* Inline add trusted merchant */}
      <form
        onSubmit={handleAddTrusted}
        className="rounded-2xl bg-white/45 dark:bg-white/[.03] border border-slate-200/70 dark:border-white/10 p-4 space-y-3"
      >
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
          Tambah Merchant Terpercaya
        </p>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <input
            value={newMerchant}
            onChange={(e) => setNewMerchant(e.target.value)}
            placeholder="Contoh: Kopi Kenangan"
            className="min-h-[44px] rounded-xl px-3.5 text-xs font-medium outline-none"
          />
          <select
            value={newType}
            onChange={(e) => setNewType(e.target.value)}
            className="min-h-[44px] rounded-xl px-3 text-xs font-semibold outline-none"
          >
            <option value="expense">Pengeluaran</option>
            <option value="income">Pemasukan</option>
          </select>
          <select
            value={newCategoryId}
            onChange={(e) => setNewCategoryId(e.target.value)}
            className="min-h-[44px] rounded-xl px-3 text-xs font-semibold outline-none"
          >
            <option value="">Pilih kategori</option>
            {filteredCategories.map((c) => (
              <option key={c.id} value={String(c.id)}>{c.name}</option>
            ))}
          </select>
          <select
            value={newWalletId}
            onChange={(e) => setNewWalletId(e.target.value)}
            className="min-h-[44px] rounded-xl px-3 text-xs font-semibold outline-none"
          >
            <option value="">Pilih dompet</option>
            {wallets.map((w) => (
              <option key={w.id} value={String(w.id)}>{w.name}</option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          disabled={adding || !newMerchant.trim() || !newCategoryId || !newWalletId}
          className="liquid-primary min-h-[42px] px-4 rounded-xl text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45"
        >
          <Plus size={14} aria-hidden="true" />
          <span>{adding ? 'Menyimpan…' : 'Simpan & Aktifkan Auto-Approve'}</span>
        </button>
      </form>

      {/* Learned list */}
      {loading ? (
        <div className="space-y-2.5">
          {[1, 2].map((n) => (
            <div key={n} className="h-16 rounded-2xl bg-white/35 dark:bg-white/[.04] animate-pulse" />
          ))}
        </div>
      ) : !memories.length ? (
        <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
          Belum ada merchant yang dipelajari. Catat transaksi atau tambahkan merchant terpercaya di atas.
        </div>
      ) : (
        <div className="space-y-2.5">
          {memories.map((item) => (
            <article
              key={item.id}
              className="rounded-2xl bg-white/50 dark:bg-white/[.03] border border-slate-200/70 dark:border-white/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {item.merchant_label}
                  </p>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      item.tx_type === 'income'
                        ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-500/12 text-rose-600 dark:text-rose-300'
                    }`}
                  >
                    {item.tx_type === 'income' ? 'Masuk' : 'Keluar'}
                  </span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                    dipelajari {item.hit_count || 1}×
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  {item.categories?.name || 'Tanpa kategori'} · {item.wallets?.name || 'Auto dompet bank'}
                </p>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(item.auto_approve)}
                  disabled={togglingId === item.id}
                  onClick={() => handleToggle(item)}
                  className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  <span className="text-[11px]">{item.auto_approve ? 'Auto-Approve' : 'Tanya dulu'}</span>
                  <span
                    className={`w-10 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                      item.auto_approve ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                        item.auto_approve ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleDelete(item)}
                  aria-label={`Hapus memori ${item.merchant_label}`}
                  className="w-9 h-9 rounded-xl bg-rose-500/10 text-rose-500 inline-flex items-center justify-center hover:bg-rose-500/20 transition"
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
