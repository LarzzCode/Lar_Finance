// Pure helpers for Lar Finance V4.5:
// #1 Apple Pay Frosted Glass Keypad + Swipe-to-Backspace
// #4 Dynamic Island 2.0 Live Activity Summary
// #5 Zero-Touch Auto-Shield (Double-Entry Guard & Refund/Cashback Matcher)

import { differenceInCalendarDays, format, getDate, parseISO } from 'date-fns';
import { parseUtcTimestampMs } from './financeDataV35.js';
import { evaluateAmountExpression } from './uiEnhancementsV40.js';
import { calculateGlobalSafeToSpend } from './goalsAndBurnRateV43.js';
import { isBillPaidInMonth } from './forecastingV33.js';

const MAX_KEYPAD_LENGTH = 20;
const OPERATOR_RE = /[+\-*×/÷−]$/;
const GENERIC_DESC_SET = new Set(['', 'pengeluaran', 'pemasukan', 'transaksi', 'split transaction']);
const REFUND_KEYWORD_RE = /\b(refund|cashback|retur|kembali|batal|reversal|void|reimburse|ptpt|patungan)\b/i;

/* -------------------------------------------------------------------------- */
/* Feature #1: Apple Glass Keypad + Swipe-to-Backspace                        */
/* -------------------------------------------------------------------------- */

export function applyKeypadInput(currentRaw = '', key = '') {
  const raw = String(currentRaw ?? '').replace(/−/g, '-');
  const token = String(key ?? '');

  if (token === 'CLEAR') return '';
  if (token === 'BACKSPACE') return raw.slice(0, -1);
  if (token === 'EVAL') {
    const res = evaluateAmountExpression(raw);
    return res.valid ? String(Math.round(res.value)) : raw;
  }

  if (token === '000') {
    if (!raw || raw === '0' || OPERATOR_RE.test(raw)) return raw || '';
    if (raw.length + 3 > MAX_KEYPAD_LENGTH) return raw;
    return `${raw}000`;
  }

  if (/^[0-9]$/.test(token)) {
    if (raw === '0') return token;
    if (raw.length >= MAX_KEYPAD_LENGTH) return raw;
    return `${raw}${token}`;
  }

  if (/^[+\-×÷*/−]$/.test(token)) {
    const normalizedOp = token === '−' ? '-' : token === '*' ? '×' : token === '/' ? '÷' : token;
    if (!raw) return '';
    if (OPERATOR_RE.test(raw)) return `${raw.slice(0, -1)}${normalizedOp}`;
    if (raw.length >= MAX_KEYPAD_LENGTH) return raw;
    return `${raw}${normalizedOp}`;
  }

  return raw;
}

export function computeAmountDisplayScale(formattedText = '') {
  const len = String(formattedText ?? '').length;
  if (len <= 8) return 'clamp(2.35rem, 11vw, 3.8rem)';
  if (len <= 11) return 'clamp(1.95rem, 9vw, 3.2rem)';
  if (len <= 14) return 'clamp(1.6rem, 7.2vw, 2.55rem)';
  return 'clamp(1.32rem, 5.8vw, 2.05rem)';
}

export function shouldTriggerSwipeBackspace({ dx = 0, dy = 0, thresholdPx = 38 } = {}) {
  const safeDx = Number.isFinite(Number(dx)) ? Math.abs(Number(dx)) : 0;
  const safeDy = Number.isFinite(Number(dy)) ? Math.abs(Number(dy)) : 0;
  const minThreshold = Number.isFinite(Number(thresholdPx)) && Number(thresholdPx) > 0
    ? Number(thresholdPx)
    : 38;
  return safeDx >= minThreshold && safeDx > safeDy * 1.4;
}

/* -------------------------------------------------------------------------- */
/* Feature #4: Dynamic Island 2.0 Interactive Live Activity Capsule           */
/* -------------------------------------------------------------------------- */

export const LIVE_ACTIVITY_PREF_KEY = 'lar-finance-live-activity-v45';

