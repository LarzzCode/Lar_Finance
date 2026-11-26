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
  [/indomaret|indomarco\s+prismatama/i, 'Indomaret'],
  [/alfamart|alfamidi|sumber\s+alfaria/i, 'Alfamart'],
  [/super\s*indo/i, 'Super Indo'],
  [/hypermart/i, 'Hypermart'],
  [/pertamina|mypertamina/i, 'Pertamina'],
  [/shell\b/i, 'Shell'],
  [/kopi\s+kenangan/i, 'Kopi Kenangan'],
  [/fore\s+coffee/i, 'Fore Coffee'],
  [/janji\s+jiwa/i, 'Janji Jiwa'],
  [/starbucks/i, 'Starbucks'],
  [/mixue/i, 'Mixue'],
  [/solaria/i, 'Solaria'],
  [/mcdonald|mcd\b/i, "McDonald's"],
  [/kfc\b/i, 'KFC'],
  [/hokben/i, 'HokBen'],
  [/mie\s+gacoan/i, 'Mie Gacoan'],
  [/gofood/i, 'GoFood'],
  [/grabfood/i, 'GrabFood'],
  [/gojek|goride|gocar/i, 'Gojek'],
  [/grab\b|grabcar|grabbike/i, 'Grab'],
  [/shopeefood/i, 'ShopeeFood'],
  [/shopee\b/i, 'Shopee'],
  [/tokopedia/i, 'Tokopedia'],
  [/tiktok\s*shop/i, 'TikTok Shop'],
  [/pln\b|token\s+listrik/i, 'PLN'],
  [/telkomsel|indihome|by\.u/i, 'Telkomsel / IndiHome'],
  [/apotek\s+k-?24|kimia\s+farma|guardian|watsons/i, 'Apotek / Kesehatan'],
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
  [/\btunai\b|\bcash\b/i, ['tunai', 'cash', 'dompet']],
];

const CATEGORY_HINTS = [
  [/kopi|makan|minum|resto|warung|ayam|nasi|mie|bakso|roti|indomie|susu|teh|snack|cokelat|eskrim|gofood|grabfood|shopeefood/i, ['makan', 'minum', 'kuliner', 'konsumsi', 'jajan', 'food']],
  [/bensin|pertalite|pertamax|pertamina|shell|parkir|tol\b|gojek|goride|gocar|grab|maxim|kereta|krl|mrt|transjakarta|servis|oli\b/i, ['transport', 'kendaraan', 'bensin', 'perjalanan']],
  [/sabun|shampo|deterjen|tisu|pasta\s*gigi|minyak\s*goreng|beras|gula|telur|popok|indomaret|alfamart|super\s*indo|belanja/i, ['belanja', 'kebutuhan', 'rumah', 'groceries', 'harian']],
  [/pln|listrik|air\b|pdam|wifi|internet|indihome|pulsa|paket\s*data|kuota|langganan|netflix|spotify/i, ['tagihan', 'utilitas', 'listrik', 'internet', 'pulsa', 'langganan']],
  [/obat|vitamin|apotek|klinik|dokter|rs\b|rumah\s*sakit/i, ['kesehatan', 'medis', 'obat']],
  [/buku|kursus|kuliah|ukt|sekolah|fotokopi|print/i, ['pendidikan', 'kuliah', 'belajar']],
  [/bioskop|xxi|cgv|game|steam|voucher|netflix|hiburan/i, ['hiburan', 'entertainment', 'hobi']],
];

const NON_ITEM_LINE = /(subtotal|sub\s*total|total|harga\s*jual|tunai|cash|kembali|change|kembalian|diskon|potongan|hemat|hemat\s*anda|voucher|debit|kredit|qris|gopay|shopeepay|ovo|dana|bca|mandiri|bri|bni|npwp|tanggal|kasir|no\.\s*ref|ref\s*id|rrn|stan|terminal|terima\s*kasih|layanan\s*konsumen|call\s*center|sms|whatsapp|jl\.|jalan\s|kec\.|kota\s|jakarta|bandung|surabaya|saldo)/i;

const GENERIC_HEADER_LINE = /^(struk|bukti|transaksi|pembayaran|transfer|berhasil|sukses|detail|rincian|qris|status|tanggal|waktu|jam|no\b|id\b|kode|kasir|pelanggan|copy|reprint|selamat\s+datang|terima\s+kasih|pt\.?\s|cv\.?\s)/i;

