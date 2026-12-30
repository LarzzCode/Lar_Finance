// Pure physics, layout, and event helpers for V4.4 iOS Spatial Physics & Craft.
// Zero DOM dependencies inside calculation helpers; safe for both browser and Node unit tests.

export const SPATIAL_EVENTS = {
  SHEET_STATE: 'lar-finance:spatial-sheet-state',
  CASHFLOW_PULSE: 'lar-finance:cashflow-pulse',
};

const ID_MONTHS_FULL = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const ID_MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

/* -------------------------------------------------------------------------- */
/* Feature #1: iOS Spatial Sheet-Stack                                        */
/* -------------------------------------------------------------------------- */

let openSheetCount = 0;

export function resetSpatialSheetState() {
  openSheetCount = 0;
}

export function computeSpatialBackdropStyle({ openCount = 0, dragProgress = 0 } = {}) {
  const count = Math.max(0, Math.floor(Number(openCount) || 0));
  if (count <= 0) {
    return {
      active: false,
      scale: 1,
      translateY: 0,
      radiusPx: 0,
      brightness: 1,
    };
  }

  const rawDrag = Number.isFinite(Number(dragProgress)) ? Number(dragProgress) : 0;
  const clampedDrag = Math.max(0, Math.min(1, rawDrag));
  const d = 1 - clampedDrag;
  const baseScale = count >= 2 ? 0.905 : 0.935;

  return {
    active: true,
    scale: Number((1 - (1 - baseScale) * d).toFixed(4)),
    translateY: Math.round(10 * d),
    radiusPx: Math.round(28 * d),
    brightness: Number((1 - 0.14 * d).toFixed(3)),
  };
}

export function computeSheetDragDismiss({
  dy = 0,
  durationMs = 250,
  distanceThreshold = 96,
  flickDistance = 42,
  velocityThreshold = 0.55,
} = {}) {
  const safeDy = Number.isFinite(Number(dy)) ? Number(dy) : 0;
  if (safeDy <= 0) return false;
  const safeDuration = Math.max(16, Number(durationMs) || 250);
  const velocity = safeDy / safeDuration;
  return safeDy >= distanceThreshold || (safeDy >= flickDistance && velocity >= velocityThreshold);
}

function dispatchSpatialSheetEvent(dragProgress = 0) {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  try {
    window.dispatchEvent(
      new CustomEvent(SPATIAL_EVENTS.SHEET_STATE, {
        detail: {
          openCount: openSheetCount,
          dragProgress: Math.max(0, Math.min(1, Number(dragProgress) || 0)),
        },
      }),
    );
  } catch {
    // Ignore non-browser environments
  }
}

export function notifySpatialSheetChange(delta = 0) {
  openSheetCount = Math.max(0, openSheetCount + Number(delta || 0));
  dispatchSpatialSheetEvent(0);
}

export function notifySpatialSheetDrag(dragProgress = 0) {
  dispatchSpatialSheetEvent(dragProgress);
}

/* -------------------------------------------------------------------------- */
/* Feature #2: iOS Radial Spring Fan on '+' FAB                               */
/* -------------------------------------------------------------------------- */

export const RADIAL_FAB_ACTIONS = [
  { id: 'expense', label: 'Pengeluaran', shortLabel: 'Keluar', path: '/input?type=expense', angleDeg: -160, tone: 'rose' },
  { id: 'income', label: 'Pemasukan', shortLabel: 'Masuk', path: '/input?type=income', angleDeg: -125, tone: 'emerald' },
  { id: 'scan', label: 'Scan Struk', shortLabel: 'Scan', path: '/input?scan=1', angleDeg: -90, tone: 'sky' },
  { id: 'transfer', label: 'Transfer', shortLabel: 'Transfer', path: '/transfer', angleDeg: -55, tone: 'amber' },
  { id: 'inbox', label: 'Kotak Masuk', shortLabel: 'Inbox', path: '/inbox', angleDeg: -20, tone: 'slate' },
];

