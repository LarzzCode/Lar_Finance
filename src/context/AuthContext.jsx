import { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // 1. Cek sesi saat aplikasi dibuka
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      setLoading(false);
    });

    // 2. Pantau perubahan (Login/Logout) tanpa mengganti referensi objek saat sesi tidak berubah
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

  // Fungsi Logout
  const signOut = async () => {
    await supabase.auth.signOut();
  };

  return (
    <AuthContext.Provider value={{ user, signOut, loading }}>
      {!loading && children}
    </AuthContext.Provider>
  );
};

// Custom Hook agar mudah dipanggil
export const useAuth = () => {
  return useContext(AuthContext);
};