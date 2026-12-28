// Pure helpers for the Time-Machine Wealth Scrubber (Lar Finance V4.3).

function pad2(n) {
  return String(n).padStart(2, '0');
}

function toIsoDate(dateObj) {
  return `${dateObj.getFullYear()}-${pad2(dateObj.getMonth() + 1)}-${pad2(dateObj.getDate())}`;
}

function parseIsoDayStart(dateStr) {
  const parts = String(dateStr || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some((v) => !Number.isFinite(v))) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function addDaysLocal(baseDate, offsetDays) {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  d.setDate(d.getDate() + offsetDays);
  return d;
}

function diffDaysLocal(later, earlier) {
  const a = Date.UTC(later.getFullYear(), later.getMonth(), later.getDate());
  const b = Date.UTC(earlier.getFullYear(), earlier.getMonth(), earlier.getDate());
  return Math.round((a - b) / 86400000);
}

export const SCRUBBER_RANGES = [
  { key: '7d', label: '7H', description: '7 hari terakhir' },
  { key: '30d', label: '30H', description: '30 hari terakhir' },
  { key: '90d', label: '90H', description: '90 hari terakhir' },
  { key: '1y', label: '1T', description: 'Hingga 1 tahun' },
];

export function buildWealthTimeline({
  wallets = [],
  transactions = [],
  rangeKey = '30d',
  now = new Date(),
} = {}) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayIso = toIsoDate(today);

  const safeWallets = Array.isArray(wallets) ? wallets : [];
  const safeTx = Array.isArray(transactions) ? transactions : [];

  const currentTotal = safeWallets.reduce((sum, w) => sum + Number(w?.current_balance || 0), 0);

  // Aggregate daily income, expense, txCount, and largest transaction.
  const dailyMap = new Map();
  let earliestTxDate = null;

  for (const tx of safeTx) {
    const dateStr = String(tx?.transaction_date || '').slice(0, 10);
    if (!dateStr || dateStr > todayIso) continue;
    const parsed = parseIsoDayStart(dateStr);
    if (!parsed) continue;
    if (!earliestTxDate || dateStr < earliestTxDate) {
      earliestTxDate = dateStr;
    }

    const amount = Number(tx?.amount || 0);
    if (!Number.isFinite(amount) || amount < 0) continue;
    const isIncome = tx?.categories?.type === 'income';

    let bucket = dailyMap.get(dateStr);
    if (!bucket) {
      bucket = { income: 0, expense: 0, txCount: 0, topTx: null, topAmount: -1 };
      dailyMap.set(dateStr, bucket);
    }

    if (isIncome) bucket.income += amount;
    else bucket.expense += amount;
    bucket.txCount += 1;

    if (amount > bucket.topAmount) {
      bucket.topAmount = amount;
      bucket.topTx = {
        raw: tx,
        id: tx?.id,
        description: tx?.description || tx?.categories?.name || (isIncome ? 'Pemasukan' : 'Pengeluaran'),
        amount,
        type: isIncome ? 'income' : 'expense',
        categoryName: tx?.categories?.name || 'Lainnya',
        walletName: tx?.wallets?.name || tx?.payment_method || 'Manual',
      };
    }
  }

  let dayCount = 30;
  if (rangeKey === '7d') {
    dayCount = 7;
  } else if (rangeKey === '90d') {
    dayCount = 90;
  } else if (rangeKey === '1y') {
    if (earliestTxDate) {
      const earliestDateObj = parseIsoDayStart(earliestTxDate);
      const span = earliestDateObj ? diffDaysLocal(today, earliestDateObj) + 1 : 365;
      dayCount = Math.min(365, Math.max(14, span));
    } else {
      dayCount = 365;
    }
  }

  // Anchor rightmost point (today) at live wallet total and walk backward so reconciliations never drift.
  const reversed = [];
  let runningBalance = currentTotal;

  for (let offset = 0; offset < dayCount; offset += 1) {
    const dayDate = addDaysLocal(today, -offset);
    const iso = toIsoDate(dayDate);
    const bucket = dailyMap.get(iso);
    const income = bucket ? bucket.income : 0;
    const expense = bucket ? bucket.expense : 0;
    const net = income - expense;

    reversed.push({
      date: iso,
      balance: Math.round(runningBalance),
      net: Math.round(net),
      income: Math.round(income),
      expense: Math.round(expense),
      txCount: bucket ? bucket.txCount : 0,
      topTx: bucket ? bucket.topTx : null,
    });

    runningBalance -= net;
  }

  const points = reversed.reverse();
  const startBalance = points[0]?.balance ?? 0;
  const endBalance = points[points.length - 1]?.balance ?? currentTotal;
  const delta = endBalance - startBalance;
  const deltaPercent = startBalance !== 0 ? (delta / Math.abs(startBalance)) * 100 : (delta === 0 ? 0 : 100);

  let minBalance = Infinity;
  let maxBalance = -Infinity;
  let peakIndex = 0;
  let troughIndex = 0;

  points.forEach((pt, idx) => {
    if (pt.balance > maxBalance) {
      maxBalance = pt.balance;
      peakIndex = idx;
    }
    if (pt.balance < minBalance) {
      minBalance = pt.balance;
      troughIndex = idx;
    }
  });

  if (!Number.isFinite(minBalance)) minBalance = 0;
  if (!Number.isFinite(maxBalance)) maxBalance = 0;

  return {
    points,
    startBalance,
    endBalance,
    delta,
    deltaPercent,
    minBalance,
    maxBalance,
    peakIndex,
    troughIndex,
    isPositive: delta >= 0,
  };
}

