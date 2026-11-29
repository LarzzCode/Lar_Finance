import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, LockKeyhole, Mail, Moon, PiggyBank, ShieldCheck, Sun, UserRound, WalletCards } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

const authViewFromPath = (pathname) => {
  if (pathname === '/register') return 'register';
  if (pathname === '/forgot-password') return 'forgot';
  if (pathname === '/reset-password') return 'reset';
  return 'login';
};

export default function LoginV3() {
  const navigate = useNavigate();
  const location = useLocation();
  const { signOut } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const [view, setView] = useState(authViewFromPath(location.pathname));
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setView(authViewFromPath(location.pathname));
    setPassword('');
    setConfirmPassword('');
  }, [location.pathname]);

  const ensureDefaultWallet = async (userId) => {
    const { data: existingWallets, error: walletReadError } = await supabase.from('wallets').select('id').eq('user_id', userId).limit(1);
    if (walletReadError) return;
    if (!existingWallets?.length) await supabase.from('wallets').insert([{ user_id: userId, name: 'Tunai', saldo_awal: 0 }]);
  };

  const handleAuth = async (event) => {
    event.preventDefault();
    if (view === 'forgot') {
      if (!email.trim()) return toast.error('Masukkan email akun');
      setLoading(true);
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` });
      setLoading(false);
      if (error) return toast.error(error.message);
      toast.success('Link reset password sudah dikirim ke email');
      return navigate('/login');
    }

    if (view === 'reset') {
      if (password.length < 8) return toast.error('Password baru minimal 8 karakter');
      if (password !== confirmPassword) return toast.error('Konfirmasi password belum sama');
      setLoading(true);
      const { error } = await supabase.auth.updateUser({ password });
      setLoading(false);
      if (error) return toast.error(error.message);
      await signOut();
      toast.success('Password berhasil diperbarui. Silakan masuk lagi.');
      return navigate('/login');
    }

    const requiredPasswordLen = view === 'register' ? 8 : 6;
    if (view === 'register' && !fullName.trim()) return toast.error('Nama lengkap wajib diisi');
    if (password.length < requiredPasswordLen) {
      return toast.error(`Password minimal ${requiredPasswordLen} karakter`);
    }
    if (view === 'register' && password !== confirmPassword) return toast.error('Konfirmasi password belum sama');

    setLoading(true);
    try {
      if (view === 'register') {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: fullName.trim() },
            emailRedirectTo: `${window.location.origin}/login`,
          },
        });
        if (error) throw error;

        if (data?.session && data?.user) {
          await supabase.from('profiles').upsert({ id: data.user.id, full_name: fullName.trim(), updated_at: new Date() });
          await ensureDefaultWallet(data.user.id);
          toast.success('Akun berhasil dibuat');
          navigate('/');
        } else {
          toast.success('Akun dibuat. Cek email untuk konfirmasi lalu masuk.');
          navigate('/login');
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        toast.success('Selamat datang kembali');
        navigate('/');
      }
    } catch (error) {
      toast.error(error.message || 'Terjadi kesalahan');
    } finally {
      setLoading(false);
    }
  };

  const isRegister = view === 'register';
  const isForgot = view === 'forgot';
  const isReset = view === 'reset';
  const minPasswordLen = isRegister || isReset ? 8 : 6;
  const title = isRegister ? 'Buat akun Lar Finance' : isForgot ? 'Pulihkan akses akun' : isReset ? 'Buat password baru' : 'Masuk ke Lar Finance';
  const subtitle = isRegister
    ? 'Mulai mencatat, merencanakan, dan membaca keuanganmu dalam satu ruang pribadi.'
    : isForgot
      ? 'Masukkan email yang terdaftar. Kami akan mengirim link reset password.'
      : isReset
        ? 'Gunakan password baru minimal 8 karakter yang kuat dan mudah kamu ingat.'
        : 'Lanjutkan pencatatan dan planning keuanganmu.';

  const confirmMatches = confirmPassword.length > 0 && password === confirmPassword;
  const confirmMismatch = confirmPassword.length > 0 && password !== confirmPassword;

  return (
    <main className="min-h-screen flex items-center justify-center px-4 py-5 md:p-6 text-slate-900 dark:text-slate-100 relative overflow-hidden">
      <div className="relative z-10 w-full max-w-6xl grid lg:grid-cols-[1.04fr_.96fr] gap-4 lg:gap-5 items-stretch">
        <section className="hidden lg:flex liquid-nav rounded-[2.5rem] p-9 xl:p-12 flex-col justify-between relative overflow-hidden">
          <div className="absolute -right-24 -top-20 w-80 h-80 rounded-full bg-indigo-400/15 dark:bg-sky-400/15 blur-3xl pointer-events-none" />
          <div className="absolute -left-24 -bottom-20 w-72 h-72 rounded-full bg-emerald-400/12 dark:bg-emerald-400/10 blur-3xl pointer-events-none" />
          <div className="relative">
            <div className="w-12 h-12 rounded-2xl liquid-primary text-white flex items-center justify-center font-semibold text-lg mb-8">LF.</div>
            <p className="text-[10px] uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400 font-semibold mb-3">Lar Finance V3</p>
            <h1 className="text-4xl xl:text-[3.5rem] font-semibold tracking-[-0.05em] leading-[1.05] max-w-xl text-slate-900 dark:text-white">
              Uang lebih jelas. Pikiran lebih tenang.
            </h1>
            <p className="text-slate-600 dark:text-slate-400 text-base leading-relaxed max-w-lg mt-5">
              Cashflow, dompet, budget, tagihan, dan target tabungan dalam pengalaman yang ringan untuk dipakai setiap hari.
            </p>
          </div>
          <div className="relative grid grid-cols-3 gap-3 mt-10">
            {[
              [WalletCards, 'Cashflow', 'Baca ritme bulanan'],
              [ShieldCheck, 'Private', 'Data per akun'],
              [PiggyBank, 'Planning', 'Budget & goals'],
            ].map(([Icon, label, description]) => (
              <div key={label} className="rounded-[1.4rem] border border-slate-300/60 dark:border-white/10 bg-white/55 dark:bg-white/[.045] p-4 backdrop-blur-xl">
                <Icon size={18} aria-hidden="true" className="text-indigo-600 dark:text-slate-300 mb-3" />
                <p className="font-semibold text-sm text-slate-900 dark:text-white">{label}</p>
                <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400 mt-1">{description}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="liquid-nav rounded-[2.5rem] px-6 py-7 sm:p-9 lg:p-11 flex items-center">
          <div className="w-full max-w-md mx-auto">
            <div className="flex items-center justify-between gap-3 mb-6">
              <div className="flex items-center gap-2.5 lg:hidden">
                <div className="w-10 h-10 rounded-2xl liquid-primary text-white flex items-center justify-center font-semibold text-sm">LF.</div>
                <span className="text-[10px] uppercase tracking-[0.16em] font-semibold text-slate-500 dark:text-slate-400">Lar Finance V3</span>
              </div>
              <span className="hidden lg:inline-block text-[10px] uppercase tracking-[0.17em] font-semibold text-slate-500 dark:text-slate-400">
                {isRegister ? 'Create account' : isForgot ? 'Account recovery' : isReset ? 'New password' : 'Welcome back'}
              </span>
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
                title={isDark ? 'Mode terang' : 'Mode gelap'}
                className="w-11 h-11 rounded-2xl liquid-nav-pill flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0"
              >
                {isDark ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
              </button>
            </div>

            {(isForgot || isReset) && (
              <Link to="/login" className="min-h-[44px] inline-flex items-center gap-2 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200 mb-3">
                <ArrowLeft size={15} aria-hidden="true" /> Kembali ke login
              </Link>
            )}

            <AnimatePresence mode="wait">
              <motion.div key={view} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }}>
                <p className="lg:hidden text-[10px] uppercase tracking-[0.17em] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                  {isRegister ? 'Create account' : isForgot ? 'Account recovery' : isReset ? 'New password' : 'Welcome back'}
                </p>
                <h2 className="text-2xl sm:text-3xl md:text-[2.25rem] font-semibold tracking-[-0.045em] leading-tight">{title}</h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed mt-2 mb-6">{subtitle}</p>
              </motion.div>
            </AnimatePresence>

            <form onSubmit={handleAuth} className="space-y-3.5">
              {isRegister && (
                <label htmlFor="auth-fullname" className="block">
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 ml-1">Nama lengkap</span>
                  <div className="relative mt-1">
                    <UserRound size={17} aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    <input
                      id="auth-fullname"
                      name="fullName"
                      autoFocus
                      type="text"
                      autoComplete="name"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Nama lengkap"
                      className="w-full pl-11 pr-4 py-3.5 rounded-2xl font-medium outline-none"
                    />
                  </div>
                </label>
              )}

              {!isReset && (
                <label htmlFor="auth-email" className="block">
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 ml-1">Email</span>
                  <div className="relative mt-1">
                    <Mail size={17} aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    <input
                      id="auth-email"
                      name="email"
                      autoFocus={!isRegister}
                      type="email"
                      autoComplete="email"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nama@email.com"
                      className="w-full pl-11 pr-4 py-3.5 rounded-2xl font-medium outline-none"
                    />
                  </div>
                </label>
              )}

              {!isForgot && (
                <label htmlFor="auth-password" className="block">
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 ml-1">{isReset ? 'Password baru' : 'Password'}</span>
                  <div className="relative mt-1">
                    <LockKeyhole size={17} aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    <input
                      id="auth-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={isRegister || isReset ? 'new-password' : 'current-password'}
                      minLength={minPasswordLen}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={`Minimal ${minPasswordLen} karakter`}
                      className="w-full pl-11 pr-14 py-3.5 rounded-2xl font-medium outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((value) => !value)}
                      aria-pressed={showPassword}
                      aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                      title={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 w-11 h-11 rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                    >
                      {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                    </button>
                  </div>
                </label>
              )}

              {(isRegister || isReset) && (
                <label htmlFor="auth-confirm-password" className="block">
                  <div className="flex items-center justify-between ml-1">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">Konfirmasi password</span>
                    {confirmMatches && (
                      <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-300 inline-flex items-center gap-1">
                        <CheckCircle2 size={12} aria-hidden="true" /> Cocok
                      </span>
                    )}
                    {confirmMismatch && (
                      <span className="text-[11px] font-medium text-rose-500">Belum sama</span>
                    )}
                  </div>
                  <div className="relative mt-1">
                    <LockKeyhole size={17} aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    <input
                      id="auth-confirm-password"
                      name="confirmPassword"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={minPasswordLen}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Ulangi password"
                      className="w-full pl-11 pr-14 py-3.5 rounded-2xl font-medium outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((value) => !value)}
                      aria-pressed={showConfirmPassword}
                      aria-label={showConfirmPassword ? 'Sembunyikan konfirmasi password' : 'Tampilkan konfirmasi password'}
                      title={showConfirmPassword ? 'Sembunyikan konfirmasi password' : 'Tampilkan konfirmasi password'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 w-11 h-11 rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                    >
                      {showConfirmPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                    </button>
                  </div>
                </label>
              )}

              {view === 'login' && (
                <div className="flex justify-end">
                  <Link to="/forgot-password" className="text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200">
                    Lupa password?
                  </Link>
                </div>
              )}

              <motion.button whileTap={{ scale: 0.985 }} type="submit" disabled={loading} className="w-full min-h-[48px] py-3.5 rounded-2xl liquid-primary text-white font-semibold disabled:opacity-60 flex items-center justify-center gap-2 mt-2">
                {loading ? 'Memproses…' : isRegister ? 'Buat akun' : isForgot ? 'Kirim link reset' : isReset ? 'Simpan password baru' : 'Masuk'}
              </motion.button>
            </form>

            {!isForgot && !isReset && (
              <div className="mt-6 pt-5 border-t border-slate-200/80 dark:border-white/10 text-center">
                <p className="text-sm text-slate-600 dark:text-slate-400 mb-2">
                  {isRegister ? 'Sudah punya akun?' : 'Belum punya akun?'}
                </p>
                <Link
                  to={isRegister ? '/login' : '/register'}
                  className="inline-block text-sm font-semibold text-indigo-600 dark:text-indigo-300 hover:underline"
                >
                  {isRegister ? 'Masuk ke akun' : 'Buat akun gratis'}
                </Link>
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
