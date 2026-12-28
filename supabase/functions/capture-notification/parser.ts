// TypeScript port of src/lib/bankNotifParserV41.js + rule matching for Supabase Edge Function.

export interface BankCatalogEntry {
  key: string;
  label: string;
  aliases: string[];
  walletTokens: string[];
  priority: number;
}

export interface ParsedBankNotification {
  ignored: boolean;
  reason: string | null;
  type?: 'income' | 'expense';
  amount?: number;
  description?: string;
  bankKey?: string;
  bankLabel?: string;
  sourceApp?: string;
  methodTag?: string;
  tags?: string[];
  transactionDate?: string;
  timeWib?: string;
}

export interface WalletRow {
  id: string;
  name: string | null;
}

export interface CategoryRuleRow {
  id?: string | number;
  is_active?: boolean;
  transaction_type?: string;
  priority?: number;
  match_value?: string;
  match_operator?: string;
  category_id?: number | null;
  wallet_id?: string | null;
}

export const BANK_APP_CATALOG: BankCatalogEntry[] = [
  {
    key: 'blu',
    label: 'blu by BCA Digital',
    aliases: ['blu by bca', 'blu bca', 'bca digital', 'blubybcadigital', 'bluaccount', 'blu'],
    walletTokens: ['blu', 'bca digital'],
    priority: 10,
  },
  {
    key: 'bca',
    label: 'BCA',
    aliases: ['mybca', 'bca mobile', 'klikbca', 'mbca', 'bca', 'financial diary', 'catatan finansial'],
    walletTokens: ['mybca', 'bca', 'mbca', 'klikbca'],
    priority: 20,
  },
  {
    key: 'mandiri',
    label: 'Mandiri',
    aliases: ["livin' by mandiri", 'livin by mandiri', 'livin mandiri', 'livin', 'bank mandiri', 'mandiri'],
    walletTokens: ['livin', 'mandiri'],
    priority: 20,
  },
  {
    key: 'bri',
    label: 'BRI',
    aliases: ['brimo', 'qita by bri', 'qita', 'bank bri', 'bri mobile', 'bri'],
    walletTokens: ['brimo', 'qita', 'bri'],
    priority: 20,
  },
  {
    key: 'bni',
    label: 'BNI',
    aliases: ['wondr by bni', 'wondr', 'bni mobile', 'bank bni', 'bni'],
    walletTokens: ['wondr', 'bni'],
    priority: 20,
  },
  {
    key: 'seabank',
    label: 'SeaBank',
    aliases: ['seabank', 'sea bank'],
    walletTokens: ['seabank', 'sea bank'],
    priority: 15,
  },
  {
    key: 'jago',
    label: 'Bank Jago',
    aliases: ['bank jago', 'kantong jago', 'jago'],
    walletTokens: ['jago'],
    priority: 18,
  },
  {
    key: 'bsi',
    label: 'BSI',
    aliases: ['byond by bsi', 'byond', 'bsi mobile', 'bank syariah indonesia', 'bsi'],
    walletTokens: ['byond', 'bsi'],
    priority: 18,
  },
  {
    key: 'cimb',
    label: 'CIMB Niaga',
    aliases: ['octo mobile', 'octo clicks', 'octo', 'cimb niaga', 'cimb'],
    walletTokens: ['octo', 'cimb'],
    priority: 18,
  },
  {
    key: 'jenius',
    label: 'Jenius',
    aliases: ['jenius', 'btpn'],
    walletTokens: ['jenius', 'btpn'],
    priority: 18,
  },
  {
    key: 'permata',
    label: 'PermataBank',
    aliases: ['permatame', 'permata mobile', 'permatabank', 'permata'],
    walletTokens: ['permata'],
    priority: 18,
  },
  {
    key: 'saqu',
    label: 'Bank Saqu',
    aliases: ['bank saqu', 'saqu'],
    walletTokens: ['saqu'],
    priority: 18,
  },
  {
    key: 'neobank',
    label: 'Neobank',
    aliases: ['neobank', 'bank neo commerce', 'bnc'],
    walletTokens: ['neobank', 'neo', 'bnc'],
    priority: 18,
  },
  {
    key: 'shopeepay',
    label: 'ShopeePay',
    aliases: ['shopeepay', 'shopee pay', 'spaylater', 'spay'],
    walletTokens: ['shopeepay', 'shopee pay', 'spay'],
    priority: 10,
  },
  {
    key: 'gopay',
    label: 'GoPay',
    aliases: ['gopay', 'go-pay', 'gojek'],
    walletTokens: ['gopay', 'go-pay', 'gojek'],
    priority: 12,
  },
  {
    key: 'ovo',
    label: 'OVO',
    aliases: ['ovo cash', 'ovo'],
    walletTokens: ['ovo'],
    priority: 15,
  },
  {
    key: 'dana',
    label: 'DANA',
    aliases: ['dana indonesia', 'saldo dana', 'dana'],
    walletTokens: ['dana'],
    priority: 22,
  },
  {
    key: 'linkaja',
    label: 'LinkAja',
    aliases: ['linkaja', 'link aja'],
    walletTokens: ['linkaja', 'link aja'],
    priority: 15,
  },
  {
    key: 'shopee',
    label: 'Shopee',
    aliases: ['shopee'],
    walletTokens: ['shopeepay', 'shopee'],
    priority: 30,
  },
];