export function buildLiveActivitySummary({
  inboxItems = [],
  budgets = [],
  transactions = [],
  subscriptions = [],
  now = new Date(),
} = {}) {
  const safeInbox = Array.isArray(inboxItems) ? inboxItems : [];
  const safeBudgets = Array.isArray(budgets) ? budgets : [];
  const safeTx = Array.isArray(transactions) ? transactions : [];
  const safeSubs = Array.isArray(subscriptions) ? subscriptions : [];

  const monthPrefix = format(now, 'yyyy-MM');
  const todayIso = format(now, 'yyyy-MM-dd');
  const monthTx = safeTx.filter((tx) => String(tx?.transaction_date || '').startsWith(monthPrefix));

  let todayIncome = 0;
  let todayExpense = 0;
  let todayTxCount = 0;
  let monthIncome = 0;
  let monthExpense = 0;
  let monthTxCount = 0;
  for (const tx of monthTx) {
    const amt = Math.max(0, Number(tx?.amount || 0));
    const isIncome = tx?.categories?.type === 'income' || tx?.type === 'income';
    monthTxCount += 1;
    if (isIncome) {
      monthIncome += amt;
    } else {
      monthExpense += amt;
    }
    if (String(tx?.transaction_date || '').slice(0, 10) !== todayIso) continue;
    todayTxCount += 1;
    if (isIncome) {
      todayIncome += amt;
    } else {
      todayExpense += amt;
    }
  }
  const todayNet = todayIncome - todayExpense;
  const monthNet = monthIncome - monthExpense;

  const pendingInboxCount = safeInbox.length;
  const safe = calculateGlobalSafeToSpend({ budgets: safeBudgets, transactions: monthTx, now });
  const todayDay = getDate(now);

  const budgetTotalMonth = safe.totalBudget;
  const budgetSpentMonth = safe.totalSpent;
  const budgetOverAmount = Math.max(0, safe.totalSpent - safe.totalBudget);
  const budgetMonthPct = safe.totalBudget > 0 ? Math.round((safe.totalSpent / safe.totalBudget) * 100) : 0;
  const isMonthlyOverBudget = safe.totalBudget > 0 && safe.totalSpent > safe.totalBudget;
  const topBudgetName = safe.topRiskBudget?.budget?.categories?.name || '';

  const upcomingBills = safeSubs
    .filter((sub) => {
      if (isBillPaidInMonth(sub, monthTx)) return false;
      const diff = Number(sub?.due_date) - todayDay;
      return Number.isFinite(diff) && diff >= 0 && diff <= 3;
    })
    .sort((a, b) => Number(a?.due_date || 99) - Number(b?.due_date || 99));

  const pacingPct = isMonthlyOverBudget
    ? 100
    : safe.totalBudget > 0 && safe.safePerDay > 0
      ? Math.min(100, Math.round((safe.spentToday / safe.safePerDay) * 100))
      : 0;

  let status = 'calm';
  let compactLabel = 'Hari ini aman';
  if (pendingInboxCount > 0) {
    status = 'inbox';
    compactLabel = `${pendingInboxCount} antrean`;
  } else if (isMonthlyOverBudget) {
    status = 'over';
    compactLabel = `Budget ${budgetMonthPct}%`;
  } else if (safe.totalBudget > 0 && safe.safeTodayRemaining < 0) {
    status = 'over';
    compactLabel = 'Melewati jatah';
  } else if (safe.totalBudget > 0 && (pacingPct >= 80 || budgetMonthPct >= 90)) {
    status = 'tight';
    compactLabel = `${Math.max(pacingPct, budgetMonthPct)}% budget`;
  } else if (upcomingBills.length > 0) {
    status = 'bill';
    const nextDiff = Math.max(0, Number(upcomingBills[0].due_date) - todayDay);
    compactLabel = nextDiff === 0 ? 'Tagihan hari ini' : `Tagihan H-${nextDiff}`;
  } else if (safe.totalBudget > 0) {
    status = 'calm';
    compactLabel = safe.spentToday > 0 ? `${pacingPct}% jatah` : 'Budget aman';
  }

  return {
    hasSignal: true,
    status,
    compactLabel,
    pendingInboxCount,
    todayIncome,
    todayExpense,
    todayNet,
    todayTxCount,
    monthIncome,
    monthExpense,
    monthNet,
    monthTxCount,
    budgetTotalMonth,
    budgetSpentMonth,
    budgetOverAmount,
    budgetMonthPct,
    isMonthlyOverBudget,
    topBudgetName,
    totalBudget: safe.totalBudget,
    spentToday: safe.spentToday,
    safePerDay: safe.safePerDay,
    safeTodayRemaining: safe.safeTodayRemaining,
    daysRemaining: safe.daysRemaining,
    pacingPct,
    upcomingBills,
  };
}

