import { format, parseISO, subDays } from 'date-fns';
import {
  normalizeTransactionTime,
  parseUserTagsInput,
  withReceiptTag,
} from './financeDataV35.js';

export const MAX_QUICK_PRESETS = 12;

export const DEFAULT_REMINDER_SETTINGS = {
  enabled: true,
  reminderTime: '20:30',
  browserNotify: false,
};

const PRESETS_CHANGED_EVENT = 'larfinance:quick-presets-updated';
const REMINDER_CHANGED_EVENT = 'larfinance:daily-reminder-updated';

const presetsStorageKey = (userId) => `lar-finance-quick-presets:${userId}`;
const reminderStorageKey = (userId) => `lar-finance-daily-reminder:${userId}`;
const dismissedDateKey = (userId) => `lar-finance-daily-reminder-dismissed:${userId}`;
const notifiedDateKey = (userId) => `lar-finance-daily-reminder-notified:${userId}`;

const WEEKDAY_SHORT_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

const dispatchBrowserEvent = (eventName) => {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
    window.dispatchEvent(new CustomEvent(eventName));
  }
};

export const HABIT_EVENTS = {
  PRESETS_CHANGED: PRESETS_CHANGED_EVENT,
  REMINDER_CHANGED: REMINDER_CHANGED_EVENT,
};

