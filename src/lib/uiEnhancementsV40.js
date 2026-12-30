import { format, isSameMonth, subDays } from 'date-fns';
import { invalidateTabDataCache } from './tabViewCacheV43.js';

export const UI_EVENTS = {
  OPEN_COMMAND_PALETTE: 'larfinance:open-command-palette',
  TRANSACTIONS_CHANGED: 'larfinance:transactions-changed',
  INBOX_CHANGED: 'larfinance:inbox-changed',
  OPEN_INBOX_SHEET: 'larfinance:open-inbox-sheet',
  DYNAMIC_ISLAND: 'larfinance:dynamic-island',
  APPEARANCE_CHANGED: 'larfinance:appearance-changed',
};

export function dispatchUiEvent(name, detail) {
  if (name === UI_EVENTS.TRANSACTIONS_CHANGED) {
    invalidateTabDataCache();
  }
  if (
    typeof window !== 'undefined'
    && typeof window.dispatchEvent === 'function'
    && typeof CustomEvent === 'function'
  ) {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  }
}

/* -------------------------------------------------------------------------- */
/* Feature 3: Appearance & Liquid Glass Studio                                */
/* -------------------------------------------------------------------------- */

export const APPEARANCE_STORAGE_KEY = 'lar-finance-appearance';
export const LEGACY_THEME_STORAGE_KEY = 'lar-finance-theme';
export const THEME_MODES = ['system', 'light', 'dark'];
export const DENSITY_MODES = ['comfortable', 'compact'];

export const ACCENT_PRESETS = [
  {
    id: 'slate',
    name: 'Glacier Slate',
    description: 'Refraksi kaca biru-abu yang netral dan tajam',
    swatchLight: 'linear-gradient(135deg, #e2e8f0 0%, #cbd5e1 55%, #93c5fd 100%)',
    swatchDark: 'linear-gradient(135deg, #0f172a 0%, #1e293b 58%, #38bdf8 100%)',
  },
  {
    id: 'emerald',
    name: 'Forest Mint',
    description: 'Nuansa botani hijau-teal yang tenang untuk fokus angka',
    swatchLight: 'linear-gradient(135deg, #ecfdf5 0%, #a7f3d0 55%, #5eead4 100%)',
    swatchDark: 'linear-gradient(135deg, #071915 0%, #0f2f27 58%, #10b981 100%)',
  },
  {
    id: 'amber',
    name: 'Warm Linen',
    description: 'Sentuhan hangat champagne dan pasir yang lembut di mata',
    swatchLight: 'linear-gradient(135deg, #fffbeb 0%, #fde68a 58%, #fdba74 100%)',
    swatchDark: 'linear-gradient(135deg, #17120c 0%, #2a2015 58%, #d97706 100%)',
  },
  {
    id: 'rose',
    name: 'Terracotta Rose',
    description: 'Aksen coral-blush hangat tanpa kesan neon mencolok',
    swatchLight: 'linear-gradient(135deg, #fff1f2 0%, #fecdd3 55%, #fdba74 100%)',
    swatchDark: 'linear-gradient(135deg, #190e12 0%, #2d1820 58%, #e11d48 100%)',
  },
  {
    id: 'amoled',
    name: 'AMOLED Black',
    description: 'Kanvas hitam murni #000000 tanpa orb untuk layar OLED',
    swatchLight: 'linear-gradient(135deg, #f8fafc 0%, #e2e8f0 55%, #94a3b8 100%)',
    swatchDark: 'linear-gradient(135deg, #000000 0%, #090b10 68%, #1f2937 100%)',
  },
];

const VALID_ACCENT_IDS = new Set(ACCENT_PRESETS.map((preset) => preset.id));

export const APPEARANCE_DEFAULTS = {
  mode: 'system',
  accent: 'slate',
  density: 'comfortable',
  reducedBlur: false,
};

export function sanitizeAppearanceSettings(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    mode: THEME_MODES.includes(src.mode) ? src.mode : APPEARANCE_DEFAULTS.mode,
    accent: VALID_ACCENT_IDS.has(src.accent) ? src.accent : APPEARANCE_DEFAULTS.accent,
    density: DENSITY_MODES.includes(src.density) ? src.density : APPEARANCE_DEFAULTS.density,
    reducedBlur: Boolean(src.reducedBlur),
  };
}

export function loadAppearanceSettings() {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...APPEARANCE_DEFAULTS };
  }
  try {
    const saved = window.localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (saved) {
      return sanitizeAppearanceSettings(JSON.parse(saved));
    }
    const legacy = window.localStorage.getItem(LEGACY_THEME_STORAGE_KEY);
    if (legacy === 'light' || legacy === 'dark') {
      return { ...APPEARANCE_DEFAULTS, mode: legacy };
    }
  } catch {
    // Ignore storage access or malformed JSON errors.
  }
  return { ...APPEARANCE_DEFAULTS };
}

