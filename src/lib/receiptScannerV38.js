import { format } from 'date-fns';
import { findMatchingRule } from './financeDataV35.js';

const IDB_NAME = 'lar-finance-receipts-db';
const IDB_STORE = 'receipts';

const MONTH_INDEX = {
  jan: 1, januari: 1, january: 1,
  feb: 2, februari: 2, february: 2,
  mar: 3, maret: 3, march: 3,
  apr: 4, april: 4,
  mei: 5, may: 5,
  jun: 6, juni: 6, june: 6,
  jul: 7, juli: 7, july: 7,
  agu: 8, agt: 8, agustus: 8, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  okt: 10, oktober: 10, oct: 10, october: 10,
  nov: 11, nop: 11, november: 11,
  des: 12, desember: 12, dec: 12, december: 12,
};

const KNOWN_MERCHANTS = [
  [/indomaret|klikindomaret|indomarco\s+prismatama/i, 'Indomaret'],
  [/alfamart|alfamidi|alfagift|sumber\s+alfaria/i, 'Alfamart'],
  [/family\s*mart/i, 'FamilyMart'],
  [/lawson\b/i, 'Lawson'],
  [/circle\s*k\b/i, 'Circle K'],
  [/super\s*indo/i, 'Super Indo'],
  [/hypermart/i, 'Hypermart'],
  [/transmart/i, 'Transmart'],
  [/lottemart|lotte\s+mart/i, 'Lotte Mart'],
  [/mr\.?\s*d\.?i\.?y/i, 'MR.DIY'],
  [/miniso/i, 'Miniso'],
  [/pertamina|mypertamina/i, 'Pertamina'],
  [/shell\b/i, 'Shell'],
  [/bp\s+akra/i, 'BP'],
  [/kopi\s+kenangan/i, 'Kopi Kenangan'],
  [/fore\s+coffee/i, 'Fore Coffee'],
  [/janji\s+jiwa/i, 'Janji Jiwa'],
  [/tomoro\s*coffee/i, 'Tomoro Coffee'],
  [/point\s+coffee/i, 'Point Coffee'],
  [/starbucks/i, 'Starbucks'],
  [/mixue/i, 'Mixue'],
  [/solaria/i, 'Solaria'],
  [/mcdonald|mcd\b/i, "McDonald's"],
  [/kfc\b/i, 'KFC'],
  [/hokben/i, 'HokBen'],
  [/mie\s+gacoan/i, 'Mie Gacoan'],
  [/gofood/i, 'GoFood'],
  [/grabfood/i, 'GrabFood'],
  [/shopeefood/i, 'ShopeeFood'],
  [/gojek|goride|gocar/i, 'Gojek'],
  [/grab\b|grabcar|grabbike/i, 'Grab'],
  [/shopee\b/i, 'Shopee'],
  [/tokopedia/i, 'Tokopedia'],
  [/lazada/i, 'Lazada'],
  [/tiktok\s*shop/i, 'TikTok Shop'],
  [/pln\b|token\s+listrik/i, 'PLN'],
  [/telkomsel|indihome|by\.u/i, 'Telkomsel / IndiHome'],
  [/apotek\s+k-?24|kimia\s+farma|guardian|watsons|century/i, 'Apotek / Kesehatan'],
];

const WALLET_ALIASES = [
  [/\bbca\b|m-bca|mybca/i, ['bca']],
  [/\bmandiri\b|livin/i, ['mandiri', 'livin']],
  [/\bbri\b|brimo/i, ['bri', 'brimo']],
  [/\bbni\b|wondr/i, ['bni', 'wondr']],
  [/\bbsi\b/i, ['bsi']],
  [/\bjago\b/i, ['jago']],
  [/\bseabank\b/i, ['seabank', 'sea bank']],
  [/\bgopay\b/i, ['gopay', 'go-pay']],
  [/\bovo\b/i, ['ovo']],
  [/\bdana\b/i, ['dana']],
  [/\bshopeepay\b/i, ['shopeepay', 'shopee pay']],
  [/\blinkaja\b/i, ['linkaja']],
  [/\btunai\b\s*[:-]?\s*[1-9]|\bcash\b\s*[:-]?\s*[1-9]/i, ['tunai', 'cash', 'dompet']],
];

