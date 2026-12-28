# Lar Finance V4.3

Lar Finance is a personal finance web application built with React 19, Vite, Tailwind CSS, and Supabase.

## Core Features

- **V4.3 Time-Machine Wealth Scrubber, Transfer Pair Detector & Liquid Glass Jars**: Touch-and-scrub **Apple Stocks-style Wealth Timeline** on Beranda & Laporan (`?date=` deep-link, rolling balance anchor safe with reconciliations, largest daily transaction card), **Auto-Detect Transfer/Top-Up Pair** inside Kotak Masuk & Dynamic Island (anti double-count with admin fee detection `Rp500–Rp6.500` and atomic `SECURITY INVOKER` RPC `confirm_inbox_transfer_pair`), **Liquid-Fill Glass Jars** with dual-layer SVG waves on Tabungan & Sinking Funds, plus **Budget Burn-Rate Gauge & Safe-to-Spend Hari Ini**.
- **V4.2 iOS Fluid Motion, Apple Wallet 3D Stack & Trusted Auto-Approve**: 3D stacked wallet card deck on Beranda with quick actions & active wallet mutations, floating Dynamic Island live-activity pill (Realtime `transaction_inbox` & auto-approved `transactions` alerts), iOS long-press "Peek & Pop" context menu, slot-machine rolling digits (`AnimatedNumberV40`), **Transaction Detail Dialog** on click (with Edit, Duplikat, and Hapus buttons), and **Self-Learning Merchant Memory & Trusted Auto-Approve** (`merchant_memory` table + `confirm_inbox_item` v2 RPC + `capture-notification` v3 fast path).
- **V4.1 Auto-Capture Bank/QRIS & Visual Analytics**: Webhook-backed auto-capture (`/auto-capture`) with per-user hashed `lf_...` capture keys, Supabase Edge Function (`capture-notification`), Indonesian bank/e-wallet parser (QRIS, VA, transfer, OTP/promo noise filter, anti-duplikat), Realtime Beranda queue banner & Quick Confirm Sheet with category icon grid, plus tabbed Visual Analytics Studio on `/rekap` featuring an **Interactive SVG Donut Chart (click-to-filter)** and a **Cashflow Sankey Flow Diagram** (`Sumber Pemasukan → Dompet → Pengeluaran & Sisa`).
- **V4.0 UI & Power Workflows**: Global Command Palette (`⌘K` / `Ctrl+K`), safe inline expression calculator (`15k+5k`, `×`, `÷`) with quick amount chips on `/input`, customizable Dashboard layout with 7-day sparkline & top category breakdown, Appearance & Liquid Glass Studio (System/Light/Dark, 5 palettes including AMOLED Black, compact density, reduced-blur mode), executive virtual wallet cards with portfolio allocation bar and slide-over mutation drawer, swipeable report rows (Duplicate / Trash), sticky summary bar, animated numbers, and frosted glass shimmer skeletons.
- **Authentication & Profiles**: Supabase Auth (login, register, password recovery) and per-user profile management with automatic old-avatar storage cleanup.
- **Multi-Wallet Ledger & Reconciliation**: Real-time balances across cash, bank, and e-wallet accounts, wallet transfers, timestamp-aware balance reconciliation, and per-wallet mutation views.
- **Receipt & QRIS OCR Scanner**: Upload, drag-and-drop, or paste (`Ctrl+V`) shopping receipts and QRIS/transfer screenshots to extract total amount, date, merchant, wallet, and itemized lines directly into Split Transaction, with compressed WebP receipt attachments.
- **Financial Wrapped & Global Stealth Mode**: Five-slide interactive monthly or payday-cycle financial review with downloadable PNG summary cards, paired with 1-click global Stealth Mode (or keyboard shortcut `B`) to mask currency values across every screen.
- **Fast Capture & Offline Queue**: Quick single or split transaction entry, 1-click Quick Presets, daily logging streak reminder, Quick Inbox drafts, automation rules, and offline local queueing (`localStorage`) with automatic sync when connectivity returns.
- **Reports & Excel Backup/Restore**: Filterable cashflow reports (daily, weekly, monthly, custom date ranges, payday cycle), lazy-loaded `.xlsx` multi-sheet export, and idempotent `.xlsx`/`.csv` import/restore.
- **Google Spreadsheet Full-History Mirror & Restore**: Live mirror (`/sheets`) to a user-owned Google Spreadsheet via Google Apps Script Web App (`Code.gs`), syncing 100% of historical transactions from day one plus wallets, monthly rollups, transfers, reconciliations, and debts, with 1-click idempotent restore and a ready-to-use GitHub Actions Supabase keep-alive template (`docs/supabase-keepalive.yml`).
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
6. `20261126_v38_receipts_storage.sql` (storage bucket & RLS policies for compressed receipt attachments)
7. `20261129_v39_harden_private_receipts_and_storage.sql`
8. `20261228_v41_auto_capture_inbox.sql` (`inbox_capture_keys`, additive `transaction_inbox` fields, Realtime, `confirm_inbox_item` RPC)
9. `20261228_v42_merchant_memory_auto_approve.sql` (`merchant_memory`, Realtime `transactions`, `confirm_inbox_item` 8-arg RPC with `p_trust_merchant`)
10. `20261228_v43_inbox_transfer_pair_rpc.sql` (atomic `SECURITY INVOKER` `confirm_inbox_transfer_pair` RPC with optional admin fee expense)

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
