import { format, startOfMonth, endOfMonth } from 'date-fns';

export const STEALTH_STORAGE_KEY = 'lar-finance-stealth-mode';

const readInitialStealth = () => {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(STEALTH_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
};

let globalStealthMode = readInitialStealth();

export const setGlobalStealthMode = (enabled) => {
  globalStealthMode = Boolean(enabled);
};

export const getGlobalStealthMode = () => globalStealthMode;

export const rupiahPlain = (value) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);

export const rupiah = (value) => (globalStealthMode ? 'Rp ••••••' : rupiahPlain(value));

export const normalizeTransactionTime = (value) => {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const match = raw.match(/^([01]?\d|2[0-3])[:.]([0-5]\d)(?:[:.][0-5]\d)?$/);
  if (!match) return '';
  return `${match[1].padStart(2, '0')}:${match[2]}`;
};

export const isInternalSystemTag = (tag) => {
  const normalized = String(tag || '').trim().toLowerCase();
  return (
    normalized.startsWith('receipt:')
    || normalized.startsWith('bill:')
    || normalized.startsWith('time:')
    || normalized.startsWith('refund-of:')
    || normalized.startsWith('refund-by:')
  );
};

const isPreservedMetaTag = (tag) => {
  const normalized = String(tag || '').trim().toLowerCase();
  return (
    normalized.startsWith('bill:')
    || normalized.startsWith('refund-of:')
    || normalized.startsWith('refund-by:')
  );
};

export const visibleUserTags = (tags = []) =>
  (Array.isArray(tags) ? tags : []).filter((tag) => tag && !isInternalSystemTag(tag));

export const extractReceiptRef = (tags = []) => {
  if (!Array.isArray(tags)) return '';
  const hit = tags.find((tag) => String(tag || '').startsWith('receipt:'));
  return hit ? String(hit).slice('receipt:'.length) : '';
};

export const extractTransactionTime = (tags = []) => {
  if (!Array.isArray(tags)) return '';
  const hit = tags.find((tag) => String(tag || '').toLowerCase().startsWith('time:'));
  return hit ? normalizeTransactionTime(String(hit).slice('time:'.length)) : '';
};

export const parseUserTagsInput = (value) =>
  [...new Set(
    String(value || '')
      .split(',')
      .map((tag) => tag.trim().replace(/^#/, ''))
      .filter((tag) => tag && !isInternalSystemTag(tag))
      .map((tag) => tag.slice(0, 40))
  )];

export const withReceiptTag = (userTags = [], receiptRef = '', transactionTime = undefined) => {
  const normalizedInput = Array.isArray(userTags) ? userTags : parseUserTagsInput(userTags);
  const cleaned = visibleUserTags(normalizedInput);
  const metaTags = (Array.isArray(userTags) ? userTags : []).filter(isPreservedMetaTag);
  const resolvedTime =
    transactionTime === undefined
      ? extractTransactionTime(Array.isArray(userTags) ? userTags : [])
      : normalizeTransactionTime(transactionTime);
  const next = [...cleaned, ...metaTags];
  if (resolvedTime) next.push(`time:${resolvedTime}`);
  if (receiptRef) next.push(`receipt:${receiptRef}`);
  return next;
};

export const mergeEditedTransactionTags = (
  originalTags = [],
  userTagsInput = '',
  nextReceiptRef = '',
  nextTransactionTime = undefined,
) => {
  const editedUserTags = Array.isArray(userTagsInput)
    ? visibleUserTags(userTagsInput)
    : parseUserTagsInput(userTagsInput);
  const preservedMetaTags = (Array.isArray(originalTags) ? originalTags : []).filter(isPreservedMetaTag);
  const resolvedTime =
    nextTransactionTime === undefined
      ? extractTransactionTime(originalTags)
      : normalizeTransactionTime(nextTransactionTime);
  const next = [...editedUserTags, ...preservedMetaTags];
  if (resolvedTime) next.push(`time:${resolvedTime}`);
  if (nextReceiptRef) next.push(`receipt:${nextReceiptRef}`);
  return next;
};

// Postgres stores `transactions.created_at` as `timestamp without time zone` in UTC,
// while `wallet_adjustments.created_at` and `transfers.created_at` include `+00:00`.
export function parseUtcTimestampMs(value) {
  if (value == null || value === '') return Number.NaN;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return Number.isFinite(value) ? value : Number.NaN;

  let normalized = String(value).trim();
  if (!normalized) return Number.NaN;

  normalized = normalized.replace(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})/, '$1T$2');
  // Normalize short Postgres timezone offsets (+00 / +0000) for Safari Date.parse compatibility.
  normalized = normalized.replace(/(T\d{2}:\d{2}:\d{2}(?:\.\d+)?)([+-]\d{2})(\d{2})$/, '$1$2:$3');
  normalized = normalized.replace(/(T\d{2}:\d{2}:\d{2}(?:\.\d+)?)([+-]\d{2})$/, '$1$2:00');

  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(normalized)) {
    normalized = `${normalized}Z`;
  }

  return Date.parse(normalized);
}

