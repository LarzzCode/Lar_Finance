import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Link, useLocation } from 'react-router-dom';
import { MotionConfig, motion } from 'framer-motion';
import { ArrowLeft, Home } from 'lucide-react';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { PrivacyProvider, usePrivacy } from './context/PrivacyContext';
import { supabase } from './lib/supabase';
import { loadSheetsConfig, triggerAutoSheetsSync } from './lib/googleSheetsSyncV38';
import { computeSpatialBackdropStyle, SPATIAL_EVENTS } from './lib/iosSpatialV44';

import NavbarV3 from './components/NavbarV3';
import AppErrorBoundary from './components/AppErrorBoundary';
import NetworkStatus from './components/NetworkStatus';
import PwaInstallPrompt from './components/PwaInstallPrompt';
import MonthlyBackupReminder from './components/MonthlyBackupReminder';
import DailyCheckinReminderV39 from './components/DailyCheckinReminderV39';
import CommandPaletteV40 from './components/CommandPaletteV40';
import ConfirmSheetV40 from './components/ConfirmSheetV40';
import DynamicIslandV42 from './components/DynamicIslandV42';
import MobileGesturesShellV40 from './components/MobileGesturesShellV40';
import { RouteSkeletonV40 } from './components/GlassSkeletonV40';

const LoginV3 = lazy(() => import('./pages/LoginV3'));
const HomeV37 = lazy(() => import('./pages/HomeV37'));
const ForecastV33 = lazy(() => import('./pages/ForecastV33'));
const SpendingInsightsV36 = lazy(() => import('./pages/SpendingInsightsV36'));
const InputDataV36 = lazy(() => import('./pages/InputDataV36'));
const RekapanV37 = lazy(() => import('./pages/RekapanV37'));
const ProfileV3 = lazy(() => import('./pages/ProfileV3'));
const DompetV35 = lazy(() => import('./pages/DompetV35'));
const TransferV35 = lazy(() => import('./pages/TransferV35'));
const CalendarV32 = lazy(() => import('./pages/CalendarV32'));
const RecurringV32 = lazy(() => import('./pages/RecurringV32'));
const BudgetingV31 = lazy(() => import('./pages/BudgetingV31'));
const SubscriptionsV3 = lazy(() => import('./pages/SubscriptionsV3'));
const CategoriesV3 = lazy(() => import('./pages/CategoriesV3'));
const SavingsV3 = lazy(() => import('./pages/SavingsV3'));
const PlanningV36 = lazy(() => import('./pages/PlanningV36'));
const AutomationRulesV35 = lazy(() => import('./pages/AutomationRulesV35'));
const ReconciliationV35 = lazy(() => import('./pages/ReconciliationV35'));
const TrashV35 = lazy(() => import('./pages/TrashV35'));
const SinkingFundsV36 = lazy(() => import('./pages/SinkingFundsV36'));
const DebtsV36 = lazy(() => import('./pages/DebtsV36'));
const NetWorthV36 = lazy(() => import('./pages/NetWorthV36'));
const MoneyTagsV36 = lazy(() => import('./pages/MoneyTagsV36'));
const InboxV36 = lazy(() => import('./pages/InboxV36'));
const AutoCaptureV41 = lazy(() => import('./pages/AutoCaptureV41'));
const FinancialNotesV36 = lazy(() => import('./pages/FinancialNotesV36'));
const FinancialWrappedV38 = lazy(() => import('./pages/FinancialWrappedV38'));
const GoogleSheetsSyncV38 = lazy(() => import('./pages/GoogleSheetsSyncV38'));
const NotFound = lazy(() => import('./pages/NotFound'));

const PLANNING_SUBROUTES = [
  '/budget',
  '/subscription',
  '/recurring',
  '/calendar',
  '/forecast',
  '/insights',
  '/wrapped',
  '/sheets',
  '/auto-capture',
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
];

function PrivateRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <RouteSkeletonV40 />;
  return user ? children : <Navigate to="/login" replace />;
}

function PublicOnlyRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <RouteSkeletonV40 />;
  return user ? <Navigate to="/" replace /> : children;
}

