import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Camera,
  Check,
  FileSpreadsheet,
  Gauge,
  LogOut,
  Mail,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  Save,
  ShieldCheck,
  Smartphone,
  ChevronRight,
  Sun,
  UserRound,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { fetchActiveCaptureKey } from '../lib/autoCaptureV41';
import { loadSheetsConfig } from '../lib/googleSheetsSyncV38';
import { ACCENT_PRESETS } from '../lib/uiEnhancementsV40';

const extractOwnAvatarPath = (publicUrl, userId) => {
  if (!publicUrl || !userId) return null;
  const marker = '/storage/v1/object/public/avatars/';
  const idx = publicUrl.indexOf(marker);
  if (idx === -1) return null;
  const objectPath = decodeURIComponent(publicUrl.slice(idx + marker.length).split('?')[0]);
  return objectPath.startsWith(`${userId}-`) ? objectPath : null;
};

export default function ProfileV3() {
  const { user, signOut } = useAuth();
  const {
    isDark,
    mode,
    accent,
    density,
    reducedBlur,
    setMode,
    setAccent,
    setDensity,
    setReducedBlur,
    resetAppearance,
  } = useTheme();
  const [loading, setLoading] = useState(true);
  const [fullName, setFullName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [captureKeyInfo, setCaptureKeyInfo] = useState(null);

  useEffect(() => {
    const getProfile = async () => {
      try {
        setLoading(true);
        const [profileRes, keyRes] = await Promise.all([
          supabase.from('profiles').select('full_name, avatar_url').eq('id', user.id).single(),
          fetchActiveCaptureKey(supabase, user.id),
        ]);
        if (profileRes.error && profileRes.error.code !== 'PGRST116') throw profileRes.error;
        if (profileRes.data) {
          setFullName(profileRes.data.full_name || '');
          setAvatarUrl(profileRes.data.avatar_url || null);
        }
        if (!keyRes.error) setCaptureKeyInfo(keyRes.data || null);
      } catch (error) {
        console.error('Profile error:', error.message);
      } finally {
        setLoading(false);
      }
    };
    if (user) getProfile();
  }, [user]);

  const updateProfile = async (name, avatar, silent = false) => {
    try {
      setLoading(true);
      const { error } = await supabase.from('profiles').upsert({ id: user.id, full_name: name, avatar_url: avatar, updated_at: new Date() });
      if (error) throw error;
      if (!silent) toast.success('Profil diperbarui');
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  };

  const uploadAvatar = async (event) => {
    try {
      setUploading(true);
      const file = event.target.files?.[0];
      if (!file) return;
      if (!file.type.startsWith('image/')) throw new Error('File harus berupa gambar');
      if (file.size > 5 * 1024 * 1024) throw new Error('Ukuran foto maksimal 5 MB');

      const previousObjectPath = extractOwnAvatarPath(avatarUrl, user.id);
      const fileExt = file.name.split('.').pop();
      const fileName = `${user.id}-${Date.now()}.${fileExt}`;
      const { error: uploadError } = await supabase.storage.from('avatars').upload(fileName, file);
      if (uploadError) throw uploadError;
      const { data } = supabase.storage.from('avatars').getPublicUrl(fileName);
      setAvatarUrl(data.publicUrl);
      await updateProfile(fullName, data.publicUrl, true);

      if (previousObjectPath && previousObjectPath !== fileName) {
        await supabase.storage.from('avatars').remove([previousObjectPath]);
      }

      toast.success('Foto profil diperbarui');
    } catch (error) {
      toast.error(`Gagal upload: ${error.message}`);
    } finally {
      setUploading(false);
    }
  };

  const handleSelectAccent = (presetId) => {
    setAccent(presetId);
    if (presetId === 'amoled' && !isDark) {
      setMode('dark');
      toast.success('AMOLED Black aktif (Mode Gelap)', { id: 'lf-appearance-toast' });
    }
  };

  const handleResetAppearance = () => {
    resetAppearance();
    toast.success('Tampilan dikembalikan ke default', { id: 'lf-appearance-toast' });
  };

  const handleLogout = async () => {
    const { error, cancelled } = await signOut({ confirmPrompt: true });
    if (cancelled) return;
    if (error) toast.error(error.message);
  };

  const defaultAvatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(fullName || 'User')}&background=0F172A&color=fff&size=256`;
  const sheetsConfig = loadSheetsConfig(user);
  const sheetsConnected = Boolean(sheetsConfig.webhookUrl && sheetsConfig.lastSyncedAt);

  return (
    <main className="min-h-screen pb-32 md:pb-16 md:pt-28 text-slate-900 dark:text-slate-100">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-7 md:pt-6">
        <header className="mb-7 md:mb-9">
          <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400 mb-2">Account & Appearance</p>
          <h1 className="text-[2rem] md:text-[2.7rem] leading-tight font-semibold tracking-[-0.04em]">Profil & tampilan</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">Kelola identitas akun dan sesuaikan nuansa kaca Liquid Glass tanpa menyentuh data transaksi.</p>
        </header>

        <div className="grid lg:grid-cols-[.78fr_1.22fr] gap-5 lg:gap-7 items-start">
          <section className="liquid-nav rounded-[2.3rem] p-6 md:p-7 overflow-hidden relative">
            <div className="relative">
              <div className="relative w-28 h-28 mx-auto lg:mx-0">
                <div className="w-full h-full rounded-[2rem] bg-white/70 dark:bg-white/[.06] p-1.5 shadow-xl">
                  <img src={avatarUrl || defaultAvatar} alt="Foto profil akun" width="112" height="112" className="w-full h-full object-cover rounded-[1.65rem] bg-slate-200" />
                </div>
                <div className="lf-file-trigger absolute -right-2 -bottom-2 w-11 h-11 rounded-2xl liquid-primary text-white flex items-center justify-center shadow-lg" title="Ganti foto profil">
                  <input type="file" className="lf-file-overlay-input border-0" accept="image/*" onChange={uploadAvatar} disabled={uploading} aria-label="Upload foto profil" />
                  <Camera size={17} aria-hidden="true" />
                </div>
              </div>

              <div className="mt-5 text-center lg:text-left">
                <p className="text-xl font-semibold">{fullName || 'Pengguna Lar Finance'}</p>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 break-all">{user?.email}</p>
              </div>

              <div className="grid grid-cols-2 gap-3 mt-6 pt-5 border-t border-slate-200/70 dark:border-white/10">
                <div>
                  <ShieldCheck size={17} className="text-emerald-600 dark:text-emerald-400 mb-1.5" aria-hidden="true" />
                  <p className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400">Session</p>
                  <p className="text-xs font-semibold mt-0.5">Supabase Auth</p>
                </div>
                <div>
                  <Mail size={17} className="text-slate-600 dark:text-slate-300 mb-1.5" aria-hidden="true" />
                  <p className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400">Email</p>
                  <p className="text-xs font-semibold mt-0.5">Terhubung</p>
                </div>
              </div>
            </div>
          </section>

          <div className="space-y-5">
            {/* Auto-Capture Bank / QRIS Entry Card */}
            <Link
              to="/auto-capture"
              className="liquid-nav rounded-[2rem] p-5 sm:p-6 flex items-center justify-between gap-4 hover:bg-white/75 dark:hover:bg-slate-800/70 transition block"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                  captureKeyInfo
                    ? 'bg-emerald-500/14 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-900/5 dark:bg-white/[0.07] text-slate-800 dark:text-slate-200'
                }`}>
                  <Smartphone size={19} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                    Pencatatan otomatis dari HP
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {captureKeyInfo
                      ? `Aktif · ${captureKeyInfo.capture_count || 0} notif diterima`
                      : 'Tangkap notif QRIS, VA & transfer bank otomatis'}
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-200 shrink-0">
                <span className="hidden sm:inline">{captureKeyInfo ? 'Kelola' : 'Atur'}</span>
                <ChevronRight size={16} aria-hidden="true" />
              </span>
            </Link>

            {/* Appearance & Liquid Glass Studio (Feature 3) */}
            <section className="liquid-nav rounded-[2.3rem] p-6 md:p-8" aria-labelledby="appearance-studio-heading">
              <div className="flex items-start justify-between gap-3 mb-6">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-slate-900/5 dark:bg-white/[0.07] text-slate-800 dark:text-slate-200 flex items-center justify-center shrink-0">
                    <Palette size={19} aria-hidden="true" />
                  </div>
                  <div>
                    <h2 id="appearance-studio-heading" className="font-semibold text-base">Appearance & Liquid Glass Studio</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Tersimpan otomatis di perangkat ini.</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleResetAppearance}
                  className="min-h-[38px] px-3 rounded-xl liquid-nav-pill text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white inline-flex items-center gap-1.5 shrink-0"
                >
                  <RotateCcw size={12} aria-hidden="true" /> Reset
                </button>
              </div>

              <div className="space-y-6">
                {/* Theme Mode */}
                <div>
                  <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400 block mb-2">
                    Mode tema
                  </span>
                  <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/10">
                    {[
                      { id: 'system', label: 'Sistem', icon: Monitor },
                      { id: 'light', label: 'Terang', icon: Sun },
                      { id: 'dark', label: 'Gelap', icon: Moon },
                    ].map(({ id, label, icon: Icon }) => {
                      const active = mode === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setMode(id)}
                          className={`min-h-[44px] rounded-xl px-3 py-2 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                            active
                              ? 'liquid-primary text-white shadow-sm'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                          }`}
                        >
                          <Icon size={14} aria-hidden="true" />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Accent Palette Swatches */}
                <div>
                  <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400 block mb-2">
                    Nuansa warna kaca
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {ACCENT_PRESETS.map((preset) => {
                      const active = accent === preset.id;
                      const swatch = isDark ? preset.swatchDark : preset.swatchLight;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleSelectAccent(preset.id)}
                          className={`min-h-[56px] w-full text-left rounded-2xl px-3.5 py-3 border transition-all flex items-center gap-3 ${
                            active
                              ? 'border-slate-900 dark:border-white/50 bg-white/80 dark:bg-white/[0.08] shadow-sm'
                              : 'border-slate-200/70 dark:border-white/10 bg-white/40 dark:bg-white/[0.02] hover:bg-white/70 dark:hover:bg-white/[0.05]'
                          }`}
                        >
                          <span
                            className="w-9 h-9 rounded-xl shrink-0 border border-black/10 dark:border-white/15 shadow-inner"
                            style={{ background: swatch }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">{preset.name}</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug line-clamp-1 mt-0.5">{preset.description}</p>
                          </div>
                          {active && (
                            <span className="w-5 h-5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-950 flex items-center justify-center shrink-0">
                              <Check size={12} strokeWidth={2.5} aria-hidden="true" />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Density */}
                <div className="grid sm:grid-cols-2 gap-4 pt-1">
                  <div>
                    <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400 block mb-2">
                      Kerapatan tata letak
                    </span>
                    <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/10">
                      {[
                        { id: 'comfortable', label: 'Nyaman' },
                        { id: 'compact', label: 'Ringkas' },
                      ].map((opt) => {
                        const active = density === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setDensity(opt.id)}
                            className={`min-h-[40px] rounded-xl text-xs font-semibold transition-all ${
                              active
                                ? 'liquid-primary text-white shadow-sm'
                                : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400 block mb-2">
                      Performa grafis
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={reducedBlur}
                      onClick={() => setReducedBlur(!reducedBlur)}
                      className={`w-full min-h-[48px] px-3.5 py-2 rounded-2xl border flex items-center justify-between gap-2 text-left transition-colors ${
                        reducedBlur
                          ? 'border-slate-900 dark:border-white/45 bg-white/80 dark:bg-white/[0.08]'
                          : 'border-slate-200/70 dark:border-white/10 bg-white/40 dark:bg-white/[0.02]'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Gauge size={15} className="text-slate-600 dark:text-slate-300 shrink-0" aria-hidden="true" />
                        <span className="text-xs font-semibold truncate">Kurangi efek blur</span>
                      </span>
                      <span
                        className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 ${
                          reducedBlur ? 'bg-slate-900 dark:bg-white' : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      >
                        <span
                          className={`block w-4 h-4 rounded-full bg-white dark:bg-slate-950 transition-transform ${
                            reducedBlur ? 'translate-x-4' : 'translate-x-0'
                          }`}
                        />
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Profile Info & Account Actions */}
            <section className="liquid-nav rounded-[2.3rem] p-6 md:p-8">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-11 h-11 rounded-2xl bg-slate-900/5 dark:bg-white/[0.07] text-slate-800 dark:text-slate-200 flex items-center justify-center">
                  <UserRound size={19} aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-semibold text-base">Informasi profil</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Hanya data profil yang diperbarui.</p>
                </div>
              </div>

              <div className="space-y-5">
                <label className="block">
                  <span className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Nama lengkap</span>
                  <input type="text" value={fullName} onChange={(event) => setFullName(event.target.value)} placeholder="Nama Anda" className="w-full mt-2 rounded-2xl px-4 py-4 font-medium outline-none" />
                </label>
                <label className="block">
                  <span className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Email akun</span>
                  <div className="w-full mt-2 rounded-2xl px-4 py-4 font-medium text-slate-500 dark:text-slate-400 bg-white/35 dark:bg-white/[.03] border border-slate-300/60 dark:border-white/10 break-all">
                    {user?.email}
                  </div>
                </label>

                <button onClick={() => updateProfile(fullName, avatarUrl)} disabled={loading || uploading} className="liquid-primary w-full inline-flex items-center justify-center gap-2 py-4 rounded-2xl text-white font-semibold text-sm disabled:opacity-60">
                  <Save size={16} aria-hidden="true" /> {loading ? 'Menyimpan…' : 'Simpan perubahan'}
                </button>
              </div>

              <div className="mt-8 pt-7 border-t border-slate-200/80 dark:border-white/10 space-y-4">
                <div className="rounded-[1.6rem] bg-emerald-500/8 border border-emerald-500/20 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                      <FileSpreadsheet size={16} aria-hidden="true" className="shrink-0" />
                      <span>Google Spreadsheet Mirror</span>
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                      {sheetsConnected
                        ? `Terhubung ke "${sheetsConfig.spreadsheetName || 'Google Spreadsheet'}" · ${sheetsConfig.lastSyncedCount} transaksi tersimpan otomatis.`
                        : 'Cadangkan seluruh histori transaksi sejak hari pertama ke Google Drive pribadimu agar tetap aman walau database mati.'}
                    </p>
                  </div>
                  <Link
                    to="/sheets"
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold shrink-0"
                  >
                    <FileSpreadsheet size={14} aria-hidden="true" />
                    <span>{sheetsConnected ? 'Kelola sync' : 'Hubungkan Sheets'}</span>
                  </Link>
                </div>

                <div className="rounded-[1.6rem] bg-rose-500/8 border border-rose-500/15 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div>
                    <p className="font-semibold text-sm text-rose-600 dark:text-rose-300">Keluar dari aplikasi</p>
                    <p className="text-xs text-rose-600/80 dark:text-rose-400/80 mt-1">Mengakhiri sesi login dan membersihkan cache sensitif di perangkat ini tanpa menyentuh database.</p>
                  </div>
                  <button type="button" onClick={handleLogout} className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-white/75 dark:bg-white/[.05] border border-rose-500/20 text-rose-600 dark:text-rose-300 text-xs font-semibold">
                    <LogOut size={15} aria-hidden="true" /> Keluar
                  </button>
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}