export const compareTransactionsChronologically = (a, b) => {
  const dateA = String(a?.transaction_date || '');
  const dateB = String(b?.transaction_date || '');
  if (dateA !== dateB) return dateB.localeCompare(dateA);

  const timeA = extractTransactionTime(a?.tags);
  const timeB = extractTransactionTime(b?.tags);
  if (timeA && timeB && timeA !== timeB) {
    return timeB.localeCompare(timeA);
  }

  const tsA = parseUtcTimestampMs(a?.created_at);
  const tsB = parseUtcTimestampMs(b?.created_at);
  if (Number.isFinite(tsA) && Number.isFinite(tsB) && tsA !== tsB) {
    return tsB - tsA;
  }

  const createdA = String(a?.created_at || '');
  const createdB = String(b?.created_at || '');
  if (createdA !== createdB) return createdB.localeCompare(createdA);

  return Number(b?.id || 0) - Number(a?.id || 0);
};

export const computeCategoryFrequencies = (transactions = []) => {
  const freq = {};
  (Array.isArray(transactions) ? transactions : []).forEach((item) => {
    if (item?.category_id != null) {
      freq[item.category_id] = (freq[item.category_id] || 0) + 1;
    }
  });
  return freq;
};

export const currentMonthRange = (date = new Date()) => ({
  start: format(startOfMonth(date), 'yyyy-MM-dd'),
  end: format(endOfMonth(date), 'yyyy-MM-dd'),
});

// PostgREST truncates unpaged selects at 1,000 rows; iterate ranges until exhausted.
export async function fetchAllUserRows(buildQuery, pageSize = 1000) {
  const allRows = [];
  let from = 0;

  while (true) {
    const { data, error } = await buildQuery().range(from, from + pageSize - 1);
    if (error) return { data: allRows, error };
    const batch = data || [];
    allRows.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }

  return { data: allRows, error: null };
}

export async function loadAccessibleCategories(supabase, userId, type) {
  const ownQuery = supabase.from('categories').select('*').eq('user_id', userId);
  const systemQuery = supabase.from('categories').select('*').is('user_id', null);

  if (type) {
    ownQuery.eq('type', type);
    systemQuery.eq('type', type);
  }

  const [ownRes, systemRes] = await Promise.all([
    ownQuery.order('name'),
    systemQuery.order('name'),
  ]);

  const error = ownRes.error || systemRes.error;
  if (error) return { data: [], error };

  const seen = new Set();
  return {
    data: [...(systemRes.data || []), ...(ownRes.data || [])].filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    }),
    error: null,
  };
}

const adjustmentSortValue = (item) =>
  `${item.adjustment_date || ''}|${item.created_at || ''}`;

const compareAdjustmentsChronologically = (a, b) => {
  const dateA = String(a?.adjustment_date || '');
  const dateB = String(b?.adjustment_date || '');
  if (dateA !== dateB) return dateA.localeCompare(dateB);
  const tsA = parseUtcTimestampMs(a?.created_at);
  const tsB = parseUtcTimestampMs(b?.created_at);
  if (Number.isFinite(tsA) && Number.isFinite(tsB) && tsA !== tsB) {
    return tsA - tsB;
  }
  return adjustmentSortValue(a).localeCompare(adjustmentSortValue(b));
};

const isAfterReconciliation = (itemDate, itemCreatedAt, anchorDate, anchorCreatedAt) => {
  if (!anchorDate) return true;
  if (!itemDate) return false;
  if (itemDate > anchorDate) return true;
  if (itemDate < anchorDate) return false;
  if (itemCreatedAt && anchorCreatedAt) {
    const itemTs = parseUtcTimestampMs(itemCreatedAt);
    const anchorTs = parseUtcTimestampMs(anchorCreatedAt);
    if (Number.isFinite(itemTs) && Number.isFinite(anchorTs)) {
      return itemTs > anchorTs;
    }
  }
  return false;
};