function AppRoutes() {
  // Subscribing here re-renders the active route tree without unmounting when Stealth Mode toggles.
  usePrivacy();

  return (
    <Routes>
      <Route path="/login" element={<PublicOnlyRoute><LoginV3 /></PublicOnlyRoute>} />
      <Route path="/register" element={<PublicOnlyRoute><LoginV3 /></PublicOnlyRoute>} />
      <Route path="/forgot-password" element={<PublicOnlyRoute><LoginV3 /></PublicOnlyRoute>} />
      <Route path="/reset-password" element={<LoginV3 />} />

      <Route path="/" element={<PrivateRoute><HomeV37 /></PrivateRoute>} />
      <Route path="/forecast" element={<PrivateRoute><ForecastV33 /></PrivateRoute>} />
      <Route path="/insights" element={<PrivateRoute><SpendingInsightsV36 /></PrivateRoute>} />
      <Route path="/wrapped" element={<PrivateRoute><FinancialWrappedV38 /></PrivateRoute>} />
      <Route path="/sheets" element={<PrivateRoute><GoogleSheetsSyncV38 /></PrivateRoute>} />
      <Route path="/input" element={<PrivateRoute><InputDataV36 /></PrivateRoute>} />
      <Route path="/rekap" element={<PrivateRoute><RekapanV37 /></PrivateRoute>} />
      <Route path="/wallet" element={<PrivateRoute><DompetV35 /></PrivateRoute>} />
      <Route path="/transfer" element={<PrivateRoute><TransferV35 /></PrivateRoute>} />
      <Route path="/calendar" element={<PrivateRoute><CalendarV32 /></PrivateRoute>} />
      <Route path="/recurring" element={<PrivateRoute><RecurringV32 /></PrivateRoute>} />
      <Route path="/profile" element={<PrivateRoute><ProfileV3 /></PrivateRoute>} />
      <Route path="/planning" element={<PrivateRoute><PlanningV36 /></PrivateRoute>} />
      <Route path="/rules" element={<PrivateRoute><AutomationRulesV35 /></PrivateRoute>} />
      <Route path="/reconcile" element={<PrivateRoute><ReconciliationV35 /></PrivateRoute>} />
      <Route path="/trash" element={<PrivateRoute><TrashV35 /></PrivateRoute>} />
      <Route path="/auto-capture" element={<PrivateRoute><AutoCaptureV41 /></PrivateRoute>} />
      <Route path="/inbox" element={<PrivateRoute><InboxV36 /></PrivateRoute>} />
      <Route path="/tags" element={<PrivateRoute><MoneyTagsV36 /></PrivateRoute>} />
      <Route path="/sinking-funds" element={<PrivateRoute><SinkingFundsV36 /></PrivateRoute>} />
      <Route path="/debts" element={<PrivateRoute><DebtsV36 /></PrivateRoute>} />
      <Route path="/net-worth" element={<PrivateRoute><NetWorthV36 /></PrivateRoute>} />
      <Route path="/notes" element={<PrivateRoute><FinancialNotesV36 /></PrivateRoute>} />
      <Route path="/budget" element={<PrivateRoute><BudgetingV31 /></PrivateRoute>} />
      <Route path="/subscription" element={<PrivateRoute><SubscriptionsV3 /></PrivateRoute>} />
      <Route path="/savings" element={<PrivateRoute><SavingsV3 /></PrivateRoute>} />
      <Route path="/categories" element={<PrivateRoute><CategoriesV3 /></PrivateRoute>} />
      <Route path="*" element={<PrivateRoute><NotFound /></PrivateRoute>} />
    </Routes>
  );
}