// Bilingual (Indonesian + English + common spelling variants) and icon-aware category matchers.
const INTENT_CATEGORY_MATCHERS = {
  shopping: {
    nameRegex: /\b(shop|shopping|belanja|grocer|groceries|grocery|mart|market|minimarket|supermarket|kebutuhan|rumah\s*tangga|household|harian|daily|retail|barang|perlengkapan)\b/i,
    icons: ['ShoppingCart'],
  },
  coffee: {
    nameRegex: /\b(kopi|coffe|coffee|cafe|kafe|ngopi)\b/i,
    icons: ['Coffee'],
  },
  food: {
    nameRegex: /\b(food|foods|drink|drinks|beverage|makan|makanan|minum|minuman|kuliner|konsumsi|jajan|jajanan|meal|meals|dining|resto|restoran|f&b|snack|pangan)\b/i,
    icons: ['Utensils'],
  },
  transport: {
    nameRegex: /\b(transport|transportation|transportasi|kendaraan|bensin|bbm|fuel|gasoline|perjalanan|ojol|parkir|parking|tol|toll|vehicle|commute|transit)\b/i,
    icons: ['Car', 'Plane'],
  },
  bills: {
    nameRegex: /\b(bill|bills|tagihan|utilitas|utility|utilities|listrik|electricity|air|water|internet|wifi|pulsa|kuota|data|subscription|langganan)\b/i,
    icons: ['Wifi', 'Smartphone'],
  },
  health: {
    nameRegex: /\b(health|healthcare|kesehatan|medis|medical|obat|apotek|pharmacy|dokter|doctor|skincare|perawatan)\b/i,
    icons: ['HeartPulse'],
  },
  education: {
    nameRegex: /\b(edu|education|pendidikan|kuliah|sekolah|belajar|study|campus|kampus|buku|book|books|kursus|course)\b/i,
    icons: ['GraduationCap'],
  },
  entertainment: {
    nameRegex: /\b(entertain|entertainment|hiburan|game|games|gaming|hobi|hobby|movie|movies|bioskop|cinema|music|musik|rekreasi)\b/i,
    icons: ['Gamepad2', 'Music'],
  },
  salary: {
    nameRegex: /\b(salary|gaji|upah|payroll|income|pendapatan|bonus|thr|komisi|freelance|bisnis|usaha)\b/i,
    icons: ['Briefcase', 'Wallet'],
  },
  other: {
    nameRegex: /\b(other|others|lain|lainnya|lain-lain|misc|miscellaneous|umum|general)\b/i,
    icons: [],
  },
};

const TEXT_INTENT_RULES = [
  {
    intent: 'coffee',
    fallbacks: ['food', 'shopping'],
    regex: /\b(kopi\s+kenangan|fore\s+coffee|janji\s+jiwa|tomoro|point\s+coffee|starbucks|kapal\s*api|nescafe|good\s*day|torabika|luwak|kopi|coffee|coffe|espresso|americano|cappuccino|latte)\b/i,
  },
  {
    intent: 'food',
    fallbacks: ['shopping'],
    regex: /\b(gofood|grabfood|shopeefood|solaria|mcdonald|mcd|kfc|hokben|gacoan|mixue|chatime|richeese|burger\s*king|pizza|sushi|ramen|warteg|padang|warung|resto|restoran|rumah\s*makan|makan|minum|ayam|nasi|mie|indomie|sedaap|bakso|soto|sate|roti|sari\s*roti|susu|skm|frisian|indomilk|ultra\s*milk|bear\s*brand|aqua|le\s*minerale|teh|pucuk|pocari|cimory|yakult|chitato|oreo|biskuit|wafer|cokelat|silverqueen|minyak\s*goreng|bimoli|beras|gula|telur|kecap|sambal|kuliner|jajan|snack)\b/i,
  },
  {
    intent: 'shopping',
    fallbacks: [],
    regex: /\b(indomaret|klikindomaret|indomarco|alfamart|alfamidi|alfagift|sumber\s+alfaria|family\s*mart|lawson|circle\s*k|super\s*indo|superindo|hypermart|transmart|lottemart|mr\.?\s*d\.?i\.?y|miniso|ikea|ace\s*hardware|shopee|tokopedia|lazada|tiktok\s*shop|blibli|sabun|shampo|deterjen|rinso|so\s*klin|downy|sunlight|pepsodent|lifebuoy|biore|tisu|paseo|popok|sweety|mamy\s*poko|plstk|plastik|kantong|baterai|baygon|belanja|minimarket|supermarket|groceries)\b/i,
  },
  {
    intent: 'transport',
    fallbacks: [],
    regex: /\b(pertamina|mypertamina|pertalite|pertamax|dexlite|solar|shell|bp\s+akra|vivo\s*energy|spbu|bensin|bbm|parkir|parking|secure\s*parking|centre\s*park|jasamarga|e-?toll|tol\b|goride|gocar|gojek|grabcar|grabbike|grab\b|maxim|bluebird|taksi|taxi|kereta|kai\b|krl|commuter|mrt|lrt|transjakarta|busway|bengkel|servis\s*motor|ganti\s*oli)\b/i,
  },
  {
    intent: 'bills',
    fallbacks: [],
    regex: /\b(pln|token\s*listrik|tagihan\s*listrik|pdam|indihome|biznet|first\s*media|myrepublic|telkomsel|indosat|im3|xl\b|by\.u|smartfren|pulsa|paket\s*data|kuota|wifi|bpjs|samsat|netflix|spotify|icloud|youtube\s*premium)\b/i,
  },
  {
    intent: 'health',
    fallbacks: ['shopping'],
    regex: /\b(apotek|kimia\s*farma|k-?24|guardian|watsons|century|halodoc|klinik|rumah\s*sakit|puskesmas|dokter|obat|vitamin|paracetamol|tolak\s*angin|medis)\b/i,
  },
  {
    intent: 'education',
    fallbacks: [],
    regex: /\b(gramedia|periplus|fotokopi|percetakan|atk\b|buku|kuliah|ukt\b|spp\b|kampus|universitas|sekolah|kursus|udemy|coursera)\b/i,
  },
  {
    intent: 'entertainment',
    fallbacks: [],
    regex: /\b(xxi\b|cinema\s*21|cgv\b|cinepolis|tix\s*id|bioskop|steam\b|playstation|valorant|codashop|unipin|timezone|karaoke|konser)\b/i,
  },
  {
    intent: 'salary',
    fallbacks: [],
    regex: /\b(gaji|salary|payroll|thr\b|bonus|komisi|honor|dividen)\b/i,
  },
];