export function buildScrubberSvgGeometry(
  points = [],
  { width = 640, height = 210, padX = 12, padY = 18 } = {}
) {
  const list = Array.isArray(points) ? points : [];
  if (list.length === 0) {
    return {
      coords: [],
      linePath: '',
      areaPath: '',
      baselineY: Math.round(height / 2),
      width,
      height,
    };
  }

  let minVal = Infinity;
  let maxVal = -Infinity;
  for (const pt of list) {
    const val = Number(pt?.balance || 0);
    if (val < minVal) minVal = val;
    if (val > maxVal) maxVal = val;
  }

  const innerW = Math.max(1, width - padX * 2);
  const innerH = Math.max(1, height - padY * 2);
  const span = maxVal - minVal;
  const isFlat = span === 0;

  const toY = (val) => {
    if (isFlat) return padY + innerH / 2;
    return padY + innerH - ((val - minVal) / span) * innerH;
  };

  const coords = list.map((pt, idx) => {
    const ratio = list.length === 1 ? 0.5 : idx / (list.length - 1);
    return {
      x: Number((padX + ratio * innerW).toFixed(2)),
      y: Number(toY(Number(pt?.balance || 0)).toFixed(2)),
    };
  });

  const linePath = coords
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`)
    .join(' ');

  const bottomY = Number((height - padY).toFixed(2));
  const areaPath = coords.length >= 2
    ? `${linePath} L ${coords[coords.length - 1].x} ${bottomY} L ${coords[0].x} ${bottomY} Z`
    : '';

  const baselineY = Number(toY(Number(list[0]?.balance || 0)).toFixed(2));

  return {
    coords,
    linePath,
    areaPath,
    baselineY,
    width,
    height,
  };
}

export function findNearestPointIndex(coords = [], clientX = 0, rect = null) {
  const list = Array.isArray(coords) ? coords : [];
  if (list.length <= 1 || !rect || !rect.width) return 0;

  const rawRatio = (Number(clientX) - Number(rect.left || 0)) / Number(rect.width);
  const clampedRatio = Math.min(1, Math.max(0, rawRatio));
  return Math.round(clampedRatio * (list.length - 1));
}
