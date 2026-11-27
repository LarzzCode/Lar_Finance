import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { getOfflineQueue, OFFLINE_QUEUE_EVENT, syncOfflineQueue } from '../lib/offlineQueue';
import { triggerAutoSheetsSync } from '../lib/googleSheetsSyncV38';

export default function NetworkStatus() {
  const { user } = useAuth();
  const [online, setOnline] = useState(() => navigator.onLine);
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);

  const refreshQueueCount = useCallback(() => {
    if (!user?.id) {
      setPendingCount(0);
      return;
    }
    const queue = getOfflineQueue(user.id);
    const rowCount = queue.reduce((sum, entry) => sum + (entry.rows?.length || 0), 0);
    setPendingCount(rowCount);
  }, [user?.id]);

  const runSync = useCallback(async () => {
    if (!user?.id || !navigator.onLine || syncing) return;
    const queue = getOfflineQueue(user.id);
    if (!queue.length) return;

    setSyncing(true);
    try {
      const { syncedCount, remainingCount } = await syncOfflineQueue(supabase, user.id);
      setPendingCount(remainingCount);
      if (syncedCount > 0) {
        toast.success(`Koneksi pulih · ${syncedCount} transaksi offline berhasil disinkronkan`);
        triggerAutoSheetsSync(supabase, user);
      }
    } finally {
      setSyncing(false);
    }
  }, [user, syncing]);

  useEffect(() => {
    refreshQueueCount();
  }, [refreshQueueCount]);

  useEffect(() => {
    const goOnline = () => {
      setOnline(true);
      runSync();
    };
    const goOffline = () => setOnline(false);

    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    window.addEventListener(OFFLINE_QUEUE_EVENT, refreshQueueCount);

    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
      window.removeEventListener(OFFLINE_QUEUE_EVENT, refreshQueueCount);
    };
  }, [refreshQueueCount, runSync]);

  useEffect(() => {
    if (online && pendingCount > 0) {
      runSync();
    }
  }, [online, pendingCount, runSync]);

  if (online && pendingCount === 0) return null;

  return (
    <div className="fixed z-[95] top-3 left-1/2 -translate-x-1/2 rounded-2xl bg-amber-600 text-white shadow-xl px-4 py-2.5 text-xs font-semibold inline-flex items-center gap-2.5 max-w-[92vw]">
      {online ? (
        <>
          <RefreshCw size={14} className={syncing ? 'animate-spin shrink-0' : 'shrink-0'} />
          <span className="truncate">
            {syncing ? `Menyinkronkan ${pendingCount} transaksi offline…` : `${pendingCount} transaksi di antrean lokal`}
          </span>
          {!syncing && (
            <button
              type="button"
              onClick={runSync}
              className="underline font-semibold shrink-0 ml-1"
            >
              Sinkronkan
            </button>
          )}
        </>
      ) : (
        <>
          <WifiOff size={15} className="shrink-0" />
          <span className="truncate">
            Offline · {pendingCount > 0 ? `${pendingCount} transaksi tersimpan di antrean lokal` : 'pencatatan baru otomatis masuk antrean lokal'}
          </span>
        </>
      )}
    </div>
  );
}