function AppLayout({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  const authScreen = ['/login', '/register', '/forgot-password', '/reset-password'].includes(location.pathname);
  const isPlanningSubroute = PLANNING_SUBROUTES.includes(location.pathname);
  const [swipeDir, setSwipeDir] = useState(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const spatialStageRef = useRef(null);
  const stageResetTimerRef = useRef(0);

  const handleSwipeNavigate = useCallback((dir) => {
    setSwipeDir(dir);
  }, []);

  useEffect(() => {
    const clearStageStyles = () => {
      const el = spatialStageRef.current;
      if (!el) return;
      el.style.transition = '';
      el.style.transform = '';
      el.style.borderRadius = '';
      el.style.filter = '';
      el.style.overflow = '';
      el.style.willChange = '';
    };

    const onSheetState = (event) => {
      const el = spatialStageRef.current;
      const openCount = Number(event?.detail?.openCount || 0);
      const dragProgress = Number(event?.detail?.dragProgress || 0);
      setSheetOpen(openCount > 0 && dragProgress < 1);

      if (!el) return;
      if (stageResetTimerRef.current) {
        window.clearTimeout(stageResetTimerRef.current);
        stageResetTimerRef.current = 0;
      }

      const reduced = typeof window !== 'undefined'
        && typeof window.matchMedia === 'function'
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced) {
        clearStageStyles();
        return;
      }

      const style = computeSpatialBackdropStyle({ openCount, dragProgress });
      if (style.active) {
        const isDragging = dragProgress > 0 && dragProgress < 1;
        el.style.willChange = 'transform, border-radius, filter';
        el.style.transition = isDragging
          ? 'none'
          : 'transform 320ms cubic-bezier(0.32, 0.72, 0, 1), border-radius 320ms cubic-bezier(0.32, 0.72, 0, 1), filter 320ms ease';
        el.style.transform = `translate3d(0, ${style.translateY}px, 0) scale(${style.scale})`;
        el.style.borderRadius = `${style.radiusPx}px`;
        el.style.filter = `brightness(${style.brightness})`;
        el.style.overflow = 'hidden';
      } else {
        el.style.transition = 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1), border-radius 280ms ease, filter 280ms ease';
        el.style.transform = 'translate3d(0, 0, 0) scale(1)';
        el.style.borderRadius = '0px';
        el.style.filter = 'brightness(1)';
        stageResetTimerRef.current = window.setTimeout(() => {
          stageResetTimerRef.current = 0;
          clearStageStyles();
        }, 290);
      }
    };

    window.addEventListener(SPATIAL_EVENTS.SHEET_STATE, onSheetState);
    return () => {
      window.removeEventListener(SPATIAL_EVENTS.SHEET_STATE, onSheetState);
      if (stageResetTimerRef.current) {
        window.clearTimeout(stageResetTimerRef.current);
        stageResetTimerRef.current = 0;
      }
      clearStageStyles();
    };
  }, []);

  useEffect(() => {
    if (!swipeDir) return undefined;
    const timer = window.setTimeout(() => setSwipeDir(null), 360);
    return () => window.clearTimeout(timer);
  }, [location.pathname, swipeDir]);

  useEffect(() => {
    if (!user?.id) return;
    const cfg = loadSheetsConfig(user);
    if (!cfg.webhookUrl || !cfg.autoSync) return;
    const lastMs = cfg.lastSyncedAt ? Date.parse(cfg.lastSyncedAt) : 0;
    const twelveHoursMs = 12 * 60 * 60 * 1000;
    if (!lastMs || Number.isNaN(lastMs) || Date.now() - lastMs > twelveHoursMs) {
      triggerAutoSheetsSync(supabase, user);
    }
  }, [user?.id]);

  const activeNavDir = swipeDir || location.state?.tabNavDir || null;

  const pageInitial = activeNavDir
    ? { opacity: 0, x: activeNavDir === 'next' ? 68 : -68, y: 0, scale: 0.98 }
    : { opacity: 0, x: 0, y: 8, scale: 0.992 };

  const pageTransition = activeNavDir
    ? { type: 'spring', stiffness: 360, damping: 32, mass: 0.82 }
    : { duration: 0.2, ease: [0.22, 1, 0.36, 1] };

  return (
    <div className={`liquid-app ${sheetOpen ? 'liquid-app--sheet-open' : ''}`}>
      <NetworkStatus />
      {user && !authScreen && <NavbarV3 />}
      <div ref={spatialStageRef} className="lf-spatial-stage">
        <MobileGesturesShellV40
          enableTabSwipe={Boolean(user && !authScreen)}
          enablePullRefresh={true}
          onSwipeNavigate={handleSwipeNavigate}
        >
          {user && !authScreen && isPlanningSubroute && (
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 md:pt-28">
              <div className="flex items-center gap-2">
                <Link
                  to="/planning"
                  className="liquid-nav-pill inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white transition-colors"
                >
                  <ArrowLeft size={14} aria-hidden="true" /> Kembali ke Planning
                </Link>
                <Link
                  to="/"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
                >
                  <Home size={13} aria-hidden="true" /> Dashboard
                </Link>
              </div>
            </div>
          )}
          <div className={user && !authScreen && isPlanningSubroute ? 'lf-subroute-shell' : ''}>
            <Suspense fallback={<RouteSkeletonV40 />}>
              <motion.div
                key={location.pathname}
                initial={pageInitial}
                animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
                transition={pageTransition}
              >
                {children}
              </motion.div>
            </Suspense>
          </div>
        </MobileGesturesShellV40>
      </div>
      {user && !authScreen && <DynamicIslandV42 />}
      {user && !authScreen && <CommandPaletteV40 />}
      {user && !authScreen && <PwaInstallPrompt />}
      {user && !authScreen && <DailyCheckinReminderV39 />}
      {user && !authScreen && <MonthlyBackupReminder />}
    </div>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <PrivacyProvider>
          <AuthProvider>
            <AppErrorBoundary>
              <Router>
                <Toaster
                  position="bottom-center"
                  reverseOrder={false}
                  containerClassName="lf-toast-container"
                  containerStyle={{ zIndex: 9990 }}
                  toastOptions={{
                    duration: 3200,
                    style: {
                      borderRadius: '18px',
                      background: 'rgba(15,23,42,.88)',
                      color: '#fff',
                      fontWeight: 500,
                      fontSize: '13px',
                      padding: '12px 16px',
                      backdropFilter: 'blur(18px)',
                      border: '1px solid rgba(255,255,255,.10)',
                      boxShadow: '0 18px 50px rgba(15,23,42,.18)',
                    },
                  }}
                />
                <ConfirmSheetV40 />

                <AppLayout>
                  <AppRoutes />
                </AppLayout>
              </Router>
            </AppErrorBoundary>
          </AuthProvider>
        </PrivacyProvider>
      </ThemeProvider>
    </MotionConfig>
  );
}