/* -------------------------------------------------------------------------- */
/* Feature #5: Zero-Touch Auto-Shield (Duplicate & Refund/Cashback Detection) */
/* -------------------------------------------------------------------------- */

function normalizeDesc(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function getTxType(tx) {
  return tx?.categories?.type === 'income' || tx?.type === 'income' ? 'income' : 'expense';
}

function descriptionsLookSimilar(aRaw, bRaw) {
  const a = normalizeDesc(aRaw);
  const b = normalizeDesc(bRaw);
  if (GENERIC_DESC_SET.has(a) && GENERIC_DESC_SET.has(b)) return true;
  if (!a || !b) return false;
  if (a === b || a.includes(b) || b.includes(a)) return true;

  const tokensA = new Set(a.split(' ').filter((t) => t.length >= 3));
  const tokensB = b.split(' ').filter((t) => t.length >= 3);
  return tokensB.some((t) => tokensA.has(t));
}

function sharesMerchantToken(aRaw, bRaw) {
  const a = normalizeDesc(aRaw);
  const b = normalizeDesc(bRaw);
  if (GENERIC_DESC_SET.has(a) || GENERIC_DESC_SET.has(b)) return false;
  const tokensA = new Set(a.split(' ').filter((t) => t.length >= 3));
  const tokensB = b.split(' ').filter((t) => t.length >= 3);
  return tokensB.some((t) => tokensA.has(t));
}

export function findDuplicateTransactionCandidate({
  candidate,
  existingTransactions = [],
  windowMinutes = 10,
  now = new Date(),
} = {}) {
  if (!candidate || !Array.isArray(existingTransactions)) return null;
  const candAmount = Number(candidate.amount || 0);
  if (!Number.isFinite(candAmount) || candAmount <= 0) return null;

  const candType = getTxType(candidate);
  const candWallet = candidate.wallet_id != null && candidate.wallet_id !== '' ? String(candidate.wallet_id) : '';
  const candMsRaw = parseUtcTimestampMs(candidate.created_at);
  const candMs = Number.isFinite(candMsRaw) ? candMsRaw : now.getTime();
  const windowMs = Math.max(1, Number(windowMinutes) || 10) * 60_000;

  let best = null;
  let bestDelta = Number.POSITIVE_INFINITY;

  for (const tx of existingTransactions) {
    if (!tx) continue;
    if (candidate.id != null && tx.id != null && String(tx.id) === String(candidate.id)) continue;
    if (Number(tx.amount || 0) !== candAmount) continue;
    if (getTxType(tx) !== candType) continue;

    const txWallet = tx.wallet_id != null && tx.wallet_id !== '' ? String(tx.wallet_id) : '';
    if (candWallet && txWallet && candWallet !== txWallet) continue;

    const txMs = parseUtcTimestampMs(tx.created_at);
    if (!Number.isFinite(txMs)) continue;
    const deltaMs = Math.abs(candMs - txMs);
    if (deltaMs > windowMs) continue;

    if (!descriptionsLookSimilar(candidate.description, tx.description)) continue;

    if (deltaMs < bestDelta) {
      bestDelta = deltaMs;
      best = {
        duplicateTx: tx,
        minutesAgo: Math.max(0, Math.round(deltaMs / 60_000)),
      };
    }
  }

  return best;
}

function isAlreadyRefundedExpense(tx) {
  const tags = Array.isArray(tx?.tags) ? tx.tags : [];
  return tags.some((tag) => {
    const lower = String(tag || '').toLowerCase();
    return lower === 'refunded' || lower.startsWith('refund-by:');
  });
}

export function findRefundMatchCandidate({
  incomeTx,
  existingTransactions = [],
  maxDaysBack = 7,
} = {}) {
  if (!incomeTx || !Array.isArray(existingTransactions)) return null;
  const incomeAmount = Number(incomeTx.amount || 0);
  if (!Number.isFinite(incomeAmount) || incomeAmount <= 0) return null;

  const incomeDateStr = String(incomeTx.transaction_date || '').slice(0, 10);
  if (!incomeDateStr) return null;
  let incomeDate;
  try {
    incomeDate = parseISO(incomeDateStr);
    if (Number.isNaN(incomeDate.getTime())) return null;
  } catch {
    return null;
  }

  const incomeWallet = incomeTx.wallet_id != null && incomeTx.wallet_id !== '' ? String(incomeTx.wallet_id) : '';
  const hasRefundKeyword = REFUND_KEYWORD_RE.test(String(incomeTx.description || ''));
  const maxDays = Math.max(1, Math.floor(Number(maxDaysBack) || 7));

  let best = null;

  for (const tx of existingTransactions) {
    if (!tx) continue;
    if (incomeTx.id != null && tx.id != null && String(tx.id) === String(incomeTx.id)) continue;
    if (getTxType(tx) !== 'expense') continue;
    if (isAlreadyRefundedExpense(tx)) continue;

    const expDateStr = String(tx.transaction_date || '').slice(0, 10);
    if (!expDateStr) continue;
    let expDate;
    try {
      expDate = parseISO(expDateStr);
      if (Number.isNaN(expDate.getTime())) continue;
    } catch {
      continue;
    }

    const daysAgo = differenceInCalendarDays(incomeDate, expDate);
    if (daysAgo < 0 || daysAgo > maxDays) continue;

    const expAmount = Number(tx.amount || 0);
    if (!Number.isFinite(expAmount) || expAmount <= 0) continue;

    const sameWallet = Boolean(
      incomeWallet && tx.wallet_id != null && String(tx.wallet_id) === incomeWallet
    );
    const tokenOverlap = sharesMerchantToken(incomeTx.description, tx.description);

    const isFullRefund = expAmount === incomeAmount;
    const isPartialRefund =
      !isFullRefund
      && hasRefundKeyword
      && incomeAmount < expAmount
      && tokenOverlap;

    if (!isFullRefund && !isPartialRefund) continue;
    if (isFullRefund && !sameWallet && !tokenOverlap && !hasRefundKeyword) continue;

    const score =
      (isFullRefund ? 50 : 20)
      + (sameWallet ? 20 : 0)
      + (tokenOverlap ? 25 : 0)
      + (hasRefundKeyword ? 15 : 0)
      + Math.max(0, 10 - daysAgo);

    if (!best || score > best.score) {
      best = {
        expenseTx: tx,
        matchType: isFullRefund ? 'full_refund' : 'partial_refund',
        daysAgo,
        score,
      };
    }
  }

  return best;
}

export function buildRefundLinkedTags(existingTags = [], linkedId, role = 'income') {
  const list = Array.isArray(existingTags) ? [...existingTags] : [];
  const existingLower = new Set(list.map((tag) => String(tag || '').toLowerCase()));
  const additions = role === 'expense'
    ? ['refunded', `refund-by:${linkedId}`]
    : ['refund', `refund-of:${linkedId}`];

  for (const tag of additions) {
    if (!existingLower.has(tag.toLowerCase())) {
      list.push(tag);
      existingLower.add(tag.toLowerCase());
    }
  }
  return list;
}
