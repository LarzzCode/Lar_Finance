import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  calculateWalletBalances,
  extractReceiptRef,
  fetchAllUserRows,
  rupiah,
  rupiahPlain,
  setGlobalStealthMode,
  visibleUserTags,
  withReceiptTag,
} from '../src/lib/financeDataV35.js';
import { buildFinancialForecast, isBillPaidInMonth } from '../src/lib/forecastingV33.js';
import { enqueueOfflineItem, getOfflineQueue, isNetworkFailure, syncOfflineQueue } from '../src/lib/offlineQueue.js';
import { parseIndonesianReceiptText } from '../src/lib/receiptScannerV38.js';
import { buildFinancialWrapped } from '../src/lib/wrappedAnalyticsV38.js';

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
    assert.equal(parsedQris.amount, 48500);
    assert.equal(parsedQris.matchedWalletId, 'w-bca');
    assert.equal(parsedQris.suggestedCategoryId, '10');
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
