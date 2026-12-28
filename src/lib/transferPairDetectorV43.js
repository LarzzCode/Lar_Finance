// Pure helpers for auto-detecting transfer/top-up pairs inside transaction_inbox (Lar Finance V4.3).

const STANDARD_ID_ADMIN_FEES = new Set([500, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 6500]);

const TRANSFER_KEYWORD_RE =
  /\b(top\s*up|topup|isi\s*saldo|transfer|trf|bi-?fast|pindah\s*dana|virtual\s*account|gopay|ovo|dana|shopeepay|seabank|jago|blu)\b/i;

function getItemTimestampMs(item) {
  const raw = item?.captured_at || item?.created_at;
  if (!raw) return null;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function getItemText(item) {
  return [item?.source_app, item?.description, item?.raw_title, item?.raw_body]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function normalizeToken(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function pickDefaultAdminFeeCategoryId(categories = []) {
  const expenses = (Array.isArray(categories) ? categories : []).filter((c) => c?.type === 'expense');
  if (expenses.length === 0) return '';
  const preferred = expenses.find((c) => /admin|biaya|bank|lainnya|other/i.test(String(c.name || '')));
  return String((preferred || expenses[0]).id);
}

export function detectInboxTransferPairs(
  items = [],
  wallets = [],
  { windowMinutes = 20, maxAdminFee = 6500 } = {}
) {
  const list = Array.isArray(items) ? items : [];
  const walletList = Array.isArray(wallets) ? wallets : [];
  const walletNameMap = new Map(walletList.map((w) => [String(w.id), normalizeToken(w.name)]));

  const expenses = list.filter((it) => it?.id && it.type === 'expense' && Number(it.amount) > 0);
  const incomes = list.filter((it) => it?.id && it.type === 'income' && Number(it.amount) > 0);

  const maxWindowMs = Math.max(1, Number(windowMinutes || 20)) * 60 * 1000;
  const candidates = [];

  for (const outgoing of expenses) {
    const outAmt = Number(outgoing.amount);
    const outTs = getItemTimestampMs(outgoing);
    const outText = getItemText(outgoing);
    const outApp = normalizeToken(outgoing.source_app);
    const outWalletId = outgoing.wallet_id ? String(outgoing.wallet_id) : '';
    const outWalletName = outWalletId ? walletNameMap.get(outWalletId) || '' : '';

    for (const incoming of incomes) {
      if (String(outgoing.id) === String(incoming.id)) continue;

      const inAmt = Number(incoming.amount);
      const fee = Math.round(outAmt - inAmt);

      if (fee < 0 || fee > maxAdminFee) continue;
      if (fee > 0 && inAmt < 5000) continue;

      const inWalletId = incoming.wallet_id ? String(incoming.wallet_id) : '';
      const inWalletName = inWalletId ? walletNameMap.get(inWalletId) || '' : '';
      const inApp = normalizeToken(incoming.source_app);
      const inText = getItemText(incoming);

      const distinctResolvedWallets = Boolean(outWalletId && inWalletId && outWalletId !== inWalletId);
      if (outWalletId && inWalletId && outWalletId === inWalletId) continue;

      const hasKeyword = TRANSFER_KEYWORD_RE.test(outText) || TRANSFER_KEYWORD_RE.test(inText);
      const distinctSourceApps = Boolean(outApp && inApp && outApp !== inApp);

      if (!distinctResolvedWallets && !distinctSourceApps && !hasKeyword) {
        continue;
      }

      const inTs = getItemTimestampMs(incoming);
      let timeDiffSeconds = null;
      let timeScore = 0;

      if (outTs != null && inTs != null) {
        const diffMs = Math.abs(outTs - inTs);
        if (diffMs > maxWindowMs) continue;
        timeDiffSeconds = Math.round(diffMs / 1000);
        if (diffMs <= 3 * 60 * 1000) timeScore = 30;
        else if (diffMs <= 10 * 60 * 1000) timeScore = 22;
        else timeScore = 12;
      } else {
        const sameDate = Boolean(outgoing.transaction_date && incoming.transaction_date && outgoing.transaction_date === incoming.transaction_date);
        if (!sameDate || !(fee === 0 || hasKeyword)) continue;
        timeScore = 12;
      }

      let score = timeScore;
      if (fee === 0) score += 45;
      else if (STANDARD_ID_ADMIN_FEES.has(fee)) score += 38;
      else score += 25;

      if (hasKeyword) score += 20;
      if (distinctResolvedWallets) score += 15;

      const crossMention =
        (inWalletName && inWalletName.length >= 3 && outText.includes(inWalletName))
        || (outWalletName && outWalletName.length >= 3 && inText.includes(outWalletName))
        || (inApp && inApp.length >= 3 && outText.includes(inApp))
        || (outApp && outApp.length >= 3 && inText.includes(outApp));
      if (crossMention) score += 20;

      if (score < 55) continue;

      const outLabel = outgoing.source_app || walletList.find((w) => String(w.id) === outWalletId)?.name || 'Dompet asal';
      const inLabel = incoming.source_app || walletList.find((w) => String(w.id) === inWalletId)?.name || 'Dompet tujuan';
      const note = fee > 0
        ? `Top-up/transfer ${outLabel} → ${inLabel} (admin ${fee})`
        : `Transfer ${outLabel} → ${inLabel}`;

      candidates.push({
        id: `${outgoing.id}__${incoming.id}`,
        outgoing,
        incoming,
        fromWalletId: outWalletId,
        toWalletId: inWalletId,
        transferAmount: inAmt,
        adminFee: fee,
        transferDate: incoming.transaction_date || outgoing.transaction_date || '',
        timeDiffSeconds,
        confidence: Math.min(99, score),
        note,
        _score: score,
      });
    }
  }

  candidates.sort((a, b) => {
    if (b._score !== a._score) return b._score - a._score;
    return (a.timeDiffSeconds ?? 999999) - (b.timeDiffSeconds ?? 999999);
  });

  const usedIds = new Set();
  const pairs = [];
  for (const candidate of candidates) {
    const outKey = String(candidate.outgoing.id);
    const inKey = String(candidate.incoming.id);
    if (usedIds.has(outKey) || usedIds.has(inKey)) continue;
    usedIds.add(outKey);
    usedIds.add(inKey);
    const { _score, ...cleanPair } = candidate;
    void _score;
    pairs.push(cleanPair);
  }

  return pairs;
}

export function partitionInboxWithPairs(items = [], wallets = [], dismissedPairIds = new Set()) {
  const list = Array.isArray(items) ? items : [];
  const dismissed = dismissedPairIds instanceof Set ? dismissedPairIds : new Set(dismissedPairIds || []);
  const pairs = detectInboxTransferPairs(list, wallets);
  const activePairs = pairs.filter((pair) => !dismissed.has(pair.id));

  const pairedItemIds = new Set();
  for (const pair of activePairs) {
    pairedItemIds.add(String(pair.outgoing.id));
    pairedItemIds.add(String(pair.incoming.id));
  }

  const standaloneItems = list.filter((item) => !pairedItemIds.has(String(item.id)));

  return {
    pairs,
    activePairs,
    pairedItemIds,
    standaloneItems,
  };
}
