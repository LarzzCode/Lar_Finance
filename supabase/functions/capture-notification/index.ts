import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';
import {
  findMatchingRule,
  isUnboundShortcutPlaceholder,
  matchWalletForBankApp,
  normalizeMerchantKey,
  parseBankNotification,
} from './parser.ts';

function extractTextField(value: unknown, maxLen: number): string {
  if (typeof value === 'string') return value.slice(0, maxLen);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value).slice(0, maxLen);
  if (Array.isArray(value)) {
    return value
      .map((item) => extractTextField(item, maxLen))
      .filter(Boolean)
      .join(' ')
      .slice(0, maxLen);
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    for (const key of ['name', 'title', 'body', 'text', 'content', 'message', 'value']) {
      if (obj[key] != null) {
        const extracted = extractTextField(obj[key], maxLen).trim();
        if (extracted) return extracted;
      }
    }
  }
  return '';
}

function firstTextField(candidates: unknown[], maxLen: number): string {
  for (const candidate of candidates) {
    const extracted = extractTextField(candidate, maxLen).trim();
    if (extracted) return extracted;
  }
  return '';
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-capture-key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const hashBuffer = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function formatIdrShort(amount: number, type: 'income' | 'expense'): string {
  const formatted = new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
  return `${type === 'income' ? '+' : '-'}${formatted}`;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'Gunakan metode POST' }, 405);
  }

  let payload: Record<string, unknown> = {};
  try {
    payload = await req.json();
  } catch {
    return jsonResponse({ ok: false, error: 'Body JSON tidak valid' }, 400);
  }

  const headerKey = req.headers.get('x-capture-key')?.trim() || '';
  const authHeader = req.headers.get('authorization')?.trim() || '';
  const bearerKey = authHeader.toLowerCase().startsWith('bearer lf_')
    ? authHeader.slice(7).trim()
    : '';
  const bodyKey = typeof payload.key === 'string' ? payload.key.trim() : '';
  const captureKey = bodyKey || headerKey || bearerKey;

  if (!captureKey || !captureKey.startsWith('lf_') || captureKey.length < 16) {
    return jsonResponse({ ok: false, error: 'Kunci pencatatan tidak valid atau kosong' }, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ ok: false, error: 'Konfigurasi server belum lengkap' }, 500);
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const keyHash = await sha256Hex(captureKey);
  const { data: keyRow, error: keyErr } = await supabaseAdmin
    .from('inbox_capture_keys')
    .select('id, user_id, capture_count, is_active')
    .eq('key_hash', keyHash)
    .eq('is_active', true)
    .maybeSingle();

  if (keyErr) {
    console.error('capture-notification key lookup error:', keyErr.message);
    return jsonResponse({ ok: false, error: 'Gagal memverifikasi kunci' }, 500);
  }

  if (!keyRow || !keyRow.user_id) {
    return jsonResponse({ ok: false, error: 'Kunci pencatatan tidak aktif atau salah' }, 401);
  }

  const app = firstTextField(
    [payload.app, payload.source_app, payload.app_name, payload.appName],
    100,
  );
  const rawTitle = firstTextField([payload.title, payload.heading], 240);
  const subtitle = firstTextField([payload.subtitle], 120);
  const title = (subtitle && !rawTitle.toLowerCase().includes(subtitle.toLowerCase())
    ? `${rawTitle} ${subtitle}`.trim()
    : rawTitle).slice(0, 240);
  const body = firstTextField(
    [payload.body, payload.text, payload.message, payload.content, payload.notification],
    1500,
  );
  const dryRun = Boolean(payload.dry_run);

  const now = new Date();
  const parsed = parseBankNotification({ app, title, body, now });

  if (parsed.ignored || !parsed.amount || !parsed.type || !parsed.description) {
    const misconfiguredVariables = isUnboundShortcutPlaceholder({ app, title, body });
    if (!dryRun) {
      await supabaseAdmin
        .from('inbox_capture_keys')
        .update({
          last_used_at: now.toISOString(),
          updated_at: now.toISOString(),
        })
        .eq('id', keyRow.id)
        .eq('user_id', String(keyRow.user_id));
    }
    console.warn(
      'capture-notification ignored:',
      misconfiguredVariables ? 'unbound_shortcut_variables' : (parsed.reason || 'non_transaction'),
    );
    return jsonResponse({
      ok: true,
      ignored: true,
      misconfigured_variables: misconfiguredVariables,
      reason: misconfiguredVariables
        ? 'Field app/title/body masih berupa teks biasa ("App"/"Title"/"Body"), bukan variabel biru Shortcut Input di Apple Shortcuts.'
        : (parsed.reason || 'Notifikasi bukan transaksi keuangan'),
    });
  }

  if (dryRun) {
    return jsonResponse({
      ok: true,
      dry_run: true,
      parsed: {
        type: parsed.type,
        amount: parsed.amount,
        description: parsed.description,
        bankLabel: parsed.bankLabel,
        sourceApp: parsed.sourceApp,
        tags: parsed.tags,
        transactionDate: parsed.transactionDate,
        display: `${parsed.description} · ${formatIdrShort(parsed.amount, parsed.type)}`,
      },
    });
  }

  const userId = String(keyRow.user_id);
  const merchantKey = normalizeMerchantKey(parsed.description);

  // Deduplicate identical notifications within the same 5-minute window
  const fiveMinBucket = Math.floor(now.getTime() / (5 * 60 * 1000));
  const dedupeSource = `${userId}|${parsed.bankKey}|${parsed.type}|${parsed.amount}|${parsed.description.toLowerCase()}|${fiveMinBucket}`;
  const dedupeHash = await sha256Hex(dedupeSource);

  const [walletRes, ruleRes, categoryRes, memoryRes] = await Promise.all([
    supabaseAdmin.from('wallets').select('id, name').eq('user_id', userId).order('created_at'),
    supabaseAdmin
      .from('category_rules')
      .select('category_id, wallet_id, match_value, match_operator, transaction_type, priority, is_active')
      .eq('user_id', userId)
      .eq('is_active', true)
      .order('priority'),
    supabaseAdmin
      .from('categories')
      .select('id, type')
      .or(`user_id.eq.${userId},user_id.is.null`),
    merchantKey.length >= 2
      ? supabaseAdmin
        .from('merchant_memory')
        .select('id, merchant_key, category_id, wallet_id, hit_count, auto_approve')
        .eq('user_id', userId)
        .eq('merchant_key', merchantKey)
        .eq('tx_type', parsed.type)
        .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  const wallets = (walletRes.data || []) as Array<{ id: string; name: string | null }>;
  const rules = (ruleRes.data || []) as Array<{
    category_id: number | null;
    wallet_id: string | null;
    match_value: string;
    match_operator: string;
    transaction_type: string;
    priority: number;
    is_active: boolean;
  }>;
  const categories = (categoryRes.data || []) as Array<{ id: number; type: string }>;
  const memory = memoryRes.data as {
    id: string;
    merchant_key: string;
    category_id: number | null;
    wallet_id: string | null;
    hit_count: number;
    auto_approve: boolean;
  } | null;

  const matchedRule = findMatchingRule(rules, {
    type: parsed.type,
    description: `${parsed.description} ${title} ${body}`,
  });

  const isValidWallet = (wid: string | null | undefined) =>
    Boolean(wid && wallets.some((w) => String(w.id) === String(wid)));
  const isValidCategory = (cid: number | null | undefined) =>
    Boolean(cid != null && categories.some((c) => Number(c.id) === Number(cid) && c.type === parsed.type));

  const matchedWalletId = matchWalletForBankApp(wallets, app || parsed.sourceApp || '', `${title} ${body}`)
    || (isValidWallet(matchedRule?.wallet_id) ? matchedRule!.wallet_id : null)
    || (isValidWallet(memory?.wallet_id) ? memory!.wallet_id : null);

  let matchedCategoryId: number | null = null;
  if (memory && isValidCategory(memory.category_id) && (memory.auto_approve || Number(memory.hit_count || 0) >= 2)) {
    matchedCategoryId = Number(memory.category_id);
  } else if (isValidCategory(matchedRule?.category_id)) {
    matchedCategoryId = Number(matchedRule!.category_id);
  } else if (memory && isValidCategory(memory.category_id)) {
    matchedCategoryId = Number(memory.category_id);
  }

  const walletName = wallets.find((w) => String(w.id) === String(matchedWalletId))?.name || null;

  // Trusted Auto-Approve fast path: insert directly into transactions
  if (memory?.auto_approve === true && matchedCategoryId != null && matchedWalletId != null) {
    const fiveMinAgoIso = new Date(now.getTime() - 5 * 60 * 1000).toISOString();
    const { data: existingTx } = await supabaseAdmin
      .from('transactions')
      .select('id')
      .eq('user_id', userId)
      .eq('amount', parsed.amount)
      .eq('description', parsed.description)
      .eq('transaction_date', parsed.transactionDate)
      .gte('created_at', fiveMinAgoIso)
      .limit(1);

    if (existingTx && existingTx.length > 0) {
      return jsonResponse({
        ok: true,
        duplicate: true,
        auto_approved: true,
        message: 'Transaksi serupa baru saja dicatat otomatis (anti-duplikat)',
      });
    }

    const approvedTags = [...new Set([...(parsed.tags || ['auto']), 'auto-approved'])];
    const { data: txRow, error: txErr } = await supabaseAdmin
      .from('transactions')
      .insert([{
        user_id: userId,
        category_id: matchedCategoryId,
        wallet_id: matchedWalletId,
        amount: parsed.amount,
        transaction_date: parsed.transactionDate,
        description: parsed.description,
        payment_method: walletName || parsed.bankLabel || 'Auto',
        tags: approvedTags,
      }])
      .select('id')
      .single();

    if (txErr) {
      console.error('capture-notification auto-approve insert error:', txErr.message);
      return jsonResponse({ ok: false, error: 'Gagal mencatat otomatis ke cashflow' }, 500);
    }

    await Promise.all([
      supabaseAdmin
        .from('merchant_memory')
        .update({
          hit_count: Number(memory.hit_count || 0) + 1,
          last_seen_at: now.toISOString(),
          updated_at: now.toISOString(),
        })
        .eq('id', memory.id)
        .eq('user_id', userId),
      supabaseAdmin
        .from('inbox_capture_keys')
        .update({
          last_used_at: now.toISOString(),
          capture_count: Number(keyRow.capture_count || 0) + 1,
          updated_at: now.toISOString(),
        })
        .eq('id', keyRow.id)
        .eq('user_id', userId),
    ]);

    return jsonResponse({
      ok: true,
      captured: true,
      auto_approved: true,
      transaction_id: txRow?.id,
      display: `${parsed.description} · ${formatIdrShort(parsed.amount, parsed.type)}`,
      parsed: {
        type: parsed.type,
        amount: parsed.amount,
        description: parsed.description,
        bankLabel: parsed.bankLabel,
        walletName,
        tags: approvedTags,
      },
    });
  }

  const { data: inserted, error: insertErr } = await supabaseAdmin
    .from('transaction_inbox')
    .insert([{
      user_id: userId,
      type: parsed.type,
      amount: parsed.amount,
      transaction_date: parsed.transactionDate,
      description: parsed.description,
      wallet_id: matchedWalletId,
      suggested_category_id: matchedCategoryId,
      tags: parsed.tags || ['auto'],
      source_app: (parsed.sourceApp || app || 'Bank').slice(0, 80),
      raw_title: title || null,
      raw_body: body || null,
      dedupe_hash: dedupeHash,
      captured_at: now.toISOString(),
    }])
    .select('id')
    .single();

  if (insertErr) {
    if (insertErr.code === '23505') {
      return jsonResponse({
        ok: true,
        duplicate: true,
        message: 'Notifikasi serupa baru saja diterima (anti-duplikat)',
      });
    }
    console.error('capture-notification insert error:', insertErr.message);
    return jsonResponse({ ok: false, error: 'Gagal menyimpan ke Kotak Masuk' }, 500);
  }

  await supabaseAdmin
    .from('inbox_capture_keys')
    .update({
      last_used_at: now.toISOString(),
      capture_count: Number(keyRow.capture_count || 0) + 1,
      updated_at: now.toISOString(),
    })
    .eq('id', keyRow.id)
    .eq('user_id', userId);

  return jsonResponse({
    ok: true,
    captured: true,
    auto_approved: false,
    inbox_id: inserted?.id,
    display: `${parsed.description} · ${formatIdrShort(parsed.amount, parsed.type)}`,
    parsed: {
      type: parsed.type,
      amount: parsed.amount,
      description: parsed.description,
      bankLabel: parsed.bankLabel,
      walletName,
      tags: parsed.tags,
    },
  });
});