export function saveAppearanceSettings(settings = {}) {
  const normalized = sanitizeAppearanceSettings(settings);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(normalized));
      if (normalized.mode === 'light' || normalized.mode === 'dark') {
        window.localStorage.setItem(LEGACY_THEME_STORAGE_KEY, normalized.mode);
      } else {
        window.localStorage.removeItem(LEGACY_THEME_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota errors in restricted browsers.
    }
  }
  dispatchUiEvent(UI_EVENTS.APPEARANCE_CHANGED, normalized);
  return normalized;
}

export function resolveEffectiveDark(mode, systemPrefersDark = false) {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return Boolean(systemPrefersDark);
}

/* -------------------------------------------------------------------------- */
/* Feature 2: Dashboard Layout Customizer & Mini Analytics                    */
/* -------------------------------------------------------------------------- */

const dashboardStorageKey = (userId) => `lar-finance-dashboard-layout:${userId}`;

export const DEFAULT_DASHBOARD_WIDGETS = [
  {
    id: 'walletStack',
    label: 'Apple Wallet Card Stack',
    description: 'Tumpukan kartu rekening 3D interaktif dengan tombol cepat',
    visible: true,
  },
  {
    id: 'wealthScrubber',
    label: 'Time-Machine Saldo',
    description: 'Grafik saldo interaktif ala Apple Stocks yang bisa digeser per hari',
    visible: true,
  },
  {
    id: 'forecast',
    label: 'Proyeksi & Safe-to-Spend',
    description: 'Status kas aman harian dan proyeksi akhir bulan',
    visible: true,
  },
  {
    id: 'miniAnalytics',
    label: 'Tren 7 Hari & Top Kategori',
    description: 'Grafik ringkas pengeluaran 7 hari dan porsi kategori teratas',
    visible: true,
  },
  {
    id: 'quickPresets',
    label: 'Preset Cepat 1-Klik',
    description: 'Tombol catat transaksi rutin sekali ketuk',
    visible: true,
  },
  {
    id: 'dailyHabit',
    label: 'Streak & Pengingat Harian',
    description: 'Pantauan konsistensi catat harian',
    visible: true,
  },
  {
    id: 'weeklyAndBudget',
    label: 'Mingguan & Batas Budget',
    description: 'Perbandingan minggu ini vs lalu dan peringatan budget',
    visible: true,
  },
  {
    id: 'quickLinks',
    label: 'Pintasan Cepat',
    description: 'Kartu akses cepat ke menu utama',
    visible: true,
  },
  {
    id: 'recentTransactions',
    label: 'Transaksi Terbaru',
    description: '5 transaksi terakhir yang bisa langsung diedit',
    visible: true,
  },
];

const DEFAULT_WIDGET_MAP = new Map(DEFAULT_DASHBOARD_WIDGETS.map((widget) => [widget.id, widget]));

export function sanitizeDashboardLayout(raw) {
  const seen = new Set();
  const resolved = [];

  if (Array.isArray(raw)) {
    for (const entry of raw) {
      const id = typeof entry === 'string' ? entry : entry?.id;
      if (!id || !DEFAULT_WIDGET_MAP.has(id) || seen.has(id)) continue;
      const base = DEFAULT_WIDGET_MAP.get(id);
      const visible = typeof entry === 'object' && entry !== null && typeof entry.visible === 'boolean'
        ? entry.visible
        : base.visible;
      seen.add(id);
      resolved.push({ ...base, visible });
    }
  }

  for (const base of DEFAULT_DASHBOARD_WIDGETS) {
    if (!seen.has(base.id)) {
      resolved.push({ ...base });
    }
  }

  return resolved;
}

export function moveDashboardWidget(widgets = [], widgetId, direction = 'up') {
  const list = sanitizeDashboardLayout(widgets);
  const index = list.findIndex((item) => item.id === widgetId);
  if (index === -1) return list;
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= list.length) return list;
  const next = [...list];
  const [moved] = next.splice(index, 1);
  next.splice(targetIndex, 0, moved);
  return next;
}

export function loadDashboardLayout(userId) {
  if (!userId || typeof window === 'undefined' || !window.localStorage) {
    return sanitizeDashboardLayout([]);
  }
  try {
    const raw = window.localStorage.getItem(dashboardStorageKey(userId));
    if (!raw) return sanitizeDashboardLayout([]);
    return sanitizeDashboardLayout(JSON.parse(raw));
  } catch {
    return sanitizeDashboardLayout([]);
  }
}

export function saveDashboardLayout(userId, widgets = []) {
  const normalized = sanitizeDashboardLayout(widgets);
  if (userId && typeof window !== 'undefined' && window.localStorage) {
    try {
      const compact = normalized.map(({ id, visible }) => ({ id, visible }));
      window.localStorage.setItem(dashboardStorageKey(userId), JSON.stringify(compact));
    } catch {
      // Ignore storage errors.
    }
  }
  return normalized;
}

export function resetDashboardLayout(userId) {
  if (userId && typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(dashboardStorageKey(userId));
    } catch {
      // Ignore storage errors.
    }
  }
  return sanitizeDashboardLayout([]);
}

