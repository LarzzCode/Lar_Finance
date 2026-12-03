import { format, parseISO } from 'date-fns';
import { id } from 'date-fns/locale';
import {
  calculateWalletBalances,
  extractTransactionTime,
  fetchAllUserRows,
  loadAccessibleCategories,
  normalizeTransactionTime,
  parseUserTagsInput,
  sanitizeSpreadsheetCell,
  stripSpreadsheetFormulaEscape,
  visibleUserTags,
  withReceiptTag,
} from './financeDataV35.js';

const configStorageKey = (userId) => `lar-finance-gsheets-config:${userId}`;
const CHUNK_SIZE = 2000;

export function clearLocalSheetsConfig(userId) {
  if (!userId || typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(configStorageKey(userId));
  } catch {
    // Ignore storage restrictions during logout cleanup.
  }
}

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
  return `// Lar Finance V3.8 - Google Spreadsheet Full-History Mirror & Executive Dashboard V2
// Cara pasang baru: Extensions > Apps Script > tempel kode > Terapkan > Deployment baru > Aplikasi web (Me / Anyone)
// Cara update tampilan (tanpa ubah URL): tempel kode baru > Terapkan > Kelola penerapan > Ikon Pensil > Versi baru > Terapkan

const SECRET_TOKEN = "${safeToken}";
const CURRENCY_FMT = '"Rp "#,##0;"-Rp "#,##0;"Rp 0"';

function jsonOutput(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function resetSheetDecorations(sheet) {
  const existingFilter = sheet.getFilter();
  if (existingFilter) existingFilter.remove();
  sheet.getBandings().forEach(function(b) { b.remove(); });
  sheet.clearConditionalFormatRules();
}

function writeSheetTable(ss, tabName, headers, rows, spec, appendOnly) {
  let sheet = ss.getSheetByName(tabName);
  if (!sheet) {
    sheet = ss.insertSheet(tabName);
  }

  const cfg = spec || {};
  if (cfg.tabColor) {
    sheet.setTabColor(cfg.tabColor);
  }
  if (sheet.setHiddenGridlines) {
    sheet.setHiddenGridlines(false);
  }

  resetSheetDecorations(sheet);

  const width = headers ? headers.length : 0;

  if (!appendOnly) {
    sheet.clearContents();
    sheet.clearFormats();
    if (width > 0) {
      const headerRange = sheet.getRange(1, 1, 1, width);
      headerRange.setValues([headers]);
      headerRange
        .setBackground("#0f172a")
        .setFontColor("#ffffff")
        .setFontFamily("Arial")
        .setFontSize(10)
        .setFontWeight("bold")
        .setVerticalAlignment("middle")
        .setHorizontalAlignment("left");
      sheet.setRowHeight(1, 38);
      sheet.setFrozenRows(1);

      if (cfg.colWidths) {
        for (let c = 0; c < cfg.colWidths.length && c < width; c++) {
          sheet.setColumnWidth(c + 1, cfg.colWidths[c]);
        }
      }
      if (cfg.rightCols) {
        cfg.rightCols.forEach(function(colIdx) {
          sheet.getRange(1, colIdx, 1, 1).setHorizontalAlignment("right");
        });
      }
      if (cfg.centerCols) {
        cfg.centerCols.forEach(function(colIdx) {
          sheet.getRange(1, colIdx, 1, 1).setHorizontalAlignment("center");
        });
      }
    }
  }

  if (rows && rows.length && width > 0) {
    const startRow = appendOnly ? Math.max(2, sheet.getLastRow() + 1) : 2;
    const normalized = rows.map(function(r) {
      const copy = r.slice(0, width);
      while (copy.length < width) copy.push("");
      return copy;
    });

    if (cfg.textCols && cfg.textCols.length) {
      cfg.textCols.forEach(function(colIdx) {
        sheet.getRange(startRow, colIdx, normalized.length, 1).setNumberFormat("@");
      });
    }

    sheet.getRange(startRow, 1, normalized.length, width).setValues(normalized);
  }

  const lastRow = sheet.getLastRow();
  const totalDataRows = lastRow - 1;

  if (totalDataRows > 0 && width > 0) {
    const fullTableRange = sheet.getRange(1, 1, lastRow, width);
    const dataRange = sheet.getRange(2, 1, totalDataRows, width);

    dataRange
      .setFontFamily("Arial")
      .setFontSize(10)
      .setFontColor("#0f172a")
      .setVerticalAlignment("middle");

    if (SpreadsheetApp.WrapStrategy) {
      dataRange.setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
    }

    if (totalDataRows <= 500) {
      sheet.setRowHeightsForced(2, totalDataRows, 29);
    }

    const banding = fullTableRange.applyRowBanding(SpreadsheetApp.BandingTheme.LIGHT_GREY, true, false);
    banding
      .setHeaderRowColor("#0f172a")
      .setFirstRowColor("#ffffff")
      .setSecondRowColor("#f8fafc");

    dataRange.setBorder(
      false, false, true, false, false, true,
      "#e2e8f0", SpreadsheetApp.BorderStyle.SOLID
    );
    sheet.getRange(1, 1, 1, width).setBorder(
      null, null, true, null, false, false,
      "#4f46e5", SpreadsheetApp.BorderStyle.SOLID_MEDIUM
    );

    if (cfg.dateCols) {
      cfg.dateCols.forEach(function(colIdx) {
        sheet.getRange(2, colIdx, totalDataRows, 1)
          .setNumberFormat("yyyy-mm-dd")
          .setHorizontalAlignment("center");
      });
    }
    if (cfg.centerCols) {
      cfg.centerCols.forEach(function(colIdx) {
        sheet.getRange(2, colIdx, totalDataRows, 1).setHorizontalAlignment("center");
      });
    }
    if (cfg.rightCols) {
      cfg.rightCols.forEach(function(colIdx) {
        sheet.getRange(2, colIdx, totalDataRows, 1).setHorizontalAlignment("right");
      });
    }
    if (cfg.countCols) {
      cfg.countCols.forEach(function(colIdx) {
        sheet.getRange(2, colIdx, totalDataRows, 1)
          .setNumberFormat('#,##0" trx"')
          .setHorizontalAlignment("right");
      });
    }
    if (cfg.moneyCols) {
      cfg.moneyCols.forEach(function(colIdx) {
        sheet.getRange(2, colIdx, totalDataRows, 1)
          .setNumberFormat(CURRENCY_FMT)
          .setHorizontalAlignment("right");
      });
    }
    if (cfg.boldCols) {
      cfg.boldCols.forEach(function(colIdx) {
        sheet.getRange(2, colIdx, totalDataRows, 1).setFontWeight("bold");
      });
    }
    if (cfg.mutedCols) {
      cfg.mutedCols.forEach(function(colIdx) {
        sheet.getRange(2, colIdx, totalDataRows, 1).setFontColor("#64748b").setFontSize(9);
      });
    }
    if (cfg.greenMoneyCols) {
      cfg.greenMoneyCols.forEach(function(colIdx) {
        sheet.getRange(2, colIdx, totalDataRows, 1).setFontColor("#047857");
      });
    }
    if (cfg.redMoneyCols) {
      cfg.redMoneyCols.forEach(function(colIdx) {
        sheet.getRange(2, colIdx, totalDataRows, 1).setFontColor("#be123c");
      });
    }
    if (cfg.highlightCols) {
      cfg.highlightCols.forEach(function(colIdx) {
        sheet.getRange(2, colIdx, totalDataRows, 1)
          .setBackground("#eef2ff")
          .setFontColor("#1e1b4b")
          .setFontWeight("bold");
      });
    }

    const rules = [];
    if (cfg.typePillCol) {
      const pillRange = sheet.getRange(2, cfg.typePillCol, totalDataRows, 1);
      rules.push(
        SpreadsheetApp.newConditionalFormatRule()
          .whenTextEqualTo("Pemasukan")
          .setBackground("#dcfce7")
          .setFontColor("#166534")
          .setBold(true)
          .setRanges([pillRange])
          .build(),
        SpreadsheetApp.newConditionalFormatRule()
          .whenTextEqualTo("Pengeluaran")
          .setBackground("#ffe4e6")
          .setFontColor("#9f1239")
          .setBold(true)
          .setRanges([pillRange])
          .build(),
        SpreadsheetApp.newConditionalFormatRule()
          .whenTextEqualTo("Piutang (Akan Diterima)")
          .setBackground("#dcfce7")
          .setFontColor("#166534")
          .setBold(true)
          .setRanges([pillRange])
          .build(),
        SpreadsheetApp.newConditionalFormatRule()
          .whenTextEqualTo("Utang (Harus Dibayar)")
          .setBackground("#ffe4e6")
          .setFontColor("#9f1239")
          .setBold(true)
          .setRanges([pillRange])
          .build()
      );
    }

    if (cfg.signedCol) {
      const signedRange = sheet.getRange(2, cfg.signedCol, totalDataRows, 1);
      rules.push(
        SpreadsheetApp.newConditionalFormatRule()
          .whenNumberGreaterThanOrEqualTo(0)
          .setBackground("#ecfdf5")
          .setFontColor("#047857")
          .setBold(true)
          .setRanges([signedRange])
          .build(),
        SpreadsheetApp.newConditionalFormatRule()
          .whenNumberLessThan(0)
          .setBackground("#fff1f2")
          .setFontColor("#be123c")
          .setBold(true)
          .setRanges([signedRange])
          .build()
      );
    }

    if (cfg.outstandingCol) {
      const outRange = sheet.getRange(2, cfg.outstandingCol, totalDataRows, 1);
      rules.push(
        SpreadsheetApp.newConditionalFormatRule()
          .whenNumberEqualTo(0)
          .setBackground("#dcfce7")
          .setFontColor("#166534")
          .setBold(true)
          .setRanges([outRange])
          .build(),
        SpreadsheetApp.newConditionalFormatRule()
          .whenNumberGreaterThan(0)
          .setBackground("#fef3c7")
          .setFontColor("#92400e")
          .setBold(true)
          .setRanges([outRange])
          .build()
      );
    }

    if (rules.length) {
      sheet.setConditionalFormatRules(rules);
    }

    fullTableRange.createFilter();

    if (cfg.summaryFooter && !appendOnly) {
      const footerRowIdx = lastRow + 1;
      const sumTrx = rows.reduce(function(acc, r) { return acc + Number(r[2] || 0); }, 0);
      const sumIn = rows.reduce(function(acc, r) { return acc + Number(r[3] || 0); }, 0);
      const sumOut = rows.reduce(function(acc, r) { return acc + Number(r[4] || 0); }, 0);
      const footerRange = sheet.getRange(footerRowIdx, 1, 1, 6);
      footerRange.setValues([["TOTAL", "Akumulasi Seluruh Periode", sumTrx, sumIn, sumOut, sumIn - sumOut]]);
      footerRange
        .setBackground("#f1f5f9")
        .setFontFamily("Arial")
        .setFontSize(10)
        .setFontWeight("bold")
        .setVerticalAlignment("middle");
      sheet.setRowHeight(footerRowIdx, 34);
      sheet.getRange(footerRowIdx, 1, 1, 1).setHorizontalAlignment("center");
      sheet.getRange(footerRowIdx, 3, 1, 1).setNumberFormat('#,##0" trx"').setHorizontalAlignment("right");
      sheet.getRange(footerRowIdx, 4, 1, 3).setNumberFormat(CURRENCY_FMT).setHorizontalAlignment("right");
      sheet.getRange(footerRowIdx, 4, 1, 1).setFontColor("#047857");
      sheet.getRange(footerRowIdx, 5, 1, 1).setFontColor("#be123c");
      sheet.getRange(footerRowIdx, 6, 1, 1).setFontColor(sumIn - sumOut >= 0 ? "#047857" : "#be123c");
      footerRange.setBorder(true, false, true, false, false, false, "#94a3b8", SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
    }
  }
}

function styleKpiCard(sheet, startRow, startCol, label, value, numFmt, accentHex, valueHex) {
  const labelRange = sheet.getRange(startRow, startCol, 1, 2);
  const valRange = sheet.getRange(startRow + 1, startCol, 1, 2);
  const cardBox = sheet.getRange(startRow, startCol, 2, 2);

  labelRange.merge();
  valRange.merge();

  cardBox.setBackground("#ffffff");
  labelRange
    .setValue(label)
    .setFontColor("#475569")
    .setFontSize(8)
    .setFontWeight("bold")
    .setHorizontalAlignment("left");

  valRange
    .setValue(value)
    .setFontColor(valueHex || "#0f172a")
    .setFontSize(14)
    .setFontWeight("bold")
    .setHorizontalAlignment("left");

  if (numFmt) {
    valRange.setNumberFormat(numFmt);
  }

  cardBox.setBorder(
    true, true, true, true, false, false,
    "#cbd5e1", SpreadsheetApp.BorderStyle.SOLID
  );
  labelRange.setBorder(
    true, null, null, null, false, false,
    accentHex, SpreadsheetApp.BorderStyle.SOLID_MEDIUM
  );
}

function renderExecutiveDashboard(ss, ringkasan, dompetTable, bulanTable) {
  let sheet = ss.getSheetByName("Ringkasan");
  if (!sheet) {
    sheet = ss.insertSheet("Ringkasan", 0);
  }

  resetSheetDecorations(sheet);
  sheet.getCharts().forEach(function(c) { sheet.removeChart(c); });

  if (sheet.getMaxColumns() < 8) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), 8 - sheet.getMaxColumns());
  }
  if (sheet.getMaxRows() < 55) {
    sheet.insertRowsAfter(sheet.getMaxRows(), 55 - sheet.getMaxRows());
  }

  const canvasRows = Math.max(sheet.getMaxRows(), 55);
  const canvasCols = Math.max(sheet.getMaxColumns(), 8);
  const fullCanvas = sheet.getRange(1, 1, canvasRows, canvasCols);

  fullCanvas.breakApart();
  sheet.clearContents();
  sheet.clearFormats();
  sheet.setFrozenRows(0);
  sheet.setTabColor("#4f46e5");
  if (sheet.setHiddenGridlines) {
    sheet.setHiddenGridlines(true);
  }

  fullCanvas
    .setBackground("#f8fafc")
    .setFontFamily("Arial")
    .setFontColor("#0f172a")
    .setVerticalAlignment("middle");

  const widths = [26, 185, 155, 155, 160, 155, 165, 26];
  for (let i = 0; i < widths.length; i++) {
    sheet.setColumnWidth(i + 1, widths[i]);
  }

  const meta = (ringkasan && ringkasan.meta) || {};
  const walletRows = (dompetTable && dompetTable.rows) || [];
  const monthRows = (bulanTable && bulanTable.rows) || [];

  sheet.setRowHeight(1, 18);
  sheet.setRowHeight(2, 38);
  sheet.setRowHeight(3, 26);
  sheet.setRowHeight(4, 16);

  const heroTitle = sheet.getRange(2, 2, 1, 6);
  heroTitle.merge();
  heroTitle
    .setValue("  LAR FINANCE  ·  DASHBOARD & ARSIP KEUANGAN PRIBADI")
    .setBackground("#0f172a")
    .setFontColor("#ffffff")
    .setFontSize(13)
    .setFontWeight("bold");

  const heroSub = sheet.getRange(3, 2, 1, 6);
  heroSub.merge();
  heroSub
    .setValue(
      "  Akun: " + (meta.userEmail || "-") +
      "   |   Sinkron Terakhir: " + (meta.syncedAt || "-") +
      "   |   Cakupan: Seluruh Histori Sejak Hari Pertama"
    )
    .setBackground("#1e293b")
    .setFontColor("#cbd5e1")
    .setFontSize(9);

  sheet.setRowHeight(5, 22);
  sheet.setRowHeight(6, 36);
  styleKpiCard(sheet, 5, 2, "TOTAL SALDO DOMPET AKTIF", Number(meta.totalWalletBalance || 0), CURRENCY_FMT, "#4f46e5", "#0f172a");
  styleKpiCard(sheet, 5, 4, "PEMASUKAN KUMULATIF", Number(meta.totalIncome || 0), CURRENCY_FMT, "#059669", "#047857");
  styleKpiCard(sheet, 5, 6, "PENGELUARAN KUMULATIF", Number(meta.totalExpense || 0), CURRENCY_FMT, "#e11d48", "#be123c");

  sheet.setRowHeight(7, 12);
  sheet.setRowHeight(8, 22);
  sheet.setRowHeight(9, 34);
  const netVal = Number(meta.netCashflow || 0);
  styleKpiCard(sheet, 8, 2, "NET CASHFLOW SEPANJANG WAKTU", netVal, CURRENCY_FMT, "#0284c7", netVal >= 0 ? "#047857" : "#be123c");
  styleKpiCard(sheet, 8, 4, "TOTAL TRANSAKSI TERSIMPAN", Number(meta.txCount || 0), '#,##0" transaksi"', "#6366f1", "#0f172a");
  styleKpiCard(
    sheet, 8, 6,
    "DOMPET & TRANSFER TERCATAT",
    String(meta.walletCount || 0) + " dompet aktif  ·  " + String(meta.transferCount || 0) + " transfer",
    null, "#0d9488", "#334155"
  );

  let cursor = 11;
  sheet.setRowHeight(10, 18);

  sheet.setRowHeight(cursor, 28);
  const walletTitle = sheet.getRange(cursor, 2, 1, 6);
  walletTitle.merge();
  walletTitle
    .setValue("POSISI SALDO PER DOMPET")
    .setFontSize(10)
    .setFontWeight("bold")
    .setFontColor("#0f172a");
  cursor += 1;

  sheet.setRowHeight(cursor, 34);
  const wHeader = sheet.getRange(cursor, 2, 1, 6);
  wHeader.setValues([["Nama Dompet", "Saldo Awal", "Pemasukan", "Pengeluaran", "Net Transfer", "Saldo Saat Ini"]]);
  wHeader
    .setBackground("#0f172a")
    .setFontColor("#ffffff")
    .setFontSize(9)
    .setFontWeight("bold");
  sheet.getRange(cursor, 3, 1, 5).setHorizontalAlignment("right");
  cursor += 1;

  if (walletRows.length > 0) {
    const mappedWallets = walletRows.map(function(w) {
      return [
        w[1] || "-",
        Number(w[2] || 0),
        Number(w[4] || 0),
        Number(w[5] || 0),
        Number(w[6] || 0) - Number(w[7] || 0),
        Number(w[3] || 0)
      ];
    });
    const wDataRange = sheet.getRange(cursor, 2, mappedWallets.length, 6);
    wDataRange.setValues(mappedWallets).setFontSize(10);
    sheet.setRowHeightsForced(cursor, mappedWallets.length, 28);

    for (let r = 0; r < mappedWallets.length; r++) {
      sheet.getRange(cursor + r, 2, 1, 6).setBackground(r % 2 === 0 ? "#ffffff" : "#f1f5f9");
    }
    sheet.getRange(cursor, 2, mappedWallets.length, 1).setFontWeight("bold");
    sheet.getRange(cursor, 3, mappedWallets.length, 5).setNumberFormat(CURRENCY_FMT).setHorizontalAlignment("right");
    sheet.getRange(cursor, 4, mappedWallets.length, 1).setFontColor("#047857");
    sheet.getRange(cursor, 5, mappedWallets.length, 1).setFontColor("#be123c");
    sheet.getRange(cursor, 7, mappedWallets.length, 1).setBackground("#eef2ff").setFontColor("#1e1b4b").setFontWeight("bold");
    wDataRange.setBorder(true, true, true, true, false, true, "#cbd5e1", SpreadsheetApp.BorderStyle.SOLID);
    cursor += mappedWallets.length;
  } else {
    const emptyW = sheet.getRange(cursor, 2, 1, 6);
    emptyW.merge().setValue("Belum ada data dompet.").setBackground("#ffffff").setFontColor("#64748b").setFontSize(9);
    sheet.setRowHeight(cursor, 28);
    cursor += 1;
  }

  sheet.setRowHeight(cursor, 18);
  cursor += 1;

  sheet.setRowHeight(cursor, 28);
  const mTitle = sheet.getRange(cursor, 2, 1, 6);
  mTitle.merge();
  mTitle
    .setValue("RINGKASAN ARUS KAS BULANAN (MAKS. 12 PERIODE TERBARU)")
    .setFontSize(10)
    .setFontWeight("bold")
    .setFontColor("#0f172a");
  cursor += 1;

  sheet.setRowHeight(cursor, 34);
  const mHeader = sheet.getRange(cursor, 2, 1, 6);
  mHeader.setValues([["Periode", "Bulan", "Transaksi", "Pemasukan", "Pengeluaran", "Net Bulanan"]]);
  mHeader
    .setBackground("#0f172a")
    .setFontColor("#ffffff")
    .setFontSize(9)
    .setFontWeight("bold");
  sheet.getRange(cursor, 2, 1, 1).setHorizontalAlignment("center");
  sheet.getRange(cursor, 4, 1, 4).setHorizontalAlignment("right");
  cursor += 1;

  const recentMonths = monthRows.slice(0, 12);
  if (recentMonths.length > 0) {
    sheet.getRange(cursor, 2, recentMonths.length, 1).setNumberFormat("@");
    const mDataRange = sheet.getRange(cursor, 2, recentMonths.length, 6);
    mDataRange.setValues(recentMonths).setFontSize(10);
    sheet.setRowHeightsForced(cursor, recentMonths.length, 28);

    for (let r = 0; r < recentMonths.length; r++) {
      sheet.getRange(cursor + r, 2, 1, 6).setBackground(r % 2 === 0 ? "#ffffff" : "#f1f5f9");
    }
    sheet.getRange(cursor, 2, recentMonths.length, 1).setHorizontalAlignment("center").setFontColor("#475569");
    sheet.getRange(cursor, 3, recentMonths.length, 1).setFontWeight("bold");
    sheet.getRange(cursor, 4, recentMonths.length, 1).setNumberFormat('#,##0" trx"').setHorizontalAlignment("right");
    sheet.getRange(cursor, 5, recentMonths.length, 3).setNumberFormat(CURRENCY_FMT).setHorizontalAlignment("right");
    sheet.getRange(cursor, 5, recentMonths.length, 1).setFontColor("#047857");
    sheet.getRange(cursor, 6, recentMonths.length, 1).setFontColor("#be123c");

    const netDashRange = sheet.getRange(cursor, 7, recentMonths.length, 1);
    sheet.setConditionalFormatRules([
      SpreadsheetApp.newConditionalFormatRule()
        .whenNumberGreaterThanOrEqualTo(0)
        .setBackground("#ecfdf5")
        .setFontColor("#047857")
        .setBold(true)
        .setRanges([netDashRange])
        .build(),
      SpreadsheetApp.newConditionalFormatRule()
        .whenNumberLessThan(0)
        .setBackground("#fff1f2")
        .setFontColor("#be123c")
        .setBold(true)
        .setRanges([netDashRange])
        .build()
    ]);
    mDataRange.setBorder(true, true, true, true, false, true, "#cbd5e1", SpreadsheetApp.BorderStyle.SOLID);
    cursor += recentMonths.length;

    try {
      const perBulanSheet = ss.getSheetByName("Per_Bulan");
      if (perBulanSheet && recentMonths.length >= 1) {
        sheet.setRowHeight(cursor, 18);
        const chartRow = cursor + 1;
        const chartRowsCount = recentMonths.length + 1;
        const chart = sheet.newChart()
          .asColumnChart()
          .addRange(perBulanSheet.getRange(1, 2, chartRowsCount, 1))
          .addRange(perBulanSheet.getRange(1, 4, chartRowsCount, 2))
          .setNumHeaders(1)
          .setPosition(chartRow, 2, 0, 0)
          .setOption("title", "Perbandingan Pemasukan vs Pengeluaran Bulanan")
          .setOption("colors", ["#059669", "#e11d48"])
          .setOption("backgroundColor", "#ffffff")
          .setOption("legend", { position: "top" })
          .setOption("width", 975)
          .setOption("height", 300)
          .build();
        sheet.insertChart(chart);
      }
    } catch (chartErr) {
      // Abaikan jika pembuatan grafik opsional tidak didukung di perangkat tertentu.
    }
  } else {
    const emptyM = sheet.getRange(cursor, 2, 1, 6);
    emptyM.merge().setValue("Belum ada histori transaksi bulanan.").setBackground("#ffffff").setFontColor("#64748b").setFontSize(9);
    sheet.setRowHeight(cursor, 28);
  }
}

function readSheetObjects(ss, tabName) {
  const sheet = ss.getSheetByName(tabName);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const values = sheet.getDataRange().getDisplayValues();
  const headers = values[0];
  const out = [];
  for (let r = 1; r < values.length; r++) {
    const rowVals = values[r];
    const hasData = rowVals.some(function(cell) { return String(cell || "").trim() !== ""; });
    if (!hasData) continue;
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = rowVals[c];
    }
    out.push(obj);
  }
  return out;
}

const SHEET_SPECS = {
  Transaksi: {
    tabColor: "#059669",
    colWidths: [76, 112, 145, 120, 88, 155, 110, 145, 265, 150, 130, 165, 110, 175, 92],
    dateCols: [2],
    textCols: [15],
    centerCols: [1, 4, 5, 15],
    rightCols: [10],
    moneyCols: [10],
    boldCols: [8, 10],
    mutedCols: [1, 5, 7, 13, 14],
    typePillCol: 4
  },
  Per_Bulan: {
    tabColor: "#0284c7",
    colWidths: [105, 170, 140, 165, 165, 175],
    textCols: [1],
    centerCols: [1],
    rightCols: [3, 4, 5, 6],
    countCols: [3],
    moneyCols: [4, 5, 6],
    boldCols: [2, 6],
    greenMoneyCols: [4],
    redMoneyCols: [5],
    signedCol: 6,
    summaryFooter: true
  },
  Dompet: {
    tabColor: "#0f172a",
    colWidths: [115, 165, 150, 165, 155, 155, 150, 150, 175],
    rightCols: [3, 4, 5, 6, 7, 8],
    moneyCols: [3, 4, 5, 6, 7, 8],
    boldCols: [2, 4],
    mutedCols: [1, 9],
    greenMoneyCols: [5],
    redMoneyCols: [6],
    highlightCols: [4]
  },
  Transfer: {
    tabColor: "#7c3aed",
    colWidths: [100, 112, 110, 155, 110, 155, 155, 240, 175],
    dateCols: [2],
    centerCols: [1],
    rightCols: [7],
    moneyCols: [7],
    boldCols: [4, 6, 7],
    mutedCols: [1, 3, 5, 9],
    redMoneyCols: [4],
    greenMoneyCols: [6]
  },
  Rekonsiliasi: {
    tabColor: "#0d9488",
    colWidths: [90, 112, 110, 155, 155, 155, 155, 240, 175],
    dateCols: [2],
    centerCols: [1],
    rightCols: [5, 6, 7],
    moneyCols: [5, 6, 7],
    boldCols: [4, 6, 7],
    mutedCols: [1, 3, 9],
    signedCol: 7
  },
  Utang_Piutang: {
    tabColor: "#e11d48",
    colWidths: [90, 185, 175, 155, 155, 165, 120, 240],
    dateCols: [7],
    centerCols: [1, 2],
    rightCols: [4, 5, 6],
    moneyCols: [4, 5, 6],
    boldCols: [3, 6],
    mutedCols: [1],
    greenMoneyCols: [5],
    typePillCol: 2,
    outstandingCol: 6
  }
};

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

      if (isFirstChunk && tables.Ringkasan && !ss.getSheetByName("Ringkasan")) {
        ss.insertSheet("Ringkasan", 0);
      }
      if (tables.Transaksi) {
        writeSheetTable(ss, "Transaksi", tables.Transaksi.headers, tables.Transaksi.rows, SHEET_SPECS.Transaksi, !isFirstChunk);
      }
      if (isFirstChunk && tables.Per_Bulan) {
        writeSheetTable(ss, "Per_Bulan", tables.Per_Bulan.headers, tables.Per_Bulan.rows, SHEET_SPECS.Per_Bulan, false);
      }
      if (isFirstChunk && tables.Dompet) {
        writeSheetTable(ss, "Dompet", tables.Dompet.headers, tables.Dompet.rows, SHEET_SPECS.Dompet, false);
      }
      if (isFirstChunk && tables.Transfer) {
        writeSheetTable(ss, "Transfer", tables.Transfer.headers, tables.Transfer.rows, SHEET_SPECS.Transfer, false);
      }
      if (isFirstChunk && tables.Rekonsiliasi) {
        writeSheetTable(ss, "Rekonsiliasi", tables.Rekonsiliasi.headers, tables.Rekonsiliasi.rows, SHEET_SPECS.Rekonsiliasi, false);
      }
      if (isFirstChunk && tables.Utang_Piutang) {
        writeSheetTable(ss, "Utang_Piutang", tables.Utang_Piutang.headers, tables.Utang_Piutang.rows, SHEET_SPECS.Utang_Piutang, false);
      }
      if (isFirstChunk && tables.Ringkasan) {
        renderExecutiveDashboard(ss, tables.Ringkasan, tables.Dompet, tables.Per_Bulan);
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
      sanitizeSpreadsheetCell(tx.categories?.name || 'Lainnya'),
      tx.wallet_id || '',
      sanitizeSpreadsheetCell(tx.wallets?.name || walletMap.get(String(tx.wallet_id)) || tx.payment_method || 'Manual'),
      sanitizeSpreadsheetCell(tx.description || ''),
      amount,
      sanitizeSpreadsheetCell(tx.payment_method || ''),
      sanitizeSpreadsheetCell(visibleUserTags(tx.tags).join(', ')),
      tx.split_group_id || '',
      tx.created_at || '',
      extractTransactionTime(tx.tags),
    ];
  });

  const totalWalletBalance = calculatedWallets.reduce((sum, w) => sum + Number(w.current_balance || 0), 0);
  const safeEmail = sanitizeSpreadsheetCell(userEmail || '-');

  const summaryRows = [
    ['Email Akun', safeEmail],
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
    sanitizeSpreadsheetCell(w.name || ''),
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
    sanitizeSpreadsheetCell(walletMap.get(String(tr.from_wallet_id)) || ''),
    tr.to_wallet_id || '',
    sanitizeSpreadsheetCell(walletMap.get(String(tr.to_wallet_id)) || ''),
    Number(tr.amount || 0),
    sanitizeSpreadsheetCell(tr.note || ''),
    tr.created_at || '',
  ]);

  const adjustmentRows = adjustments.map((adj) => [
    adj.id,
    adj.adjustment_date || '',
    adj.wallet_id || '',
    sanitizeSpreadsheetCell(walletMap.get(String(adj.wallet_id)) || ''),
    Number(adj.expected_balance || 0),
    Number(adj.actual_balance || 0),
    Number(adj.amount || 0),
    sanitizeSpreadsheetCell(adj.reason || ''),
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
      sanitizeSpreadsheetCell(d.counterparty || ''),
      original,
      paid,
      Math.max(0, original - paid),
      d.due_date || '',
      sanitizeSpreadsheetCell(d.note || ''),
    ];
  });

  return {
    txCount: txRows.length,
    walletCount: walletRows.length,
    tables: {
      Ringkasan: {
        headers: ['Metrik', 'Nilai'],
        rows: summaryRows,
        meta: {
          userEmail: safeEmail,
          syncedAt: format(syncedAt, 'yyyy-MM-dd HH:mm:ss'),
          txCount: transactions.length,
          totalIncome,
          totalExpense,
          netCashflow: totalIncome - totalExpense,
          totalWalletBalance,
          walletCount: calculatedWallets.length,
          transferCount: transfers.length,
          debtCount: debts.length,
        },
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
          'Jam',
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
  syncMetadata = true,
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
    { syncMetadata },
  );

  return {
    txCount: built.txCount,
    walletCount: built.walletCount,
    spreadsheetName: updatedConfig.spreadsheetName,
    spreadsheetUrl: updatedConfig.spreadsheetUrl,
    lastSyncedAt: updatedConfig.lastSyncedAt,
  };
}

export const cleanNumeric = (raw) => {
  const str = String(raw ?? '').trim();
  if (!str || str === '-') return 0;
  const isParenNegative = /^\(.*\)$/.test(str);
  const cleaned = str.replace(/[^\d-]/g, '');
  if (!cleaned || cleaned === '-') return 0;
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return 0;
  return isParenNegative && num > 0 ? -num : num;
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
    const name = stripSpreadsheetFormulaEscape(String(rw.Nama || '')).trim();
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
    const catName = stripSpreadsheetFormulaEscape(String(row.Kategori || 'Lainnya')).trim() || 'Lainnya';
    const walletName = stripSpreadsheetFormulaEscape(String(row.Dompet || fallbackWallet?.name || 'Tunai')).trim();
    const description = stripSpreadsheetFormulaEscape(String(row.Deskripsi || '')).trim();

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

    const userTags = parseUserTagsInput(stripSpreadsheetFormulaEscape(String(row.Tags || '')));
    const txTime = normalizeTransactionTime(stripSpreadsheetFormulaEscape(String(row.Jam || '')));
    const tags = withReceiptTag(userTags, '', txTime);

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
      await syncAllHistoryToGoogleSheets({
        supabase,
        user,
        configOverride: config,
        syncMetadata: false,
      });
    } catch {
      // Silent background mirror; user can always view status or retry on /sheets.
    } finally {
      autoSyncInFlight = false;
    }
  }, 1800);
}
