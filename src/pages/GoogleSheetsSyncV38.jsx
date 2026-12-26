import { useEffect, useMemo, useRef, useState } from 'react';
import { formatDistanceToNowStrict, parseISO } from 'date-fns';
import { id } from 'date-fns/locale';
import toast from 'react-hot-toast';
import { confirmDialog } from '../lib/confirmDialogV40';
import {
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  DownloadCloud,
  ExternalLink,
  FileSpreadsheet,
  KeyRound,
  Link2,
  RefreshCw,
  ShieldCheck,
  Unplug,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import {
  buildAppsScriptTemplate,
  isValidAppsScriptUrl,
  loadSheetsConfig,
  pingGoogleSheetsWebhook,
  restoreFromGoogleSheets,
  saveSheetsConfig,
  syncAllHistoryToGoogleSheets,
} from '../lib/googleSheetsSyncV38';

let lastAnnouncedCopyMsg = '';

export default function GoogleSheetsSyncV38() {
  const { user } = useAuth();
  const [config, setConfig] = useState(() => loadSheetsConfig(user));
  const [webhookInput, setWebhookInput] = useState(() => loadSheetsConfig(user).webhookUrl);
  const [secretInput, setSecretInput] = useState(() => loadSheetsConfig(user).secretToken);
  const [busyMode, setBusyMode] = useState('');
  const [progressText, setProgressText] = useState('');
  const [statusError, setStatusError] = useState('');
  const [copyState, setCopyState] = useState('');
  const [copyLiveText, setCopyLiveText] = useState('');
  const copyTimerRef = useRef(null);

  useEffect(() => {
    const loaded = loadSheetsConfig(user);
    setConfig(loaded);
    setWebhookInput(loaded.webhookUrl);
    setSecretInput(loaded.secretToken);
  }, [user]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const scriptCode = useMemo(
    () => buildAppsScriptTemplate(secretInput),
    [secretInput]
  );

  const isConnected = Boolean(config.webhookUrl && config.lastSyncedAt);

  const lastSyncRelative = useMemo(() => {
    if (!config.lastSyncedAt) return '';
    try {
      return formatDistanceToNowStrict(parseISO(config.lastSyncedAt), {
        locale: id,
        addSuffix: true,
      });
    } catch {
      return config.lastSyncedAt;
    }
  }, [config.lastSyncedAt]);

  const copyAppsScript = async () => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    setCopyState('');
    setCopyLiveText('');

    let ok = false;
    try {
      await navigator.clipboard.writeText(scriptCode);
      ok = true;
    } catch {
      ok = false;
    }

    let message = ok ? 'Kode disalin' : 'Gagal menyalin';
    if (message === lastAnnouncedCopyMsg) {
      message += '\u00A0';
    }
    lastAnnouncedCopyMsg = message;

    setCopyState(ok ? 'copied' : 'failed');
    setCopyLiveText(message);
    if (ok) {
      toast.success('Kode Apps Script berhasil disalin');
    } else {
      toast.error('Tidak dapat menyalin otomatis, silakan blok lalu salin manual');
    }

    copyTimerRef.current = setTimeout(() => {
      setCopyState('');
      setCopyLiveText('');
    }, 2200);
  };

  const connectAndSyncAll = async (event) => {
    if (event) event.preventDefault();
    const trimmedUrl = webhookInput.trim();
    const trimmedSecret = secretInput.trim();

    if (!isValidAppsScriptUrl(trimmedUrl)) {
      setStatusError('Masukkan URL Web App resmi berawalan https://script.google.com/macros/s/.../exec');
      return;
    }
    if (trimmedSecret.length < 8) {
      setStatusError('Token keamanan minimal 8 karakter.');
      return;
    }

    setStatusError('');
    setBusyMode('sync');
    setProgressText('Menguji koneksi ke Google Spreadsheet…');

    try {
      const pingRes = await pingGoogleSheetsWebhook(trimmedUrl, trimmedSecret);
      const nextDraft = {
        ...config,
        webhookUrl: trimmedUrl,
        secretToken: trimmedSecret,
        spreadsheetName: pingRes.spreadsheetName || 'Google Spreadsheet',
        spreadsheetUrl: pingRes.spreadsheetUrl || '',
      };

      const syncRes = await syncAllHistoryToGoogleSheets({
        supabase,
        user,
        configOverride: nextDraft,
        onProgress: (msg) => setProgressText(msg),
      });

      const refreshed = loadSheetsConfig(user);
      setConfig(refreshed);
      toast.success(
        `Tersinkron penuh · ${syncRes.txCount} transaksi sepanjang waktu masuk ke "${syncRes.spreadsheetName}"`
      );
    } catch (err) {
      setStatusError(err?.message || 'Gagal menyambungkan ke Google Spreadsheet.');
      toast.error(err?.message || 'Gagal sinkronisasi');
    } finally {
      setBusyMode('');
      setProgressText('');
    }
  };

  const toggleAutoSync = async () => {
    const updated = await saveSheetsConfig(supabase, user, {
      ...config,
      webhookUrl: webhookInput.trim() || config.webhookUrl,
      secretToken: secretInput.trim() || config.secretToken,
      autoSync: !config.autoSync,
    });
    setConfig(updated);
    toast.success(
      updated.autoSync
        ? 'Auto-sync aktif · Setiap perubahan transaksi otomatis dikirim ke Spreadsheet'
        : 'Auto-sync dijeda · Gunakan tombol Sinkronkan Sekarang saat diperlukan'
    );
  };

  const handleRestoreFromSheets = async () => {
    const trimmedUrl = webhookInput.trim() || config.webhookUrl;
    const trimmedSecret = secretInput.trim() || config.secretToken;
    if (!isValidAppsScriptUrl(trimmedUrl)) {
      setStatusError('Masukkan URL Web App Google Spreadsheet terlebih dahulu.');
      return;
    }
    const restoreOk = await confirmDialog({
      title: 'Tarik data dari Google Spreadsheet?',
      message: 'Transaksi yang sudah ada tidak akan diduplikasi, hanya transaksi dan dompet yang belum ada yang akan ditambahkan.',
      confirmLabel: 'Tarik data',
      cancelLabel: 'Batal',
      tone: 'neutral',
    });
    if (!restoreOk) {
      return;
    }

    setStatusError('');
    setBusyMode('restore');
    setProgressText('Membaca tab Dompet & Transaksi dari Google Spreadsheet…');

    try {
      const res = await restoreFromGoogleSheets({
        supabase,
        user,
        configOverride: {
          ...config,
          webhookUrl: trimmedUrl,
          secretToken: trimmedSecret,
        },
      });
      toast.success(
        res.restoredTransactions > 0
          ? `Pulih +${res.restoredTransactions} transaksi (${res.skippedDuplicates} sudah ada)`
          : `Seluruh ${res.skippedDuplicates} transaksi di Spreadsheet sudah ada di akun ini`
      );
    } catch (err) {
      setStatusError(err?.message || 'Gagal memulihkan data dari Google Spreadsheet.');
      toast.error(err?.message || 'Gagal memulihkan data');
    } finally {
      setBusyMode('');
      setProgressText('');
    }
  };

  const disconnectSheets = async () => {
    const ok = await confirmDialog({
      title: 'Putuskan Google Spreadsheet?',
      message: 'Koneksi ke Lar Finance akan dilepas. File di Google Drive kamu tetap aman dan tidak ikut terhapus.',
      confirmLabel: 'Putuskan',
      cancelLabel: 'Batal',
      tone: 'warning',
    });
    if (!ok) {
      return;
    }
    const cleared = await saveSheetsConfig(supabase, user, {
      webhookUrl: '',
      secretToken: config.secretToken,
      autoSync: true,
      spreadsheetName: '',
      spreadsheetUrl: '',
      lastSyncedAt: '',
      lastSyncedCount: 0,
    });
    setConfig(cleared);
    setWebhookInput('');
    toast.success('Koneksi Google Spreadsheet diputuskan');
  };

  return (
    <main className="min-h-screen pb-32 md:pb-16 pt-6 md:pt-28 text-slate-900 dark:text-slate-100">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
        <header className="max-w-3xl">
          <h1 className="text-[2rem] md:text-[2.65rem] font-semibold tracking-[-0.04em] leading-tight">
            Google Spreadsheet Mirror
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
            Cadangkan <strong>seluruh transaksi sejak hari pertama</strong> beserta dompet, rekap bulanan, transfer, dan utang/piutang langsung ke Google Drive pribadimu secara otomatis. Kalaupun database Supabase suatu saat mati, datamu tetap utuh dan bisa ditarik kembali.
          </p>
        </header>

        {isConnected ? (
          <section className="liquid-nav rounded-[2.2rem] p-5 sm:p-7 border border-emerald-500/30">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                  <CheckCircle2 size={21} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    Terhubung ke Google Drive pribadi
                  </p>
                  <h2 className="text-lg sm:text-xl font-semibold truncate mt-0.5">
                    {config.spreadsheetName || 'Google Spreadsheet'}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                    {config.lastSyncedCount} transaksi sepanjang waktu tersimpan · Sinkron terakhir {lastSyncRelative}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {config.spreadsheetUrl && (
                  <a
                    href={config.spreadsheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-4 py-2.5 rounded-2xl liquid-nav-pill hover:bg-white/80 dark:hover:bg-white/15 active:scale-[0.99] transition text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5"
                  >
                    <span>Buka Spreadsheet</span>
                    <ExternalLink size={14} aria-hidden="true" />
                  </a>
                )}
                <button
                  type="button"
                  disabled={Boolean(busyMode)}
                  onClick={() => connectAndSyncAll()}
                  className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 active:scale-[0.99] transition disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <RefreshCw size={14} aria-hidden="true" className={busyMode === 'sync' ? 'animate-spin' : ''} />
                  <span>{busyMode === 'sync' ? 'Menyinkronkan…' : 'Sinkronkan semua sekarang'}</span>
                </button>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-slate-200/70 dark:border-white/10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <p className="text-xs font-semibold">Auto-sync setiap ada transaksi baru / edit / hapus</p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Setiap perubahan di Lar Finance otomatis memperbarui seluruh tab di Google Spreadsheet.
                </p>
              </div>
              <button
                type="button"
                onClick={toggleAutoSync}
                aria-pressed={config.autoSync}
                aria-label="Aktifkan sinkronisasi otomatis ke Google Spreadsheet"
                className={`min-h-[44px] px-3 rounded-2xl inline-flex items-center gap-2.5 transition shrink-0 self-start sm:self-auto ${
                  config.autoSync
                    ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                    : 'liquid-nav-pill hover:bg-white/80 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200'
                }`}
              >
                <span className="text-xs font-semibold">{config.autoSync ? 'Aktif' : 'Dijeda'}</span>
                <span
                  aria-hidden="true"
                  className={`w-9 h-5 rounded-full p-0.5 transition ${
                    config.autoSync ? 'bg-white/30' : 'bg-slate-400/40 dark:bg-white/20'
                  }`}
                >
                  <span className={`block w-4 h-4 rounded-full bg-white transition-transform ${config.autoSync ? 'translate-x-4' : ''}`} />
                </span>
              </button>
            </div>
          </section>
        ) : (
          <section className="liquid-nav rounded-[2.2rem] p-5 sm:p-6 flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
              <FileSpreadsheet size={20} aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-semibold">Belum ada Google Spreadsheet yang terhubung</h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                Begitu kamu menghubungkan URL Web App di bawah, Lar Finance langsung mengirim <strong>100% histori transaksimu sejak hari pertama</strong> (bukan hanya mulai hari ini) ke 7 tab rapi: Ringkasan, Transaksi, Per_Bulan, Dompet, Transfer, Rekonsiliasi, dan Utang_Piutang.
              </p>
            </div>
          </section>
        )}

        {statusError && (
          <div role="alert" className="rounded-2xl bg-rose-500/10 border border-rose-500/25 p-4 text-xs sm:text-sm font-medium text-rose-700 dark:text-rose-300">
            {statusError}
          </div>
        )}

        {progressText && (
          <div role="status" className="liquid-nav rounded-2xl p-4 flex items-center gap-3 text-xs sm:text-sm font-medium text-indigo-700 dark:text-indigo-300">
            <RefreshCw size={16} className="animate-spin shrink-0" aria-hidden="true" />
            <span>{progressText}</span>
          </div>
        )}

        <details
          open={!isConnected}
          className="liquid-nav rounded-[2.2rem] p-5 sm:p-7 group"
        >
          <summary className="list-none min-h-[44px] flex items-center gap-2.5 text-sm sm:text-base font-semibold select-none rounded-xl">
            <ChevronRight
              size={18}
              aria-hidden="true"
              className="text-indigo-600 dark:text-indigo-300 shrink-0 transition-transform group-open:rotate-90"
            />
            <FileSpreadsheet size={18} className="text-indigo-600 dark:text-indigo-300 shrink-0" aria-hidden="true" />
            <span>
              {isConnected
                ? 'Kode Apps Script V2 (Dashboard rapi, tabel berwarna & grafik otomatis)'
                : 'Panduan pasang 1 menit & kode Google Apps Script'}
            </span>
          </summary>

          <div className="mt-4 pt-5 border-t border-slate-200/70 dark:border-white/10 space-y-4">
            {isConnected ? (
              <div className="rounded-2xl bg-indigo-500/10 border border-indigo-500/20 p-4 text-xs sm:text-sm text-slate-700 dark:text-slate-200 space-y-1.5 leading-relaxed">
                <p className="font-semibold text-indigo-700 dark:text-indigo-300">
                  Cara memperbarui tampilan Spreadsheet tanpa mengubah URL &amp; koneksi:
                </p>
                <ol className="list-decimal list-inside space-y-1">
                  <li>Klik <strong>Salin kode Apps Script</strong> di bawah, lalu buka tab editor <strong>Apps Script (Kode.gs)</strong> milikmu, hapus isi lama, tempel kode baru ini, dan simpan (<code>Ctrl+S</code>).</li>
                  <li>Di kanan atas Apps Script, klik <strong>Terapkan &gt; Kelola penerapan</strong>, klik ikon <strong>Pensil (Edit)</strong>, ubah bagian <em>Versi</em> ke <strong>Versi baru</strong>, lalu klik <strong>Terapkan</strong>.</li>
                  <li>URL Web App kamu tetap sama persis. Cukup klik tombol hijau <strong>Sinkronkan semua sekarang</strong> di atas untuk langsung menerapkan desain baru.</li>
                </ol>
              </div>
            ) : (
              <ol className="list-decimal list-inside space-y-2 text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                <li>Buka <a href="https://sheets.new" target="_blank" rel="noopener noreferrer" className="font-semibold text-indigo-700 dark:text-indigo-300 underline hover:text-indigo-800">sheets.new</a> di Google Drive pribadimu dan beri nama bebas (misalnya <strong>Arsip Lar Finance</strong>).</li>
                <li>Di menu atas Spreadsheet, klik <strong>Extensions &gt; Apps Script</strong>, hapus kode bawaan <code>myFunction</code>, lalu tempel kode di bawah ini (token keamananmu sudah terisi otomatis di dalamnya).</li>
                <li>Klik tombol biru <strong>Deploy &gt; New deployment</strong>, pilih tipe <strong>Web app</strong>, atur <em>Execute as</em> ke <strong>Me</strong>, dan atur <em>Who has access</em> ke <strong>Anyone</strong>, lalu klik <strong>Deploy</strong> dan berikan izin akses Spreadsheet.</li>
                <li>Salin <strong>Web app URL</strong> berakhiran <code>/exec</code>, tempel ke kolom form di bawah, lalu tekan <strong>Hubungkan &amp; kirim seluruh histori</strong>.</li>
              </ol>
            )}

            <div className="rounded-2xl bg-slate-900 text-slate-100 p-4 border border-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <span className="text-xs font-semibold text-slate-200">
                  Code.gs (siap tempel ke Apps Script)
                </span>
                <span className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    onClick={copyAppsScript}
                    data-copied={copyState === 'copied' ? '' : undefined}
                    data-failed={copyState === 'failed' ? '' : undefined}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] transition text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    {copyState === 'copied' ? (
                      <Check size={14} aria-hidden="true" />
                    ) : (
                      <Copy size={14} aria-hidden="true" />
                    )}
                    <span>Salin kode Apps Script</span>
                  </button>
                  <span
                    role="status"
                    className={`text-xs font-semibold transition-opacity ${
                      copyLiveText ? 'opacity-100 text-emerald-300' : 'opacity-0'
                    }`}
                  >
                    {copyLiveText}
                  </span>
                </span>
              </div>
              <pre className="max-h-60 overflow-auto text-[11px] leading-relaxed text-slate-200 font-mono whitespace-pre p-2 rounded-xl bg-slate-950/70">
                <code id="apps-script-snippet">{scriptCode}</code>
              </pre>
            </div>
          </div>
        </details>

        <section className="liquid-nav rounded-[2.2rem] p-5 sm:p-7">
          <h2 id="gsheets-form-heading" className="text-lg font-semibold mb-1">Pengaturan koneksi Web App</h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mb-5">
            Konfigurasi ini tersimpan di akunmu sehingga iPhone maupun laptop otomatis terhubung ke Spreadsheet yang sama.
          </p>

          <form aria-labelledby="gsheets-form-heading" onSubmit={connectAndSyncAll} className="space-y-4">
            <div>
              <label htmlFor="gsheets-webhook-url" className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                <Link2 size={14} aria-hidden="true" />
                Web App URL dari Google Apps Script
              </label>
              <input
                id="gsheets-webhook-url"
                name="webhookUrl"
                type="url"
                required
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={Boolean(statusError) || undefined}
                value={webhookInput}
                onChange={(e) => {
                  setWebhookInput(e.target.value);
                  if (statusError) setStatusError('');
                }}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="w-full min-h-[48px] rounded-2xl px-4 py-3 text-sm font-medium outline-none"
              />
            </div>

            <div>
              <label htmlFor="gsheets-secret-token" className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                <KeyRound size={14} aria-hidden="true" />
                Secret token keamanan
              </label>
              <input
                id="gsheets-secret-token"
                name="secretToken"
                type="text"
                required
                minLength={8}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                aria-describedby="gsheets-secret-hint"
                value={secretInput}
                onChange={(e) => {
                  setSecretInput(e.target.value);
                  if (statusError) setStatusError('');
                }}
                className="w-full min-h-[48px] rounded-2xl px-4 py-3 text-sm font-mono outline-none"
              />
              <p id="gsheets-secret-hint" className="text-xs text-slate-600 dark:text-slate-300 mt-1.5">
                Token ini mencegah orang lain mengirim data ke URL Apps Script milikmu. Jika kamu mengubah token ini, salin ulang kode Apps Script di atas lalu perbarui deployment.
              </p>
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={Boolean(busyMode)}
                className="min-h-[48px] px-5 py-3 rounded-2xl liquid-primary hover:opacity-95 active:scale-[0.99] transition text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50"
              >
                <ShieldCheck size={16} aria-hidden="true" />
                <span>
                  {busyMode === 'sync'
                    ? 'Menyinkronkan seluruh histori…'
                    : isConnected
                      ? 'Simpan & sinkronkan ulang seluruh histori'
                      : 'Hubungkan & kirim seluruh histori'}
                </span>
              </button>

              <button
                type="button"
                disabled={Boolean(busyMode)}
                onClick={handleRestoreFromSheets}
                className="min-h-[48px] px-4 py-3 rounded-2xl liquid-nav-pill hover:bg-white/80 dark:hover:bg-white/15 active:scale-[0.99] transition text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-2 disabled:opacity-50"
              >
                <DownloadCloud size={16} aria-hidden="true" />
                <span>{busyMode === 'restore' ? 'Memulihkan…' : 'Pulihkan dari Spreadsheet'}</span>
              </button>

              {config.webhookUrl && (
                <button
                  type="button"
                  disabled={Boolean(busyMode)}
                  onClick={disconnectSheets}
                  className="min-h-[48px] px-4 py-3 rounded-2xl bg-rose-500/10 hover:bg-rose-500/20 active:scale-[0.99] transition text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 ml-auto"
                >
                  <Unplug size={15} aria-hidden="true" />
                  <span>Putuskan</span>
                </button>
              )}
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}
