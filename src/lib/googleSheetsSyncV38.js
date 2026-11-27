import { format, parseISO } from 'date-fns';
import { id } from 'date-fns/locale';
import {
  calculateWalletBalances,
  fetchAllUserRows,
  loadAccessibleCategories,
  visibleUserTags,
} from './financeDataV35.js';

const configStorageKey = (userId) => `lar-finance-gsheets-config:${userId}`;
const CHUNK_SIZE = 2000;

const generateSecretToken = () => {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `lf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
};

export function loadSheetsConfig(user) {
  const userId = user?.id;
  const metaConfig = user?.user_metadata?.gsheets_sync || null;
  let localConfig = null;

  if (userId && typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(configStorageKey(userId));
      localConfig = raw ? JSON.parse(raw) : null;
    } catch {
      localConfig = null;
    }
  }

  const merged = {
    webhookUrl: localConfig?.webhookUrl || metaConfig?.webhookUrl || '',
    secretToken: localConfig?.secretToken || metaConfig?.secretToken || generateSecretToken(),
    autoSync:
      typeof localConfig?.autoSync === 'boolean'
        ? localConfig.autoSync
        : typeof metaConfig?.autoSync === 'boolean'
          ? metaConfig.autoSync
          : true,
    spreadsheetName: localConfig?.spreadsheetName || metaConfig?.spreadsheetName || '',
    spreadsheetUrl: localConfig?.spreadsheetUrl || metaConfig?.spreadsheetUrl || '',
    lastSyncedAt: localConfig?.lastSyncedAt || metaConfig?.lastSyncedAt || '',
    lastSyncedCount: Number(localConfig?.lastSyncedCount ?? metaConfig?.lastSyncedCount ?? 0),
  };

  if (userId && typeof window !== 'undefined' && !localConfig) {
    try {
      window.localStorage.setItem(configStorageKey(userId), JSON.stringify(merged));
    } catch {
      // Ignore storage quota restrictions.
    }
  }

  return merged;
}

export async function saveSheetsConfig(supabase, user, nextConfig, { syncMetadata = true } = {}) {
  if (!user?.id) return nextConfig;
  const normalized = {
    webhookUrl: String(nextConfig.webhookUrl || '').trim(),
    secretToken: String(nextConfig.secretToken || '').trim() || generateSecretToken(),
    autoSync: Boolean(nextConfig.autoSync),
    spreadsheetName: String(nextConfig.spreadsheetName || ''),
    spreadsheetUrl: String(nextConfig.spreadsheetUrl || ''),
    lastSyncedAt: String(nextConfig.lastSyncedAt || ''),
    lastSyncedCount: Number(nextConfig.lastSyncedCount || 0),
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(configStorageKey(user.id), JSON.stringify(normalized));
    } catch {
      // Ignore private browsing storage errors.
    }
  }

  if (syncMetadata && supabase?.auth?.updateUser) {
    try {
      await supabase.auth.updateUser({
        data: {
          gsheets_sync: {
            webhookUrl: normalized.webhookUrl,
            secretToken: normalized.secretToken,
            autoSync: normalized.autoSync,
            spreadsheetName: normalized.spreadsheetName,
            spreadsheetUrl: normalized.spreadsheetUrl,
            lastSyncedAt: normalized.lastSyncedAt,
            lastSyncedCount: normalized.lastSyncedCount,
          },
        },
      });
    } catch {
      // Keep local config even if auth metadata update is offline.
    }
  }

  return normalized;
}

export function isValidAppsScriptUrl(url) {
  try {
    const parsed = new URL(String(url || '').trim());
    return (
      parsed.protocol === 'https:'
      && (parsed.hostname === 'script.google.com' || parsed.hostname === 'script.googleusercontent.com')
    );
  } catch {
    return false;
  }
}

export function buildAppsScriptTemplate(secretToken) {
  const safeToken = String(secretToken || '').replace(/[^a-zA-Z0-9_-]/g, '');
  return `// Lar Finance V3.8 - Google Spreadsheet Full-History Mirror & Restore
// Tempel seluruh kode ini di Extensions > Apps Script lalu klik Deploy > New deployment > Web app
// Pilih Execute as: "Me" dan Who has access: "Anyone"

const SECRET_TOKEN = "${safeToken}";

function jsonOutput(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function writeSheetTable(ss, tabName, headers, rows, moneyCols, appendOnly) {
  let sheet = ss.getSheetByName(tabName);
  if (!sheet) {
    sheet = ss.insertSheet(tabName);
  }

  if (!appendOnly) {
    sheet.clearContents();
    sheet.clearFormats();
    if (headers && headers.length) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      const headerRange = sheet.getRange(1, 1, 1, headers.length);
      headerRange.setBackground("#0f172a");
      headerRange.setFontColor("#ffffff");
      headerRange.setFontWeight("bold");
      sheet.setFrozenRows(1);
    }
  }

  if (rows && rows.length) {
    const startRow = appendOnly ? Math.max(2, sheet.getLastRow() + 1) : 2;
    const width = headers.length;
    const normalized = rows.map(function(r) {
      const copy = r.slice(0, width);
      while (copy.length < width) copy.push("");
      return copy;
    });
    sheet.getRange(startRow, 1, normalized.length, width).setValues(normalized);

    if (moneyCols && moneyCols.length) {
      const totalDataRows = sheet.getLastRow() - 1;
      if (totalDataRows > 0) {
        moneyCols.forEach(function(colIdx) {
          sheet.getRange(2, colIdx, totalDataRows, 1).setNumberFormat("#,##0");
        });
      }
    }
  }
}

function readSheetObjects(ss, tabName) {
  const sheet = ss.getSheetByName(tabName);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const values = sheet.getDataRange().getDisplayValues();
  const headers = values[0];
  const out = [];
  for (let r = 1; r < values.length; r++) {
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = values[r][c];
    }
    out.push(obj);
  }
  return out;
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (!SECRET_TOKEN || body.token !== SECRET_TOKEN) {
      return jsonOutput({ ok: false, error: "Token keamanan tidak cocok." });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const action = body.action || "ping";

    if (action === "ping") {
      return jsonOutput({
        ok: true,
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl()
      });
    }

    if (action === "sync_snapshot") {
      const isFirstChunk = !body.chunkIndex || body.chunkIndex === 0;
      const tables = body.tables || {};

      if (isFirstChunk && tables.Ringkasan) {
        writeSheetTable(ss, "Ringkasan", tables.Ringkasan.headers, tables.Ringkasan.rows, [2], false);
      }
      if (tables.Transaksi) {
        writeSheetTable(
          ss,
          "Transaksi",
          tables.Transaksi.headers,
          tables.Transaksi.rows,
          [10],
          !isFirstChunk
        );
      }
      if (isFirstChunk && tables.Per_Bulan) {
        writeSheetTable(ss, "Per_Bulan", tables.Per_Bulan.headers, tables.Per_Bulan.rows, [4, 5, 6], false);
      }
      if (isFirstChunk && tables.Dompet) {
        writeSheetTable(ss, "Dompet", tables.Dompet.headers, tables.Dompet.rows, [3, 4, 5, 6, 7, 8], false);
      }
      if (isFirstChunk && tables.Transfer) {
        writeSheetTable(ss, "Transfer", tables.Transfer.headers, tables.Transfer.rows, [7], false);
      }
      if (isFirstChunk && tables.Rekonsiliasi) {
        writeSheetTable(ss, "Rekonsiliasi", tables.Rekonsiliasi.headers, tables.Rekonsiliasi.rows, [5, 6, 7], false);
      }
      if (isFirstChunk && tables.Utang_Piutang) {
        writeSheetTable(ss, "Utang_Piutang", tables.Utang_Piutang.headers, tables.Utang_Piutang.rows, [4, 5, 6], false);
      }

      SpreadsheetApp.flush();
      return jsonOutput({
        ok: true,
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl()
      });
    }

    if (action === "pull_snapshot") {
      return jsonOutput({
        ok: true,
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        wallets: readSheetObjects(ss, "Dompet"),
        transactions: readSheetObjects(ss, "Transaksi"),
        transfers: readSheetObjects(ss, "Transfer")
      });
    }

    return jsonOutput({ ok: false, error: "Action tidak dikenali." });
  } catch (err) {
    return jsonOutput({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}`;
}

const formatMonthLabel = (yyyyMm) => {
  if (!/^\d{4}-\d{2}$/.test(String(yyyyMm || ''))) return yyyyMm || '-';
  try {
    return format(parseISO(`${yyyyMm}-01`), 'MMMM yyyy', { locale: id });
  } catch {
    return yyyyMm;
  }
};

export function buildFullSheetsTables({
  userEmail = '-',
  transactions = [],
  wallets = [],
  transfers = [],
  adjustments = [],
  debts = [],
  debtPayments = [],
  syncedAt = new Date(),
} = {}) {
  const calculatedWallets = calculateWalletBalances(wallets, transactions, transfers, adjustments, syncedAt);
  const walletMap = new Map(wallets.map((w) => [String(w.id), w.name]));

  let totalIncome = 0;
  let totalExpense = 0;
  const monthlyMap = new Map();

  const txRows = transactions.map((tx) => {
    const amount = Number(tx.amount || 0);
    const isIncome = tx.categories?.type === 'income';
    if (isIncome) totalIncome += amount;
    else totalExpense += amount;

    const mKey = tx.transaction_date ? String(tx.transaction_date).slice(0, 7) : 'Tanpa tanggal';
    if (!monthlyMap.has(mKey)) {
      monthlyMap.set(mKey, { key: mKey, count: 0, income: 0, expense: 0 });
    }
    const mStat = monthlyMap.get(mKey);
    mStat.count += 1;
    if (isIncome) mStat.income += amount;
    else mStat.expense += amount;

    return [
      tx.id ?? '',
      tx.transaction_date || '',
      formatMonthLabel(mKey),
      isIncome ? 'Pemasukan' : 'Pengeluaran',
      tx.category_id ?? '',
      tx.categories?.name || 'Lainnya',
      tx.wallet_id || '',
      tx.wallets?.name || walletMap.get(String(tx.wallet_id)) || tx.payment_method || 'Manual',
      tx.description || '',
      amount,
      tx.payment_method || '',
      visibleUserTags(tx.tags).join(', '),
      tx.split_group_id || '',
      tx.created_at || '',
    ];
  });

  const totalWalletBalance = calculatedWallets.reduce((sum, w) => sum + Number(w.current_balance || 0), 0);

  const summaryRows = [
    ['Email Akun', userEmail || '-'],
    ['Terakhir Disinkronkan', format(syncedAt, 'yyyy-MM-dd HH:mm:ss')],
    ['Cakupan Data', 'Seluruh transaksi dari hari pertama sampai terbaru (Full Mirror)'],
    ['Total Transaksi Aktif', transactions.length],
    ['Total Pemasukan Kumulatif', totalIncome],
    ['Total Pengeluaran Kumulatif', totalExpense],
    ['Net Cashflow Kumulatif', totalIncome - totalExpense],
    ['Total Saldo Seluruh Dompet', totalWalletBalance],
    ['Jumlah Dompet', calculatedWallets.length],
    ['Jumlah Transfer Antar Dompet', transfers.length],
  ];

  const monthlyRows = [...monthlyMap.values()]
    .sort((a, b) => b.key.localeCompare(a.key))
    .map((m) => [
      m.key,
      formatMonthLabel(m.key),
      m.count,
      m.income,
      m.expense,
      m.income - m.expense,
    ]);

  const walletRows = calculatedWallets.map((w) => [
    w.id,
    w.name,
    Number(w.saldo_awal || 0),
    Number(w.current_balance || 0),
    Number(w.total_income || 0),
    Number(w.total_expense || 0),
    Number(w.total_transfer_in || 0),
    Number(w.total_transfer_out || 0),
    w.created_at || '',
  ]);

  const transferRows = transfers.map((tr) => [
    tr.id,
    tr.transfer_date || '',
    tr.from_wallet_id || '',
    walletMap.get(String(tr.from_wallet_id)) || '',
    tr.to_wallet_id || '',
    walletMap.get(String(tr.to_wallet_id)) || '',
    Number(tr.amount || 0),
    tr.note || '',
    tr.created_at || '',
  ]);

  const adjustmentRows = adjustments.map((adj) => [
    adj.id,
    adj.adjustment_date || '',
    adj.wallet_id || '',
    walletMap.get(String(adj.wallet_id)) || '',
    Number(adj.expected_balance || 0),
    Number(adj.actual_balance || 0),
    Number(adj.amount || 0),
    adj.reason || '',
    adj.created_at || '',
  ]);

  const debtRows = debts.map((d) => {
    const paid = debtPayments
      .filter((p) => String(p.debt_id) === String(d.id))
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const original = Number(d.original_amount || 0);
    return [
      d.id,
      d.kind === 'payable' ? 'Utang (Harus Dibayar)' : 'Piutang (Akan Diterima)',
      d.counterparty || '',
      original,
      paid,
      Math.max(0, original - paid),
      d.due_date || '',
      d.note || '',
    ];
  });

  return {
    txCount: txRows.length,
    walletCount: walletRows.length,
    tables: {
      Ringkasan: {
        headers: ['Metrik', 'Nilai'],
        rows: summaryRows,
      },
      Transaksi: {
        headers: [
          'ID',
          'Tanggal',
          'Bulan',
          'Jenis',
          'Kategori ID',
          'Kategori',
          'Wallet ID',
          'Dompet',
          'Deskripsi',
          'Nominal',
          'Payment Method',
          'Tags',
          'Split Group ID',
          'Created At',
        ],
        rows: txRows,
      },
      Per_Bulan: {
        headers: ['Periode', 'Bulan', 'Jumlah Transaksi', 'Pemasukan', 'Pengeluaran', 'Net'],
        rows: monthlyRows,
      },
      Dompet: {
        headers: ['Wallet ID', 'Nama', 'Saldo Awal', 'Saldo Saat Ini', 'Total Pemasukan', 'Total Pengeluaran', 'Transfer Masuk', 'Transfer Keluar', 'Created At'],
        rows: walletRows,
      },
      Transfer: {
        headers: ['Transfer ID', 'Tanggal', 'From Wallet ID', 'Dari Dompet', 'To Wallet ID', 'Ke Dompet', 'Nominal', 'Catatan', 'Created At'],
        rows: transferRows,
      },
      Rekonsiliasi: {
        headers: ['ID', 'Tanggal', 'Wallet ID', 'Dompet', 'Saldo Sistem', 'Saldo Nyata', 'Selisih', 'Alasan', 'Created At'],
        rows: adjustmentRows,
      },
      Utang_Piutang: {
        headers: ['ID', 'Jenis', 'Pihak', 'Nominal Awal', 'Sudah Dibayar', 'Sisa Outstanding', 'Jatuh Tempo', 'Catatan'],
        rows: debtRows,
      },
    },
  };
}

// Sending text/plain avoids CORS preflight OPTIONS requests rejected by script.google.com.
async function postToAppsScript(webhookUrl, payload) {
  if (!isValidAppsScriptUrl(webhookUrl)) {
    throw new Error('URL Web App tidak valid. Gunakan URL https://script.google.com/macros/s/.../exec');
  }

  const response = await fetch(webhookUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify(payload),
    redirect: 'follow',
  });

  const text = await response.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Respons Apps Script bukan JSON. Pastikan akses Web App diatur ke "Anyone" saat Deploy.');
  }

  if (!parsed?.ok) {
    throw new Error(parsed?.error || 'Sinkronisasi ke Google Sheets ditolak.');
  }

  return parsed;
}

export async function pingGoogleSheetsWebhook(webhookUrl, secretToken) {
  return postToAppsScript(webhookUrl, {
    action: 'ping',
    token: secretToken,
  });
}

export async function syncAllHistoryToGoogleSheets({
  supabase,
  user,
  configOverride = null,
  onProgress = null,
} = {}) {
  if (!user?.id) throw new Error('Sesi pengguna belum aktif');
  const config = configOverride || loadSheetsConfig(user);
  if (!config.webhookUrl) throw new Error('URL Google Apps Script belum diisi');

  if (onProgress) onProgress('Mengambil seluruh histori transaksi dari awal…');

  const [txRes, walletRes, transferRes, adjustmentRes, debtRes, debtPaymentRes] = await Promise.all([
    fetchAllUserRows(() =>
      supabase
        .from('transactions')
        .select('id, amount, transaction_date, description, category_id, wallet_id, payment_method, tags, split_group_id, created_at, categories(name, type), wallets(name)')
        .eq('user_id', user.id)
        .order('transaction_date', { ascending: false })
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
    ),
    supabase.from('wallets').select('*').eq('user_id', user.id).order('created_at'),
    fetchAllUserRows(() =>
      supabase
        .from('transfers')
        .select('*')
        .eq('user_id', user.id)
        .order('transfer_date', { ascending: false })
        .order('id', { ascending: false })
    ),
    fetchAllUserRows(() =>
      supabase
        .from('wallet_adjustments')
        .select('*')
        .eq('user_id', user.id)
        .order('adjustment_date', { ascending: false })
        .order('id', { ascending: false })
    ),
    supabase.from('debts').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
    supabase.from('debt_payments').select('*').eq('user_id', user.id),
  ]);

  const coreError = txRes.error || walletRes.error || transferRes.error || adjustmentRes.error;
  if (coreError) throw coreError;

  const built = buildFullSheetsTables({
    userEmail: user.email || '-',
    transactions: txRes.data || [],
    wallets: walletRes.data || [],
    transfers: transferRes.data || [],
    adjustments: adjustmentRes.data || [],
    debts: debtRes.data || [],
    debtPayments: debtPaymentRes.data || [],
    syncedAt: new Date(),
  });

  const allTxRows = built.tables.Transaksi.rows;
  const totalChunks = Math.max(1, Math.ceil(allTxRows.length / CHUNK_SIZE));
  let lastResult = null;

  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex += 1) {
    if (onProgress) {
      onProgress(
        totalChunks > 1
          ? `Mengirim batch ${chunkIndex + 1}/${totalChunks} ke Google Spreadsheet…`
          : `Menulis ${built.txCount} transaksi & ${built.walletCount} dompet ke Google Spreadsheet…`
      );
    }

    const slice = allTxRows.slice(chunkIndex * CHUNK_SIZE, (chunkIndex + 1) * CHUNK_SIZE);
    const tablesPayload =
      chunkIndex === 0
        ? {
            ...built.tables,
            Transaksi: {
              headers: built.tables.Transaksi.headers,
              rows: slice,
            },
          }
        : {
            Transaksi: {
              headers: built.tables.Transaksi.headers,
              rows: slice,
            },
          };

    lastResult = await postToAppsScript(config.webhookUrl, {
      action: 'sync_snapshot',
      token: config.secretToken,
      chunkIndex,
      totalChunks,
      tables: tablesPayload,
    });
  }

  const updatedConfig = await saveSheetsConfig(
    supabase,
    user,
    {
      ...config,
      spreadsheetName: lastResult?.spreadsheetName || config.spreadsheetName || 'Google Spreadsheet',
      spreadsheetUrl: lastResult?.spreadsheetUrl || config.spreadsheetUrl || '',
      lastSyncedAt: new Date().toISOString(),
      lastSyncedCount: built.txCount,
    },
    { syncMetadata: true },
  );

  return {
    txCount: built.txCount,
    walletCount: built.walletCount,
    spreadsheetName: updatedConfig.spreadsheetName,
    spreadsheetUrl: updatedConfig.spreadsheetUrl,
    lastSyncedAt: updatedConfig.lastSyncedAt,
  };
}

const cleanNumeric = (raw) => {
  const cleaned = String(raw ?? '').replace(/[^\d-]/g, '');
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
};

export async function restoreFromGoogleSheets({ supabase, user, configOverride = null } = {}) {
  if (!user?.id) throw new Error('Sesi pengguna belum aktif');
  const config = configOverride || loadSheetsConfig(user);
  if (!config.webhookUrl) throw new Error('URL Google Apps Script belum diisi');

  const pulled = await postToAppsScript(config.webhookUrl, {
    action: 'pull_snapshot',
    token: config.secretToken,
  });

  const remoteWallets = Array.isArray(pulled.wallets) ? pulled.wallets : [];
  const remoteTransactions = Array.isArray(pulled.transactions) ? pulled.transactions : [];

  const [existingWalletsRes, existingCatsRes, existingTxRes] = await Promise.all([
    supabase.from('wallets').select('*').eq('user_id', user.id),
    loadAccessibleCategories(supabase, user.id),
    fetchAllUserRows(() =>
      supabase
        .from('transactions')
        .select('transaction_date, amount, description, category_id, wallet_id, categories(name, type), wallets(name)')
        .eq('user_id', user.id)
    ),
  ]);

  if (existingWalletsRes.error) throw existingWalletsRes.error;
  if (existingCatsRes.error) throw existingCatsRes.error;
  if (existingTxRes.error) throw existingTxRes.error;

  const walletByName = new Map(
    (existingWalletsRes.data || []).map((w) => [String(w.name || '').trim().toLowerCase(), w])
  );

  let createdWalletsCount = 0;
  for (const rw of remoteWallets) {
    const name = String(rw.Nama || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (!walletByName.has(key)) {
      const saldoAwal = cleanNumeric(rw['Saldo Awal']);
      const { data: insertedWallet, error } = await supabase
        .from('wallets')
        .insert([{ user_id: user.id, name, saldo_awal: saldoAwal }])
        .select('*')
        .single();
      if (!error && insertedWallet) {
        walletByName.set(key, insertedWallet);
        createdWalletsCount += 1;
      }
    }
  }

  if (walletByName.size === 0) {
    const { data: defaultWallet } = await supabase
      .from('wallets')
      .insert([{ user_id: user.id, name: 'Tunai', saldo_awal: 0 }])
      .select('*')
      .single();
    if (defaultWallet) walletByName.set('tunai', defaultWallet);
  }

  const fallbackWallet = [...walletByName.values()][0];

  const categoryByKey = new Map(
    (existingCatsRes.data || []).map((c) => [`${c.type}|${String(c.name || '').trim().toLowerCase()}`, c])
  );

  const txSignature = (dateStr, typeStr, catName, walletName, amountNum, descStr) =>
    [
      String(dateStr || '').trim(),
      typeStr,
      String(catName || '').trim().toLowerCase(),
      String(walletName || '').trim().toLowerCase(),
      Number(amountNum || 0),
      String(descStr || '').trim().toLowerCase(),
    ].join('|');

  const existingSignatures = new Set(
    (existingTxRes.data || []).map((tx) =>
      txSignature(
        tx.transaction_date,
        tx.categories?.type === 'income' ? 'income' : 'expense',
        tx.categories?.name || 'Lainnya',
        tx.wallets?.name || '',
        tx.amount,
        tx.description,
      )
    )
  );

  const rowsToInsert = [];
  let skippedDuplicates = 0;

  for (const row of remoteTransactions) {
    const amount = Math.abs(cleanNumeric(row.Nominal));
    const dateStr = String(row.Tanggal || '').trim().slice(0, 10);
    if (!amount || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue;

    const jenisRaw = String(row.Jenis || '').toLowerCase();
    const type = jenisRaw.includes('masuk') || jenisRaw === 'income' ? 'income' : 'expense';
    const catName = String(row.Kategori || 'Lainnya').trim() || 'Lainnya';
    const walletName = String(row.Dompet || fallbackWallet?.name || 'Tunai').trim();
    const description = String(row.Deskripsi || '').trim();

    const sig = txSignature(dateStr, type, catName, walletName, amount, description);
    if (existingSignatures.has(sig)) {
      skippedDuplicates += 1;
      continue;
    }
    existingSignatures.add(sig);

    let wallet = walletByName.get(walletName.toLowerCase());
    if (!wallet) {
      const { data: createdW } = await supabase
        .from('wallets')
        .insert([{ user_id: user.id, name: walletName, saldo_awal: 0 }])
        .select('*')
        .single();
      wallet = createdW || fallbackWallet;
      if (createdW) {
        walletByName.set(walletName.toLowerCase(), createdW);
        createdWalletsCount += 1;
      }
    }

    const catKey = `${type}|${catName.toLowerCase()}`;
    let category = categoryByKey.get(catKey);
    if (!category) {
      const { data: createdC } = await supabase
        .from('categories')
        .insert([{ user_id: user.id, name: catName, type, icon: 'LayoutGrid' }])
        .select('*')
        .single();
      if (createdC) {
        category = createdC;
        categoryByKey.set(catKey, createdC);
      } else {
        category = [...categoryByKey.values()].find((c) => c.type === type);
      }
    }

    if (!wallet || !category) continue;

    const tags = String(row.Tags || '')
      .split(',')
      .map((t) => t.trim().replace(/^#/, ''))
      .filter(Boolean);

    rowsToInsert.push({
      user_id: user.id,
      amount,
      transaction_date: dateStr,
      description: description || catName,
      category_id: category.id,
      wallet_id: wallet.id,
      payment_method: wallet.name,
      tags,
    });
  }

  for (let i = 0; i < rowsToInsert.length; i += 500) {
    const batch = rowsToInsert.slice(i, i + 500);
    const { error } = await supabase.from('transactions').insert(batch);
    if (error) throw error;
  }

  return {
    restoredTransactions: rowsToInsert.length,
    skippedDuplicates,
    createdWalletsCount,
    spreadsheetName: pulled.spreadsheetName || config.spreadsheetName,
  };
}

let autoSyncTimer = null;
let autoSyncInFlight = false;

export function triggerAutoSheetsSync(supabase, user) {
  if (!user?.id || typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  const config = loadSheetsConfig(user);
  if (!config.webhookUrl || !config.autoSync) return;

  if (autoSyncTimer) clearTimeout(autoSyncTimer);
  autoSyncTimer = setTimeout(async () => {
    if (autoSyncInFlight) return;
    autoSyncInFlight = true;
    try {
      await syncAllHistoryToGoogleSheets({ supabase, user, configOverride: config });
    } catch {
      // Silent background mirror; user can always view status or retry on /sheets.
    } finally {
      autoSyncInFlight = false;
    }
  }, 1800);
}
