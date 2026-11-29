const queueStorageKey = (userId) => `lar-finance-offline-queue:${userId}`;
export const OFFLINE_QUEUE_EVENT = 'larfinance:offline-queue-updated';

const notifyQueueChange = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_EVENT));
  }
};

export function getOfflineQueue(userId) {
  if (!userId || typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(queueStorageKey(userId));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function clearOfflineQueue(userId) {
  if (!userId || typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(queueStorageKey(userId));
    notifyQueueChange();
  } catch {
    // Ignore storage restrictions
  }
}

function saveOfflineQueue(userId, items) {
  if (!userId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(queueStorageKey(userId), JSON.stringify(items));
    notifyQueueChange();
  } catch {
    // Ignore storage quota errors
  }
}

export function isNetworkFailure(error) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const msg = String(error?.message || error || '').toLowerCase();
  return (
    msg.includes('failed to fetch')
    || msg.includes('networkerror')
    || msg.includes('load failed')
    || msg.includes('network request failed')
  );
}

export function enqueueOfflineItem(userId, { targetTable = 'transactions', rows = [] }) {
  if (!userId || !rows.length) return 0;
  const current = getOfflineQueue(userId);
  const entry = {
    queueId: typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    targetTable,
    rows,
    queuedAt: new Date().toISOString(),
  };
  const next = [...current, entry];
  saveOfflineQueue(userId, next);
  return next.length;
}

export async function syncOfflineQueue(supabase, userId) {
  if (!userId) return { syncedCount: 0, remainingCount: 0 };
  const queue = getOfflineQueue(userId);
  if (!queue.length) return { syncedCount: 0, remainingCount: 0 };

  const remaining = [];
  let syncedCount = 0;

  for (const item of queue) {
    const table = item.targetTable === 'transaction_inbox' ? 'transaction_inbox' : 'transactions';
    const { error } = await supabase.from(table).insert(item.rows);
    if (error) {
      remaining.push(item);
      if (isNetworkFailure(error)) break;
    } else {
      syncedCount += item.rows.length;
    }
  }

  // Keep any unvisited items if we broke out early due to offline state
  const processedIds = new Set(remaining.map((r) => r.queueId));
  const visitedCount = syncedCount > 0 || remaining.length > 0
    ? queue.findIndex((q) => q.queueId === remaining[0]?.queueId)
    : 0;
  if (remaining.length > 0 && visitedCount >= 0) {
    for (let i = 0; i < queue.length; i += 1) {
      const candidate = queue[i];
      if (!processedIds.has(candidate.queueId) && i > visitedCount) {
        remaining.push(candidate);
      }
    }
  }

  saveOfflineQueue(userId, remaining);
  return { syncedCount, remainingCount: remaining.length };
}