const SORTED_BANK_CATALOG = [...BANK_APP_CATALOG].sort((a, b) => a.priority - b.priority);

const ACRONYMS = new Set([
  'QRIS', 'VA', 'BCA', 'BNI', 'BRI', 'BSI', 'BTN', 'CIMB', 'BNC',
  'PLN', 'PDAM', 'BPJS', 'ATM', 'SPBU', 'PT', 'CV', 'TBK', 'OVO',
  'DANA', 'GOPAY', 'IDR', 'KFC', 'AW', 'JCO', 'CGV', 'XXI', 'H&M',
]);

const COMPLETED_TX_RE = /\b(berhasil|sukses|dibayar|terbayar|terpotong|terdebet|didebet|dikredit|diterima|menerima|pembayaran|pembelian|belanja|pengeluaran|mengeluarkan|transfer\s+(?:masuk|keluar|ke|dari)|dana\s+masuk|uang\s+masuk|top\s*up\s+berhasil|debet|debit|kredit|refund|pengembalian\s+dana|paid|spent|purchased|transferred|withdrawn|received|credited|debited|completed|succeeded)\b/i;

const OTP_NOISE_RE = /\b(otp|kode\s+verifikasi|verification\s+code|kode\s+rahasia|jangan\s+bagikan|do\s+not\s+share|kode\s+akses|pin\s+transaksi|login\s+baru|perangkat\s+baru|kata\s+sandi|reset\s+password|mpin|security\s+code)\b/i;

const PROMO_NOISE_RE = /\b(cashback\s+hingga|cashback\s+s\/?d|diskon\s+hingga|diskon\s+s\/?d|voucher|klaim\s+sekarang|gratis\s+ongkir|promo\s+spesial|penawaran\s+khusus|bonus\s+s\/?d|cicilan\s+0%|menangkan\s+hadiah|undian|hemat\s+hingga|dapatkan\s+promo|flash\s+sale|kode\s+promo)\b/i;

const INCOME_RE = /\b(dana\s+masuk|uang\s+masuk|transfer\s+masuk|berhasil\s+diterima|diterima\s+dari|menerima\s+transfer|menerima\s+dana|menerima\s+pembayaran|pembayaran\s+diterima|saldo\s+masuk|kredit\s+sebesar|dikredit|refund|pengembalian\s+dana|cashback\s+masuk|cashback\s+diterima|gaji\s+masuk|bunga\s+rekening|you\s+received|received\s+(?:rp\.?|idr)|incoming\s+transfer|transfer\s+received|funds\s+received|received\s+from|payment\s+received|credited)\b/i;

const EXPENSE_OVERRIDE_RE = /\b(pembayaran\s+qris|bayar\s+qris|transaksi\s+qris|scan\s+qris|pembayaran\s+virtual\s+account|bayar\s+virtual\s+account|virtual\s+account|transfer\s+ke|transfer\s+keluar|kirim\s+ke|debet\s+rekening|terdebet|didebet|terpotong|pembelian|pengeluaran|mengeluarkan|tagihan\s+berhasil|tarik\s+tunai|you\s+spent|spent\s+(?:rp\.?|idr)|paid\s+(?:rp\.?|idr)|debited)\b/i;