const RETAIL_CONVENIENCE_MERCHANTS = /\b(indomaret|alfamart|alfamidi|family\s*mart|lawson|circle\s*k|super\s*indo|hypermart|transmart|lottemart)\b/i;

const STOP_ITEMS_SECTION = /\b(total\s*belanja|total\s*bayar|grand\s*total|total\s*pembayaran|total\s*tagihan|jumlah\s*bayar)\b/i;

const NON_ITEM_LINE = /(subtotal|sub\s*total|total|harga\s*jual|dpp\s*=|tunai|cash|kembali|change|kembalian|anda\s*hemat|hemat\b|debit|kredit|qris|gopay|shopeepay|ovo|dana|bca|mandiri|bri|bni|npwp|tanggal|kasir|no\.\s*ref|ref\s*id|rrn|stan|terminal|terima\s*kasih|layanan\s*konsumen|call\s*center|sms|whatsapp|kontak@|klikindomaret|gratis\s*ongkir|jl\.|jalan\s|kec\.|kab\.|kota\s|saldo)/i;

const DISCOUNT_LINE = /^\s*(?:diskon|potongan|voucher|promo)\b.*?(\(\s*[\d.,]+\s*\)|-\s*[\d.,]+|[\d.,]+)\s*$/i;

const GENERIC_HEADER_LINE = /^(struk|bukti|transaksi|pembayaran|transfer|berhasil|sukses|detail|rincian|qris|status|tanggal|waktu|jam|no\b|id\b|kode|kasir|pelanggan|copy|reprint|selamat\s+datang|terima\s+kasih|pt\.?\s|cv\.?\s)/i;

export function parseIdrNumber(rawToken) {
  if (!rawToken) return 0;
  let cleaned = String(rawToken)
    .replace(/[()]/g, '')
    .replace(/rp\.?|idr/gi, '')
    .replace(/\s+/g, '')
    .replace(/^-+/, '')
    .trim();

  cleaned = cleaned.replace(/[.,]00$/, '');

  if (/^\d{1,3}([.,]\d{3})+$/.test(cleaned)) {
    const val = Number(cleaned.replace(/[.,]/g, ''));
    return Number.isFinite(val) ? val : 0;
  }

  const digits = cleaned.replace(/\D/g, '');
  if (!digits || digits.length > 10) return 0;
  const val = Number(digits);
  return Number.isFinite(val) ? val : 0;
}

function extractAmountsInLine(line) {
  const results = [];
  const regex = /(?:rp\.?\s*|idr\s*)?(\d{1,3}(?:[.,]\d{3})+(?:[.,]00)?|\d{4,9}(?:[.,]00)?)\b/gi;
  let match;
  while ((match = regex.exec(line)) !== null) {
    const full = match[0];
    const token = match[1];
    const hasCurrencyPrefix = /rp|idr/i.test(full);
    if (!hasCurrencyPrefix && /^20[2-3]\d$/.test(token)) continue;
    const before = line.slice(0, match.index);
    if (!hasCurrencyPrefix && /(?:no|id|ref|rrn|telp|hp|wa|npwp|kode|kartu|rek)[:.\s-]*$/i.test(before)) continue;

    const value = parseIdrNumber(full);
    if (value >= 100 && value <= 500_000_000) {
      results.push(value);
    }
  }
  return results;
}

