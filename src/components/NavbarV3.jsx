import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  BarChart3,
  CirclePlus,
  Eye,
  EyeOff,
  Home,
  LogOut,
  Moon,
  PiggyBank,
  Search,
  Sun,
  UserRound,
  WalletCards,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { usePrivacy } from '../context/PrivacyContext';
import { dispatchUiEvent, UI_EVENTS } from '../lib/uiEnhancementsV40';
import toast from 'react-hot-toast';

const desktopLinks = [
  { path: '/', label: 'Dashboard', icon: Home },
  { path: '/rekap', label: 'Laporan', icon: BarChart3 },
  { path: '/wallet', label: 'Dompet', icon: WalletCards },
  { path: '/planning', label: 'Planning', icon: PiggyBank },
  { path: '/profile', label: 'Profil', icon: UserRound },
];

const mobileLinks = [
  { path: '/', label: 'Home', icon: Home },
  { path: '/rekap', label: 'Laporan', icon: BarChart3 },
  { path: '/input', label: 'Catat', icon: CirclePlus, isFab: true },
  { path: '/wallet', label: 'Dompet', icon: WalletCards },
  { path: '/planning', label: 'Planning', icon: PiggyBank },
];

const isPathActive = (pathname, path) => {
  if (path === '/') return pathname === '/';
  if (path === '/planning') {
    return [
      '/planning',
      '/budget',
      '/subscription',
      '/recurring',
      '/calendar',
      '/forecast',
      '/insights',
      '/wrapped',
      '/sheets',
      '/inbox',
      '/rules',
      '/tags',
      '/reconcile',
      '/trash',
      '/savings',
      '/sinking-funds',
      '/debts',
      '/net-worth',
      '/notes',
      '/categories',
    ].includes(pathname);
  }
  return pathname === path;
};

