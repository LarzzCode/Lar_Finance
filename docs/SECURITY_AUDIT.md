# Lar Finance V3.9 - Security & Data Integrity Audit

Last reviewed: 2026-11-29

## Scope & Data-Safety Guarantee

This audit covers the React/Vite single-page application, edge static asset headers (`public/_headers` and `vercel.json`), spreadsheet/Excel sync pipelines, Supabase Storage bucket rules, and npm supply-chain dependencies.

No destructive SQL (`DROP TABLE`, `TRUNCATE`, `DELETE`) was added or executed against `public.transactions` or any financial table. Every security improvement preserves 100% of historical transactions, wallets, categories, Google Sheets mirrors, and receipt attachments from day one.

## Controls Enforced in Code

### 1. Edge Security Headers & Content Security Policy

Configured in both `public/_headers` (Cloudflare Workers Static Assets / Cloudflare Pages) and `vercel.json` (Vercel):

- `Content-Security-Policy`: blocks inline `<script>` injection (`script-src 'self' 'wasm-unsafe-eval' blob: https://cdn.jsdelivr.net`), restricts `connect-src` to `'self'`, `*.supabase.co` (HTTPS + WSS), `script.google.com`, `script.googleusercontent.com`, and `cdn.jsdelivr.net` (OCR worker/WASM/traineddata), sets `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`, and `form-action 'self'`.
- `X-Frame-Options: DENY` alongside `frame-ancestors 'none'` for clickjacking defense.
- `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, and `Strict-Transport-Security: max-age=31536000; includeSubDomains`.
- `Permissions-Policy: camera=(self), microphone=(), geolocation=()` so receipt camera capture works on the app's own origin while blocking third-party camera, microphone, and geolocation access.

### 2. Private Receipt Storage & Backward-Compatible Signed URLs

- New receipt uploads in `src/lib/receiptScannerV38.js` store private object references (`storage:receipts/<user_id>/<timestamp>.<ext>`) and never fall back to uploading receipts into the public `avatars` bucket.
- `resolveReceiptAttachmentUrl(ref, supabase)` generates 1-hour Signed URLs (`createSignedUrl(..., 3600)`) for both new `storage:receipts/...` references and legacy `https://.../storage/v1/object/public/receipts/...` URLs, falling back gracefully if signed URL generation is unavailable.
- `supabase/migrations/20261129_v39_harden_private_receipts_and_storage.sql` switches the `receipts` bucket to `public = false`, replaces `receipts_public_read` with owner-only `receipts_own_select` (`(storage.foldername(name))[1] = (select auth.uid())::text`), and enforces `<uid>-` filename prefix checks on `avatars` inserts, updates, and deletes.

### 3. Spreadsheet & CSV Formula Injection Protection

- `sanitizeSpreadsheetCell` in `src/lib/financeDataV35.js` prefixes string values whose leading non-whitespace character is `=`, `+`, `-`, `@`, or `|` (or raw `\t` / `\r`) with a single quote (`'`) so Google Sheets and Microsoft Excel store user descriptions, merchant names, wallet names, tags, and notes as literal text instead of executing formulas (`=IMPORTXML`, `=WEBSERVICE`, DDE pipes).
- `stripSpreadsheetFormulaEscape` reverses that escape prefix during Google Sheets restore (`src/lib/googleSheetsSyncV38.js`) and Excel/CSV import (`src/lib/excelBackupV38.js`) so deduplication signatures match existing database rows without creating duplicates.
- `importFinanceBackup` enforces a 10 MB file size cap, `.xlsx`/`.xls`/`.csv` extension check, 25,000-row ceiling, `XLSX.read(..., { cellFormula: false, cellHTML: false })`, and strips internal `receipt:` / `bill:` tags from imported rows.

### 4. Session & Shared-Device Logout Hygiene

- `AuthContext.signOut` (`src/context/AuthContext.jsx`) attempts to flush any queued offline transactions when online, prompts for confirmation before clearing if unsynced offline items still remain, then removes `lar-finance-gsheets-config:<uid>` (`clearLocalSheetsConfig`), `lar-finance-offline-queue:<uid>` (`clearOfflineQueue`), and user-scoped IndexedDB receipt blobs (`clearUserIdbReceipts`) before calling `supabase.auth.signOut()`.
- Because Google Sheets webhook settings are also stored in `auth.users.user_metadata.gsheets_sync`, logging back in automatically restores the user's Spreadsheet connection without exposing the secret token in `localStorage` after logout.

### 5. Authentication & Password Baseline

- `src/pages/LoginV3.jsx` enforces an 8-character minimum password length on new registrations and password resets (`minLength={8}`), while keeping 6-character support on sign-in (`view === 'login'`) so existing accounts are never locked out.
- Password visibility buttons expose `aria-pressed` state and 44x44 px touch targets.

### 6. Supply-Chain & Dependency Remediation

- Upgraded SheetJS `xlsx` from vulnerable `0.18.5` to official `0.20.3` (`https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`) and updated `react-router-dom`, `vite`, `postcss`, and transitive packages via `npm audit fix`, eliminating all 20 high-severity runtime/framework advisories (only 4 moderate build-time `workbox-build`/`glob` advisories remain in PWA bundling tooling, none shipped to browsers).

## Optional Database Verification Steps in Supabase SQL Editor

1. Run `supabase/rls_preflight.sql` (100% read-only `SELECT` queries) in the Supabase SQL Editor to verify that RLS is `true` across all 19 public tables and check current storage bucket policies.
2. Run `supabase/migrations/20261129_v39_harden_private_receipts_and_storage.sql` in the Supabase SQL Editor to mark the `receipts` bucket private (`public = false`) and lock `avatars` write/delete policies to each user's own `<uid>-` prefix. Zero rows in `public.transactions` are modified or deleted by this migration.
