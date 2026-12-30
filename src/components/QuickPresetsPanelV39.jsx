import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bookmark,
  Check,
  Clock,
  Pencil,
  Plus,
  Trash2,
  Zap,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { parseUserTagsInput, rupiah } from '../lib/financeDataV35';
import {
  buildTransactionRowFromPreset,
  MAX_QUICK_PRESETS,
  saveQuickPresets,
} from '../lib/habitsAndPresetsV39';
import { enqueueOfflineItem, isNetworkFailure } from '../lib/offlineQueue';
import { triggerAutoSheetsSync } from '../lib/googleSheetsSyncV38';
import { dispatchUiEvent, UI_EVENTS } from '../lib/uiEnhancementsV40';
import CategoryIcon from './CategoryIcon';
import NativeModalDialog from './NativeModalDialog';

const emptyDraft = (wallets = [], categories = []) => {
  const defaultType = 'expense';
  const defaultCat = categories.find((c) => c.type === defaultType);
  return {
    id: '',
    label: '',
    type: defaultType,
    amount: '',
    wallet_id: wallets[0]?.id ? String(wallets[0].id) : '',
    category_id: defaultCat?.id ? String(defaultCat.id) : '',
    description: '',
    tagsText: '',
    includeCurrentTime: true,
  };
};

