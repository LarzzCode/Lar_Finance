// Pure helpers for Liquid-Fill Glass Jars and Budget Burn-Rate / Safe-to-Spend (Lar Finance V4.3).

export const LIQUID_JAR_THEMES = {
  emerald: {
    key: 'emerald',
    label: 'Emerald',
    topColor: '#34d399',
    bottomColor: '#047857',
    backColor: '#10b981',
    foamColor: '#a7f3d0',
    badgeBg: 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-200',
    accentText: 'text-emerald-700 dark:text-emerald-300',
    buttonClass: 'bg-emerald-600 hover:bg-emerald-700 text-white',
  },
  sky: {
    key: 'sky',
    label: 'Sky',
    topColor: '#38bdf8',
    bottomColor: '#0369a1',
    backColor: '#0ea5e9',
    foamColor: '#bae6fd',
    badgeBg: 'bg-sky-500/12 text-sky-800 dark:text-sky-200',
    accentText: 'text-sky-700 dark:text-sky-300',
    buttonClass: 'bg-sky-600 hover:bg-sky-700 text-white',
  },
  // Anti-slop: map legacy 'indigo' records cleanly to calm ocean blue (zero purple/violet).
  indigo: {
    key: 'indigo',
    label: 'Ocean',
    topColor: '#60a5fa',
    bottomColor: '#1d4ed8',
    backColor: '#2563eb',
    foamColor: '#bfdbfe',
    badgeBg: 'bg-blue-500/12 text-blue-800 dark:text-blue-200',
    accentText: 'text-blue-700 dark:text-blue-300',
    buttonClass: 'bg-blue-600 hover:bg-blue-700 text-white',
  },
  amber: {
    key: 'amber',
    label: 'Amber',
    topColor: '#fbbf24',
    bottomColor: '#b45309',
    backColor: '#f59e0b',
    foamColor: '#fde68a',
    badgeBg: 'bg-amber-500/12 text-amber-800 dark:text-amber-200',
    accentText: 'text-amber-700 dark:text-amber-300',
    buttonClass: 'bg-amber-600 hover:bg-amber-700 text-white',
  },
  rose: {
    key: 'rose',
    label: 'Rose',
    topColor: '#fb7185',
    bottomColor: '#be123c',
    backColor: '#f43f5e',
    foamColor: '#fecdd3',
    badgeBg: 'bg-rose-500/12 text-rose-800 dark:text-rose-200',
    accentText: 'text-rose-700 dark:text-rose-300',
    buttonClass: 'bg-rose-600 hover:bg-rose-700 text-white',
  },
  slate: {
    key: 'slate',
    label: 'Slate',
    topColor: '#94a3b8',
    bottomColor: '#334155',
    backColor: '#64748b',
    foamColor: '#cbd5e1',
    badgeBg: 'bg-slate-500/15 text-slate-800 dark:text-slate-200',
    accentText: 'text-slate-700 dark:text-slate-300',
    buttonClass: 'liquid-primary text-white',
  },
};

export function getLiquidJarTheme(colorKey = 'emerald') {
  return LIQUID_JAR_THEMES[colorKey] || LIQUID_JAR_THEMES.indigo;
}

export function computeLiquidFillLevel(percent = 0) {
  const numeric = Number(percent);
  if (!Number.isFinite(numeric) || numeric <= 0) return 0;
  if (numeric >= 100) return 100;
  return Number((8 + (numeric / 100) * 86).toFixed(2));
}

