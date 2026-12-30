// In-memory per-user tab snapshot & measured height cache (Lar Finance V4.3).
// Deliberately memory-only (no localStorage/IndexedDB) so sensitive financial data never persists across reloads.

const tabDataCache = new Map();
const tabHeightCache = new Map();

export function getTabCache(tabKey, userId) {
  if (!tabKey || !userId) return null;
  const entry = tabDataCache.get(String(tabKey));
  if (!entry || entry.userId !== String(userId)) return null;
  return entry.data ?? null;
}

export function setTabCache(tabKey, userId, data) {
  if (!tabKey || !userId) return;
  tabDataCache.set(String(tabKey), {
    userId: String(userId),
    data,
  });
}

export function getTabHeight(pathname) {
  if (!pathname) return 0;
  const value = tabHeightCache.get(String(pathname));
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function setTabHeight(pathname, height) {
  if (!pathname) return;
  const numeric = Number(height);
  if (!Number.isFinite(numeric) || numeric <= 0) return;
  tabHeightCache.set(String(pathname), Math.round(numeric));
}

export function invalidateTabDataCache() {
  tabDataCache.clear();
}

export function clearAllTabCaches() {
  tabDataCache.clear();
  tabHeightCache.clear();
}
