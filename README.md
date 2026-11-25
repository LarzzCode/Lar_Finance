# Lar Finance V3.8

Lar Finance is a personal finance web application built with React 19, Vite, Tailwind CSS, and Supabase.

## Core Features

- **Authentication & Profiles**: Supabase Auth (login, register, password recovery) and per-user profile management with automatic old-avatar storage cleanup.
- **Multi-Wallet Ledger & Reconciliation**: Real-time balances across cash, bank, and e-wallet accounts, wallet transfers, timestamp-aware balance reconciliation, and per-wallet mutation views.
- **Fast Capture & Offline Queue**: Quick single or split transaction entry, Quick Inbox drafts, automation rules, and offline local queueing (`localStorage`) with automatic sync when connectivity returns.
- **Reports & Excel Backup/Restore**: Filterable cashflow reports (daily, weekly, monthly, custom date ranges, payday cycle), lazy-loaded `.xlsx` multi-sheet export, and idempotent `.xlsx`/`.csv` import/restore.
- **Planning Hub**: Monthly budgets, unified subscriptions & recurring bills, cashflow calendar, financial forecasting (protecting earmarked savings & sinking funds), spending anomaly insights, savings goals, sinking funds, debt/receivable tracking with wallet sync, net worth, money tags, and financial notes.
- **PWA Support**: Installable Progressive Web App with light and dark modes.

## Database Migrations & Security

All user-owned financial queries scope by authenticated `user_id` and paginate past PostgREST's 1,000-row limit (`fetchAllUserRows`), backed by Row Level Security (RLS) in Supabase.

Run migrations in chronological order inside `supabase/migrations/`:
1. `20260901_baseline_core_schema_and_rls.sql` (core tables: `profiles`, `wallets`, `categories`, `transactions`, `budgets`, `subscriptions`, `goals` + RLS)
2. `20260919_v31_wallet_transfers.sql`
3. `20260920_v32_recurring_transactions.sql`
4. `20260921_v35_foundation_trust_automation.sql`
5. `20260922_v36_life_finance_clarity.sql`

See `docs/SECURITY_AUDIT.md` and `supabase/rls_preflight.sql` for RLS audit checks.

## Local Development

```bash
npm install
npm run dev
```

Create a `.env` file (excluded from Git) with:

```text
VITE_SUPABASE_URL=
VITE_SUPABASE_KEY=
```

## Testing & Production Build

```bash
npm test
npm run build
```

## Production

Live app: https://lar-finance.wahidityagilar6.workers.dev/
