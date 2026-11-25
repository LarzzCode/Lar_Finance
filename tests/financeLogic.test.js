import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { calculateWalletBalances, fetchAllUserRows } from '../src/lib/financeDataV35.js';
import { buildFinancialForecast, isBillPaidInMonth } from '../src/lib/forecastingV33.js';
import { enqueueOfflineItem, getOfflineQueue, isNetworkFailure, syncOfflineQueue } from '../src/lib/offlineQueue.js';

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