export default function NavbarV3() {
  const location = useLocation();
  const navigate = useNavigate();
  const { signOut } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const { isStealth, toggleStealth } = usePrivacy();

  const [navCompact, setNavCompact] = useState(false);
  const lastScrollYRef = useRef(0);

  useEffect(() => {
    setNavCompact(false);
    lastScrollYRef.current = typeof window !== 'undefined' ? window.scrollY : 0;
  }, [location.pathname]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    lastScrollYRef.current = window.scrollY;

    const handleScroll = () => {
      if (window.innerWidth >= 768) {
        setNavCompact(false);
        return;
      }
      const currentY = window.scrollY;
      const delta = currentY - lastScrollYRef.current;

      if (currentY <= 48) {
        setNavCompact(false);
      } else if (delta > 14 && currentY > 96) {
        setNavCompact(true);
      } else if (delta < -10) {
        setNavCompact(false);
      }

      if (Math.abs(delta) > 6 || currentY <= 48) {
        lastScrollYRef.current = currentY;
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const handleLogout = async () => {
    const { error, cancelled } = await signOut();
    if (cancelled) return;
    if (error) return toast.error('Gagal logout');
    toast.success('Berhasil keluar dari akun');
    navigate('/login');
  };

  const handleOpenCommandPalette = () => {
    dispatchUiEvent(UI_EVENTS.OPEN_COMMAND_PALETTE);
  };

  return (
    <>
      <div className="hidden md:flex fixed top-5 left-1/2 -translate-x-1/2 z-50 w-[min(96vw,1160px)] pointer-events-none">
        <nav aria-label="Navigasi utama" className="liquid-nav pointer-events-auto w-full rounded-[1.8rem] px-2.5 py-2.5 flex items-center gap-1.5">
          <Link to="/" className="w-12 h-11 rounded-2xl flex items-center justify-center text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white border border-white/50 dark:border-white/10 bg-white/35 dark:bg-white/[0.04] shrink-0">
            LF.
          </Link>

          <div className="flex items-center flex-1 gap-0.5 lg:gap-1 ml-1 min-w-0">
            {desktopLinks.map(({ path, label, icon: Icon }) => {
              const active = isPathActive(location.pathname, path);
              return (
                <Link
                  key={path}
                  to={path}
                  className={`relative px-3 lg:px-4 py-2.5 rounded-2xl text-[13px] font-medium transition-colors whitespace-nowrap ${
                    active ? 'text-slate-950 dark:text-white' : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="finance-nav-active-v3"
                      className="liquid-nav-pill absolute inset-0 rounded-2xl"
                      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-2">
                    <Icon size={15} strokeWidth={1.9} aria-hidden="true" />
                    <span>{label}</span>
                  </span>
                </Link>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleOpenCommandPalette}
            aria-label="Buka pencarian cepat (Ctrl+K atau Cmd+K)"
            title="Cari cepat (⌘K / Ctrl+K)"
            className="liquid-nav-pill h-10 px-2.5 lg:px-3 rounded-2xl text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white inline-flex items-center gap-2 text-xs font-medium transition shrink-0"
          >
            <Search size={15} strokeWidth={1.9} aria-hidden="true" />
            <span className="hidden lg:inline text-slate-500 dark:text-slate-400">Cari…</span>
            <kbd className="hidden xl:inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-500 dark:text-slate-300">
              ⌘K
            </kbd>
          </button>

          <Link to="/input" className="liquid-primary inline-flex items-center gap-2 rounded-2xl text-white px-4 py-2.5 text-[13px] font-semibold transition-transform active:scale-[.98] shrink-0">
            <CirclePlus size={16} strokeWidth={2} aria-hidden="true" /> Catat
          </Link>

          <button
            type="button"
            onClick={toggleStealth}
            aria-pressed={isStealth}
            aria-label="Sensor nominal uang"
            title="Mode privasi (shortcut B)"
            className={`ml-0.5 w-10 h-10 rounded-2xl inline-flex items-center justify-center transition shrink-0 ${
              isStealth
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 shadow-sm'
                : 'liquid-nav-pill text-slate-600 dark:text-slate-300'
            }`}
          >
            {isStealth ? <EyeOff size={16} strokeWidth={1.9} aria-hidden="true" /> : <Eye size={16} strokeWidth={1.9} aria-hidden="true" />}
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            title={isDark ? 'Mode terang' : 'Mode gelap'}
            className="ml-0.5 w-10 h-10 rounded-2xl liquid-nav-pill text-slate-600 dark:text-slate-300 inline-flex items-center justify-center shrink-0"
            aria-label={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
          >
            {isDark ? <Sun size={16} strokeWidth={1.9} aria-hidden="true" /> : <Moon size={16} strokeWidth={1.9} aria-hidden="true" />}
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="ml-0.5 inline-flex items-center gap-2 rounded-2xl px-3 py-2.5 text-[13px] font-medium text-rose-500 hover:bg-rose-50/70 dark:hover:bg-rose-950/20 transition-colors shrink-0"
            aria-label="Keluar dari akun"
          >
            <LogOut size={16} strokeWidth={1.9} aria-hidden="true" />
            <span className="hidden xl:inline">Keluar</span>
          </button>
        </nav>
      </div>

      <nav
        aria-label="Navigasi seluler"
        className={`lf-mobile-nav liquid-nav md:hidden fixed left-1/2 -translate-x-1/2 z-50 rounded-[1.6rem] px-2 py-1 ${
          navCompact ? 'lf-mobile-nav--compact' : ''
        }`}
      >
        <div className="grid grid-cols-5 items-center">
          {(() => {
            const currentMobileTabIdx = mobileLinks.findIndex((item) => isPathActive(location.pathname, item.path));
            return mobileLinks.map(({ path, label, icon: Icon, isFab }, idx) => {
              const active = isPathActive(location.pathname, path);
              const navState = currentMobileTabIdx !== -1 && idx !== currentMobileTabIdx
                ? { tabNavDir: idx > currentMobileTabIdx ? 'next' : 'prev' }
                : undefined;

              if (isFab) {
                return (
                  <Link
                    key={path}
                    to={path}
                    state={navState}
                    aria-label="Catat transaksi"
                    className={`flex flex-col items-center justify-center relative transition-transform duration-200 ${
                      navCompact ? 'top-0' : '-top-1'
                    }`}
                  >
                    <motion.span
                      whileTap={{ scale: 0.92 }}
                      className={`liquid-primary rounded-[1.1rem] text-white flex items-center justify-center ring-[2.5px] shadow-md transition-all duration-200 ${
                        navCompact ? 'w-10 h-10' : 'w-11 h-11'
                      } ${
                        active
                          ? 'ring-slate-900/40 dark:ring-white/60 scale-[1.04]'
                          : 'ring-white/70 dark:ring-slate-900/80'
                      }`}
                    >
                      <Icon size={navCompact ? 19 : 21} strokeWidth={2.2} aria-hidden="true" />
                    </motion.span>
                    <span className="lf-mobile-nav-label text-[10px] font-semibold text-slate-700 dark:text-slate-300 mt-0.5">
                      {label}
                    </span>
                  </Link>
                );
              }
              return (
                <Link
                  key={path}
                  to={path}
                  state={navState}
                  className={`relative flex flex-col items-center justify-center py-1 min-w-0 min-h-[44px] ${
                    active ? 'text-slate-950 dark:text-white' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="finance-mobile-nav-active-v4"
                      className="liquid-nav-pill absolute inset-x-1 inset-y-0.5 rounded-2xl"
                      transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.8 }}
                    />
                  )}
                  <span className="relative z-10 w-8 h-7 rounded-xl flex items-center justify-center">
                    <Icon size={18} strokeWidth={active ? 2.15 : 1.8} aria-hidden="true" />
                  </span>
                  <span
                    className={`lf-mobile-nav-label relative z-10 text-[10px] font-medium tracking-tight mt-0.5 ${
                      active ? 'text-slate-950 dark:text-white font-semibold' : ''
                    }`}
                  >
                    {label}
                  </span>
                </Link>
              );
            });
          })()}
        </div>
      </nav>
    </>
  );
}