const createPresetId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `preset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
};

export function sanitizeQuickPreset(raw = {}) {
  const type = raw?.type === 'income' ? 'income' : 'expense';
  const amount = Math.round(Math.abs(Number(raw?.amount || 0)));
  const label = String(raw?.label || '').trim().slice(0, 48);
  const description = String(raw?.description || '').trim().slice(0, 180);
  const tags = Array.isArray(raw?.tags)
    ? parseUserTagsInput(raw.tags.join(','))
    : parseUserTagsInput(raw?.tags || '');

  return {
    id: String(raw?.id || '').trim() || createPresetId(),
    label,
    type,
    amount: Number.isFinite(amount) && amount > 0 ? amount : 0,
    category_id: raw?.category_id != null && raw.category_id !== '' ? String(raw.category_id) : '',
    wallet_id: raw?.wallet_id != null && raw.wallet_id !== '' ? String(raw.wallet_id) : '',
    description,
    tags,
    includeCurrentTime: raw?.includeCurrentTime !== false,
  };
}

export function sanitizeQuickPresetsList(list = []) {
  if (!Array.isArray(list)) return [];
  const seenIds = new Set();
  const cleaned = [];

  for (const item of list) {
    const normalized = sanitizeQuickPreset(item);
    if (!normalized.label || normalized.amount <= 0) continue;
    if (seenIds.has(normalized.id)) {
      normalized.id = createPresetId();
    }
    seenIds.add(normalized.id);
    cleaned.push(normalized);
    if (cleaned.length >= MAX_QUICK_PRESETS) break;
  }

  return cleaned;
}

export function loadQuickPresets(user) {
  const userId = user?.id;
  const metaList = user?.user_metadata?.quick_presets;
  let localList = null;

  if (userId && typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(presetsStorageKey(userId));
      if (raw != null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          localList = sanitizeQuickPresetsList(parsed);
        }
      }
    } catch {
      localList = null;
    }
  }

  if (localList !== null) return localList;

  const fallbackList = sanitizeQuickPresetsList(Array.isArray(metaList) ? metaList : []);
  if (userId && fallbackList.length > 0 && typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(presetsStorageKey(userId), JSON.stringify(fallbackList));
    } catch {
      // Ignore storage quota errors in restricted browsers.
    }
  }
  return fallbackList;
}

export async function saveQuickPresets(supabase, user, presets = [], { syncMetadata = true } = {}) {
  const normalized = sanitizeQuickPresetsList(presets);
  if (!user?.id) return normalized;

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(presetsStorageKey(user.id), JSON.stringify(normalized));
      dispatchBrowserEvent(PRESETS_CHANGED_EVENT);
    } catch {
      // Ignore storage quota restrictions.
    }
  }

  if (syncMetadata && supabase?.auth?.updateUser) {
    try {
      await supabase.auth.updateUser({
        data: {
          quick_presets: normalized,
        },
      });
    } catch {
      // Keep local presets even if offline.
    }
  }

  return normalized;
}

export function clearLocalPresetsCache(userId) {
  if (!userId || typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(presetsStorageKey(userId));
  } catch {
    // Ignore storage cleanup restrictions.
  }
}

export function buildTransactionRowFromPreset({
  preset,
  userId,
  wallets = [],
  categories = [],
  now = new Date(),
} = {}) {
  if (!userId) {
    return { row: null, error: 'Sesi pengguna belum aktif.' };
  }

  const normalized = sanitizeQuickPreset(preset);
  if (!Number.isFinite(normalized.amount) || normalized.amount <= 0) {
    return { row: null, error: 'Nominal template harus lebih dari Rp 0.' };
  }

  const wallet = wallets.find((w) => String(w.id) === String(normalized.wallet_id));
  if (!wallet) {
    return { row: null, error: 'Dompet pada template tidak ditemukan. Pilih ulang dompet.' };
  }

  const category = categories.find(
    (c) => String(c.id) === String(normalized.category_id) && c.type === normalized.type
  );
  if (!category) {
    return { row: null, error: 'Kategori pada template tidak valid atau sudah dihapus.' };
  }

  const txTime = normalized.includeCurrentTime ? format(now, 'HH:mm') : '';
  const tags = withReceiptTag(normalized.tags, '', txTime);
  const desc =
    normalized.description
    || normalized.label
    || (normalized.type === 'income' ? 'Pemasukan' : 'Pengeluaran');

  return {
    error: null,
    row: {
      user_id: userId,
      amount: normalized.amount,
      transaction_date: format(now, 'yyyy-MM-dd'),
      description: desc.slice(0, 180),
      category_id: category.id,
      wallet_id: wallet.id,
      payment_method: wallet.name || 'Manual',
      tags,
    },
  };
}

export function calculateLoggingStreak(transactions = [], now = new Date()) {
  const todayStr = format(now, 'yyyy-MM-dd');
  const yesterdayStr = format(subDays(now, 1), 'yyyy-MM-dd');
  const countsByDate = new Map();

  for (const tx of Array.isArray(transactions) ? transactions : []) {
    const rawDate = String(tx?.transaction_date || '').trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) continue;
    if (rawDate > todayStr) continue;
    countsByDate.set(rawDate, (countsByDate.get(rawDate) || 0) + 1);
  }

  const todayCount = countsByDate.get(todayStr) || 0;
  const loggedToday = todayCount > 0;

  // Keep the active streak alive until midnight if yesterday was logged.
  let currentStreak = 0;
  if (loggedToday || countsByDate.has(yesterdayStr)) {
    let cursor = loggedToday ? now : subDays(now, 1);
    while (countsByDate.has(format(cursor, 'yyyy-MM-dd'))) {
      currentStreak += 1;
      cursor = subDays(cursor, 1);
    }
  }

  const atRisk = !loggedToday && currentStreak > 0;

  const ascendingDates = [...countsByDate.keys()].sort((a, b) => a.localeCompare(b));
  let bestStreak = 0;
  let running = 0;
  let prevDateObj = null;

  for (const dateStr of ascendingDates) {
    const currentDateObj = parseISO(dateStr);
    if (prevDateObj && format(subDays(currentDateObj, 1), 'yyyy-MM-dd') === format(prevDateObj, 'yyyy-MM-dd')) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > bestStreak) bestStreak = running;
    prevDateObj = currentDateObj;
  }

  const last7Days = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = subDays(now, offset);
    const dateKey = format(d, 'yyyy-MM-dd');
    const count = countsByDate.get(dateKey) || 0;
    last7Days.push({
      date: dateKey,
      dayLabel: WEEKDAY_SHORT_ID[d.getDay()],
      count,
      logged: count > 0,
      isToday: offset === 0,
    });
  }

  return {
    currentStreak,
    bestStreak,
    todayCount,
    loggedToday,
    atRisk,
    last7Days,
  };
}

export function sanitizeReminderSettings(raw = {}) {
  const normalizedTime = normalizeTransactionTime(raw?.reminderTime) || DEFAULT_REMINDER_SETTINGS.reminderTime;
  return {
    enabled: typeof raw?.enabled === 'boolean' ? raw.enabled : DEFAULT_REMINDER_SETTINGS.enabled,
    reminderTime: normalizedTime,
    browserNotify: Boolean(raw?.browserNotify),
  };
}

export function loadReminderSettings(user) {
  const userId = user?.id;
  const metaSettings = user?.user_metadata?.daily_reminder || null;
  let localSettings = null;

  if (userId && typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(reminderStorageKey(userId));
      if (raw) {
        localSettings = sanitizeReminderSettings(JSON.parse(raw));
      }
    } catch {
      localSettings = null;
    }
  }

  if (localSettings) return localSettings;

  const merged = sanitizeReminderSettings(metaSettings || DEFAULT_REMINDER_SETTINGS);
  if (userId && typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(reminderStorageKey(userId), JSON.stringify(merged));
    } catch {
      // Ignore storage quota errors.
    }
  }
  return merged;
}

export async function saveReminderSettings(supabase, user, nextSettings = {}, { syncMetadata = true } = {}) {
  const normalized = sanitizeReminderSettings(nextSettings);
  if (!user?.id) return normalized;

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(reminderStorageKey(user.id), JSON.stringify(normalized));
      dispatchBrowserEvent(REMINDER_CHANGED_EVENT);
    } catch {
      // Ignore storage quota restrictions.
    }
  }

  if (syncMetadata && supabase?.auth?.updateUser) {
    try {
      await supabase.auth.updateUser({
        data: {
          daily_reminder: normalized,
        },
      });
    } catch {
      // Keep local reminder preferences even when offline.
    }
  }

  return normalized;
}

export function getDismissedReminderDate(userId) {
  if (!userId || typeof window === 'undefined' || !window.localStorage) return '';
  try {
    return window.localStorage.getItem(dismissedDateKey(userId)) || '';
  } catch {
    return '';
  }
}

export function dismissDailyReminderForToday(userId, now = new Date()) {
  const todayStr = format(now, 'yyyy-MM-dd');
  if (userId && typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(dismissedDateKey(userId), todayStr);
      dispatchBrowserEvent(REMINDER_CHANGED_EVENT);
    } catch {
      // Ignore storage quota restrictions.
    }
  }
  return todayStr;
}

export function getNotifiedReminderDate(userId) {
  if (!userId || typeof window === 'undefined' || !window.localStorage) return '';
  try {
    return window.localStorage.getItem(notifiedDateKey(userId)) || '';
  } catch {
    return '';
  }
}

export function markDailyReminderNotified(userId, now = new Date()) {
  const todayStr = format(now, 'yyyy-MM-dd');
  if (userId && typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(notifiedDateKey(userId), todayStr);
    } catch {
      // Ignore storage quota restrictions.
    }
  }
  return todayStr;
}

export function clearLocalHabitCaches(userId) {
  if (!userId || typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(reminderStorageKey(userId));
    window.localStorage.removeItem(dismissedDateKey(userId));
    window.localStorage.removeItem(notifiedDateKey(userId));
  } catch {
    // Ignore storage cleanup restrictions.
  }
}

export function shouldShowDailyReminder({
  settings = DEFAULT_REMINDER_SETTINGS,
  loggedToday = false,
  dismissedDate = '',
  now = new Date(),
} = {}) {
  if (!settings?.enabled || loggedToday) return false;
  const todayStr = format(now, 'yyyy-MM-dd');
  if (dismissedDate === todayStr) return false;
  const targetTime = normalizeTransactionTime(settings.reminderTime) || DEFAULT_REMINDER_SETTINGS.reminderTime;
  const currentHHmm = format(now, 'HH:mm');
  return currentHHmm >= targetTime;
}