function extractReceiptDate(lines, fallbackDate) {
  const clampValidDate = (yyyy, mm, dd) => {
    const y = Number(yyyy);
    const m = Number(mm);
    const d = Number(dd);
    if (y < 2018 || y > 2035 || m < 1 || m > 12 || d < 1 || d > 31) return null;
    const candidate = new Date(y, m - 1, d);
    if (
      candidate.getFullYear() !== y
      || candidate.getMonth() !== m - 1
      || candidate.getDate() !== d
    ) {
      return null;
    }
    return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };

  for (const line of lines) {
    const isoMatch = line.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
    if (isoMatch) {
      const parsed = clampValidDate(isoMatch[1], isoMatch[2], isoMatch[3]);
      if (parsed) return parsed;
    }

    const dmyNumeric = line.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2}|\d{2})\b/);
    if (dmyNumeric) {
      const rawYear = dmyNumeric[3].length === 2 ? `20${dmyNumeric[3]}` : dmyNumeric[3];
      const parsed = clampValidDate(rawYear, dmyNumeric[2], dmyNumeric[1]);
      if (parsed) return parsed;
    }

    const dmyNamed = line.match(/\b(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(20\d{2}|\d{2})\b/);
    if (dmyNamed) {
      const monthNum = MONTH_INDEX[dmyNamed[2].toLowerCase()];
      if (monthNum) {
        const rawYear = dmyNamed[3].length === 2 ? `20${dmyNamed[3]}` : dmyNamed[3];
        const parsed = clampValidDate(rawYear, monthNum, dmyNamed[1]);
        if (parsed) return parsed;
      }
    }
  }

  return fallbackDate;
}

