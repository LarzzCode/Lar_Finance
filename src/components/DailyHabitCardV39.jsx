import { useEffect, useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Check, Clock, Flame, Settings2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import {
  calculateLoggingStreak,
  dismissDailyReminderForToday,
  getDismissedReminderDate,
  HABIT_EVENTS,
  loadReminderSettings,
  saveReminderSettings,
  shouldShowDailyReminder,
} from '../lib/habitsAndPresetsV39';
import NativeModalDialog from './NativeModalDialog';

export default function DailyHabitCardV39({ user, transactions = [], loading = false }) {
  const uid = useId();
  const [settings, setSettings] = useState(() => loadReminderSettings(user));
  const [dismissedDate, setDismissedDate] = useState(() => getDismissedReminderDate(user?.id));
  const [modalOpen, setModalOpen] = useState(false);
  const [draft, setDraft] = useState(() => loadReminderSettings(user));
  const [saving, setSaving] = useState(false);
  const [notifPermission, setNotifPermission] = useState(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  useEffect(() => {
    const syncState = () => {
      setSettings(loadReminderSettings(user));
      setDismissedDate(getDismissedReminderDate(user?.id));
    };
    syncState();
    window.addEventListener(HABIT_EVENTS.REMINDER_CHANGED, syncState);
    return () => window.removeEventListener(HABIT_EVENTS.REMINDER_CHANGED, syncState);
  }, [user?.id, user?.user_metadata?.daily_reminder]);

  const streak = useMemo(
    () => calculateLoggingStreak(transactions, new Date()),
    [transactions]
  );

  const showEveningPrompt = useMemo(
    () =>
      !loading
      && shouldShowDailyReminder({
        settings,
        loggedToday: streak.loggedToday,
        dismissedDate,
        now: new Date(),
      }),
    [loading, settings, streak.loggedToday, dismissedDate]
  );

  const openSettings = () => {
    setDraft(settings);
    if (typeof Notification !== 'undefined') {
      setNotifPermission(Notification.permission);
    }
    setModalOpen(true);
  };

  const handleToggleBrowserNotify = async (checked) => {
    if (!checked) {
      setDraft((prev) => ({ ...prev, browserNotify: false }));
      return;
    }
    if (typeof Notification === 'undefined') {
      toast.error('Browser ini belum mendukung notifikasi sistem.');
      return;
    }
    if (Notification.permission === 'granted') {
      setNotifPermission('granted');
      setDraft((prev) => ({ ...prev, browserNotify: true }));
      return;
    }
    if (Notification.permission === 'denied') {
      setNotifPermission('denied');
      toast.error('Izin notifikasi diblokir di pengaturan browser.');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setNotifPermission(result);
      if (result === 'granted') {
        setDraft((prev) => ({ ...prev, browserNotify: true }));
      } else {
        toast('Notifikasi sistem tidak diaktifkan; pengingat tetap tampil di dalam aplikasi.');
      }
    } catch {
      toast.error('Gagal meminta izin notifikasi browser.');
    }
  };

  const handleSaveSettings = async (event) => {
    event.preventDefault();
    setSaving(true);
    const saved = await saveReminderSettings(supabase, user, draft);
    setSettings(saved);
    setSaving(false);
    setModalOpen(false);
    toast.success(
      saved.enabled
        ? `Pengingat harian diatur ke pukul ${saved.reminderTime}`
        : 'Pengingat harian dinonaktifkan'
    );
  };

  const handleDismissToday = () => {
    const nextDate = dismissDailyReminderForToday(user?.id, new Date());
    setDismissedDate(nextDate);
    toast.success('Oke, dicatat nihil untuk hari ini');
  };

  const statusText = loading
    ? 'Menghitung ritme catatan harian…'
    : streak.loggedToday
      ? `Sudah catat ${streak.todayCount} transaksi hari ini`
      : streak.atRisk
        ? 'Belum catat hari ini. Catat sebelum tengah malam agar streak berlanjut.'
        : streak.currentStreak > 0
          ? 'Streak harian aktif'
          : 'Mulai streak pertamamu dengan mencatat 1 transaksi hari ini.';

  return (
    <>
      <section className="liquid-nav rounded-[2.2rem] p-5 md:p-6 mb-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
              streak.loggedToday
                ? 'bg-emerald-500/14 text-emerald-700 dark:text-emerald-300'
                : streak.atRisk
                  ? 'bg-amber-500/14 text-amber-700 dark:text-amber-300'
                  : 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300'
            }`}>
              <Flame size={21} aria-hidden="true" />
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[10px] uppercase tracking-[0.15em] text-slate-600 dark:text-slate-300">
                  Kebiasaan mencatat
                </p>
                {!loading && streak.bestStreak > 0 && (
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    · Rekor {streak.bestStreak} hari
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-baseline gap-2.5 mt-1">
                <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.03em] tabular-nums">
                  {loading ? '…' : `${streak.currentStreak} hari berturut-turut`}
                </h2>
              </div>

              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                {statusText}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
            <div
              role="group"
              aria-label="Checklist 7 hari terakhir"
              className="grid grid-cols-7 gap-1.5"
            >
              {streak.last7Days.map((day) => (
                <div
                  key={day.date}
                  aria-label={`${day.dayLabel} ${day.date}: ${day.logged ? `${day.count} transaksi` : 'belum ada catatan'}`}
                  title={`${day.dayLabel} (${day.date}): ${day.logged ? `${day.count} transaksi` : 'kosong'}`}
                  className={`min-w-[40px] rounded-xl px-1.5 py-2 flex flex-col items-center justify-center border text-center ${
                    day.logged
                      ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-800 dark:text-emerald-200'
                      : day.isToday
                        ? 'bg-indigo-500/10 border-indigo-500/35 text-indigo-800 dark:text-indigo-200'
                        : 'bg-white/45 dark:bg-white/[.03] border-slate-200/80 dark:border-white/10 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <span className="text-[10px] font-semibold uppercase">{day.dayLabel}</span>
                  <span className="mt-1 h-4 flex items-center justify-center text-[11px] font-semibold">
                    {day.logged ? <Check size={13} strokeWidth={2.5} aria-hidden="true" /> : '-'}
                  </span>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={openSettings}
              className="min-h-[44px] px-3.5 py-2 rounded-2xl liquid-nav-pill text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-2 shrink-0"
            >
              <Settings2 size={15} aria-hidden="true" />
              <span>
                {settings.enabled ? `Pengingat ${settings.reminderTime}` : 'Atur pengingat'}
              </span>
            </button>
          </div>
        </div>

        {showEveningPrompt && (
          <div className="mt-4 pt-4 border-t border-slate-200/80 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <Bell size={16} className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                Sudah lewat jam <strong>{settings.reminderTime}</strong> dan belum ada transaksi tercatat hari ini. Ada pengeluaran yang kelupaan?
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDismissToday}
                className="min-h-[44px] px-3.5 py-2 rounded-xl liquid-nav-pill text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Nihil hari ini
              </button>
              <Link
                to="/input"
                className="min-h-[44px] px-4 py-2 rounded-xl liquid-primary text-white text-xs font-semibold inline-flex items-center justify-center"
              >
                Catat sekarang
              </Link>
            </div>
          </div>
        )}
      </section>

      <NativeModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Pengingat catat harian"
        subtitle="Bantu menjaga kebiasaan mencatat pengeluaran sebelum istirahat malam."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveSettings} className="space-y-4">
          <label
            htmlFor={`${uid}-enabled`}
            className="flex items-center justify-between gap-3 rounded-2xl bg-slate-100/80 dark:bg-white/[.04] border border-slate-200/70 dark:border-white/10 p-4 min-h-[52px]"
          >
            <div>
              <span className="text-sm font-semibold text-slate-900 dark:text-white block">
                Aktifkan pengingat harian
              </span>
              <span className="text-xs text-slate-600 dark:text-slate-300 block mt-0.5">
                Tampil hanya jika kamu belum mencatat transaksi hari ini.
              </span>
            </div>
            <input
              id={`${uid}-enabled`}
              type="checkbox"
              checked={draft.enabled}
              onChange={(e) => setDraft((prev) => ({ ...prev, enabled: e.target.checked }))}
              className="w-5 h-5 rounded accent-indigo-600 shrink-0"
            />
          </label>

          <div>
            <label
              htmlFor={`${uid}-time`}
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
            >
              <Clock size={14} aria-hidden="true" />
              <span>Jam pengingat malam</span>
            </label>
            <input
              id={`${uid}-time`}
              type="time"
              required
              disabled={!draft.enabled}
              value={draft.reminderTime}
              onChange={(e) => setDraft((prev) => ({ ...prev, reminderTime: e.target.value || '20:30' }))}
              className="w-full min-h-[48px] rounded-2xl px-4 py-3 text-sm font-medium tabular-nums outline-none disabled:opacity-50"
            />
          </div>

          <label
            htmlFor={`${uid}-browser-notif`}
            className={`flex items-center justify-between gap-3 rounded-2xl bg-slate-100/80 dark:bg-white/[.04] border border-slate-200/70 dark:border-white/10 p-4 min-h-[52px] ${
              notifPermission === 'unsupported' ? 'opacity-60' : ''
            }`}
          >
            <div>
              <span className="text-sm font-semibold text-slate-900 dark:text-white block">
                Notifikasi browser
              </span>
              <span className="text-xs text-slate-600 dark:text-slate-300 block mt-0.5">
                {notifPermission === 'unsupported'
                  ? 'Perangkat ini tidak mendukung notifikasi web.'
                  : notifPermission === 'denied'
                    ? 'Izin notifikasi ditolak di browser; pengingat tetap tampil di aplikasi.'
                    : 'Munculkan notifikasi perangkat saat tab Lar Finance terbuka melewati jam target.'}
              </span>
            </div>
            <input
              id={`${uid}-browser-notif`}
              type="checkbox"
              disabled={!draft.enabled || notifPermission === 'unsupported'}
              checked={draft.browserNotify}
              onChange={(e) => handleToggleBrowserNotify(e.target.checked)}
              className="w-5 h-5 rounded accent-indigo-600 shrink-0"
            />
          </label>

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[48px] px-5 py-3 rounded-2xl liquid-primary text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Check size={16} aria-hidden="true" />
            <span>{saving ? 'Menyimpan…' : 'Simpan jadwal pengingat'}</span>
          </button>
        </form>
      </NativeModalDialog>
    </>
  );
}
