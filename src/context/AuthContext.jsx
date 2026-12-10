import { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { clearOfflineQueue, getOfflineQueue, syncOfflineQueue } from '../lib/offlineQueue';
import { clearLocalSheetsConfig } from '../lib/googleSheetsSyncV38';
import { clearUserIdbReceipts } from '../lib/receiptScannerV38';
import { clearLocalHabitCaches, clearLocalPresetsCache } from '../lib/habitsAndPresetsV39';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      setLoading(false);
    });

    // Keep user object reference stable when identity and sync metadata have not changed.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser((prev) => {
        const next = session?.user ?? null;
        if (!next) return null;
        if (
          prev
          && prev.id === next.id
          && prev.email === next.email
          && prev.user_metadata?.gsheets_sync?.webhookUrl === next.user_metadata?.gsheets_sync?.webhookUrl
          && prev.user_metadata?.gsheets_sync?.secretToken === next.user_metadata?.gsheets_sync?.secretToken
          && prev.user_metadata?.gsheets_sync?.autoSync === next.user_metadata?.gsheets_sync?.autoSync
        ) {
          return prev;
        }
        return next;
      });
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const signOut = async ({ confirmPrompt = false } = {}) => {
    if (confirmPrompt && typeof window !== 'undefined') {
      if (!window.confirm('Yakin ingin keluar dari Lar Finance?')) {
        return { error: null, cancelled: true };
      }
    }

    const currentUserId = user?.id;
    if (currentUserId) {
      let pending = getOfflineQueue(currentUserId);
      if (pending.length > 0 && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        try {
          const synced = await syncOfflineQueue(supabase, currentUserId);
          pending = synced.remainingCount > 0 ? getOfflineQueue(currentUserId) : [];
        } catch {
          pending = getOfflineQueue(currentUserId);
        }
      }

      if (pending.length > 0 && typeof window !== 'undefined') {
        const proceed = window.confirm(
          `Masih ada ${pending.length} antrean transaksi offline yang belum tersinkron ke server. Jika tetap keluar di perangkat ini, antrean lokal tersebut akan dibersihkan demi keamanan. Tetap keluar?`
        );
        if (!proceed) {
          return { error: null, cancelled: true };
        }
      }

      clearLocalSheetsConfig(currentUserId);
      clearLocalPresetsCache(currentUserId);
      clearLocalHabitCaches(currentUserId);
      clearOfflineQueue(currentUserId);
      await clearUserIdbReceipts(currentUserId);
    }

    const { error } = await supabase.auth.signOut();
    return { error: error || null, cancelled: false };
  };

  return (
    <AuthContext.Provider value={{ user, signOut, loading }}>
      {!loading && children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  return useContext(AuthContext);
};