function extractReceiptTime(lines) {
  for (const line of lines) {
    const zonedOrLabeled = line.match(
      /\b(?:(?:pukul|pkl|jam|waktu)\s*[:-]?\s*)?([01]?\d|2[0-3])[:.]([0-5]\d)(?:[:.][0-5]\d)?\s*(?:wib|wita|wit)\b/i
    ) || line.match(
      /\b(?:pukul|pkl|jam|waktu)\s*[:-]?\s*([01]?\d|2[0-3])[:.]([0-5]\d)(?:[:.][0-5]\d)?\b/i
    );
    if (zonedOrLabeled) {
      return `${zonedOrLabeled[1].padStart(2, '0')}:${zonedOrLabeled[2]}`;
    }

    const colonClock = line.match(/(?:^|[^\d:])([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?(?=$|[^\d:])/);
    if (colonClock) {
      return `${colonClock[1]}:${colonClock[2]}`;
    }
  }
  return '';
}

function findCategoryByIntent(intentKey, typedCategories) {
  const matcher = INTENT_CATEGORY_MATCHERS[intentKey];
  if (!matcher) return null;

  // Name match takes precedence over generic icon match so custom category names win.
  const byName = typedCategories.find((cat) => matcher.nameRegex.test(String(cat.name || '')));
  if (byName) return byName;

  if (matcher.icons?.length) {
    const byIcon = typedCategories.find((cat) => matcher.icons.includes(cat.icon));
    if (byIcon) return byIcon;
  }

  return null;
}

function findCategoryFromHistory(text, typedCategories, historyTransactions = []) {
  const needle = String(text || '').trim().toLowerCase();
  if (needle.length < 3 || !historyTransactions.length) return null;

  const validIds = new Set(typedCategories.map((cat) => String(cat.id)));
  const counts = new Map();

  for (const tx of historyTransactions) {
    const catId = String(tx.category_id || '');
    if (!validIds.has(catId)) continue;
    const desc = String(tx.description || '').trim().toLowerCase();
    if (!desc) continue;
    if (desc === needle || desc.includes(needle) || (desc.length >= 4 && needle.includes(desc))) {
      counts.set(catId, (counts.get(catId) || 0) + 1);
    }
  }

  let bestId = '';
  let bestCount = 0;
  for (const [id, count] of counts.entries()) {
    if (count > bestCount) {
      bestId = id;
      bestCount = count;
    }
  }

  return bestId ? typedCategories.find((cat) => String(cat.id) === bestId) || null : null;
}

export function suggestSmartCategory({
  text = '',
  merchant = '',
  items = [],
  type = 'expense',
  categories = [],
  rules = [],
  historyTransactions = [],
  allowOtherFallback = false,
} = {}) {
  const typedCategories = categories.filter((cat) => !cat.type || cat.type === type);
  if (!typedCategories.length) return '';

  const primaryProbe = merchant || text;

  // 1. Explicit user automation rules always win first.
  const rule =
    findMatchingRule(rules, { type, description: primaryProbe })
    || (text !== primaryProbe ? findMatchingRule(rules, { type, description: text }) : null);
  if (rule && typedCategories.some((cat) => String(cat.id) === String(rule.category_id))) {
    return String(rule.category_id);
  }

  // 2. Past user transactions for the same merchant/keyword.
  const historical = findCategoryFromHistory(primaryProbe, typedCategories, historyTransactions);
  if (historical) return String(historical.id);

  // 3. Retail/minimarket check: prefer Shopping/Belanja first; if the user has no Shopping category,
  // inspect purchased items (e.g. milk/coffee at Indomaret -> Food and Drink) before neutral Others.
  if (RETAIL_CONVENIENCE_MERCHANTS.test(primaryProbe) || RETAIL_CONVENIENCE_MERCHANTS.test(text)) {
    const shoppingCat = findCategoryByIntent('shopping', typedCategories);
    if (shoppingCat) return String(shoppingCat.id);

    if (items.length > 0) {
      const itemCategoryTotals = new Map();
      let hasFoodItem = false;
      let hasCoffeeItem = false;

      for (const item of items) {
        if (TEXT_INTENT_RULES[0].regex.test(item.name || '')) hasCoffeeItem = true;
        if (TEXT_INTENT_RULES[1].regex.test(item.name || '')) hasFoodItem = true;
        if (item.category_id) {
          itemCategoryTotals.set(
            String(item.category_id),
            (itemCategoryTotals.get(String(item.category_id)) || 0) + Number(item.amount || 0),
          );
        }
      }

      // Mixed food + coffee grocery basket fits broader Food & Drink better than Coffee-only.
      if (hasFoodItem && hasCoffeeItem) {
        const foodCat = findCategoryByIntent('food', typedCategories);
        if (foodCat) return String(foodCat.id);
      }

      let dominantCatId = '';
      let dominantTotal = 0;
      const otherCat = findCategoryByIntent('other', typedCategories);
      for (const [catId, sum] of itemCategoryTotals.entries()) {
        if (otherCat && String(otherCat.id) === catId) continue;
        if (sum > dominantTotal) {
          dominantCatId = catId;
          dominantTotal = sum;
        }
      }
      if (dominantCatId) return dominantCatId;
    }

    const neutralOther = findCategoryByIntent('other', typedCategories);
    return neutralOther ? String(neutralOther.id) : '';
  }

  // 4. General semantic intent matching on merchant first, then full text.
  for (const probe of [merchant, text].filter(Boolean)) {
    for (const entry of TEXT_INTENT_RULES) {
      if (entry.regex.test(probe)) {
        const direct = findCategoryByIntent(entry.intent, typedCategories);
        if (direct) return String(direct.id);
        for (const fb of entry.fallbacks) {
          const fallbackMatch = findCategoryByIntent(fb, typedCategories);
          if (fallbackMatch) return String(fallbackMatch.id);
        }
      }
    }
  }

  // 5. Never fall back to sortedCategories[0] (e.g. Transport); use neutral Others/Lainnya only when requested.
  if (allowOtherFallback) {
    const otherCat = findCategoryByIntent('other', typedCategories);
    return otherCat ? String(otherCat.id) : '';
  }

  return '';
}

function extractTotalAmount(lines) {
  const highPriorityLabel = /\b(total\s*bayar|grand\s*total|total\s*pembayaran|total\s*belanja|total\s*tagihan|jumlah\s*bayar|nominal\s*transfer|jumlah\s*transfer|total\s*transaksi)\b/i;
  const mediumPriorityLabel = /\b(total|jumlah|nominal|harga\s*jual)\b/i;
  const ignoreLabel = /\b(tunai|cash|kembali|kembalian|change|hemat|diskon|potongan|voucher|saldo|dpp\s*=|admin\s*rp\s*0)\b/i;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (ignoreLabel.test(line) && !highPriorityLabel.test(line)) continue;
    if (highPriorityLabel.test(line)) {
      const sameLine = extractAmountsInLine(line);
      if (sameLine.length) return sameLine.at(-1);
      if (i + 1 < lines.length) {
        const nextLine = extractAmountsInLine(lines[i + 1]);
        if (nextLine.length) return nextLine[0];
      }
    }
  }

  const mediumCandidates = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (ignoreLabel.test(line)) continue;
    if (/sub\s*total/i.test(line)) continue;
    if (mediumPriorityLabel.test(line)) {
      const sameLine = extractAmountsInLine(line);
      if (sameLine.length) mediumCandidates.push(sameLine.at(-1));
      else if (i + 1 < lines.length) {
        const nextLine = extractAmountsInLine(lines[i + 1]);
        if (nextLine.length) mediumCandidates.push(nextLine[0]);
      }
    }
  }
  if (mediumCandidates.length) return Math.max(...mediumCandidates);

  const explicitCurrency = [];
  for (const line of lines) {
    if (ignoreLabel.test(line)) continue;
    if (/(?:rp\.?|idr)\s*\d/i.test(line)) {
      explicitCurrency.push(...extractAmountsInLine(line));
    }
  }
  if (explicitCurrency.length) return Math.max(...explicitCurrency);

  const allAmounts = [];
  for (const line of lines) {
    if (ignoreLabel.test(line)) continue;
    allAmounts.push(...extractAmountsInLine(line));
  }
  return allAmounts.length ? Math.max(...allAmounts) : 0;
}