export function parseIdrNumber(rawToken) {
  if (!rawToken) return 0;
  let cleaned = String(rawToken)
    .replace(/rp\.?|idr/gi, '')
    .replace(/\s+/g, '')
    .trim();

  // Strip trailing ",00" or ".00" cents on Indonesian receipts.
  cleaned = cleaned.replace(/[.,]00$/, '');

  // Keep only digits if thousand separators (. or ,) match 3-digit groups.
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
    // Skip 4-digit years like 2024..2030 unless prefixed with Rp/IDR.
    if (!hasCurrencyPrefix && /^20[2-3]\d$/.test(token)) continue;
    // Skip phone/account/reference-like strings adjacent to long digit sequences.
    const before = line.slice(0, match.index);
    if (!hasCurrencyPrefix && /(?:no|id|ref|rrn|telp|hp|wa|npwp|kode|kartu|rek)[:.\s-]*$/i.test(before)) continue;

    const value = parseIdrNumber(full);
    if (value >= 500 && value <= 500_000_000) {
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

function suggestCategoryForText(text, type, categories = [], rules = []) {
  const rule = findMatchingRule(rules, { type, description: text });
  if (rule && categories.some((cat) => String(cat.id) === String(rule.category_id))) {
    return String(rule.category_id);
  }

  const typedCategories = categories.filter((cat) => !cat.type || cat.type === type);
  for (const [pattern, catKeywords] of CATEGORY_HINTS) {
    if (pattern.test(text)) {
      const found = typedCategories.find((cat) =>
        catKeywords.some((kw) => String(cat.name || '').toLowerCase().includes(kw))
      );
      if (found) return String(found.id);
    }
  }

  const fallback = typedCategories.find((cat) => /lain/i.test(cat.name || '')) || typedCategories[0];
  return fallback ? String(fallback.id) : '';
}

function extractTotalAmount(lines) {
  const highPriorityLabel = /\b(total\s*bayar|grand\s*total|total\s*pembayaran|total\s*belanja|total\s*tagihan|jumlah\s*bayar|nominal\s*transfer|jumlah\s*transfer|total\s*transaksi)\b/i;
  const mediumPriorityLabel = /\b(total|jumlah|nominal|harga\s*jual)\b/i;
  const ignoreLabel = /\b(tunai|cash|kembali|kembalian|change|hemat|diskon|potongan|voucher|saldo|admin\s*rp\s*0)\b/i;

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

  // Fallback for QRIS/transfer screenshots where "Rp 48.500" stands on its own hero line.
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
    if (/\b(jl|jalan|telp|npwp|kec|kel|kota|rt|rw|\d{5,})\b/i.test(cleaned)) continue;
    if ((cleaned.match(/[A-Za-z]/g) || []).length >= 3) {
      return cleaned;
    }
  }

  return '';
}

function extractLineItems(lines, totalAmount, type, categories, rules) {
  if (type !== 'expense') return [];
  const items = [];
  let pendingItemName = '';

  for (const line of lines) {
    if (/^(total|grand\s*total|total\s*bayar|tunai|kembali)/i.test(line)) {
      pendingItemName = '';
      continue;
    }

    // Two-line thermal receipt qty row: "2 X 3.200   6.400" or "1 PCS X 18.500 18.500"
    const qtyPriceLine = line.match(/^\s*\d+\s*(?:pcs|bh|bks|btl|pak)?\s*[xX*]\s*[\d.,]+\s+([\d.,]+)\s*$/i);
    if (qtyPriceLine && pendingItemName) {
      const amount = parseIdrNumber(qtyPriceLine[1]);
      if (amount >= 500 && (!totalAmount || amount <= totalAmount)) {
        items.push({
          name: pendingItemName,
          amount,
          category_id: suggestCategoryForText(pendingItemName, type, categories, rules),
        });
      }
      pendingItemName = '';
      continue;
    }

    if (NON_ITEM_LINE.test(line) && !/\b(ppn|pb1|pajak|service|ongkir|biaya\s*layanan)\b/i.test(line)) {
      pendingItemName = '';
      continue;
    }

    // Single-line item with trailing price: "2x Es Kopi Susu 36.000" or "Indomie Goreng 3.200"
    const singleMatch = line.match(/^(.+?)\s+(?:rp\.?\s*)?(\d{1,3}(?:[.,]\d{3})+|\d{4,7})(?:[.,]00)?\s*$/i);
    if (singleMatch) {
      const rawName = singleMatch[1]
        .replace(/^\d+\s*[xX*]\s*/, '')
        .replace(/\s+\d+\s*[xX*]\s*[\d.,]+$/, '')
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
          category_id: suggestCategoryForText(rawName, type, categories, rules),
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

  const suggestedCategoryId = suggestCategoryForText(merchant || text, type, categories, rules);
  const items = extractLineItems(lines, amount, type, categories, rules);

  return {
    type,
    amount,
    date,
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

  // 1. Compressed attachment canvas (WebP <= 1080px).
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

  // 2. High-contrast grayscale OCR canvas; auto-inverts dark-mode QRIS screenshots.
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
    // Gentle S-curve contrast stretch keeps anti-aliased digits sharp for Tesseract.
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

export async function saveReceiptAttachment(supabase, userId, blob) {
  if (!blob || !userId) return '';
  const ext = blob.type === 'image/jpeg' ? 'jpg' : 'webp';
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  if (typeof navigator === 'undefined' || navigator.onLine !== false) {
    const receiptPath = `${userId}/${stamp}.${ext}`;
    const primaryUpload = await supabase.storage
      .from('receipts')
      .upload(receiptPath, blob, { contentType: blob.type || 'image/webp', upsert: false });

    if (!primaryUpload.error) {
      const { data } = supabase.storage.from('receipts').getPublicUrl(receiptPath);
      if (data?.publicUrl) return data.publicUrl;
    }

    // Fallback to existing avatars bucket when receipts bucket has not been migrated yet.
    const avatarFallbackPath = `${userId}-receipt-${stamp}.${ext}`;
    const fallbackUpload = await supabase.storage
      .from('avatars')
      .upload(avatarFallbackPath, blob, { contentType: blob.type || 'image/webp', upsert: false });

    if (!fallbackUpload.error) {
      const { data } = supabase.storage.from('avatars').getPublicUrl(avatarFallbackPath);
      if (data?.publicUrl) return data.publicUrl;
    }
  }

  const localKey = `${userId}:${stamp}.${ext}`;
  await putIdbReceipt(localKey, blob);
  return `idb:${localKey}`;
}

export async function resolveReceiptAttachmentUrl(ref) {
  if (!ref) return '';
  if (ref.startsWith('http://') || ref.startsWith('https://') || ref.startsWith('blob:')) {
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