export function computeRadialFanPositions(actions = RADIAL_FAB_ACTIONS, radius = 92, direction = 'up') {
  const list = Array.isArray(actions) ? actions : [];
  const r = Number.isFinite(Number(radius)) && Number(radius) > 0 ? Number(radius) : 92;
  const isDownward = direction === 'down';

  return list.map((action) => {
    const rawAngle = Number(action.angleDeg || 0);
    const angleDeg = isDownward ? Math.abs(rawAngle) : rawAngle;
    const rad = (angleDeg * Math.PI) / 180;
    return {
      ...action,
      angleDeg,
      x: Math.round(Math.cos(rad) * r),
      y: Math.round(Math.sin(rad) * r),
    };
  });
}

export function findHoveredRadialAction({
  dx = 0,
  dy = 0,
  positions = [],
  minActivationRadius = 34,
  maxHitDistance = 62,
} = {}) {
  if (!Array.isArray(positions) || positions.length === 0) return null;
  const safeDx = Number.isFinite(Number(dx)) ? Number(dx) : 0;
  const safeDy = Number.isFinite(Number(dy)) ? Number(dy) : 0;
  const dragDist = Math.hypot(safeDx, safeDy);

  if (dragDist < minActivationRadius) return null;

  let nearest = null;
  let nearestDist = Number.POSITIVE_INFINITY;
  for (const pos of positions) {
    const dist = Math.hypot(safeDx - pos.x, safeDy - pos.y);
    if (dist <= maxHitDistance && dist < nearestDist) {
      nearest = pos;
      nearestDist = dist;
    }
  }
  if (nearest) return nearest;

  const isDownward = positions.every((p) => Number(p.y) > 0);
  const withinSectorHemisphere = isDownward ? safeDy > -16 : safeDy < 16;

  // Angular sector fallback so thumb sweeps snap smoothly even when extended past the arc.
  if (withinSectorHemisphere) {
    const pointerAngleDeg = (Math.atan2(safeDy, safeDx) * 180) / Math.PI;
    let bestAngleMatch = null;
    let bestAngleDiff = 22;
    for (const pos of positions) {
      let diff = Math.abs(pointerAngleDeg - Number(pos.angleDeg || 0));
      if (diff > 180) diff = 360 - diff;
      if (diff <= bestAngleDiff) {
        bestAngleDiff = diff;
        bestAngleMatch = pos;
      }
    }
    return bestAngleMatch;
  }

  return null;
}

/* -------------------------------------------------------------------------- */
/* Feature #3: 3D Cover Flow Month Timeline                                   */
/* -------------------------------------------------------------------------- */

function formatMonthKey(year, monthIndex) {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
}