function extractMerchant(lines, fullText) {
  for (const [pattern, canonical] of KNOWN_MERCHANTS) {
    if (pattern.test(fullText)) return canonical;
  }

  for (let i = 0; i < lines.length; i += 1) {
    const kvMatch = lines[i].match(/^(?:merchant|nama\s*merchant|penerima|tujuan|kepada|dibayar\s*ke)\s*[:-]?\s*(.*)$/i);
    if (kvMatch) {
      const inlineVal = kvMatch[1].trim();
      if (inlineVal.length >= 2 && !/^\d+$/.test(inlineVal)) return inlineVal.slice(0, 60);
      if (i + 1 < lines.length && lines[i + 1].length >= 2) {
        return lines[i + 1].trim().slice(0, 60);
      }
    }
  }

  for (const line of lines.slice(0, 6)) {
    const cleaned = line.replace(/[^A-Za-z0-9\s&'.-]/g, '').trim();
    if (cleaned.length < 3 || cleaned.length > 48) continue;
    if (GENERIC_HEADER_LINE.test(cleaned)) continue;
    if (/\b(jl|jalan|telp|npwp|kec|kel|kab|kota|rt|rw|\d{5,})\b/i.test(cleaned)) continue;
    if ((cleaned.match(/[A-Za-z]/g) || []).length >= 3) {
      return cleaned;
    }
  }

  return '';
}

function extractLineItems(lines, totalAmount, type, categories, rules, historyTransactions) {
  if (type !== 'expense') return [];
  const items = [];
  let pendingItemName = '';

  for (const line of lines) {
    if (STOP_ITEMS_SECTION.test(line)) {
      break;
    }

    // Subtract item-level discounts/vouchers such as "DISKON : (4,800)" or "VOUCHER : (400)" from the preceding item.
    const discountMatch = line.match(DISCOUNT_LINE);
    if (discountMatch && items.length > 0) {
      const discountVal = parseIdrNumber(discountMatch[1]);
      if (discountVal > 0 && discountVal < items[items.length - 1].amount) {
        items[items.length - 1].amount -= discountVal;
      }
      pendingItemName = '';
      continue;
    }

    // Two-line thermal receipt qty row: "2 X 3.200   6.400"
    const qtyPriceLine = line.match(/^\s*\d+\s*(?:pcs|bh|bks|btl|pak)?\s*[xX*]\s*[\d.,]+\s+([\d.,]+)\s*$/i);
    if (qtyPriceLine && pendingItemName) {
      const amount = parseIdrNumber(qtyPriceLine[1]);
      if (amount >= 100 && (!totalAmount || amount <= totalAmount)) {
        items.push({
          name: pendingItemName,
          amount,
          category_id: suggestSmartCategory({
            text: pendingItemName,
            type,
            categories,
            rules,
            historyTransactions,
            allowOtherFallback: true,
          }),
        });
      }
      pendingItemName = '';
      continue;
    }

    if (NON_ITEM_LINE.test(line)) {
      pendingItemName = '';
      continue;
    }

    // Indomaret/Alfamart single-line item with qty + unit price + total: "NESCAFE CLSC 10X2G 1 14500 14,500" or "IDM KTG PLSTK 1 300 300"
    const retailRowMatch = line.match(/^(.+?)\s+\d+\s+[\d.,]+\s+(\d{1,3}(?:[.,]\d{3})+|\d{3,7})(?:[.,]00)?\s*$/);
    if (retailRowMatch) {
      const rawName = retailRowMatch[1].trim();
      const amount = parseIdrNumber(retailRowMatch[2]);
      const alphaCount = (rawName.match(/[A-Za-z]/g) || []).length;
      if (
        alphaCount >= 3
        && amount >= 100
        && (!totalAmount || amount <= totalAmount)
        && !GENERIC_HEADER_LINE.test(rawName)
      ) {
        items.push({
          name: rawName.slice(0, 48),
          amount,
          category_id: suggestSmartCategory({
            text: rawName,
            type,
            categories,
            rules,
            historyTransactions,
            allowOtherFallback: true,
          }),
        });
        pendingItemName = '';
        continue;
      }
    }

    // General single-line item with trailing price: "2x Es Kopi Susu 36.000"
    const singleMatch = line.match(/^(.+?)\s+(?:rp\.?\s*)?(\d{1,3}(?:[.,]\d{3})+|\d{4,7})(?:[.,]00)?\s*$/i);
    if (singleMatch) {
      const rawName = singleMatch[1]
        .replace(/^\d+\s*[xX*]\s*/, '')
        .replace(/\s+\d+\s*[xX*]?\s*[\d.,]+$/, '')
        .trim();
      const amount = parseIdrNumber(singleMatch[2]);
      const alphaCount = (rawName.match(/[A-Za-z]/g) || []).length;

      if (
        alphaCount >= 3
        && amount >= 500
        && (!totalAmount || amount < totalAmount)
        && !GENERIC_HEADER_LINE.test(rawName)
      ) {
        items.push({
          name: rawName.slice(0, 48),
          amount,
          category_id: suggestSmartCategory({
            text: rawName,
            type,
            categories,
            rules,
            historyTransactions,
            allowOtherFallback: true,
          }),
        });
        pendingItemName = '';
        continue;
      }
    }

    const alphaOnly = line.replace(/[^A-Za-z0-9\s/.-]/g, '').trim();
    if (
      alphaOnly.length >= 3
      && alphaOnly.length <= 42
      && (alphaOnly.match(/[A-Za-z]/g) || []).length >= 3
      && extractAmountsInLine(line).length === 0
      && !GENERIC_HEADER_LINE.test(alphaOnly)
    ) {
      pendingItemName = alphaOnly;
    } else {
      pendingItemName = '';
    }
  }

  return items.slice(0, 12);
}

export function parseIndonesianReceiptText(
  rawText,
  {
    wallets = [],
    categories = [],
    rules = [],
    historyTransactions = [],
    fallbackDate = format(new Date(), 'yyyy-MM-dd'),
  } = {},
) {
  const text = String(rawText || '');
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const isIncome = /\b(dana\s+masuk|uang\s+masuk|transfer\s+masuk|terima\s+transfer|berhasil\s+diterima|saldo\s+masuk)\b/i.test(text);
  const type = isIncome ? 'income' : 'expense';
  const amount = extractTotalAmount(lines);
  const date = extractReceiptDate(lines, fallbackDate);
  const time = extractReceiptTime(lines);
  const merchant = extractMerchant(lines, text);

  let matchedWalletId = '';
  for (const [pattern, walletNames] of WALLET_ALIASES) {
    if (pattern.test(text)) {
      const hit = wallets.find((w) =>
        walletNames.some((alias) => String(w.name || '').toLowerCase().includes(alias))
      );
      if (hit) {
        matchedWalletId = String(hit.id);
        break;
      }
    }
  }

  const items = extractLineItems(lines, amount, type, categories, rules, historyTransactions);
  const suggestedCategoryId = suggestSmartCategory({
    text,
    merchant,
    items,
    type,
    categories,
    rules,
    historyTransactions,
    allowOtherFallback: true,
  });

  return {
    type,
    amount,
    date,
    time,
    merchant,
    matchedWalletId,
    suggestedCategoryId,
    items,
    rawLineCount: lines.length,
  };
}

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Gambar struk tidak dapat dibaca'));
    };
    img.src = objectUrl;
  });
}