function getMonthCalendarMeta(now = new Date()) {
  const year = now.getFullYear();
  const month = now.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const dayOfMonth = Math.min(daysInMonth, Math.max(1, now.getDate()));
  const daysRemaining = Math.max(1, daysInMonth - dayOfMonth + 1);
  const todayIso = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayOfMonth).padStart(2, '0')}`;
  return { daysInMonth, dayOfMonth, daysRemaining, todayIso };
}

function formatVelocityId(velocity) {
  return Number(velocity || 0).toFixed(1).replace('.', ',');
}

export function calculateBudgetBurnMetrics({ budgetAmount = 0, spent = 0, now = new Date() } = {}) {
  const { daysInMonth, dayOfMonth, daysRemaining } = getMonthCalendarMeta(now);
  const safeBudget = Math.max(0, Number(budgetAmount || 0));
  const safeSpent = Math.max(0, Number(spent || 0));

  const percent = safeBudget > 0 ? (safeSpent / safeBudget) * 100 : 0;
  const expectedPercent = (dayOfMonth / daysInMonth) * 100;
  const remaining = Math.max(0, safeBudget - safeSpent);
  const overAmount = Math.max(0, safeSpent - safeBudget);

  const dailySafeSpend = safeBudget > 0 ? remaining / daysRemaining : 0;
  const dailyBurnRate = safeSpent / dayOfMonth;
  const idealDailyPace = safeBudget > 0 ? safeBudget / daysInMonth : 0;
  const velocity = idealDailyPace > 0 ? dailyBurnRate / idealDailyPace : 0;
  const projectedMonthEnd = dailyBurnRate * daysInMonth;

  const projectedExhaustDay = dailyBurnRate > 0 && safeBudget > 0
    ? Math.max(1, Math.ceil(safeBudget / dailyBurnRate))
    : null;

  let status = 'calm';
  let statusLabel = 'Aman';
  let projectionText = 'Laju belanja terkendali.';

  if (safeBudget > 0 && safeSpent >= safeBudget) {
    status = 'over';
    statusLabel = 'Lewat batas';
    projectionText = `Budget sudah terlewati (laju ${formatVelocityId(velocity)}×).`;
  } else if (safeBudget > 0 && (percent >= 90 || velocity >= 1.35)) {
    status = 'hot';
    statusLabel = percent >= 90 ? 'Hampir habis' : 'Boros';
    if (projectedExhaustDay && projectedExhaustDay <= daysInMonth) {
      projectionText = `Laju ${formatVelocityId(velocity)}× · estimasi habis tgl ${projectedExhaustDay}.`;
    } else {
      projectionText = `Laju ${formatVelocityId(velocity)}× lebih cepat dari jadwal.`;
    }
  } else if (safeBudget > 0 && (percent >= 70 || velocity >= 1.08)) {
    status = 'watch';
    statusLabel = 'Waspada';
    if (projectedExhaustDay && projectedExhaustDay <= daysInMonth) {
      projectionText = `Sedikit cepat (${formatVelocityId(velocity)}×) · potensi habis tgl ${projectedExhaustDay}.`;
    } else {
      projectionText = `Laju ${formatVelocityId(velocity)}× · jaga ritme harian.`;
    }
  } else if (safeSpent === 0) {
    status = 'calm';
    statusLabel = 'Utuh';
    projectionText = 'Belum terpakai bulan ini.';
  } else {
    status = 'calm';
    statusLabel = 'Aman';
    projectionText = `Laju ${formatVelocityId(velocity)}× · aman sampai akhir bulan.`;
  }

  return {
    daysInMonth,
    dayOfMonth,
    daysRemaining,
    budgetAmount: safeBudget,
    spent: safeSpent,
    percent,
    expectedPercent,
    remaining,
    overAmount,
    dailySafeSpend: Math.round(dailySafeSpend),
    dailyBurnRate: Math.round(dailyBurnRate),
    idealDailyPace: Math.round(idealDailyPace),
    velocity: Number(velocity.toFixed(2)),
    projectedMonthEnd: Math.round(projectedMonthEnd),
    projectedExhaustDay,
    status,
    statusLabel,
    projectionText,
  };
}

export function calculateGlobalSafeToSpend({ budgets = [], transactions = [], now = new Date() } = {}) {
  const { daysInMonth, dayOfMonth, daysRemaining, todayIso } = getMonthCalendarMeta(now);
  const safeBudgets = Array.isArray(budgets) ? budgets : [];
  const safeTx = Array.isArray(transactions) ? transactions : [];

  const budgetedIds = new Set(safeBudgets.map((b) => String(b?.category_id)));
  const totalBudget = safeBudgets.reduce((sum, b) => sum + Math.max(0, Number(b?.amount || 0)), 0);

  let totalSpent = 0;
  let spentToday = 0;

  for (const tx of safeTx) {
    if (tx?.categories?.type === 'income') continue;
    if (!budgetedIds.has(String(tx?.category_id))) continue;
    const amt = Math.max(0, Number(tx?.amount || 0));
    totalSpent += amt;
    if (String(tx?.transaction_date || '').slice(0, 10) === todayIso) {
      spentToday += amt;
    }
  }

  const totalRemaining = Math.max(0, totalBudget - totalSpent);
  const spentBeforeToday = Math.max(0, totalSpent - spentToday);
  const remainingAtStartOfToday = Math.max(0, totalBudget - spentBeforeToday);
  const safePerDay = totalBudget > 0 ? Math.round(remainingAtStartOfToday / daysRemaining) : 0;
  const safeTodayRemaining = totalBudget > 0 ? Math.round(safePerDay - spentToday) : 0;

  const overallMetrics = calculateBudgetBurnMetrics({
    budgetAmount: totalBudget,
    spent: totalSpent,
    now,
  });

  const perCategory = safeBudgets.map((b) => {
    const catSpent = safeTx
      .filter((tx) => tx?.categories?.type !== 'income' && String(tx?.category_id) === String(b?.category_id))
      .reduce((sum, tx) => sum + Math.max(0, Number(tx?.amount || 0)), 0);
    return {
      budget: b,
      metrics: calculateBudgetBurnMetrics({ budgetAmount: b?.amount, spent: catSpent, now }),
    };
  });

  const riskRank = { over: 4, hot: 3, watch: 2, calm: 1 };
  perCategory.sort((a, b) => {
    const diff = (riskRank[b.metrics.status] || 0) - (riskRank[a.metrics.status] || 0);
    if (diff !== 0) return diff;
    return b.metrics.velocity - a.metrics.velocity;
  });

  return {
    totalBudget,
    totalSpent,
    spentToday,
    totalRemaining,
    daysInMonth,
    dayOfMonth,
    daysRemaining,
    safePerDay,
    safeTodayRemaining,
    velocity: overallMetrics.velocity,
    percent: overallMetrics.percent,
    expectedPercent: overallMetrics.expectedPercent,
    status: overallMetrics.status,
    statusLabel: overallMetrics.statusLabel,
    projectionText: overallMetrics.projectionText,
    projectedExhaustDay: overallMetrics.projectedExhaustDay,
    topRiskBudget: perCategory[0] || null,
  };
}