function buildMonthDateBounds(year, monthIndex) {
  const key = formatMonthKey(year, monthIndex);
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  return {
    key,
    startDate: `${key}-01`,
    endDate: `${key}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function buildCoverFlowMonths(transactions = [], now = new Date()) {
  const safeNow = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  const buckets = new Map();
  let totalIncome = 0;
  let totalExpense = 0;
  let totalCount = 0;
  let oldestYear = safeNow.getFullYear();
  let oldestMonth = safeNow.getMonth();

  for (const tx of Array.isArray(transactions) ? transactions : []) {
    const amount = Math.max(0, Number(tx?.amount || 0));
    const isIncome = tx?.categories?.type === 'income';
    if (isIncome) totalIncome += amount;
    else totalExpense += amount;
    totalCount += 1;

    const dateStr = String(tx?.transaction_date || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(dateStr)) continue;
    const [yStr, mStr] = dateStr.split('-');
    const y = Number(yStr);
    const m = Number(mStr) - 1;
    if (!Number.isFinite(y) || m < 0 || m > 11) continue;

    if (y < oldestYear || (y === oldestYear && m < oldestMonth)) {
      oldestYear = y;
      oldestMonth = m;
    }

    const bucket = buckets.get(dateStr) || { income: 0, expense: 0, count: 0 };
    if (isIncome) bucket.income += amount;
    else bucket.expense += amount;
    bucket.count += 1;
    buckets.set(dateStr, bucket);
  }

  const endTotalMonths = safeNow.getFullYear() * 12 + safeNow.getMonth();
  const minWindowStart = endTotalMonths - 5; // At least 6 months ending at now
  const txOldestTotal = oldestYear * 12 + oldestMonth;
  const maxWindowStart = endTotalMonths - 17; // Cap to most recent 18 months
  const startTotalMonths = Math.max(maxWindowStart, Math.min(minWindowStart, txOldestTotal));

  const cards = [];
  let prevExpense = null;

  for (let total = startTotalMonths; total <= endTotalMonths; total += 1) {
    const year = Math.floor(total / 12);
    const monthIndex = total % 12;
    const { key, startDate, endDate } = buildMonthDateBounds(year, monthIndex);
    const bucket = buckets.get(key) || { income: 0, expense: 0, count: 0 };
    const net = bucket.income - bucket.expense;
    const expenseDeltaPct = prevExpense !== null && prevExpense > 0
      ? Math.round(((bucket.expense - prevExpense) / prevExpense) * 100)
      : null;

    cards.push({
      key,
      label: ID_MONTHS_FULL[monthIndex],
      shortLabel: ID_MONTHS_SHORT[monthIndex],
      year: String(year),
      startDate,
      endDate,
      income: bucket.income,
      expense: bucket.expense,
      net,
      count: bucket.count,
      expenseDeltaPct,
      isAll: false,
    });

    prevExpense = bucket.expense;
  }

  cards.push({
    key: 'all',
    label: 'Semua Waktu',
    shortLabel: 'Semua',
    year: '',
    startDate: '',
    endDate: '',
    income: totalIncome,
    expense: totalExpense,
    net: totalIncome - totalExpense,
    count: totalCount,
    expenseDeltaPct: null,
    isAll: true,
  });

  return cards;
}

export function computeCoverFlowCardTransform(offset = 0) {
  const safeOffset = Number.isFinite(Number(offset)) ? Number(offset) : 0;
  const abs = Math.abs(safeOffset);
  if (abs > 2.6) {
    return {
      visible: false,
      x: safeOffset < 0 ? -360 : 360,
      z: -182,
      rotateY: safeOffset < 0 ? 40 : -40,
      scale: 0.72,
      opacity: 0,
      zIndex: 0,
    };
  }

  const sign = safeOffset < 0 ? -1 : safeOffset > 0 ? 1 : 0;
  const x = Math.round(sign * (Math.min(abs, 1) * 146 + Math.max(0, abs - 1) * 86));
  const rotateY = Number((-sign * Math.min(40, abs * 32)).toFixed(2));
  const scale = Number(Math.max(0.72, 1 - abs * 0.14).toFixed(3));
  const z = Math.round(-abs * 70);
  const opacity = Number(Math.max(0, 1 - abs * 0.36).toFixed(3));
  const zIndex = Math.max(1, 20 - Math.round(abs * 5));

  return {
    visible: true,
    x,
    z,
    rotateY,
    scale,
    opacity,
    zIndex,
  };
}

/* -------------------------------------------------------------------------- */
/* Feature #4: Cashflow Liquid Pulse Bus                                      */
/* -------------------------------------------------------------------------- */

let pendingCashflowPulse = null;

export function triggerCashflowPulse({
  type = 'expense',
  amount = 0,
  walletId = null,
} = {}) {
  const detail = {
    type: type === 'income' ? 'income' : 'expense',
    amount: Math.max(0, Number(amount) || 0),
    walletId: walletId != null ? String(walletId) : null,
    at: Date.now(),
  };
  pendingCashflowPulse = detail;

  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent(SPATIAL_EVENTS.CASHFLOW_PULSE, { detail }));
    } catch {
      // Ignore non-browser environments
    }
  }
  return detail;
}

export function consumePendingCashflowPulse(maxAgeMs = 8000) {
  const pulse = pendingCashflowPulse;
  pendingCashflowPulse = null;
  if (!pulse) return null;
  const safeMaxAge = Number.isFinite(Number(maxAgeMs)) && Number(maxAgeMs) >= 0
    ? Number(maxAgeMs)
    : 8000;
  if (Date.now() - pulse.at > safeMaxAge) return null;
  return pulse;
}