export async function prepareReceiptImages(file) {
  if (!file || !String(file.type || '').startsWith('image/')) {
    throw new Error('Pilih file gambar (JPG, PNG, atau WebP)');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('Ukuran gambar maksimal 12 MB');
  }

  const img = await loadImageElement(file);
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;

  const attachScale = Math.min(1, 1080 / Math.max(srcWidth, srcHeight));
  const attachCanvas = document.createElement('canvas');
  attachCanvas.width = Math.max(1, Math.round(srcWidth * attachScale));
  attachCanvas.height = Math.max(1, Math.round(srcHeight * attachScale));
  const attachCtx = attachCanvas.getContext('2d');
  attachCtx.drawImage(img, 0, 0, attachCanvas.width, attachCanvas.height);

  const compressedBlob = await new Promise((resolve) => {
    attachCanvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else attachCanvas.toBlob((jpegBlob) => resolve(jpegBlob), 'image/jpeg', 0.78);
      },
      'image/webp',
      0.74,
    );
  });

  const targetOcrEdge = Math.min(1800, Math.max(1200, Math.max(srcWidth, srcHeight)));
  const ocrScale = targetOcrEdge / Math.max(srcWidth, srcHeight);
  const ocrCanvas = document.createElement('canvas');
  ocrCanvas.width = Math.max(1, Math.round(srcWidth * ocrScale));
  ocrCanvas.height = Math.max(1, Math.round(srcHeight * ocrScale));
  const ocrCtx = ocrCanvas.getContext('2d');
  ocrCtx.drawImage(img, 0, 0, ocrCanvas.width, ocrCanvas.height);

  const imageData = ocrCtx.getImageData(0, 0, ocrCanvas.width, ocrCanvas.height);
  const pixels = imageData.data;
  let luminanceSum = 0;
  const pixelCount = pixels.length / 4;

  for (let i = 0; i < pixels.length; i += 4) {
    luminanceSum += 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
  }
  const shouldInvert = luminanceSum / Math.max(1, pixelCount) < 95;

  for (let i = 0; i < pixels.length; i += 4) {
    let gray = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
    if (shouldInvert) gray = 255 - gray;
    const contrasted = Math.max(0, Math.min(255, (gray - 128) * 1.45 + 132));
    pixels[i] = contrasted;
    pixels[i + 1] = contrasted;
    pixels[i + 2] = contrasted;
  }
  ocrCtx.putImageData(imageData, 0, 0);

  return {
    compressedBlob,
    previewUrl: URL.createObjectURL(compressedBlob),
    ocrCanvas,
    width: attachCanvas.width,
    height: attachCanvas.height,
  };
}

let cachedWorkerPromise = null;