export default function QuickPresetsPanelV39({
  variant = 'home',
  user,
  wallets = [],
  categories = [],
  presets = [],
  onPresetsChange,
  onTransactionLogged,
  onApplyToForm,
  draftFromForm = null,
  loadingData = false,
}) {
  const uid = useId();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [draft, setDraft] = useState(() => emptyDraft(wallets, categories));
  const [formError, setFormError] = useState('');
  const [savingPreset, setSavingPreset] = useState(false);
  const [loggingId, setLoggingId] = useState('');

  const typedCategories = useMemo(
    () => categories.filter((c) => c.type === draft.type),
    [categories, draft.type]
  );

  const openCreateModal = (prefill = null) => {
    const base = emptyDraft(wallets, categories);
    if (prefill) {
      const nextType = prefill.type === 'income' ? 'income' : 'expense';
      const validWallet = wallets.some((w) => String(w.id) === String(prefill.wallet_id))
        ? String(prefill.wallet_id)
        : base.wallet_id;
      const validCat = categories.some((c) => String(c.id) === String(prefill.category_id) && c.type === nextType)
        ? String(prefill.category_id)
        : String(categories.find((c) => c.type === nextType)?.id || '');
      const cleanDesc = String(prefill.description || '').trim();
      setDraft({
        id: '',
        label: String(prefill.label || cleanDesc || '').slice(0, 48),
        type: nextType,
        amount: prefill.amount ? String(Math.round(Number(prefill.amount))) : '',
        wallet_id: validWallet,
        category_id: validCat,
        description: cleanDesc,
        tagsText: Array.isArray(prefill.tags)
          ? prefill.tags.join(', ')
          : String(prefill.tagsText || ''),
        includeCurrentTime: prefill.includeCurrentTime !== false,
      });
    } else {
      setDraft(base);
    }
    setEditingId('');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (preset) => {
    setDraft({
      id: preset.id,
      label: preset.label || '',
      type: preset.type === 'income' ? 'income' : 'expense',
      amount: preset.amount ? String(Math.round(Number(preset.amount))) : '',
      wallet_id: preset.wallet_id ? String(preset.wallet_id) : (wallets[0]?.id ? String(wallets[0].id) : ''),
      category_id: preset.category_id ? String(preset.category_id) : '',
      description: preset.description || '',
      tagsText: Array.isArray(preset.tags) ? preset.tags.join(', ') : '',
      includeCurrentTime: preset.includeCurrentTime !== false,
    });
    setEditingId(preset.id);
    setFormError('');
    setModalOpen(true);
  };

  const handleDraftTypeChange = (nextType) => {
    if (nextType === draft.type) return;
    const stillValid = categories.some(
      (c) => String(c.id) === String(draft.category_id) && c.type === nextType
    );
    const fallbackCat = categories.find((c) => c.type === nextType);
    setDraft((prev) => ({
      ...prev,
      type: nextType,
      category_id: stillValid ? prev.category_id : (fallbackCat?.id ? String(fallbackCat.id) : ''),
    }));
  };

  const handleSavePreset = async (event) => {
    event.preventDefault();
    const numericAmt = Number(draft.amount || 0);
    if (!draft.label.trim()) {
      setFormError('Nama tombol template wajib diisi.');
      return;
    }
    if (!Number.isFinite(numericAmt) || numericAmt <= 0) {
      setFormError('Nominal template harus lebih dari Rp 0.');
      return;
    }
    if (!draft.wallet_id || !wallets.some((w) => String(w.id) === String(draft.wallet_id))) {
      setFormError('Pilih dompet yang valid.');
      return;
    }
    if (!draft.category_id || !typedCategories.some((c) => String(c.id) === String(draft.category_id))) {
      setFormError('Pilih kategori yang sesuai.');
      return;
    }
    if (!editingId && presets.length >= MAX_QUICK_PRESETS) {
      setFormError(`Maksimal ${MAX_QUICK_PRESETS} template agar tetap ringkas.`);
      return;
    }

    setSavingPreset(true);
    setFormError('');

    const candidate = {
      id: editingId || undefined,
      label: draft.label.trim().slice(0, 48),
      type: draft.type,
      amount: Math.round(numericAmt),
      wallet_id: String(draft.wallet_id),
      category_id: String(draft.category_id),
      description: draft.description.trim().slice(0, 180) || draft.label.trim().slice(0, 48),
      tags: parseUserTagsInput(draft.tagsText),
      includeCurrentTime: Boolean(draft.includeCurrentTime),
    };

    const nextList = editingId
      ? presets.map((item) => (item.id === editingId ? { ...candidate, id: editingId } : item))
      : [...presets, candidate];

    const saved = await saveQuickPresets(supabase, user, nextList);
    onPresetsChange?.(saved);
    setSavingPreset(false);
    setModalOpen(false);
    toast.success(editingId ? 'Template diperbarui' : 'Template 1-klik disimpan');
  };

  const handleDeletePreset = async (targetId) => {
    if (!targetId) return;
    setSavingPreset(true);
    const nextList = presets.filter((item) => item.id !== targetId);
    const saved = await saveQuickPresets(supabase, user, nextList);
    onPresetsChange?.(saved);
    setSavingPreset(false);
    setModalOpen(false);
    toast.success('Template dihapus');
  };

  const handleOneClickLog = async (preset) => {
    if (!user?.id || loggingId) return;
    const { row, error: buildError } = buildTransactionRowFromPreset({
      preset,
      userId: user.id,
      wallets,
      categories,
      now: new Date(),
    });

    if (buildError || !row) {
      toast.error(buildError || 'Template perlu diperbarui.');
      openEditModal(preset);
      return;
    }

    setLoggingId(preset.id);

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      enqueueOfflineItem(user.id, { targetTable: 'transactions', rows: [row] });
      dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
      setLoggingId('');
      toast.success(`Offline · "${preset.label}" masuk antrean lokal`);
      return;
    }

    let insertError = null;
    try {
      const res = await supabase.from('transactions').insert([row]);
      insertError = res.error;
    } catch (networkErr) {
      insertError = networkErr;
    }

    setLoggingId('');

    if (insertError) {
      if (isNetworkFailure(insertError)) {
        enqueueOfflineItem(user.id, { targetTable: 'transactions', rows: [row] });
        dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
        toast.success(`Koneksi terputus · "${preset.label}" masuk antrean lokal`);
        return;
      }
      toast.error(insertError.message || 'Gagal mencatat transaksi dari template');
      return;
    }

    triggerAutoSheetsSync(supabase, user);
    dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
    toast.success(`${preset.label} · ${rupiah(row.amount)} tercatat`);
    onTransactionLogged?.();
  };

  const numericDraftAmt = Number(draft.amount || 0);
  const formattedDraftAmt = numericDraftAmt > 0 ? new Intl.NumberFormat('id-ID').format(numericDraftAmt) : '';
  const draftCanSaveFromForm = Boolean(draftFromForm && Number(draftFromForm.amount || 0) > 0);

  return (
    <>
      {variant === 'input' ? (
        <section className="liquid-nav rounded-[2rem] p-4 sm:p-5 border border-white/70 dark:border-white/10">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
                <Bookmark size={15} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
                  Template cepat
                </h2>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                  Isi form otomatis untuk transaksi rutin harianmu.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openCreateModal(draftCanSaveFromForm ? draftFromForm : null)}
                className="min-h-[44px] px-3.5 py-2 rounded-2xl liquid-nav-pill text-xs font-semibold text-indigo-700 dark:text-indigo-300 inline-flex items-center gap-1.5"
              >
                <Plus size={14} aria-hidden="true" />
                <span>{draftCanSaveFromForm ? 'Simpan form jadi template' : 'Buat template'}</span>
              </button>
            </div>
          </div>

          {presets.length === 0 ? (
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Belum ada template. Isi transaksi seperti Bensin atau Makan Siang lalu simpan agar lain kali cukup 1 tap.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {presets.map((preset) => {
                const cat = categories.find((c) => String(c.id) === String(preset.category_id));
                const income = preset.type === 'income';
                return (
                  <div
                    key={preset.id}
                    className="inline-flex max-w-full items-center rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white/70 dark:bg-white/[.04] overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => onApplyToForm?.(preset)}
                      className="min-h-[44px] min-w-0 px-3 py-2 text-left inline-flex items-center gap-2 hover:bg-white dark:hover:bg-white/[.08] transition"
                    >
                      <CategoryIcon name={cat?.icon} size={15} className={`shrink-0 ${income ? 'text-emerald-700 dark:text-emerald-300' : 'text-indigo-600 dark:text-indigo-300'}`} />
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {preset.label}
                      </span>
                      <span className={`lf-money shrink-0 text-xs font-semibold tabular-nums ${income ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-300'}`}>
                        {rupiah(preset.amount)}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(preset)}
                      aria-label={`Edit template ${preset.label}`}
                      className="min-h-[44px] w-11 inline-flex items-center justify-center border-l border-slate-200/80 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white"
                    >
                      <Pencil size={13} aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <section className="liquid-nav rounded-[2.2rem] p-5 md:p-6 mb-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
                <Zap size={18} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-[0.15em] text-slate-600 dark:text-slate-300">Quick presets</p>
                <h2 className="text-lg sm:text-xl font-semibold mt-0.5">Catat 1-klik</h2>
              </div>
            </div>

            <button
              type="button"
              disabled={loadingData || presets.length >= MAX_QUICK_PRESETS}
              onClick={() => openCreateModal(null)}
              className="min-h-[44px] px-4 py-2 rounded-2xl liquid-nav-pill text-xs font-semibold text-indigo-700 dark:text-indigo-300 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Plus size={15} aria-hidden="true" />
              <span>Tambah template</span>
            </button>
          </div>

          {loadingData ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {[1, 2].map((skeleton) => (
                <div key={skeleton} className="h-28 rounded-2xl bg-white/40 dark:bg-white/[.04] animate-pulse" />
              ))}
            </div>
          ) : presets.length === 0 ? (
            <div className="rounded-[1.6rem] border border-slate-200/80 dark:border-white/10 bg-white/55 dark:bg-white/[.03] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Belum ada template transaksi rutin
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                  Simpan transaksi harian seperti Bensin, Makan Siang, atau Parkir agar bisa langsung tercatat dengan 1 klik.
                </p>
              </div>
              <button
                type="button"
                onClick={() => openCreateModal(null)}
                className="min-h-[44px] px-4 py-2.5 rounded-2xl liquid-primary text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shrink-0"
              >
                <Plus size={15} aria-hidden="true" />
                <span>Buat template pertama</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {presets.map((preset) => {
                const cat = categories.find((c) => String(c.id) === String(preset.category_id));
                const wallet = wallets.find((w) => String(w.id) === String(preset.wallet_id));
                const income = preset.type === 'income';
                const busy = loggingId === preset.id;

                return (
                  <article
                    key={preset.id}
                    className="rounded-[1.6rem] border border-slate-200/80 dark:border-white/10 bg-white/65 dark:bg-white/[.035] p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                          income
                            ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-500/12 text-rose-600 dark:text-rose-300'
                        }`}>
                          <CategoryIcon
                            name={cat?.icon}
                            fallback={income ? ArrowDownLeft : ArrowUpRight}
                            size={17}
                          />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {preset.label}
                          </h3>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate mt-0.5">
                            {cat?.name || 'Kategori perlu dicek'} · {wallet?.name || 'Dompet'}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => openEditModal(preset)}
                        aria-label={`Edit template ${preset.label}`}
                        title="Edit template"
                        className="w-11 h-11 rounded-xl liquid-nav-pill inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white shrink-0"
                      >
                        <Pencil size={14} aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex items-end justify-between gap-2 pt-1">
                      <div>
                        <p className={`lf-money text-lg font-semibold tabular-nums ${
                          income ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-400'
                        }`}>
                          {income ? '+' : '-'}{rupiah(preset.amount)}
                        </p>
                        {preset.includeCurrentTime && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 mt-0.5">
                            <Clock size={11} aria-hidden="true" />
                            <span>Otomatis isi jam sekarang</span>
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <Link
                          to="/input"
                          state={{ preset }}
                          className="min-h-[44px] px-3 rounded-xl liquid-nav-pill text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center"
                        >
                          Ubah
                        </Link>
                        <button
                          type="button"
                          disabled={Boolean(loggingId)}
                          onClick={() => handleOneClickLog(preset)}
                          className={`min-h-[44px] px-3.5 rounded-xl text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 ${
                            income ? 'bg-emerald-700 hover:bg-emerald-800' : 'bg-indigo-600 hover:bg-indigo-700'
                          }`}
                        >
                          <Check size={14} aria-hidden="true" />
                          <span>{busy ? 'Menyimpan…' : 'Catat'}</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      <NativeModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit template 1-klik' : 'Buat template 1-klik'}
        subtitle="Simpan transaksi harian agar cukup 1 tap dari Dashboard atau form Catat."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSavePreset} noValidate className="space-y-4">
          <div
            role="group"
            aria-label="Jenis template transaksi"
            className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-slate-100/90 dark:bg-white/[.04] border border-slate-200/70 dark:border-white/10"
          >
            {[
              ['expense', 'Pengeluaran', ArrowUpRight],
              ['income', 'Pemasukan', ArrowDownLeft],
            ].map(([key, label, Icon]) => {
              const active = draft.type === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleDraftTypeChange(key)}
                  className={`min-h-[44px] py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                    active
                      ? key === 'expense'
                        ? 'bg-white dark:bg-slate-800 text-rose-600 dark:text-rose-300 shadow-sm'
                        : 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Icon size={14} aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor={`${uid}-label`} className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                Nama tombol template
              </label>
              <input
                id={`${uid}-label`}
                type="text"
                maxLength={48}
                required
                value={draft.label}
                onChange={(e) => setDraft((prev) => ({ ...prev, label: e.target.value }))}
                placeholder="Contoh: Bensin Motor"
                className="w-full min-h-[48px] rounded-2xl px-4 py-3 text-sm font-medium outline-none"
              />
            </div>

            <div>
              <label htmlFor={`${uid}-amount`} className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                Nominal (Rp)
              </label>
              <input
                id={`${uid}-amount`}
                inputMode="numeric"
                required
                value={formattedDraftAmt}
                onChange={(e) => setDraft((prev) => ({ ...prev, amount: e.target.value.replace(/\D/g, '') }))}
                placeholder="30.000"
                className="w-full min-h-[48px] rounded-2xl px-4 py-3 text-sm font-semibold tabular-nums outline-none"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor={`${uid}-wallet`} className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                Sumber dana
              </label>
              <select
                id={`${uid}-wallet`}
                value={draft.wallet_id}
                onChange={(e) => setDraft((prev) => ({ ...prev, wallet_id: e.target.value }))}
                className="w-full min-h-[48px] rounded-2xl px-4 py-3 text-sm font-medium outline-none"
              >
                <option value="">Pilih dompet</option>
                {wallets.map((wallet) => (
                  <option key={wallet.id} value={wallet.id}>
                    {wallet.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor={`${uid}-category`} className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                Kategori
              </label>
              <select
                id={`${uid}-category`}
                value={draft.category_id}
                onChange={(e) => setDraft((prev) => ({ ...prev, category_id: e.target.value }))}
                className="w-full min-h-[48px] rounded-2xl px-4 py-3 text-sm font-medium outline-none"
              >
                <option value="">Pilih kategori</option>
                {typedCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor={`${uid}-desc`} className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              Catatan transaksi · opsional
            </label>
            <input
              id={`${uid}-desc`}
              type="text"
              maxLength={180}
              value={draft.description}
              onChange={(e) => setDraft((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Kosongkan untuk samakan dengan nama template"
              className="w-full min-h-[48px] rounded-2xl px-4 py-3 text-sm font-medium outline-none"
            />
          </div>

          <div>
            <label htmlFor={`${uid}-tags`} className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              Money tags · opsional
            </label>
            <input
              id={`${uid}-tags`}
              type="text"
              value={draft.tagsText}
              onChange={(e) => setDraft((prev) => ({ ...prev, tagsText: e.target.value }))}
              placeholder="kerja, motor"
              className="w-full min-h-[48px] rounded-2xl px-4 py-3 text-sm font-medium outline-none"
            />
          </div>

          <label
            htmlFor={`${uid}-include-time`}
            className="flex items-center gap-3 rounded-2xl bg-slate-100/80 dark:bg-white/[.04] border border-slate-200/70 dark:border-white/10 p-3.5 min-h-[48px]"
          >
            <input
              id={`${uid}-include-time`}
              type="checkbox"
              checked={draft.includeCurrentTime}
              onChange={(e) => setDraft((prev) => ({ ...prev, includeCurrentTime: e.target.checked }))}
              className="w-5 h-5 rounded accent-indigo-600 shrink-0"
            />
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Otomatis isi jam saat dicatat
            </span>
          </label>

          {formError && (
            <div role="alert" className="rounded-2xl bg-rose-500/12 border border-rose-500/30 p-3 text-xs font-medium text-rose-800 dark:text-rose-200">
              {formError}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            {editingId && (
              <button
                type="button"
                disabled={savingPreset}
                onClick={() => handleDeletePreset(editingId)}
                className="min-h-[48px] px-4 py-3 rounded-2xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Trash2 size={15} aria-hidden="true" />
                <span>Hapus template</span>
              </button>
            )}
            <button
              type="submit"
              disabled={savingPreset}
              className="min-h-[48px] flex-1 px-5 py-3 rounded-2xl liquid-primary text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Check size={16} aria-hidden="true" />
              <span>{savingPreset ? 'Menyimpan…' : editingId ? 'Simpan perubahan' : 'Simpan template'}</span>
            </button>
          </div>
        </form>
      </NativeModalDialog>
    </>
  );
}