function escapeRegExp(value: string): string {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesAlias(haystack: string, alias: string): boolean {
  const cleanAlias = String(alias || '').trim().toLowerCase();
  if (!cleanAlias) return false;
  if (cleanAlias.length <= 3 && !cleanAlias.includes(' ')) {
    const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(cleanAlias)}(?:$|[^a-z0-9])`, 'i');
    return re.test(haystack);
  }
  return haystack.includes(cleanAlias);
}

export function detectBankApp(appName = '', text = ''): BankCatalogEntry | null {
  const normalizedApp = String(appName || '').toLowerCase();
  const normalizedText = String(text || '').toLowerCase();

  if (normalizedApp) {
    for (const entry of SORTED_BANK_CATALOG) {
      if (entry.aliases.some((alias) => matchesAlias(normalizedApp, alias))) {
        return entry;
      }
    }
  }

  if (normalizedText) {
    for (const entry of SORTED_BANK_CATALOG) {
      if (entry.aliases.some((alias) => {
        if (entry.key === 'dana' && alias === 'dana') {
          return /\b(?:saldo\s+dana|aplikasi\s+dana|dana\s+indonesia|pakai\s+dana|dari\s+dana|ke\s+dana)\b/i.test(normalizedText)
            || /\bDANA\b/.test(String(text || ''));
        }
        return matchesAlias(normalizedText, alias);
      })) {
        return entry;
      }
    }
  }

  return null;
}

export function isLikelyNoiseNotification(title = '', body = ''): boolean {
  const combined = `${title || ''} ${body || ''}`.trim();
  if (!combined) return true;
  if (OTP_NOISE_RE.test(combined)) return true;
  if (PROMO_NOISE_RE.test(combined) && !COMPLETED_TX_RE.test(combined)) return true;
  return false;
}

function parseLocalizedNumberString(rawNumber: string): number {
  const cleaned = String(rawNumber || '').trim().replace(/\s+/g, '');
  if (!cleaned) return 0;

  if (cleaned.includes('.') && cleaned.includes(',')) {
    const lastDot = cleaned.lastIndexOf('.');
    const lastComma = cleaned.lastIndexOf(',');
    const normalized = lastComma > lastDot
      ? cleaned.replace(/\./g, '').replace(',', '.')
      : cleaned.replace(/,/g, '');
    const num = Number.parseFloat(normalized);
    return Number.isFinite(num) ? Math.round(num) : 0;
  }

  if (cleaned.includes(',')) {
    const parts = cleaned.split(',');
    const lastLen = parts[parts.length - 1].length;
    const normalized = (parts.length > 2 || lastLen === 3)
      ? cleaned.replace(/,/g, '')
      : cleaned.replace(',', '.');
    const num = Number.parseFloat(normalized);
    return Number.isFinite(num) ? Math.round(num) : 0;
  }

  if (cleaned.includes('.')) {
    const parts = cleaned.split('.');
    const lastLen = parts[parts.length - 1].length;
    const normalized = (parts.length > 2 || lastLen === 3)
      ? cleaned.replace(/\./g, '')
      : cleaned;
    const num = Number.parseFloat(normalized);
    return Number.isFinite(num) ? Math.round(num) : 0;
  }

  const num = Number.parseFloat(cleaned);
  return Number.isFinite(num) ? Math.round(num) : 0;
}

export function extractIndonesianAmount(text = ''): number {
  const raw = String(text || '');
  if (!raw.trim()) return 0;

  const withoutBalance = raw.replace(
    /\b(?:saldo\s+(?:akhir|sekarang|tersisa|saat\s+ini|kamu|anda|rekening|efektif|terkini)|sisa\s+saldo|total\s+saldo|balance(?:\s+is|\s+left)?|available\s+balance)\b[\s:=-]*(?:(?:rp\.?|idr)\s*)?[0-9][0-9.,]*/gi,
    ' ',
  );

  const withoutFees = withoutBalance.replace(
    /\b(?:biaya\s+admin(?:istrasi)?|admin\s+fee|fee)\b[\s:=-]*(?:(?:rp\.?|idr)\s*)?[0-9][0-9.,]*/gi,
    ' ',
  );

  const currencyRegex = /(?:rp\.?|idr)\s*([0-9][0-9.,]*)/gi;
  for (const target of [withoutFees, withoutBalance]) {
    const matches = [...target.matchAll(currencyRegex)];
    for (const match of matches) {
      const value = parseLocalizedNumberString(match[1]);
      if (value > 0) return value;
    }
  }

  const keywordMatch = withoutFees.match(/\b(?:sebesar|nominal|senilai|total)\s*[:=]?\s*([0-9][0-9.,]*)/i);
  if (keywordMatch) {
    const value = parseLocalizedNumberString(keywordMatch[1]);
    if (value > 0) return value;
  }

  return 0;
}

export function detectTransactionType(title = '', body = ''): 'income' | 'expense' {
  const combined = `${title || ''} ${body || ''}`.trim();
  if (!combined) return 'expense';

  const hasIncome = INCOME_RE.test(combined);
  const hasExplicitExpense = EXPENSE_OVERRIDE_RE.test(combined);

  if (hasIncome && !hasExplicitExpense) return 'income';
  if (hasIncome && /\b(transfer\s+masuk|dana\s+masuk|uang\s+masuk|diterima\s+dari|menerima\s+transfer|refund|pengembalian\s+dana|incoming\s+transfer|transfer\s+received|you\s+received|received\s+(?:rp\.?|idr))\b/i.test(combined)) {
    return 'income';
  }
  return 'expense';
}

function smartTitleCase(value = ''): string {
  const cleaned = String(value || '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.,:;!?\-–—]+|[\s.,:;!?\-–—]+$/g, '')
    .trim();
  if (!cleaned) return '';

  return cleaned
    .split(' ')
    .map((word) => {
      const upper = word.toUpperCase().replace(/[^A-Z&]/g, '');
      if (ACRONYMS.has(upper)) return word.toUpperCase();
      if (word.length <= 2 && /^[a-z]+$/i.test(word) && ['di', 'ke', 'by', 'of'].includes(word.toLowerCase())) {
        return word.toLowerCase();
      }
      if (/^[A-Z0-9&'-]{2,}$/.test(word) || /^[a-z0-9&'-]+$/.test(word)) {
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      }
      return word;
    })
    .join(' ');
}

function cleanExtractedMerchant(raw: string): string {
  let text = String(raw || '')
    .replace(/\s+/g, ' ')
    .replace(/\s+(?:berhasil|sukses|telah\s+berhasil|sudah\s+berhasil|pada|tgl\.?|tanggal|no\.?\s*ref|ref\b|id\s+transaksi|saldo\b|sisa\s+saldo|sebesar|dengan\s+nominal|menggunakan|melalui|via|pukul|jam|di\s+rekening|dari\s+rekening|ke\s+rekening|terima\s+kasih|cek\s+aplikasi|using|with\s+your|balance\b).*$/i, '')
    .replace(/\s*(?:rp\.?|idr)\s*[0-9][0-9.,]*.*$/i, '')
    .replace(/[()[\]]/g, ' ')
    .replace(/^[\s.,:;!?\-–—]+|[\s.,:;!?\-–—]+$/g, '')
    .trim();

  text = text.replace(/\b(?:\*{2,}|x{2,})?\d{6,}\b/gi, '').replace(/\s+/g, ' ').trim();
  if (text.length > 64) text = text.slice(0, 64).trim();
  return text;
}

function detectMethodTag(text = ''): string {
  const lower = String(text || '').toLowerCase();
  if (/\bqris\b/.test(lower)) return 'qris';
  if (/\b(?:virtual\s+account|\bva\b|briva|bni\s*va|bca\s*va)\b/i.test(lower)) return 'va';
  if (/\btarik\s+tunai\b/.test(lower) || /\bcash\s+withdrawal\b/.test(lower)) return 'atm';
  if (/\btransfer\b/.test(lower)) return 'transfer';
  if (/\btop\s*up\b/.test(lower)) return 'topup';
  if (/\btagihan\b/.test(lower)) return 'tagihan';
  return '';
}

function extractMerchantName(title = '', body = '', { type = 'expense', bankLabel = '' } = {}): string {
  const combined = `${body || ''} ${title || ''}`.replace(/\s+/g, ' ').trim();
  const isVa = /\b(?:virtual\s+account|\bva\b|briva)\b/i.test(combined);
  const isQris = /\bqris\b/i.test(combined);

  const patterns: Array<RegExp | { re: RegExp; direct: boolean }> = type === 'income'
    ? [
      /(?:diterima\s+dari|transfer\s+masuk(?:\s+rp\.?[0-9.,]+|\s+idr\s*[0-9.,]+)?\s+dari|dana\s+masuk(?:\s+sebesar)?(?:\s+rp\.?[0-9.,]+)?\s+dari|menerima\s+(?:transfer|dana|pembayaran)(?:\s+sebesar)?(?:\s+rp\.?[0-9.,]+)?\s+dari|(?:you\s+)?(?:received|got|credited)(?:\s+(?:rp\.?|idr)\s*[0-9][0-9.,]*)?\s+from|incoming\s+transfer(?:\s+of)?(?:\s+(?:rp\.?|idr)\s*[0-9][0-9.,]*)?\s+from|received\s+from|from)\s+([^.\n,;]+)/i,
      { re: /(?:you\s+)?(?:received|got|credited)(?:\s+(?:rp\.?|idr)\s*[0-9][0-9.,]*)?\s+at\s+([^.\n,;]+)/i, direct: true },
      /(?:pengembalian\s+dana|refund)(?:\s+dari)?\s+([^.\n,;]+)/i,
    ]
    : [
      /(?:virtual\s+account|briva|\bva\b)\s+(?:ke\s+|di\s+)?([a-z0-9][a-z0-9\s&'._-]{1,48}?)(?=\s+(?:rp\.?|idr|sebesar|berhasil|sukses|pada|tgl|saldo|no\.?|\d{6,})|[.,;\n]|$)/i,
      /(?:pembayaran|bayar|transaksi|pembelian|belanja|pengeluaran|mengeluarkan|top\s*up)(?:\s+qris|\s+tagihan|\s+online)?(?:\s+sebesar)?(?:\s+(?:rp\.?|idr)\s*[0-9][0-9.,]*)?\s+(?:ke|di|pada|untuk|at|to)\s+([^.\n,;]+)/i,
      /(?:you\s+)?(?:spent|paid|purchased|payment|transaction|debited|charged|used)\s+(?:(?:rp\.?|idr)\s*[0-9][0-9.,]*\s+)?(?:at|to|in|on|for)\s+([^.\n,;]+)/i,
      /(?:transfer(?:red)?(?:\s+keluar)?|kirim(?:\s+uang|\s+dana)?|sent)(?:\s+sebesar)?(?:\s+(?:rp\.?|idr)\s*[0-9][0-9.,]*)?\s+(?:ke|to)\s+([^.\n,;]+)/i,
      /(?:merchant|toko|tujuan|penerima)\s*[:=-]\s*([^.\n,;]+)/i,
    ];

  for (const entry of patterns) {
    const re = entry instanceof RegExp ? entry : entry.re;
    const direct = !(entry instanceof RegExp) && Boolean(entry.direct);
    const match = combined.match(re);
    if (match?.[1]) {
      const cleaned = cleanExtractedMerchant(match[1]);
      if (cleaned && cleaned.length >= 2) {
        const titled = smartTitleCase(cleaned);
        if (type === 'income') {
          if (direct) return titled;
          if (/^refund\b/i.test(combined)) return `Refund ${titled}`.trim();
          return `Transfer dari ${titled}`.trim();
        }
        if (isVa && !/\bva\b/i.test(titled)) return `VA ${titled}`.trim();
        return titled;
      }
    }
  }

  if (type === 'income') {
    if (/refund|pengembalian/i.test(combined)) return bankLabel ? `Refund ${bankLabel}` : 'Refund';
    if (/cashback/i.test(combined)) return bankLabel ? `Cashback ${bankLabel}` : 'Cashback';
    return bankLabel ? `Pemasukan ${bankLabel}` : 'Pemasukan Otomatis';
  }
  if (isQris) return bankLabel ? `Pembayaran QRIS (${bankLabel})` : 'Pembayaran QRIS';
  if (isVa) return bankLabel ? `Pembayaran VA (${bankLabel})` : 'Pembayaran VA';
  if (/transfer/i.test(combined)) return bankLabel ? `Transfer ${bankLabel}` : 'Transfer Keluar';
  return bankLabel ? `Transaksi ${bankLabel}` : 'Transaksi Otomatis';
}

function formatJakartaDateParts(dateInput: Date = new Date()) {
  const jakarta = new Date(dateInput.getTime() + 7 * 60 * 60 * 1000);
  const y = jakarta.getUTCFullYear();
  const m = String(jakarta.getUTCMonth() + 1).padStart(2, '0');
  const d = String(jakarta.getUTCDate()).padStart(2, '0');
  const hh = String(jakarta.getUTCHours()).padStart(2, '0');
  const mm = String(jakarta.getUTCMinutes()).padStart(2, '0');
  return {
    transactionDate: `${y}-${m}-${d}`,
    timeWib: `${hh}:${mm}`,
  };
}

export function parseBankNotification({
  app = '',
  title = '',
  body = '',
  now = new Date(),
}: {
  app?: string;
  title?: string;
  body?: string;
  now?: Date;
}): ParsedBankNotification {
  const safeApp = String(app || '').trim();
  const safeTitle = String(title || '').trim();
  const safeBody = String(body || '').trim();
  const combined = `${safeTitle} ${safeBody}`.trim();

  if (!combined) return { ignored: true, reason: 'Isi notifikasi kosong' };
  if (isLikelyNoiseNotification(safeTitle, safeBody)) {
    return { ignored: true, reason: 'Terdeteksi sebagai OTP / promo non-transaksi' };
  }

  const amount = extractIndonesianAmount(combined);
  if (!amount || amount <= 0) {
    return { ignored: true, reason: 'Tidak ditemukan nominal Rupiah yang valid' };
  }

  const bank = detectBankApp(safeApp, combined);
  const type = detectTransactionType(safeTitle, safeBody);
  const description = extractMerchantName(safeTitle, safeBody, {
    type,
    bankLabel: bank?.label || safeApp,
  });
  const methodTag = detectMethodTag(combined);
  const { transactionDate, timeWib } = formatJakartaDateParts(now);

  const tags: string[] = [];
  if (methodTag) tags.push(methodTag);
  tags.push('auto');
  if (timeWib) tags.push(`time:${timeWib}`);

  return {
    ignored: false,
    reason: null,
    type,
    amount,
    description,
    bankKey: bank?.key || 'unknown',
    bankLabel: bank?.label || safeApp || 'Bank',
    sourceApp: safeApp || bank?.label || 'Bank',
    methodTag,
    tags,
    transactionDate,
    timeWib,
  };
}

export function matchWalletForBankApp(wallets: WalletRow[] = [], appName = '', fullText = ''): string | null {
  if (!Array.isArray(wallets) || !wallets.length) return null;

  const bank = detectBankApp(appName, fullText);
  if (bank) {
    for (const token of bank.walletTokens) {
      const hit = wallets.find((w) => {
        const wName = String(w?.name || '').toLowerCase();
        if (!wName) return false;
        if (bank.key === 'bca' && (wName.includes('blu') || wName.includes('digital'))) return false;
        return matchesAlias(wName, token);
      });
      if (hit) return hit.id;
    }
  }

  const normalizedApp = String(appName || '').toLowerCase().trim();
  if (normalizedApp.length >= 3) {
    const direct = wallets.find((w) => {
      const wName = String(w?.name || '').toLowerCase().trim();
      return wName.length >= 3 && (normalizedApp.includes(wName) || wName.includes(normalizedApp));
    });
    if (direct) return direct.id;
  }

  return null;
}

export function findMatchingRule(
  rules: CategoryRuleRow[] = [],
  { type, description = '' }: { type?: string; description?: string } = {},
): CategoryRuleRow | null {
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

export function normalizeMerchantKey(text = ''): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const PLACEHOLDER_TOKENS = new Set([
  'app',
  'app name',
  'title',
  'body',
  'text',
  'message',
  'content',
  'shortcut input',
  'notification',
  'notification title',
  'notification body',
]);

export function isUnboundShortcutPlaceholder({
  app = '',
  title = '',
  body = '',
}: {
  app?: string;
  title?: string;
  body?: string;
} = {}): boolean {
  const a = String(app || '').trim().toLowerCase();
  const t = String(title || '').trim().toLowerCase();
  const b = String(body || '').trim().toLowerCase();
  if (b && PLACEHOLDER_TOKENS.has(b) && (!t || PLACEHOLDER_TOKENS.has(t))) return true;
  if (!b && t && PLACEHOLDER_TOKENS.has(t)) return true;
  return Boolean(!t && !b && a && PLACEHOLDER_TOKENS.has(a));
}
