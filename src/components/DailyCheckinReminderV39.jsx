import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { format } from 'date-fns';
import { Bell, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import {
  dismissDailyReminderForToday,
  getDismissedReminderDate,
  getNotifiedReminderDate,
  HABIT_EVENTS,
  loadReminderSettings,
  markDailyReminderNotified,
  shouldShowDailyReminder,
} from '../lib/habitsAndPresetsV39';

export default function DailyCheckinReminderV39() {
  const { user } = useAuth();
  const location = useLocation();
  const [visible, setVisible] = useState(false);
  const [reminderTime, setReminderTime] = useState('20:30');

  const evaluateReminder = useCallback(async () => {
    if (!user?.id || location.pathname === '/input') {
      setVisible(false);
      return;
    }

    const now = new Date();
    const settings = loadReminderSettings(user);
    const dismissedDate = getDismissedReminderDate(user.id);
    setReminderTime(settings.reminderTime);

    if (!shouldShowDailyReminder({ settings, loggedToday: false, dismissedDate, now })) {
      setVisible(false);
      return;
    }

    const todayStr = format(now, 'yyyy-MM-dd');
    const { count, error } = await supabase
      .from('transactions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('transaction_date', todayStr);

    if (error || (count || 0) > 0) {
      setVisible(false);
      return;
    }

    setVisible(true);

    if (
      settings.browserNotify
      && typeof Notification !== 'undefined'
      && Notification.permission === 'granted'
      && getNotifiedReminderDate(user.id) !== todayStr
    ) {
      try {
        new Notification('Pengingat Catat Harian - Lar Finance', {
          body: 'Belum ada transaksi tercatat hari ini. Yuk cek apakah ada pengeluaran yang kelupaan.',
        });
        markDailyReminderNotified(user.id, now);
      } catch {
        // Ignore platform Notification constructor failures on restricted mobile webviews.
      }
    }
  }, [user, location.pathname]);

  useEffect(() => {
    evaluateReminder();
    const timer = window.setInterval(evaluateReminder, 60 * 1000);
    window.addEventListener(HABIT_EVENTS.REMINDER_CHANGED, evaluateReminder);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(HABIT_EVENTS.REMINDER_CHANGED, evaluateReminder);
    };
  }, [evaluateReminder]);

  if (!visible || !user?.id || location.pathname === '/input') return null;

  const dismissToday = () => {
    dismissDailyReminderForToday(user.id, new Date());
    setVisible(false);
  };

  return (
    <aside
      role="status"
      aria-live="polite"
      className="fixed z-[80] left-4 right-4 bottom-24 md:left-auto md:right-6 md:bottom-6 md:w-[390px] liquid-nav rounded-[1.8rem] border border-white/75 dark:border-white/15 p-4 sm:p-5 shadow-2xl"
    >
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-2xl bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
          <Bell size={18} aria-hidden="true" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[10px] uppercase tracking-[0.14em] font-semibold text-amber-700 dark:text-amber-300">
                Check-in malam · {reminderTime}
              </p>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                Belum ada catatan hari ini
              </h2>
            </div>
            <button
              type="button"
              onClick={dismissToday}
              aria-label="Tutup pengingat hari ini"
              className="w-11 h-11 -mr-2 -mt-2 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/10 shrink-0"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
            Biar streak tidak putus dan cashflow tetap akurat, cek apakah ada belanja atau jajan hari ini.
          </p>

          <div className="flex items-center gap-2 mt-3">
            <button
              type="button"
              onClick={dismissToday}
              className="min-h-[44px] flex-1 px-3 rounded-xl liquid-nav-pill text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Nihil hari ini
            </button>
            <Link
              to="/input"
              onClick={() => setVisible(false)}
              className="min-h-[44px] flex-1 px-3.5 rounded-xl liquid-primary text-white text-xs font-semibold inline-flex items-center justify-center"
            >
              Catat sekarang
            </Link>
          </div>
        </div>
      </div>
    </aside>
  );
}