const WEEKDAY_SHORT_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export function buildSevenDaySpendingSeries(transactions = [], referenceDate = new Date()) {
  const ref = referenceDate instanceof Date && !Number.isNaN(referenceDate.getTime())
    ? referenceDate
    : new Date();

  const buckets = new Map();
  const series = [];

  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = subDays(ref, offset);
    const key = format(d, 'yyyy-MM-dd');
    const item = {
      date: key,
      shortLabel: WEEKDAY_SHORT_ID[d.getDay()],
      dayNum: format(d, 'dd'),
      expense: 0,
      income: 0,
      count: 0,
    };
    buckets.set(key, item);
    series.push(item);
  }

  for (const tx of Array.isArray(transactions) ? transactions : []) {
    const key = String(tx?.transaction_date || '').slice(0, 10);
    const bucket = buckets.get(key);
    if (!bucket) continue;
    const amount = Number(tx?.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    if (tx?.categories?.type === 'income') {
      bucket.income += amount;
    } else {
      bucket.expense += amount;
    }
    bucket.count += 1;
  }

  return series;
}

export function buildTopExpenseCategories(transactions = [], limit = 4) {
  const maxItems = Math.max(1, Number(limit) || 4);
  const grouped = new Map();
  let total = 0;

  for (const tx of Array.isArray(transactions) ? transactions : []) {
    if (tx?.categories?.type === 'income') continue;
    const amount = Number(tx?.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) continue;

    const name = String(tx?.categories?.name || 'Lainnya').trim() || 'Lainnya';
    const key = tx?.category_id != null ? String(tx.category_id) : name.toLowerCase();
    const existing = grouped.get(key);
    if (existing) {
      existing.amount += amount;
    } else {
      grouped.set(key, {
        id: key,
        name,
        icon: tx?.categories?.icon || '',
        amount,
      });
    }
    total += amount;
  }

  const sorted = [...grouped.values()].sort((a, b) => b.amount - a.amount);
  if (sorted.length === 0 || total <= 0) {
    return { total: 0, items: [] };
  }

  const head = sorted.slice(0, maxItems);
  const tail = sorted.slice(maxItems);
  const tailSum = tail.reduce((sum, item) => sum + item.amount, 0);

  const combined = tailSum > 0
    ? [...head, { id: '__others__', name: 'Lainnya', icon: '', amount: tailSum }]
    : head;

  return {
    total,
    items: combined.map((item, idx) => ({
      ...item,
      percent: Math.round((item.amount / total) * 1000) / 10,
      toneIndex: idx,
    })),
  };
}

/* -------------------------------------------------------------------------- */
/* Feature 6: Safe CSP-Compliant Inline Amount Calculator                     */
/* -------------------------------------------------------------------------- */

export const QUICK_AMOUNT_CHIPS = [5000, 10000, 25000, 50000, 100000];
const MAX_SAFE_AMOUNT = 999_999_999_999;