export function calculateWalletBalances(
  wallets = [],
  transactions = [],
  transfers = [],
  adjustments = [],
  date = new Date(),
) {
  const { start, end } = currentMonthRange(date);
  const today = format(date, 'yyyy-MM-dd');

  return wallets.map((wallet) => {
    const walletTx = transactions.filter((tx) => String(tx.wallet_id) === String(wallet.id));
    const incoming = transfers.filter((item) => String(item.to_wallet_id) === String(wallet.id));
    const outgoing = transfers.filter((item) => String(item.from_wallet_id) === String(wallet.id));
    const walletAdjustments = adjustments
      .filter((item) => String(item.wallet_id) === String(wallet.id) && (!item.adjustment_date || item.adjustment_date <= today))
      .sort(compareAdjustmentsChronologically);

    const totalIncome = walletTx
      .filter((tx) => tx.categories?.type === 'income')
      .reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
    const totalExpense = walletTx
      .filter((tx) => tx.categories?.type !== 'income')
      .reduce((sum, tx) => sum + Number(tx.amount || 0), 0);

    const monthIncome = walletTx
      .filter((tx) => tx.transaction_date >= start && tx.transaction_date <= end && tx.categories?.type === 'income')
      .reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
    const monthExpense = walletTx
      .filter((tx) => tx.transaction_date >= start && tx.transaction_date <= end && tx.categories?.type !== 'income')
      .reduce((sum, tx) => sum + Number(tx.amount || 0), 0);

    const totalTransferIn = incoming.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const totalTransferOut = outgoing.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const monthTransferIn = incoming
      .filter((item) => item.transfer_date >= start && item.transfer_date <= end)
      .reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const monthTransferOut = outgoing
      .filter((item) => item.transfer_date >= start && item.transfer_date <= end)
      .reduce((sum, item) => sum + Number(item.amount || 0), 0);

    const latestReconciliation = walletAdjustments.at(-1) || null;
    const startingBalance = Number(wallet.saldo_awal || 0);

    let currentBalance;

    if (latestReconciliation && Number.isFinite(Number(latestReconciliation.actual_balance))) {
      const anchorDate = latestReconciliation.adjustment_date;
      const anchorCreatedAt = latestReconciliation.created_at;
      const txAfterAnchor = walletTx.filter((tx) =>
        isAfterReconciliation(tx.transaction_date, tx.created_at, anchorDate, anchorCreatedAt)
      );
      const transferInAfterAnchor = incoming.filter((item) =>
        isAfterReconciliation(item.transfer_date, item.created_at, anchorDate, anchorCreatedAt)
      );
      const transferOutAfterAnchor = outgoing.filter((item) =>
        isAfterReconciliation(item.transfer_date, item.created_at, anchorDate, anchorCreatedAt)
      );

      currentBalance =
        Number(latestReconciliation.actual_balance || 0)
        + txAfterAnchor
          .filter((tx) => tx.categories?.type === 'income')
          .reduce((sum, tx) => sum + Number(tx.amount || 0), 0)
        - txAfterAnchor
          .filter((tx) => tx.categories?.type !== 'income')
          .reduce((sum, tx) => sum + Number(tx.amount || 0), 0)
        + transferInAfterAnchor.reduce((sum, item) => sum + Number(item.amount || 0), 0)
        - transferOutAfterAnchor.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    } else {
      currentBalance =
        startingBalance
        + totalIncome
        - totalExpense
        + totalTransferIn
        - totalTransferOut;
    }

    return {
      ...wallet,
      current_balance: currentBalance,
      lifetime_balance: currentBalance,
      historical_balance: currentBalance,

      total_income: totalIncome,
      total_expense: totalExpense,
      total_net: totalIncome - totalExpense,
      total_transfer_in: totalTransferIn,
      total_transfer_out: totalTransferOut,

      // Kept for monthly planning/forecast compatibility.
      month_balance: currentBalance,
      month_income: monthIncome,
      month_expense: monthExpense,
      month_net: monthIncome - monthExpense,
      month_transfer_in: monthTransferIn,
      month_transfer_out: monthTransferOut,
      latest_reconciliation: latestReconciliation,
    };
  });
}

export function findMatchingRule(rules = [], { type, description = '' } = {}) {
  const normalized = String(description || '').trim().toLowerCase();
  if (!normalized) return null;

  return [...rules]
    .filter((rule) => rule.is_active && rule.transaction_type === type)
    .sort((a, b) => Number(a.priority || 100) - Number(b.priority || 100))
    .find((rule) => {
      const value = String(rule.match_value || '').trim().toLowerCase();
      if (!value) return false;
      if (rule.match_operator === 'equals') return normalized === value;
      if (rule.match_operator === 'starts_with') return normalized.startsWith(value);
      return normalized.includes(value);
    }) || null;
}

export function isSystemCategory(category) {
  return category?.user_id == null;
}

const FORMULA_TRIGGER_RE = /^[\t\r]|^\s*[=+\-@|]/;

// Prefix leading formula characters so Excel and Google Sheets store user text as literal strings.
export function sanitizeSpreadsheetCell(value) {
  if (typeof value !== 'string' || value.length === 0 || value === '-') {
    return value;
  }
  if (FORMULA_TRIGGER_RE.test(value)) {
    return `'${value}`;
  }
  return value;
}

export function stripSpreadsheetFormulaEscape(value) {
  if (typeof value !== 'string') return '';
  if (value.startsWith("'") && FORMULA_TRIGGER_RE.test(value.slice(1))) {
    return value.slice(1);
  }
  return value;
}

export function resolveTransactionWalletId(transaction, wallets = []) {
  const list = Array.isArray(wallets) ? wallets : [];
  const fallbackId = list[0]?.id != null ? String(list[0].id) : '';
  if (!transaction) return fallbackId;

  const rawWalletId = transaction.wallet_id != null ? String(transaction.wallet_id).trim() : '';
  if (rawWalletId && (list.length === 0 || list.some((w) => String(w.id) === rawWalletId))) {
    return rawWalletId;
  }

  const candidateNames = [transaction.wallets?.name, transaction.payment_method]
    .map((value) => String(value ?? '').trim().toLowerCase())
    .filter(Boolean);

  for (const name of candidateNames) {
    const matched = list.find((w) => String(w.name ?? '').trim().toLowerCase() === name);
    if (matched?.id != null) {
      return String(matched.id);
    }
  }

  return fallbackId;
}
