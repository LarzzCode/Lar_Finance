import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  FlaskConical,
  Inbox,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { usePrivacy } from '../context/PrivacyContext';
import { loadAccessibleCategories, rupiah } from '../lib/financeDataV35';
import {
  buildGmailAppsScriptTemplate,
  buildMacroDroidBodyTemplate,
  fetchActiveCaptureKey,
  getCaptureEndpointUrl,
  revokeCaptureKey,
  rotateCaptureKey,
} from '../lib/autoCaptureV41';
import {
  matchWalletForBankApp,
  parseBankNotification,
  SAMPLE_BANK_NOTIFICATIONS,
} from '../lib/bankNotifParserV41';
import { confirmDialog } from '../lib/confirmDialogV40';
import { dispatchUiEvent, UI_EVENTS } from '../lib/uiEnhancementsV40';
import MerchantMemoryPanelV42 from '../components/MerchantMemoryPanelV42';

const STEPS = [
  { id: 1, title: 'Buat kunci' },
  { id: 2, title: 'Pasang otomasi' },
  { id: 3, title: 'Isi payload' },
  { id: 4, title: 'Aktifkan' },
  { id: 5, title: 'Tes koneksi' },
];

const SUPPORTED_BANKS = [
  'myBCA', 'BCA mobile', 'blu by BCA', "Livin' Mandiri", 'BRImo', 'wondr BNI',
  'SeaBank', 'Bank Jago', 'BYOND BSI', 'OCTO Mobile', 'GoPay', 'OVO', 'DANA', 'ShopeePay',
];