async function getOcrWorker(onProgress) {
  const { createWorker } = await import('tesseract.js');
  if (!cachedWorkerPromise) {
    cachedWorkerPromise = (async () => {
      try {
        return await createWorker(['ind', 'eng'], 1, {
          logger: (msg) => {
            if (onProgress && typeof msg?.progress === 'number') {
              onProgress(msg.progress, msg.status || '');
            }
          },
        });
      } catch {
        return await createWorker('eng', 1, {
          logger: (msg) => {
            if (onProgress && typeof msg?.progress === 'number') {
              onProgress(msg.progress, msg.status || '');
            }
          },
        });
      }
    })();
  }
  try {
    return await cachedWorkerPromise;
  } catch (err) {
    cachedWorkerPromise = null;
    throw err;
  }
}

export async function scanReceiptFile(file, context = {}, onProgress) {
  const prepared = await prepareReceiptImages(file);
  try {
    const worker = await getOcrWorker(onProgress);
    const { data } = await worker.recognize(prepared.ocrCanvas);
    const parsed = parseIndonesianReceiptText(data?.text || '', context);
    return {
      ...prepared,
      ocrText: data?.text || '',
      confidence: Number(data?.confidence || 0),
      parsed,
      ocrError: null,
    };
  } catch (err) {
    return {
      ...prepared,
      ocrText: '',
      confidence: 0,
      parsed: null,
      ocrError: err?.message || 'Gagal membaca teks struk secara otomatis',
    };
  }
}

function openReceiptIdb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB tidak tersedia'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function putIdbReceipt(key, blob) {
  const db = await openReceiptIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(blob, key);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

async function getIdbReceipt(key) {
  const db = await openReceiptIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(key);
    req.onsuccess = () => {
      db.close();
      resolve(req.result || null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
  });
}

export function extractReceiptsBucketPath(ref) {
  const raw = String(ref || '').trim();
  if (!raw) return '';
  if (raw.startsWith('storage:receipts/')) {
    const path = raw.slice('storage:receipts/'.length).split('?')[0];
    return path.includes('..') ? '' : path;
  }
  const markers = [
    '/storage/v1/object/public/receipts/',
    '/storage/v1/object/authenticated/receipts/',
    '/storage/v1/object/sign/receipts/',
  ];
  for (const marker of markers) {
    const idx = raw.indexOf(marker);
    if (idx !== -1) {
      try {
        const decoded = decodeURIComponent(raw.slice(idx + marker.length).split('?')[0]);
        return decoded.includes('..') ? '' : decoded;
      } catch {
        return '';
      }
    }
  }
  return '';
}

export async function clearUserIdbReceipts(userId) {
  if (!userId || typeof indexedDB === 'undefined') return;
  try {
    const db = await openReceiptIdb();
    await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const keysReq = store.getAllKeys();
      keysReq.onsuccess = () => {
        const prefix = `${userId}:`;
        (keysReq.result || []).forEach((key) => {
          if (String(key).startsWith(prefix)) {
            store.delete(key);
          }
        });
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore IndexedDB cleanup errors in restricted browser contexts.
  }
}

export async function saveReceiptAttachment(supabase, userId, blob) {
  if (!blob || !userId) return '';
  const ext = blob.type === 'image/jpeg' ? 'jpg' : 'webp';
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  if (supabase?.storage && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    const receiptPath = `${userId}/${stamp}.${ext}`;
    const primaryUpload = await supabase.storage
      .from('receipts')
      .upload(receiptPath, blob, { contentType: blob.type || 'image/webp', upsert: false });

    if (!primaryUpload.error) {
      return `storage:receipts/${receiptPath}`;
    }
  }

  const localKey = `${userId}:${stamp}.${ext}`;
  await putIdbReceipt(localKey, blob);
  return `idb:${localKey}`;
}

export async function resolveReceiptAttachmentUrl(ref, supabaseClient = null) {
  if (!ref) return '';
  if (ref.startsWith('blob:')) return ref;

  const receiptObjectPath = extractReceiptsBucketPath(ref);
  if (receiptObjectPath && supabaseClient?.storage) {
    try {
      const { data, error } = await supabaseClient.storage
        .from('receipts')
        .createSignedUrl(receiptObjectPath, 3600);
      if (!error && data?.signedUrl) {
        return data.signedUrl;
      }
    } catch {
      // Fall back to legacy public URL if signed URL generation is unavailable.
    }
    if (ref.startsWith('http://') || ref.startsWith('https://')) {
      return ref;
    }
    const { data: pubData } = supabaseClient.storage.from('receipts').getPublicUrl(receiptObjectPath);
    if (pubData?.publicUrl) return pubData.publicUrl;
  }

  if (ref.startsWith('http://') || ref.startsWith('https://')) {
    return ref;
  }
  if (ref.startsWith('idb:')) {
    try {
      const blob = await getIdbReceipt(ref.slice(4));
      return blob ? URL.createObjectURL(blob) : '';
    } catch {
      return '';
    }
  }
  return '';
}
