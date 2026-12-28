// Self-learning Merchant Memory & Trusted Auto-Approve helpers (Lar Finance V4.2).

export function normalizeMerchantKey(text = '') {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function shouldAutoApproveMerchant(memory, { resolvedCategoryId = null, resolvedWalletId = null } = {}) {
  return Boolean(
    memory?.auto_approve === true
    && resolvedCategoryId != null
    && resolvedWalletId != null
  );
}

export function resolveLearnedSuggestion(memory, matchedRule, categories = [], type = 'expense') {
  const isValidCat = (cid) =>
    cid != null
    && Array.isArray(categories)
    && categories.some((c) => Number(c.id) === Number(cid) && c.type === type);

  if (memory && isValidCat(memory.category_id) && (memory.auto_approve || Number(memory.hit_count || 0) >= 2)) {
    return Number(memory.category_id);
  }
  if (matchedRule && isValidCat(matchedRule.category_id)) {
    return Number(matchedRule.category_id);
  }
  if (memory && isValidCat(memory.category_id)) {
    return Number(memory.category_id);
  }
  return null;
}

export async function fetchMerchantMemories(supabase, userId) {
  if (!supabase || !userId) return { data: [], error: null };
  const { data, error } = await supabase
    .from('merchant_memory')
    .select('id, user_id, merchant_key, merchant_label, tx_type, category_id, wallet_id, hit_count, auto_approve, last_seen_at, created_at, updated_at, categories(id, name, type, icon), wallets(id, name)')
    .eq('user_id', userId)
    .order('auto_approve', { ascending: false })
    .order('hit_count', { ascending: false })
    .order('last_seen_at', { ascending: false });

  return { data: data || [], error };
}

export async function recordMerchantMemory(
  supabase,
  userId,
  {
    description = '',
    type = 'expense',
    categoryId = null,
    walletId = null,
    autoApprove = undefined,
  } = {}
) {
  if (!supabase || !userId) return { data: null, error: null };
  const label = String(description || '').trim().slice(0, 80);
  const key = normalizeMerchantKey(label);
  if (key.length < 2) return { data: null, error: null };

  const safeType = type === 'income' ? 'income' : 'expense';
  const nowIso = new Date().toISOString();

  const { data: existing, error: fetchErr } = await supabase
    .from('merchant_memory')
    .select('id, hit_count, auto_approve')
    .eq('user_id', userId)
    .eq('merchant_key', key)
    .eq('tx_type', safeType)
    .maybeSingle();

  if (fetchErr) return { data: null, error: fetchErr };

  if (existing?.id) {
    const { data, error } = await supabase
      .from('merchant_memory')
      .update({
        merchant_label: label,
        category_id: categoryId != null ? Number(categoryId) : null,
        wallet_id: walletId || null,
        hit_count: Number(existing.hit_count || 0) + 1,
        auto_approve: autoApprove === undefined ? Boolean(existing.auto_approve) : Boolean(autoApprove),
        last_seen_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', existing.id)
      .eq('user_id', userId)
      .select('id, merchant_key, merchant_label, tx_type, category_id, wallet_id, hit_count, auto_approve')
      .single();

    return { data, error };
  }

  const { data, error } = await supabase
    .from('merchant_memory')
    .insert([{
      user_id: userId,
      merchant_key: key,
      merchant_label: label,
      tx_type: safeType,
      category_id: categoryId != null ? Number(categoryId) : null,
      wallet_id: walletId || null,
      hit_count: 1,
      auto_approve: Boolean(autoApprove),
      last_seen_at: nowIso,
      updated_at: nowIso,
    }])
    .select('id, merchant_key, merchant_label, tx_type, category_id, wallet_id, hit_count, auto_approve')
    .single();

  return { data, error };
}

export async function toggleMerchantAutoApprove(supabase, userId, memoryId, enabled) {
  if (!supabase || !userId || !memoryId) return { error: new Error('Data merchant tidak lengkap') };
  const { error } = await supabase
    .from('merchant_memory')
    .update({
      auto_approve: Boolean(enabled),
      updated_at: new Date().toISOString(),
    })
    .eq('id', memoryId)
    .eq('user_id', userId);
  return { error };
}

export async function deleteMerchantMemory(supabase, userId, memoryId) {
  if (!supabase || !userId || !memoryId) return { error: new Error('Data merchant tidak lengkap') };
  const { error } = await supabase
    .from('merchant_memory')
    .delete()
    .eq('id', memoryId)
    .eq('user_id', userId);
  return { error };
}