function CopyButton({ value, label = 'Salin', copiedId, id, onCopy, className = '' }) {
  const isCopied = copiedId === id;
  return (
    <button
      type="button"
      onClick={() => onCopy(id, value)}
      className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition shrink-0 ${
        isCopied
          ? 'bg-emerald-600 text-white'
          : 'liquid-nav-pill text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white'
      } ${className}`}
    >
      {isCopied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
      <span>{isCopied ? 'Disalin' : label}</span>
    </button>
  );
}

export default function AutoCaptureV41() {
  const { user } = useAuth();
  const userId = user?.id;
  usePrivacy();

  const endpointUrl = useMemo(() => getCaptureEndpointUrl(), []);
  const [platform, setPlatform] = useState('iphone'); // 'iphone' | 'android'
  const [iosVersion, setIosVersion] = useState('ios27'); // 'ios27' | 'legacy'
  const [step, setStep] = useState(1);

  const [keyRecord, setKeyRecord] = useState(null);
  const [plainKey, setPlainKey] = useState('');
  const [loadingKey, setLoadingKey] = useState(true);
  const [rotatingKey, setRotatingKey] = useState(false);
  const [copiedId, setCopiedId] = useState('');
  const copyTimerRef = useRef(null);

  // Step 5 live test state
  const [wallets, setWallets] = useState([]);
  const [categories, setCategories] = useState([]);
  const [connectedEvent, setConnectedEvent] = useState(null);
  const [baselineInboxIds, setBaselineInboxIds] = useState(() => new Set());
  const baselineLoadedRef = useRef(false);

  // Simulator state
  const [simApp, setSimApp] = useState(SAMPLE_BANK_NOTIFICATIONS[0].app);
  const [simTitle, setSimTitle] = useState(SAMPLE_BANK_NOTIFICATIONS[0].title);
  const [simBody, setSimBody] = useState(SAMPLE_BANK_NOTIFICATIONS[0].body);
  const [sendingSim, setSendingSim] = useState(false);

  const loadKeyAndWallets = useCallback(async () => {
    if (!userId) return;
    setLoadingKey(true);
    const [keyRes, walletRes, categoryRes, inboxRes] = await Promise.all([
      fetchActiveCaptureKey(supabase, userId),
      supabase.from('wallets').select('id, name').eq('user_id', userId).order('created_at'),
      loadAccessibleCategories(supabase, userId),
      supabase.from('transaction_inbox').select('id').eq('user_id', userId),
    ]);
    if (keyRes.error) toast.error(keyRes.error.message || 'Gagal membaca status kunci');
    setKeyRecord(keyRes.data || null);
    setWallets(walletRes.data || []);
    setCategories(categoryRes.data || []);
    if (!baselineLoadedRef.current && inboxRes.data) {
      setBaselineInboxIds(new Set(inboxRes.data.map((r) => r.id)));
      baselineLoadedRef.current = true;
    }
    setLoadingKey(false);
  }, [userId]);

  useEffect(() => {
    loadKeyAndWallets();
  }, [loadKeyAndWallets]);

  useEffect(() => () => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
  }, []);

  // Realtime + polling fallback on Step 5
  useEffect(() => {
    if (step !== 5 || !userId) return undefined;

    const channel = supabase
      .channel(`auto-capture-test-${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'transaction_inbox',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const row = payload?.new;
          if (row?.id) {
            setConnectedEvent(row);
            dispatchUiEvent(UI_EVENTS.INBOX_CHANGED);
          }
        }
      )
      .subscribe();

    const poll = window.setInterval(async () => {
      const { data } = await supabase
        .from('transaction_inbox')
        .select('id, type, amount, description, source_app, captured_at, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(3);

      if (!data?.length) return;
      const newcomer = data.find((row) => !baselineInboxIds.has(row.id));
      if (newcomer) {
        setConnectedEvent(newcomer);
        setBaselineInboxIds((prev) => new Set([...prev, newcomer.id]));
        dispatchUiEvent(UI_EVENTS.INBOX_CHANGED);
      }
    }, 4000);

    return () => {
      window.clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [step, userId, baselineInboxIds]);

  const handleCopy = async (id, value) => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    try {
      await navigator.clipboard.writeText(String(value || ''));
      setCopiedId(id);
      toast.success('Berhasil disalin');
    } catch {
      toast.error('Tidak bisa menyalin otomatis, blok & salin manual');
    }
    copyTimerRef.current = window.setTimeout(() => setCopiedId(''), 2000);
  };

  const handleCreateOrRotateKey = async () => {
    if (!userId || rotatingKey) return;
    if (keyRecord) {
      const ok = await confirmDialog({
        title: 'Buat ulang kunci pencatatan?',
        message: 'Kunci lama langsung dinonaktifkan. Kamu perlu menempel kunci baru di Shortcuts / MacroDroid.',
        confirmLabel: 'Buat kunci baru',
        cancelLabel: 'Batal',
        tone: 'default',
      });
      if (!ok) return;
    }

    setRotatingKey(true);
    const label = platform === 'android' ? 'Android MacroDroid' : 'iPhone Shortcuts';
    const { plainKey: createdPlain, record, error } = await rotateCaptureKey(supabase, userId, label);
    setRotatingKey(false);

    if (error) {
      toast.error(error.message || 'Gagal membuat kunci pencatatan');
      return;
    }
    setPlainKey(createdPlain);
    setKeyRecord(record);
    toast.success('Kunci dibuat! Segera salin sebelum meninggalkan halaman.');
  };

  const handleRevokeKey = async () => {
    if (!userId || !keyRecord?.id) return;
    const ok = await confirmDialog({
      title: 'Nonaktifkan auto-capture?',
      message: 'Webhook dari HP akan langsung ditolak sampai kamu membuat kunci baru. Transaksi lama tetap aman.',
      confirmLabel: 'Nonaktifkan',
      cancelLabel: 'Batal',
      tone: 'danger',
    });
    if (!ok) return;

    const { error } = await revokeCaptureKey(supabase, userId, keyRecord.id);
    if (error) {
      toast.error(error.message || 'Gagal menonaktifkan kunci');
      return;
    }
    setPlainKey('');
    setKeyRecord(null);
    toast.success('Auto-capture dinonaktifkan');
  };

  const activeKeyForTemplates = plainKey || 'ISI_KUNCI_LF_DISINI';
  const macroDroidJson = useMemo(
    () => buildMacroDroidBodyTemplate(activeKeyForTemplates),
    [activeKeyForTemplates]
  );
  const appsScriptCode = useMemo(
    () => buildGmailAppsScriptTemplate(endpointUrl, activeKeyForTemplates),
    [endpointUrl, activeKeyForTemplates]
  );

  const parsedPreview = useMemo(
    () => parseBankNotification({ app: simApp, title: simTitle, body: simBody }),
    [simApp, simTitle, simBody]
  );
  const previewWalletName = useMemo(() => {
    if (parsedPreview.ignored) return null;
    const wid = matchWalletForBankApp(wallets, simApp, `${simTitle} ${simBody}`);
    return wallets.find((w) => String(w.id) === String(wid))?.name || null;
  }, [wallets, simApp, simTitle, simBody, parsedPreview.ignored]);

  const sendSimulatedNotification = async () => {
    if (!userId || sendingSim) return;
    if (parsedPreview.ignored) {
      toast.error(parsedPreview.reason || 'Notifikasi ini akan diabaikan oleh parser');
      return;
    }

    setSendingSim(true);
    try {
      // Prefer testing the real live Edge Function when user still has plainKey in session
      if (plainKey && endpointUrl) {
        const res = await fetch(endpointUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            key: plainKey,
            app: simApp,
            title: simTitle,
            body: simBody,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.ok) {
          throw new Error(json.error || 'Webhook gagal memproses simulasi');
        }
        if (json.duplicate) {
          toast.success('Anti-duplikat aktif: notifikasi serupa baru saja masuk!');
        } else if (json.auto_approved) {
          setConnectedEvent({
            id: json.transaction_id || `sim-${Date.now()}`,
            type: parsedPreview.type,
            amount: parsedPreview.amount,
            description: parsedPreview.description,
            source_app: simApp,
            autoApproved: true,
          });
          dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
        } else {
          setConnectedEvent({
            id: json.inbox_id || `sim-${Date.now()}`,
            type: parsedPreview.type,
            amount: parsedPreview.amount,
            description: parsedPreview.description,
            source_app: simApp,
          });
        }
        dispatchUiEvent(UI_EVENTS.INBOX_CHANGED);
        loadKeyAndWallets();
      } else {
        // Fallback: direct authenticated insert into transaction_inbox for instant UI preview
        const matchedWalletId = matchWalletForBankApp(wallets, simApp, `${simTitle} ${simBody}`);
        const { data, error } = await supabase
          .from('transaction_inbox')
          .insert([{
            user_id: userId,
            type: parsedPreview.type,
            amount: parsedPreview.amount,
            transaction_date: parsedPreview.transactionDate,
            description: parsedPreview.description,
            wallet_id: matchedWalletId,
            tags: parsedPreview.tags || ['auto'],
            source_app: simApp || parsedPreview.bankLabel || 'Simulasi',
            raw_title: simTitle || null,
            raw_body: simBody || null,
            captured_at: new Date().toISOString(),
          }])
          .select('id, type, amount, description, source_app')
          .single();
        if (error) throw error;
        setConnectedEvent(data);
        dispatchUiEvent(UI_EVENTS.INBOX_CHANGED);
      }
    } catch (err) {
      toast.error(err?.message || 'Gagal mengirim simulasi');
    } finally {
      setSendingSim(false);
    }
  };

  return (
    <main className="min-h-screen pb-32 md:pb-16 pt-8 md:pt-32 text-slate-900 dark:text-slate-100">
      <div className="max-w-4xl mx-auto px-4 md:px-8">
        <header className="mb-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
            <p className="text-[10px] uppercase tracking-[0.16em] font-medium text-slate-500 dark:text-slate-400">
              Automation / Bank Capture
            </p>
            <Link
              to="/inbox"
              className="min-h-[38px] px-3 rounded-xl liquid-nav-pill text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
            >
              <Inbox size={14} aria-hidden="true" />
              <span>Buka Kotak Masuk</span>
            </Link>
          </div>
          <h1 className="text-[2rem] md:text-[2.6rem] leading-tight font-semibold tracking-[-0.04em]">
            Pencatatan otomatis dari HP
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 max-w-2xl leading-relaxed">
            Habis scan QRIS, bayar VA, atau terima transfer dari bank mana pun, notifikasi langsung masuk ke antrean Kotak Masuk. Tinggal cek, pilih kategori, lalu Simpan.
          </p>
        </header>

        {/* Privacy reassurance */}
        <section className="liquid-nav rounded-[1.8rem] p-4 sm:p-5 mb-5 flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
            <ShieldCheck size={18} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Lar Finance tidak terhubung ke rekening bankmu
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              Tanpa password, tanpa PIN, tanpa akses mutasi. Kunci rahasia hanya bisa mengirim teks notifikasi transaksi ke Kotak Masuk milikmu (write-only) dan otomatis mengabaikan OTP serta promo.
            </p>
          </div>
        </section>

        {/* Device selector */}
        <section className="liquid-nav rounded-[2rem] p-4 sm:p-5 mb-5 space-y-3">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/10">
            <button
              type="button"
              onClick={() => setPlatform('iphone')}
              className={`min-h-[44px] rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition ${
                platform === 'iphone' ? 'liquid-primary text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Smartphone size={14} aria-hidden="true" />
              <span>iPhone</span>
            </button>
            <button
              type="button"
              onClick={() => setPlatform('android')}
              className={`min-h-[44px] rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition ${
                platform === 'android' ? 'liquid-primary text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Zap size={14} aria-hidden="true" />
              <span>Android (MacroDroid)</span>
            </button>
          </div>

          {platform === 'iphone' && (
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/10">
              <button
                type="button"
                onClick={() => setIosVersion('ios27')}
                className={`min-h-[40px] rounded-xl text-xs font-semibold px-2 transition ${
                  iosVersion === 'ios27'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                iOS 27 · Otomatis
              </button>
              <button
                type="button"
                onClick={() => setIosVersion('legacy')}
                className={`min-h-[40px] rounded-xl text-xs font-semibold px-2 transition ${
                  iosVersion === 'legacy'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                iOS 26 ke bawah · Email
              </button>
            </div>
          )}

          {/* Step pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pt-1 pb-0.5" data-no-tab-swipe="true">
            {STEPS.map((item) => {
              const active = step === item.id;
              const passed = step > item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStep(item.id)}
                  className={`min-h-[38px] px-3 rounded-xl text-[11px] font-semibold whitespace-nowrap inline-flex items-center gap-1.5 transition shrink-0 ${
                    active
                      ? 'liquid-primary text-white shadow-sm'
                      : passed
                        ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                        : 'liquid-nav-pill text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full bg-black/10 dark:bg-white/15 inline-flex items-center justify-center text-[10px]">
                    {passed ? <Check size={10} aria-hidden="true" /> : item.id}
                  </span>
                  <span>{item.title}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Active Step Card */}
        <section className="liquid-nav rounded-[2.2rem] p-5 sm:p-7 mb-6">
          <p className="text-[10px] uppercase tracking-[0.16em] font-semibold text-slate-500 dark:text-slate-400">
            Langkah {step} dari 5
          </p>

          {step === 1 && (
            <div className="mt-2 space-y-5">
              <div>
                <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.03em]">
                  Buat & salin kunci pencatatan
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                  Kunci ini disimpan dalam bentuk hash SHA-256 di database. Teks kunci asli hanya tampil sekali saat dibuat, jadi langsung salin sekarang.
                </p>
              </div>

              {loadingKey ? (
                <div className="h-24 rounded-2xl bg-slate-200/50 dark:bg-white/[.04] animate-pulse" />
              ) : (
                <div className="rounded-2xl bg-white/55 dark:bg-white/[.04] border border-slate-200/75 dark:border-white/10 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <KeyRound size={17} className="text-slate-700 dark:text-slate-200 shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold">
                          {keyRecord ? 'Kunci aktif tersimpan' : 'Belum ada kunci aktif'}
                        </p>
                        {keyRecord && (
                          <div className="space-y-1.5">
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                              {keyRecord.key_prefix} · {keyRecord.capture_count || 0}× diterima
                              {keyRecord.last_used_at
                                ? ` · terakhir ${new Intl.DateTimeFormat('id-ID', {
                                  day: '2-digit',
                                  month: 'short',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                  timeZone: 'Asia/Jakarta',
                                }).format(new Date(keyRecord.last_used_at))} WIB`
                                : ''}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {keyRecord && (
                        <button
                          type="button"
                          onClick={handleRevokeKey}
                          className="min-h-[40px] px-3 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Trash2 size={13} aria-hidden="true" />
                          <span>Cabut</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={rotatingKey}
                        onClick={handleCreateOrRotateKey}
                        className="liquid-primary min-h-[40px] px-4 rounded-xl text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <RefreshCw size={13} className={rotatingKey ? 'animate-spin' : ''} aria-hidden="true" />
                        <span>{keyRecord ? 'Buat ulang' : 'Buat kunci'}</span>
                      </button>
                    </div>
                  </div>

                  {keyRecord?.last_used_at && Number(keyRecord.capture_count || 0) === 0 && (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-800 dark:text-amber-200">
                      Webhook sudah tersambung terakhir{' '}
                      <span className="font-semibold">
                        {new Intl.DateTimeFormat('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                          timeZone: 'Asia/Jakarta',
                        }).format(new Date(keyRecord.last_used_at))}{' '}
                        WIB
                      </span>
                      , tetapi belum ada transaksi yang lolos filter. Cek kembali apakah{' '}
                      <code className="font-mono font-semibold">app</code>,{' '}
                      <code className="font-mono font-semibold">title</code>, dan{' '}
                      <code className="font-mono font-semibold">body</code> di Shortcuts memakai{' '}
                      <strong>variabel chip biru</strong> (bukan diketik teks biasa &ldquo;App&rdquo;/&ldquo;Title&rdquo;/&ldquo;Body&rdquo;).
                    </div>
                  )}

                  {plainKey && (
                    <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="min-w-0">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                          Kunci baru — salin sekarang!
                        </p>
                        <code className="text-xs font-mono break-all text-slate-900 dark:text-slate-100 select-all">
                          {plainKey}
                        </code>
                      </div>
                      <CopyButton id="key" value={plainKey} label="Salin kunci" copiedId={copiedId} onCopy={handleCopy} />
                    </div>
                  )}
                </div>
              )}

              <div className="rounded-2xl bg-white/55 dark:bg-white/[.04] border border-slate-200/75 dark:border-white/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Endpoint Webhook (POST JSON)
                  </p>
                  <code className="text-xs font-mono break-all text-slate-800 dark:text-slate-200 select-all">
                    {endpointUrl}
                  </code>
                </div>
                <CopyButton id="endpoint" value={endpointUrl} label="Salin URL" copiedId={copiedId} onCopy={handleCopy} />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="mt-2 space-y-5">
              {platform === 'iphone' && iosVersion === 'ios27' && (
                <>
                  <div>
                    <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.03em]">
                      Buat otomasi di Apple Shortcuts (iOS 27)
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                      Cukup rakit 2 blok action saja sekali di aplikasi Shortcuts (kurang lebih 1 menit). Begitu selesai, semua notifikasi bank & e-wallet otomatis terkirim.
                    </p>
                  </div>
                  <ol className="space-y-3 text-sm">
                    <li className="rounded-2xl bg-white/55 dark:bg-white/[.04] border border-slate-200/70 dark:border-white/10 p-4">
                      <p className="font-semibold text-xs text-slate-900 dark:text-slate-100">
                        1. Buka Shortcuts → buat Shortcut baru bernama “Lar Finance Capture”
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        Tambahkan trigger <span className="font-semibold text-slate-700 dark:text-slate-200">When I receive a notification</span>, lalu centang aplikasi bank & e-wallet yang kamu pakai:
                      </p>
                      <div className="flex flex-wrap gap-1.5 mt-2.5">
                        {SUPPORTED_BANKS.map((bank) => (
                          <span key={bank} className="px-2 py-0.5 rounded-lg bg-slate-900/[0.06] dark:bg-white/[0.08] text-[10px] font-medium">
                            {bank}
                          </span>
                        ))}
                      </div>
                    </li>
                    <li className="rounded-2xl bg-white/55 dark:bg-white/[.04] border border-slate-200/70 dark:border-white/10 p-4">
                      <p className="font-semibold text-xs text-slate-900 dark:text-slate-100">
                        2. Tambahkan action “Get contents of URL”
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        Tempel URL Webhook dari Langkah 1, ubah Method menjadi <span className="font-mono font-semibold">POST</span>, dan Request Body menjadi <span className="font-mono font-semibold">JSON</span>.
                      </p>
                      <div className="mt-2.5 flex items-center gap-2">
                        <code className="flex-1 text-[11px] font-mono bg-slate-900/[0.05] dark:bg-black/30 rounded-xl px-3 py-2 truncate">
                          {endpointUrl}
                        </code>
                        <CopyButton id="endpoint-s2" value={endpointUrl} label="Salin" copiedId={copiedId} onCopy={handleCopy} />
                      </div>
                    </li>
                  </ol>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Tips: link <span className="font-mono">icloud.com/shortcuts/...</span> hanya bisa dibuat dari aplikasi Shortcuts di iPhone/Mac. Setelah selesai merakit 1x, kamu bisa membagikan link iCloud-nya agar bisa dipakai ulang sebagai installer 1-klik.
                  </p>
                </>
              )}

              {platform === 'iphone' && iosVersion === 'legacy' && (
                <>
                  <div>
                    <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.03em]">
                      Alternatif iOS 26 ke bawah: Email Otomatis + Scan Struk
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                      Karena iOS sebelum 27 membatasi pembacaan notifikasi, jalur paling mulus adalah membaca email notifikasi bank di Gmail (100% gratis lewat Google Apps Script) atau scan foto struk QRIS.
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white/55 dark:bg-white/[.04] border border-slate-200/70 dark:border-white/10 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold inline-flex items-center gap-1.5">
                        <Mail size={14} aria-hidden="true" /> Google Apps Script (Gmail → Inbox)
                      </span>
                      <CopyButton id="gmail-script" value={appsScriptCode} label="Salin skrip" copiedId={copiedId} onCopy={handleCopy} />
                    </div>
                    <pre
                      data-no-tab-swipe="true"
                      className="text-[11px] font-mono bg-slate-950 text-slate-100 rounded-xl p-3.5 overflow-x-auto max-h-56 leading-relaxed"
                    >
                      {appsScriptCode}
                    </pre>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Buka script.google.com → Project Baru → tempel skrip → pastikan variabel <code className="font-mono">LAR_KEY</code> sudah diisi kuncimu → menu Triggers → Add Trigger <span className="font-semibold">captureBankEmails</span> setiap 5 menit.
                    </p>
                  </div>
                  <Link
                    to="/input"
                    className="liquid-nav-pill min-h-[44px] px-4 rounded-2xl text-xs font-semibold inline-flex items-center gap-2"
                  >
                    <Sparkles size={14} aria-hidden="true" />
                    <span>Atau gunakan Scan Struk QRIS (OCR) di halaman Catat</span>
                  </Link>
                </>
              )}

              {platform === 'android' && (
                <>
                  <div>
                    <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.03em]">
                      Pasang rule di MacroDroid (Android)
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                      MacroDroid gratis di Play Store dan bisa membaca notifikasi bank/e-wallet secara real-time dalam hitungan detik.
                    </p>
                  </div>
                  <ol className="space-y-3 text-xs sm:text-sm">
                    <li className="rounded-2xl bg-white/55 dark:bg-white/[.04] border border-slate-200/70 dark:border-white/10 p-4">
                      <p className="font-semibold">1. Trigger → Device Events → Notification → Notification Received</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        Pilih <strong>Select Application(s)</strong>, lalu centang aplikasi bank & e-wallet kamu ({SUPPORTED_BANKS.slice(0, 8).join(', ')}, dll.).
                      </p>
                    </li>
                    <li className="rounded-2xl bg-white/55 dark:bg-white/[.04] border border-slate-200/70 dark:border-white/10 p-4">
                      <p className="font-semibold">2. Action → Applications → HTTP Request</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        Method: <strong>POST</strong> · Content-Type: <code className="font-mono">application/json</code> · URL Webhook ada di Langkah 1.
                      </p>
                    </li>
                  </ol>
                </>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="mt-2 space-y-5">
              <div>
                <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.03em]">
                  Isi Request Body JSON
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                  {platform === 'android'
                    ? 'Salin template JSON di bawah dan tempel ke kolom Request Body MacroDroid. Magic text otomatis mengganti isi notifikasi.'
                    : 'Di action Get contents of URL → Request Body (JSON), tambahkan 4 baris field berikut.'}
                </p>
              </div>

              {platform === 'iphone' && iosVersion === 'ios27' ? (
                <div className="space-y-3">
                  <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-800 dark:text-amber-200">
                    <strong>Jangan ketik kata &ldquo;App&rdquo;, &ldquo;Title&rdquo;, atau &ldquo;Body&rdquo; secara manual!</strong>{' '}
                    Ketuk kolom nilai di kanan → pilih <strong>variabel biru</strong>{' '}
                    <span className="font-semibold">Shortcut Input / Notification</span> di bar atas keyboard → ketuk chip biru itu lagi untuk memilih properti{' '}
                    <span className="font-semibold">App</span>, <span className="font-semibold">Title</span>, dan{' '}
                    <span className="font-semibold">Body</span>. Tanda sudah benar: tampil sebagai <strong>pil/chip biru</strong>, bukan teks hitam biasa.
                  </div>
                  <div className="space-y-2.5">
                    {[
                      { field: 'key', type: 'Text', isVar: false, value: plainKey || 'Tempel kunci lf_... dari Langkah 1', copy: plainKey || '' },
                      { field: 'app', type: 'Variabel', isVar: true, value: 'Shortcut Input → App', copy: '' },
                      { field: 'title', type: 'Variabel', isVar: true, value: 'Shortcut Input → Title', copy: '' },
                      { field: 'body', type: 'Variabel', isVar: true, value: 'Shortcut Input → Body', copy: '' },
                    ].map((row) => (
                      <div
                        key={row.field}
                        className="rounded-2xl bg-white/55 dark:bg-white/[.04] border border-slate-200/75 dark:border-white/10 px-4 py-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex items-center gap-3">
                          <code className="px-2.5 py-1 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-950 text-xs font-mono font-semibold shrink-0">
                            {row.field}
                          </code>
                          {row.isVar ? (
                            <span className="px-2.5 py-1 rounded-lg bg-sky-500/12 text-sky-700 dark:text-sky-300 border border-sky-500/25 text-xs font-semibold truncate">
                              {row.value}
                            </span>
                          ) : (
                            <span className="text-xs text-slate-600 dark:text-slate-300 truncate">{row.value}</span>
                          )}
                        </div>
                        {row.copy ? (
                          <CopyButton id={`field-${row.field}`} value={row.copy} label="Salin" copiedId={copiedId} onCopy={handleCopy} />
                        ) : (
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 shrink-0">{row.type}</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-slate-950 text-slate-100 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-300">
                      {platform === 'android' ? 'MacroDroid JSON Body' : 'Apps Script Payload (sudah terisi otomatis di skrip)'}
                    </span>
                    <CopyButton
                      id="macro-json"
                      value={macroDroidJson}
                      label="Salin JSON"
                      copiedId={copiedId}
                      onCopy={handleCopy}
                    />
                  </div>
                  <pre data-no-tab-swipe="true" className="text-xs font-mono overflow-x-auto leading-relaxed">
                    {macroDroidJson}
                  </pre>
                </div>
              )}
            </div>
          )}

          {step === 4 && (
            <div className="mt-2 space-y-4">
              <div>
                <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.03em]">
                  Jangan lupa nyalakan izin penting ini
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                  Langkah ini paling sering terlewat dan bikin notifikasi gagal terkirim saat layar terkunci.
                </p>
              </div>

              <div className="space-y-2.5">
                {platform === 'iphone' ? (
                  <>
                    <div className="rounded-2xl bg-white/55 dark:bg-white/[.04] border border-slate-200/75 dark:border-white/10 p-4 flex items-start gap-3">
                      <CheckCircle2 size={18} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <p className="text-sm font-semibold">Nyalakan toggle “Automation”</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          Klik panah kecil di bawah daftar aplikasi bank pada Shortcuts, lalu aktifkan <strong>Automation</strong> hingga tulisan “Automation is turned off” hilang.
                        </p>
                      </div>
                    </div>
                    <div className="rounded-2xl bg-white/55 dark:bg-white/[.04] border border-slate-200/75 dark:border-white/10 p-4 flex items-start gap-3">
                      <Lock size={18} className="text-slate-700 dark:text-slate-200 shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <p className="text-sm font-semibold">Aktifkan “Allow Running When Locked”</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          Ketuk ikon <strong>i</strong> → <strong>Privacy</strong> → aktifkan <strong>Allow Running When Locked</strong> agar transaksi tetap tercatat walau iPhone sedang di saku.
                        </p>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="rounded-2xl bg-white/55 dark:bg-white/[.04] border border-slate-200/75 dark:border-white/10 p-4 flex items-start gap-3">
                      <CheckCircle2 size={18} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <p className="text-sm font-semibold">Berikan izin Notification Access ke MacroDroid</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          Masuk ke Settings Android → Apps → Special App Access → Notification Access → centang MacroDroid.
                        </p>
                      </div>
                    </div>
                    <div className="rounded-2xl bg-white/55 dark:bg-white/[.04] border border-slate-200/75 dark:border-white/10 p-4 flex items-start gap-3">
                      <Zap size={18} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <p className="text-sm font-semibold">Matikan Battery Optimization untuk MacroDroid</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          Ubah penggunaan baterai MacroDroid ke <strong>Unrestricted / Tidak dibatasi</strong> agar sistem tidak mematikan background listener.
                        </p>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="mt-2 space-y-5">
              <div>
                <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.03em]">
                  Tes koneksi & simulasi notifikasi
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                  Lakukan transaksi kecil sungguhan atau coba Simulator QRIS/VA di bawah untuk melihat transaksi langsung muncul di halaman ini.
                </p>
              </div>

              {connectedEvent ? (
                <div className="rounded-2xl bg-emerald-500/12 border border-emerald-500/25 p-5 space-y-3">
                  <div className="flex items-center gap-2.5 text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 size={20} aria-hidden="true" />
                    <p className="font-semibold text-sm">
                      {connectedEvent.autoApproved
                        ? 'Auto-Approved! Langsung masuk cashflow'
                        : 'Tersambung! Notifikasi berhasil diterima'}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-xl bg-white/70 dark:bg-slate-900/60 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{connectedEvent.description}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Sumber: {connectedEvent.source_app || 'Bank'}
                        {connectedEvent.autoApproved ? ' · Merchant tepercaya' : ''}
                      </p>
                    </div>
                    <p className={`lf-money text-base font-semibold whitespace-nowrap ${connectedEvent.type === 'income' ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-500'}`}>
                      {connectedEvent.type === 'income' ? '+' : '-'}{rupiah(connectedEvent.amount)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link to="/" className="liquid-primary min-h-[42px] px-4 rounded-xl text-white text-xs font-semibold inline-flex items-center gap-1.5">
                      <span>Lihat di Beranda</span>
                      <ArrowRight size={13} aria-hidden="true" />
                    </Link>
                    <Link to="/inbox" className="liquid-nav-pill min-h-[42px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5">
                      <span>Buka Kotak Masuk</span>
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-white/55 dark:bg-white/[.04] border border-slate-200/75 dark:border-white/10 p-5 flex items-center gap-3.5">
                  <RefreshCw size={18} className="text-slate-500 animate-spin shrink-0" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-semibold">Menunggu notifikasi dari HP…</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Halaman ini otomatis berubah hijau begitu notifikasi pertama masuk.
                    </p>
                  </div>
                </div>
              )}

              {/* Interactive Simulator */}
              <div className="rounded-2xl bg-white/45 dark:bg-white/[.03] border border-slate-200/70 dark:border-white/10 p-4 sm:p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <FlaskConical size={16} className="text-slate-700 dark:text-slate-200" aria-hidden="true" />
                  <h3 className="text-sm font-semibold">Simulator & Uji Parser Notif Bank Indonesia</h3>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {SAMPLE_BANK_NOTIFICATIONS.map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      onClick={() => {
                        setSimApp(sample.app);
                        setSimTitle(sample.title);
                        setSimBody(sample.body);
                      }}
                      className={`min-h-[34px] px-2.5 rounded-xl text-[11px] font-semibold transition ${
                        simBody === sample.body
                          ? 'liquid-primary text-white'
                          : 'liquid-nav-pill text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {sample.label}
                    </button>
                  ))}
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">Nama aplikasi</span>
                    <input
                      value={simApp}
                      onChange={(e) => setSimApp(e.target.value)}
                      className="w-full min-h-[42px] mt-1 rounded-xl px-3 text-xs font-medium outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">Judul notifikasi</span>
                    <input
                      value={simTitle}
                      onChange={(e) => setSimTitle(e.target.value)}
                      className="w-full min-h-[42px] mt-1 rounded-xl px-3 text-xs font-medium outline-none"
                    />
                  </label>
                </div>

                <label className="block">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">Isi notifikasi</span>
                  <textarea
                    rows={2}
                    value={simBody}
                    onChange={(e) => setSimBody(e.target.value)}
                    className="w-full mt-1 rounded-xl p-3 text-xs font-medium outline-none resize-none"
                  />
                </label>

                <div className="rounded-xl bg-slate-900/[0.04] dark:bg-black/25 p-3.5 text-xs">
                  {parsedPreview.ignored ? (
                    <p className="text-amber-700 dark:text-amber-300 font-medium">
                      Diabaikan: {parsedPreview.reason}
                    </p>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {parsedPreview.description}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {parsedPreview.type === 'income' ? 'Pemasukan' : 'Pengeluaran'} · {parsedPreview.bankLabel}
                          {previewWalletName ? ` → ${previewWalletName}` : ''}
                          {parsedPreview.tags?.length ? ` · ${parsedPreview.tags.filter((t) => !t.startsWith('time:')).map((t) => `#${t}`).join(' ')}` : ''}
                        </p>
                      </div>
                      <p className={`lf-money text-sm font-semibold ${parsedPreview.type === 'income' ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-500'}`}>
                        {parsedPreview.type === 'income' ? '+' : '-'}{rupiah(parsedPreview.amount)}
                      </p>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={sendingSim || parsedPreview.ignored}
                  onClick={sendSimulatedNotification}
                  className="liquid-primary w-full min-h-[46px] rounded-2xl text-white text-xs font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-45"
                >
                  <Sparkles size={14} aria-hidden="true" />
                  <span>
                    {sendingSim
                      ? 'Mengirim simulasi…'
                      : plainKey
                        ? 'Kirim Simulasi via Webhook Live'
                        : 'Kirim Simulasi ke Kotak Masuk'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Footer wizard navigation */}
          <div className="flex items-center justify-between gap-3 pt-6 mt-6 border-t border-slate-200/70 dark:border-white/10">
            <button
              type="button"
              disabled={step === 1}
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              className="liquid-nav-pill min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-35"
            >
              <ArrowLeft size={14} aria-hidden="true" />
              <span>Kembali</span>
            </button>
            {step < 5 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(5, s + 1))}
                className="liquid-primary min-h-[44px] px-5 rounded-xl text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <span>Lanjut</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            ) : (
              <Link
                to="/"
                className="liquid-nav-pill min-h-[44px] px-5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <span>Selesai</span>
                <Check size={14} aria-hidden="true" />
              </Link>
            )}
          </div>
        </section>

        <div className="mt-6">
          <MerchantMemoryPanelV42 user={user} wallets={wallets} categories={categories} />
        </div>
      </div>
    </main>
  );
}