export function evaluateAmountExpression(rawInput) {
  const original = String(rawInput ?? '').trim();
  if (!original) {
    return { valid: false, value: 0, isExpression: false, error: '' };
  }

  const isExpression = /[+\-*×xX/÷()]|(?:rb|k)\b/i.test(original);

  let normalized = original
    .replace(/rp/gi, '')
    .replace(/\s+/g, '')
    .replace(/[×xX]/g, '*')
    .replace(/÷/g, '/');

  // Strip Indonesian thousand-grouping dots (e.g. 15.000 -> 15000, 1.250.000 -> 1250000).
  normalized = normalized.replace(/\b\d{1,3}(?:\.\d{3})+\b/g, (match) => match.replace(/\./g, ''));
  // Allow Indonesian comma decimal notation (e.g. 1,5k -> 1.5k).
  normalized = normalized.replace(/,/g, '.');
  // Expand shorthand suffixes (rb / k) safely to multiplication expressions.
  normalized = normalized.replace(/(\d+(?:\.\d+)?)(?:rb|k)\b/gi, '($1*1000)');

  if (!normalized || !/^[0-9+\-*/().]+$/.test(normalized)) {
    return { valid: false, value: 0, isExpression, error: 'Karakter tidak valid' };
  }

  let cursor = 0;

  const peek = () => normalized[cursor];
  const consume = () => normalized[cursor++];

  const parseNumber = () => {
    const start = cursor;
    let dotSeen = false;
    while (cursor < normalized.length) {
      const ch = normalized[cursor];
      if (ch >= '0' && ch <= '9') {
        cursor += 1;
      } else if (ch === '.' && !dotSeen) {
        dotSeen = true;
        cursor += 1;
      } else {
        break;
      }
    }
    const token = normalized.slice(start, cursor);
    if (!token || token === '.') {
      throw new Error('Format angka belum lengkap');
    }
    const parsed = Number(token);
    if (!Number.isFinite(parsed)) {
      throw new Error('Angka tidak valid');
    }
    return parsed;
  };

  const parseFactor = () => {
    const ch = peek();
    if (ch === '+') {
      consume();
      return parseFactor();
    }
    if (ch === '-') {
      consume();
      return -parseFactor();
    }
    if (ch === '(') {
      consume();
      const val = parseExpr();
      if (peek() !== ')') {
        throw new Error('Tanda kurung belum ditutup');
      }
      consume();
      return val;
    }
    return parseNumber();
  };

  const parseTerm = () => {
    let left = parseFactor();
    while (peek() === '*' || peek() === '/') {
      const op = consume();
      const right = parseFactor();
      if (op === '*') {
        left *= right;
      } else {
        if (right === 0) throw new Error('Tidak bisa membagi dengan nol');
        left /= right;
      }
    }
    return left;
  };

  const parseExpr = () => {
    let left = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  try {
    const result = parseExpr();
    if (cursor !== normalized.length) {
      return { valid: false, value: 0, isExpression, error: 'Rumus belum lengkap' };
    }
    if (!Number.isFinite(result) || Number.isNaN(result)) {
      return { valid: false, value: 0, isExpression, error: 'Hasil tidak valid' };
    }
    if (result < 0) {
      return { valid: false, value: 0, isExpression, error: 'Hasil tidak boleh negatif' };
    }
    if (result > MAX_SAFE_AMOUNT) {
      return { valid: false, value: 0, isExpression, error: 'Nominal terlalu besar' };
    }
    return {
      valid: true,
      value: Math.round(result),
      isExpression,
      error: '',
    };
  } catch (err) {
    return {
      valid: false,
      value: 0,
      isExpression,
      error: err?.message || 'Rumus tidak valid',
    };
  }
}

/* -------------------------------------------------------------------------- */
/* Feature 5: Executive Virtual Wallet Visuals & Allocations                  */
/* -------------------------------------------------------------------------- */

const walletStylesStorageKey = (userId) => `lar-finance-wallet-styles:${userId}`;

export const WALLET_FINISHES = [
  {
    id: 'obsidian',
    label: 'Matte Graphite',
    cardBg: 'linear-gradient(140deg, #111827 0%, #1f2937 58%, #0f172a 100%)',
    barColor: '#334155',
    dotClass: 'bg-slate-800',
    badgeText: 'AKUN',
  },
  {
    id: 'ocean',
    label: 'Deep Navy',
    cardBg: 'linear-gradient(140deg, #0b1e3b 0%, #12335e 56%, #0c2340 100%)',
    barColor: '#0284c7',
    dotClass: 'bg-sky-700',
    badgeText: 'BANK',
  },
  {
    id: 'forest',
    label: 'Forest Jade',
    cardBg: 'linear-gradient(140deg, #062c22 0%, #0d4a3a 56%, #05221b 100%)',
    barColor: '#059669',
    dotClass: 'bg-emerald-700',
    badgeText: 'BANK',
  },
  {
    id: 'teal',
    label: 'Deep Teal',
    cardBg: 'linear-gradient(140deg, #082f3a 0%, #0e5260 56%, #06252e 100%)',
    barColor: '#0d9488',
    dotClass: 'bg-teal-700',
    badgeText: 'E-WALLET',
  },
  {
    id: 'terracotta',
    label: 'Warm Terracotta',
    cardBg: 'linear-gradient(140deg, #3b1914 0%, #682e24 58%, #2e1310 100%)',
    barColor: '#d97706',
    dotClass: 'bg-amber-700',
    badgeText: 'E-WALLET',
  },
  {
    id: 'bronze',
    label: 'Slate Bronze',
    cardBg: 'linear-gradient(140deg, #27221d 0%, #44392e 58%, #1e1a16 100%)',
    barColor: '#a16207',
    dotClass: 'bg-stone-600',
    badgeText: 'TUNAI',
  },
];

const FINISH_MAP = new Map(WALLET_FINISHES.map((finish) => [finish.id, finish]));

const hashString = (input = '') => {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash;
};

export function detectWalletBrand(walletName = '') {
  const name = String(walletName || '').toLowerCase();
  if (/\b(bca|blu)\b/.test(name)) return { finishId: 'ocean', badge: 'BANK' };
  if (/\b(mandiri|livin)\b/.test(name)) return { finishId: 'bronze', badge: 'BANK' };
  if (/\b(bri|brimo)\b/.test(name)) return { finishId: 'ocean', badge: 'BANK' };
  if (/\b(bni|wondr)\b/.test(name)) return { finishId: 'terracotta', badge: 'BANK' };
  if (/\b(seabank|shopee|spay)\b/.test(name)) return { finishId: 'terracotta', badge: 'E-WALLET' };
  if (/\b(jago|bsi|gopay|bibit|jenius)\b/.test(name)) return { finishId: 'teal', badge: /\b(gopay|jenius)\b/.test(name) ? 'E-WALLET' : 'BANK' };
  if (/\bdana\b/.test(name)) return { finishId: 'ocean', badge: 'E-WALLET' };
  if (/\bovo\b/.test(name)) return { finishId: 'obsidian', badge: 'E-WALLET' };
  if (/\b(tunai|cash|dompet|uang saku)\b/.test(name)) return { finishId: 'forest', badge: 'TUNAI' };

  const fallback = WALLET_FINISHES[hashString(name) % WALLET_FINISHES.length];
  return { finishId: fallback.id, badge: 'AKUN' };
}

export function resolveWalletVisual(walletName = '', customFinishId = 'auto') {
  const detected = detectWalletBrand(walletName);
  const chosenId = customFinishId && customFinishId !== 'auto' && FINISH_MAP.has(customFinishId)
    ? customFinishId
    : detected.finishId;
  const finish = FINISH_MAP.get(chosenId) || WALLET_FINISHES[0];
  return {
    ...finish,
    badge: detected.badge,
    isCustom: Boolean(customFinishId && customFinishId !== 'auto' && FINISH_MAP.has(customFinishId)),
  };
}

export function loadWalletStyles(userId) {
  if (!userId || typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(walletStylesStorageKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveWalletStyle(userId, walletId, finishId) {
  if (!userId || walletId == null || typeof window === 'undefined' || !window.localStorage) return {};
  const current = loadWalletStyles(userId);
  const key = String(walletId);
  const next = { ...current };
  if (!finishId || finishId === 'auto' || !FINISH_MAP.has(finishId)) {
    delete next[key];
  } else {
    next[key] = finishId;
  }
  try {
    window.localStorage.setItem(walletStylesStorageKey(userId), JSON.stringify(next));
  } catch {
    // Ignore storage errors.
  }
  return next;
}

export function computeWalletAllocations(wallets = [], walletStyles = {}) {
  let positiveTotal = 0;
  let deficitTotal = 0;

  const enriched = (Array.isArray(wallets) ? wallets : []).map((wallet) => {
    const balance = Number(wallet?.current_balance || 0);
    if (balance > 0) positiveTotal += balance;
    else if (balance < 0) deficitTotal += balance;
    const visual = resolveWalletVisual(wallet?.name, walletStyles?.[String(wallet?.id)]);
    return {
      id: wallet?.id,
      name: wallet?.name || 'Dompet',
      balance,
      barColor: visual.barColor,
      finishId: visual.id,
      badge: visual.badge,
    };
  });

  const segments = enriched
    .filter((item) => item.balance > 0)
    .sort((a, b) => b.balance - a.balance)
    .map((item) => ({
      ...item,
      percent: positiveTotal > 0 ? Math.round((item.balance / positiveTotal) * 1000) / 10 : 0,
    }));

  return {
    positiveTotal,
    deficitTotal,
    segments,
  };
}

/* -------------------------------------------------------------------------- */
/* Feature 1: Global Command Palette Catalog & Fuzzy Ranking                  */
/* -------------------------------------------------------------------------- */

export const COMMAND_ROUTES = [
  { id: 'route-home', title: 'Dashboard', description: 'Ringkasan arus kas, proyeksi, preset, dan aktivitas terbaru', path: '/', group: 'Utama', keywords: ['home', 'beranda', 'ringkasan', 'saldo'] },
  { id: 'route-input', title: 'Catat Transaksi & Scan Struk', description: 'Form lengkap, split transaksi, kamera struk & OCR QRIS', path: '/input', group: 'Utama', keywords: ['tambah', 'input', 'pengeluaran', 'pemasukan', 'ocr', 'struk', 'qris', 'split'] },
  { id: 'route-rekap', title: 'Laporan Transaksi', description: 'Histori lengkap, filter tanggal, export/import Excel', path: '/rekap', group: 'Utama', keywords: ['rekap', 'histori', 'riwayat', 'excel', 'csv', 'backup'] },
  { id: 'route-wallet', title: 'Dompet Saya', description: 'Saldo akun, distribusi portofolio, dan mutasi tiap dompet', path: '/wallet', group: 'Utama', keywords: ['rekening', 'bank', 'cash', 'bca', 'gopay', 'saldo', 'mutasi'] },
  { id: 'route-transfer', title: 'Transfer Antar Dompet', description: 'Pindahkan saldo antar akun tanpa dihitung pengeluaran', path: '/transfer', group: 'Utama', keywords: ['pindah', 'topup', 'tarik', 'kirim'] },
  { id: 'route-planning', title: 'Planning Hub', description: 'Pusat semua fitur perencanaan, wealth, dan kualitas data', path: '/planning', group: 'Utama', keywords: ['menu', 'fitur', 'hub', 'rencana'] },
  { id: 'route-budget', title: 'Budget Bulanan', description: 'Atur batas pengeluaran per kategori dan pantau realisasi', path: '/budget', group: 'Planning', keywords: ['anggaran', 'limit', 'batas'] },
  { id: 'route-subscription', title: 'Langganan Rutin', description: 'Pantau tagihan bulanan dan tanggal jatuh tempo', path: '/subscription', group: 'Planning', keywords: ['tagihan', 'bill', 'netflix', 'wifi', 'listrik'] },
  { id: 'route-recurring', title: 'Transaksi Rutin', description: 'Template gaji atau pengeluaran berulang otomatis', path: '/recurring', group: 'Planning', keywords: ['berulang', 'gaji', 'otomatis', 'template'] },
  { id: 'route-calendar', title: 'Kalender Cashflow', description: 'Lihat transaksi dan jadwal tagihan berdasarkan tanggal', path: '/calendar', group: 'Planning', keywords: ['jadwal', 'tanggal', 'harian'] },
  { id: 'route-forecast', title: 'Financial Forecast', description: 'Proyeksi akhir bulan dan angka safe-to-spend', path: '/forecast', group: 'Planning', keywords: ['proyeksi', 'ramalan', 'safe', 'masa depan'] },
  { id: 'route-insights', title: 'Spending Insights', description: 'Deteksi lonjakan pengeluaran dibanding 6 bulan sebelumnya', path: '/insights', group: 'Planning', keywords: ['anomali', 'analisis', 'insight', 'boros'] },
  { id: 'route-wrapped', title: 'Financial Wrapped', description: 'Kilas balik arus kas interaktif dan kartu ringkasan PNG', path: '/wrapped', group: 'Planning', keywords: ['kilas', 'balik', 'review', 'share'] },
  { id: 'route-sheets', title: 'Google Sheets Mirror', description: 'Sinkronisasi histori ke Google Spreadsheet dan 1-click restore', path: '/sheets', group: 'Data Quality', keywords: ['spreadsheet', 'drive', 'sync', 'mirror', 'restore'] },
  { id: 'route-auto-capture', title: 'Auto-Capture Bank & QRIS', description: 'Tangkap notifikasi bank/e-wallet otomatis ke Kotak Masuk', path: '/auto-capture', group: 'Data Quality', keywords: ['auto', 'notif', 'notifikasi', 'bank', 'qris', 'va', 'shortcut', 'macrodroid', 'webhook'] },
  { id: 'route-inbox', title: 'Transaction Inbox', description: 'Catat cepat sementara untuk dirapikan belakangan', path: '/inbox', group: 'Data Quality', keywords: ['draft', 'draf', 'pending', 'antrean'] },
  { id: 'route-rules', title: 'Auto Categorization', description: 'Aturan otomatis pencocokan kata kunci ke kategori', path: '/rules', group: 'Data Quality', keywords: ['rule', 'aturan', 'auto', 'kategori'] },
  { id: 'route-tags', title: 'Money Tags', description: 'Kelompokkan transaksi dengan tag konteks seperti #motor', path: '/tags', group: 'Data Quality', keywords: ['label', 'tagar', 'hashtag'] },
  { id: 'route-reconcile', title: 'Cocokkan Saldo', description: 'Rekonsiliasi saldo aplikasi dengan saldo asli bank', path: '/reconcile', group: 'Data Quality', keywords: ['rekonsiliasi', 'audit', 'selisih'] },
  { id: 'route-trash', title: 'Trash Transaksi', description: 'Pulihkan transaksi yang baru dihapus dalam 30 hari', path: '/trash', group: 'Data Quality', keywords: ['sampah', 'hapus', 'restore', 'pulihkan'] },
  { id: 'route-savings', title: 'Tabungan Impian', description: 'Target finansial dan progres tabungan', path: '/savings', group: 'Wealth', keywords: ['goals', 'target', 'nabung', 'impian'] },
  { id: 'route-sinking', title: 'Sinking Funds', description: 'Cicil dana untuk pengeluaran besar tahunan', path: '/sinking-funds', group: 'Wealth', keywords: ['dana', 'pajak', 'servis', 'tahunan'] },
  { id: 'route-debts', title: 'Utang & Piutang', description: 'Catatan pinjaman, cicilan, dan sisa tagihan', path: '/debts', group: 'Wealth', keywords: ['hutang', 'pinjam', 'cicilan', 'bayar'] },
  { id: 'route-networth', title: 'Net Worth', description: 'Total aset, saldo, piutang dikurangi utang', path: '/net-worth', group: 'Wealth', keywords: ['kekayaan', 'aset', 'kewajiban'] },
  { id: 'route-notes', title: 'Money Journal', description: 'Catatan konteks keuangan per bulan', path: '/notes', group: 'Wealth', keywords: ['jurnal', 'catatan', 'memo'] },
  { id: 'route-categories', title: 'Kategori', description: 'Kelola kategori pemasukan dan pengeluaran', path: '/categories', group: 'Pengaturan', keywords: ['master', 'ikon', 'pos'] },
  { id: 'route-profile', title: 'Profil & Studio Tampilan', description: 'Foto profil, tema, preset warna AMOLED, kerapatan & logout', path: '/profile', group: 'Pengaturan', keywords: ['akun', 'tema', 'amoled', 'gelap', 'terang', 'tampilan', 'density', 'blur', 'pengaturan'] },
];

export function filterCommandItems(items = [], query = '') {
  const list = Array.isArray(items) ? items : [];
  const term = String(query || '').trim().toLowerCase();
  if (!term) return list;

  const scored = [];
  for (let i = 0; i < list.length; i += 1) {
    const item = list[i];
    const title = String(item?.title || '').toLowerCase();
    const description = String(item?.description || '').toLowerCase();
    const keywords = Array.isArray(item?.keywords)
      ? item.keywords.map((kw) => String(kw || '').toLowerCase())
      : [];

    let score = 0;
    if (title === term) score = 100;
    else if (title.startsWith(term)) score = 80;
    else if (title.includes(term)) score = 60;
    else if (keywords.some((kw) => kw === term)) score = 55;
    else if (keywords.some((kw) => kw.startsWith(term) || kw.includes(term))) score = 45;
    else if (description.includes(term)) score = 25;

    if (score > 0) {
      scored.push({ item, score, index: i });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.item);
}

/* -------------------------------------------------------------------------- */
/* Mobile Gesture Navigation & Pull-to-Refresh Helpers                        */
/* -------------------------------------------------------------------------- */

export const MOBILE_TAB_ROUTES = [
  { path: '/', label: 'Home' },
  { path: '/rekap', label: 'Laporan' },
  { path: '/input', label: 'Catat' },
  { path: '/wallet', label: 'Dompet' },
  { path: '/planning', label: 'Planning' },
];

export function getAdjacentMobileTab(pathname, direction) {
  const index = MOBILE_TAB_ROUTES.findIndex((tab) => tab.path === pathname);
  if (index === -1) return null;
  if (direction === 'next') return MOBILE_TAB_ROUTES[index + 1] || null;
  if (direction === 'prev') return MOBILE_TAB_ROUTES[index - 1] || null;
  return null;
}

export function computeDampedPull(rawDy, { maxPull = 104, resistance = 140 } = {}) {
  if (!Number.isFinite(rawDy) || rawDy <= 0) return 0;
  return Math.round(maxPull * (1 - Math.exp(-rawDy / resistance)) * 10) / 10;
}

export function computeDampedSwipe(rawDx, { hasTarget = true, maxDrag = 112 } = {}) {
  if (!Number.isFinite(rawDx) || rawDx === 0) return 0;
  const sign = rawDx < 0 ? -1 : 1;
  const abs = Math.abs(rawDx);
  if (hasTarget) {
    return sign * Math.round(Math.min(maxDrag, abs * 0.72) * 10) / 10;
  }
  return sign * Math.round(Math.min(26, abs * 0.16) * 10) / 10;
}

export function shouldCommitSwipe({
  dx = 0,
  durationMs = 300,
  distanceThreshold = 68,
  flickDistance = 34,
  velocityThreshold = 0.42,
} = {}) {
  const absDx = Math.abs(dx);
  const safeDuration = Math.max(16, Number(durationMs) || 300);
  const velocity = absDx / safeDuration;
  if (absDx >= distanceThreshold || (absDx >= flickDistance && velocity >= velocityThreshold)) {
    return dx < 0 ? 'next' : 'prev';
  }
  return null;
}

export function computeScrollRatio({ scrollY = 0, scrollHeight = 0, innerHeight = 0 } = {}) {
  const maxScroll = Math.max(0, Number(scrollHeight || 0) - Number(innerHeight || 0));
  if (!Number.isFinite(maxScroll) || maxScroll <= 24) return 0;

  const safeY = Number.isFinite(Number(scrollY)) ? Number(scrollY) : 0;
  const clampedY = Math.max(0, Math.min(maxScroll, safeY));
  const ratio = clampedY / maxScroll;

  if (ratio <= 0.02) return 0;
  if (ratio >= 0.94) return 1;
  return ratio;
}

export function computeTargetScrollTop({ ratio = 0, targetScrollHeight = 0, innerHeight = 0 } = {}) {
  const maxScroll = Math.max(0, Number(targetScrollHeight || 0) - Number(innerHeight || 0));
  if (!Number.isFinite(maxScroll) || maxScroll <= 0) return 0;

  const safeRatio = Number.isFinite(Number(ratio)) ? Number(ratio) : 0;
  const clampedRatio = Math.max(0, Math.min(1, safeRatio));

  if (clampedRatio <= 0) return 0;
  if (clampedRatio >= 1) return maxScroll;
  return Math.max(0, Math.min(maxScroll, Math.round(clampedRatio * maxScroll)));
}

/* -------------------------------------------------------------------------- */
/* Calendar Heatmap & No-Spend Streak Helpers (Feature #3)                    */
/* -------------------------------------------------------------------------- */

export function getSpendingHeatLevel(expense = 0, maxExpense = 0) {
  const exp = Number(expense || 0);
  const max = Number(maxExpense || 0);
  if (!Number.isFinite(exp) || exp <= 0 || !Number.isFinite(max) || max <= 0) return 0;
  const ratio = exp / max;
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.55) return 2;
  if (ratio <= 0.82) return 3;
  return 4;
}

export function computeCalendarHeatmapStats(
  days = [],
  byDay = {},
  currentDate = new Date(),
  todayStr = format(new Date(), 'yyyy-MM-dd')
) {
  const monthDays = (Array.isArray(days) ? days : [])
    .filter((day) => day instanceof Date && !Number.isNaN(day.getTime()) && isSameMonth(day, currentDate));

  let maxExpense = 0;
  for (const day of monthDays) {
    const key = format(day, 'yyyy-MM-dd');
    const exp = Number(byDay?.[key]?.expense || 0);
    if (exp > maxExpense) maxExpense = exp;
  }

  const levelsByDate = {};
  let elapsedDays = 0;
  let noSpendDays = 0;
  let spendDays = 0;
  let totalExpense = 0;
  let runningStreak = 0;
  let longestNoSpendStreak = 0;
  let currentNoSpendStreak = 0;

  for (const day of monthDays) {
    const key = format(day, 'yyyy-MM-dd');
    const exp = Number(byDay?.[key]?.expense || 0);
    levelsByDate[key] = getSpendingHeatLevel(exp, maxExpense);

    if (key <= todayStr) {
      elapsedDays += 1;
      if (exp <= 0) {
        noSpendDays += 1;
        runningStreak += 1;
        if (runningStreak > longestNoSpendStreak) longestNoSpendStreak = runningStreak;
      } else {
        spendDays += 1;
        totalExpense += exp;
        runningStreak = 0;
      }
      currentNoSpendStreak = runningStreak;
    }
  }

  return {
    maxExpense,
    levelsByDate,
    elapsedDays,
    noSpendDays,
    spendDays,
    longestNoSpendStreak,
    currentNoSpendStreak,
    avgSpendPerActiveDay: spendDays > 0 ? Math.round(totalExpense / spendDays) : 0,
  };
}

/* -------------------------------------------------------------------------- */
/* Planning Hub Live Badges & View Mode Helpers (Feature #5)                  */
/* -------------------------------------------------------------------------- */

export const PLANNING_VIEW_STORAGE_KEY = 'lar-finance-planning-view';

export function loadPlanningViewMode() {
  if (typeof window === 'undefined' || !window.localStorage) return 'grid';
  try {
    const saved = window.localStorage.getItem(PLANNING_VIEW_STORAGE_KEY);
    return saved === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

export function savePlanningViewMode(mode) {
  const normalized = mode === 'list' ? 'list' : 'grid';
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(PLANNING_VIEW_STORAGE_KEY, normalized);
    } catch {
      // Ignore storage errors.
    }
  }
  return normalized;
}

export function buildPlanningLiveBadges({
  budgets = [],
  monthTx = [],
  subscriptions = [],
  unpaidSubscriptionsCount = null,
  inboxCount = 0,
  goals = [],
  debts = [],
  debtPayments = [],
  trashCount = 0,
  sheetsConnected = false,
} = {}) {
  const badges = {};

  if (Array.isArray(budgets) && budgets.length > 0) {
    let overCount = 0;
    let alertCount = 0;
    for (const budget of budgets) {
      const targetAmount = Number(budget?.amount || 0);
      if (targetAmount <= 0) continue;
      const spent = (Array.isArray(monthTx) ? monthTx : [])
        .filter((tx) => tx?.categories?.type !== 'income' && String(tx?.category_id) === String(budget?.category_id))
        .reduce((sum, tx) => sum + Number(tx?.amount || 0), 0);
      const pct = (spent / targetAmount) * 100;
      if (pct >= 100) overCount += 1;
      else if (pct >= 70) alertCount += 1;
    }

    if (overCount > 0) {
      badges['/budget'] = { text: `${overCount} lewat batas`, tone: 'rose' };
    } else if (alertCount > 0) {
      badges['/budget'] = { text: `${alertCount} waspada`, tone: 'amber' };
    } else {
      badges['/budget'] = { text: `${budgets.length} aman`, tone: 'emerald' };
    }
  }

  if (Array.isArray(subscriptions) && subscriptions.length > 0) {
    const unpaid = unpaidSubscriptionsCount === null
      ? subscriptions.length
      : Math.max(0, Number(unpaidSubscriptionsCount) || 0);
    badges['/subscription'] = unpaid > 0
      ? { text: `${unpaid} belum bayar`, tone: 'amber' }
      : { text: 'Lunas semua', tone: 'emerald' };
  }

  const inboxTotal = Number(inboxCount || 0);
  if (inboxTotal > 0) {
    badges['/inbox'] = { text: `${inboxTotal} draft`, tone: 'amber' };
  }

  if (Array.isArray(goals) && goals.length > 0) {
    const totalTarget = goals.reduce((sum, g) => sum + Number(g?.target_amount || 0), 0);
    const totalSaved = goals.reduce((sum, g) => sum + Number(g?.current_amount || 0), 0);
    if (totalTarget > 0) {
      const pct = Math.min(100, Math.round((totalSaved / totalTarget) * 100));
      badges['/savings'] = {
        text: `${pct}% tercapai`,
        tone: pct >= 100 ? 'emerald' : 'neutral',
      };
    }
  }

  if (Array.isArray(debts) && debts.length > 0) {
    let activeCount = 0;
    let payableActiveCount = 0;
    for (const debt of debts) {
      const paid = (Array.isArray(debtPayments) ? debtPayments : [])
        .filter((p) => String(p?.debt_id) === String(debt?.id))
        .reduce((sum, p) => sum + Number(p?.amount || 0), 0);
      const outstanding = Math.max(Number(debt?.original_amount || 0) - paid, 0);
      if (outstanding > 0) {
        activeCount += 1;
        if (debt?.kind === 'payable') payableActiveCount += 1;
      }
    }
    if (activeCount > 0) {
      badges['/debts'] = {
        text: `${activeCount} aktif`,
        tone: payableActiveCount > 0 ? 'rose' : 'neutral',
      };
    }
  }

  const trashTotal = Number(trashCount || 0);
  if (trashTotal > 0) {
    badges['/trash'] = { text: `${trashTotal} item`, tone: 'neutral' };
  }

  if (sheetsConnected) {
    badges['/sheets'] = { text: 'Tersambung', tone: 'emerald' };
  }

  return badges;
}


