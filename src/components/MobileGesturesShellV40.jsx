import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  computeDampedPull,
  computeDampedSwipe,
  dispatchUiEvent,
  getAdjacentMobileTab,
  MOBILE_TAB_ROUTES,
  shouldCommitSwipe,
  UI_EVENTS,
} from '../lib/uiEnhancementsV40';

const PULL_READY_PX = 64;
const SETTLE_PULL_PX = 56;
const EDGE_GUARD_PX = 18;
const SNAP_TRANSITION = 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)';
const SWIPE_SNAP_TRANSITION = 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)';

const prefersReducedMotion = () =>
  typeof window !== 'undefined'
  && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const isMobileViewport = () =>
  typeof window !== 'undefined' && window.innerWidth < 768;

const isEditableOrModal = (target) => {
  if (!target || typeof target.closest !== 'function') return false;
  if (target.closest('dialog[open], [role="dialog"], [aria-modal="true"]')) return true;
  if (target.closest('input, textarea, select, [contenteditable="true"]')) return true;
  return false;
};

const isInsideHorizontalScroller = (target) => {
  let node = target instanceof Element ? target : null;
  while (node && node !== document.body && node !== document.documentElement) {
    if (node.scrollWidth > node.clientWidth + 4) {
      const style = window.getComputedStyle(node);
      if (style.overflowX === 'auto' || style.overflowX === 'scroll') {
        return true;
      }
    }
    node = node.parentElement;
  }
  return false;
};

const isTabSwipeBlocked = (target) => {
  if (isEditableOrModal(target)) return true;
  if (target && typeof target.closest === 'function' && target.closest('[data-no-tab-swipe="true"]')) {
    return true;
  }
  return isInsideHorizontalScroller(target);
};

const hasScrolledVerticalAncestor = (target) => {
  let node = target instanceof Element ? target : null;
  while (node && node !== document.body && node !== document.documentElement) {
    if (node.scrollHeight > node.clientHeight + 4 && node.scrollTop > 0) {
      const style = window.getComputedStyle(node);
      if (style.overflowY === 'auto' || style.overflowY === 'scroll') {
        return true;
      }
    }
    node = node.parentElement;
  }
  return false;
};

const tryVibrate = (ms) => {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // Ignore unsupported or blocked haptic calls.
  }
};

export default function MobileGesturesShellV40({
  children,
  enableTabSwipe = true,
  enablePullRefresh = true,
  onSwipeNavigate,
}) {
  const location = useLocation();
  const navigate = useNavigate();

  const shellRef = useRef(null);
  const contentRef = useRef(null);
  const locationPathRef = useRef(location.pathname);
  const navigateRef = useRef(navigate);
  const onSwipeNavigateRef = useRef(onSwipeNavigate);

  const rafRef = useRef(0);
  const resetTimerRef = useRef(0);
  const reloadTimerRef = useRef(0);
  const pullReadyRef = useRef(false);
  const swipeCommitRef = useRef(false);
  const refreshingRef = useRef(false);

  const gestureRef = useRef({
    active: false,
    startX: 0,
    startY: 0,
    startTime: 0,
    lastDx: 0,
    lastPull: 0,
    mode: null, // null | 'pull' | 'swipe' | 'scroll'
    blockedPull: false,
    blockedSwipe: false,
  });

  const [pullState, setPullState] = useState({
    distance: 0,
    ready: false,
    refreshing: false,
  });

  const [swipePreview, setSwipePreview] = useState({
    active: false,
    direction: null,
    targetTab: null,
    progress: 0,
    willCommit: false,
  });

  useEffect(() => {
    locationPathRef.current = location.pathname;
  }, [location.pathname]);

  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);

  useEffect(() => {
    onSwipeNavigateRef.current = onSwipeNavigate;
  }, [onSwipeNavigate]);

  useEffect(() => {
    const el = shellRef.current;
    if (!el) return undefined;

    const clearPendingRaf = () => {
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };

    const clearTimers = () => {
      if (resetTimerRef.current) {
        window.clearTimeout(resetTimerRef.current);
        resetTimerRef.current = 0;
      }
      if (reloadTimerRef.current) {
        window.clearTimeout(reloadTimerRef.current);
        reloadTimerRef.current = 0;
      }
    };

    // Always strip transform & will-change after gestures so position:fixed children never get trapped.
    const clearContentTransform = () => {
      const content = contentRef.current;
      if (!content) return;
      content.style.transition = '';
      content.style.transform = '';
      content.style.willChange = '';
    };

    const springReset = (transitionCss = SNAP_TRANSITION, delayMs = 270) => {
      const content = contentRef.current;
      if (!content) return;
      if (prefersReducedMotion()) {
        clearContentTransform();
        return;
      }
      content.style.transition = transitionCss;
      content.style.transform = 'translate3d(0, 0, 0)';
      if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = window.setTimeout(() => {
        clearContentTransform();
        resetTimerRef.current = 0;
      }, delayMs);
    };

    const onTouchStart = (event) => {
      if (!isMobileViewport() || refreshingRef.current) return;
      if (event.touches.length !== 1) return;

      clearTimers();
      clearPendingRaf();

      const touch = event.touches[0];
      const target = event.target;
      const inEdgeZone = touch.clientX < EDGE_GUARD_PX || touch.clientX > window.innerWidth - EDGE_GUARD_PX;
      const isMainTab = MOBILE_TAB_ROUTES.some((tab) => tab.path === locationPathRef.current);

      pullReadyRef.current = false;
      swipeCommitRef.current = false;

      gestureRef.current = {
        active: true,
        startX: touch.clientX,
        startY: touch.clientY,
        startTime: performance.now(),
        lastDx: 0,
        lastPull: 0,
        mode: null,
        blockedPull: !enablePullRefresh || isEditableOrModal(target) || hasScrolledVerticalAncestor(target),
        blockedSwipe: !enableTabSwipe || !isMainTab || inEdgeZone || isTabSwipeBlocked(target),
      };
    };

    const onTouchMove = (event) => {
      const g = gestureRef.current;
      if (!g.active || refreshingRef.current) return;
      if (event.touches.length !== 1) {
        g.active = false;
        g.mode = null;
        clearPendingRaf();
        springReset();
        setPullState({ distance: 0, ready: false, refreshing: false });
        setSwipePreview({ active: false, direction: null, targetTab: null, progress: 0, willCommit: false });
        return;
      }

      const touch = event.touches[0];
      const dx = touch.clientX - g.startX;
      const dy = touch.clientY - g.startY;
      g.lastDx = dx;

      if (g.mode === null) {
        if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;

        if (!g.blockedPull && window.scrollY <= 1 && dy > 12 && dy > Math.abs(dx) * 1.35) {
          g.mode = 'pull';
          if (contentRef.current && !prefersReducedMotion()) {
            contentRef.current.style.willChange = 'transform';
            contentRef.current.style.transition = 'none';
          }
        } else if (!g.blockedSwipe && Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.45) {
          g.mode = 'swipe';
          if (contentRef.current && !prefersReducedMotion()) {
            contentRef.current.style.willChange = 'transform';
            contentRef.current.style.transition = 'none';
          }
        } else {
          g.mode = 'scroll';
          return;
        }
      }

      if (g.mode === 'scroll') return;

      if (g.mode === 'pull') {
        if (dy <= 0) {
          g.lastPull = 0;
          if (contentRef.current) contentRef.current.style.transform = '';
          setPullState({ distance: 0, ready: false, refreshing: false });
          return;
        }
        event.preventDefault();
        const damped = computeDampedPull(dy);
        const ready = damped >= PULL_READY_PX;
        g.lastPull = damped;

        if (ready && !pullReadyRef.current) {
          pullReadyRef.current = true;
          tryVibrate(10);
        } else if (!ready && pullReadyRef.current) {
          pullReadyRef.current = false;
        }

        clearPendingRaf();
        rafRef.current = window.requestAnimationFrame(() => {
          rafRef.current = 0;
          if (contentRef.current && !prefersReducedMotion()) {
            contentRef.current.style.transform = `translate3d(0, ${damped}px, 0)`;
          }
          setPullState({ distance: damped, ready, refreshing: false });
        });
        return;
      }

      if (g.mode === 'swipe') {
        event.preventDefault();
        const direction = dx < 0 ? 'next' : 'prev';
        const targetTab = getAdjacentMobileTab(locationPathRef.current, direction);
        const dampedX = computeDampedSwipe(dx, { hasTarget: Boolean(targetTab) });
        const progress = targetTab ? Math.min(1, Math.abs(dx) / 68) : 0;
        const willCommit = Boolean(targetTab) && Math.abs(dx) >= 68;

        if (willCommit && !swipeCommitRef.current) {
          swipeCommitRef.current = true;
          tryVibrate(8);
        } else if (!willCommit && swipeCommitRef.current) {
          swipeCommitRef.current = false;
        }

        clearPendingRaf();
        rafRef.current = window.requestAnimationFrame(() => {
          rafRef.current = 0;
          if (contentRef.current && !prefersReducedMotion()) {
            contentRef.current.style.transform = `translate3d(${dampedX}px, 0, 0)`;
          }
          setSwipePreview({
            active: true,
            direction,
            targetTab,
            progress,
            willCommit,
          });
        });
      }
    };

    const finishGesture = (isCancel) => {
      const g = gestureRef.current;
      if (!g.active) return;

      const mode = g.mode;
      const dx = g.lastDx;
      const lastPull = g.lastPull;
      const durationMs = performance.now() - g.startTime;

      g.active = false;
      g.mode = null;
      g.lastDx = 0;
      g.lastPull = 0;
      clearPendingRaf();

      if (mode === 'pull') {
        const shouldRefresh = !isCancel && lastPull >= PULL_READY_PX;
        if (shouldRefresh) {
          refreshingRef.current = true;
          setPullState({ distance: SETTLE_PULL_PX, ready: true, refreshing: true });
          if (contentRef.current && !prefersReducedMotion()) {
            contentRef.current.style.transition = SNAP_TRANSITION;
            contentRef.current.style.transform = `translate3d(0, ${SETTLE_PULL_PX}px, 0)`;
          }

          dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);

          if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            toast('Sedang offline · menyegarkan data lokal', { id: 'lf-pull-offline' });
            reloadTimerRef.current = window.setTimeout(() => {
              refreshingRef.current = false;
              setPullState({ distance: 0, ready: false, refreshing: false });
              springReset(SNAP_TRANSITION, 270);
              reloadTimerRef.current = 0;
            }, 450);
          } else {
            reloadTimerRef.current = window.setTimeout(() => {
              window.location.reload();
              reloadTimerRef.current = 0;
            }, 260);
          }
        } else {
          setPullState({ distance: 0, ready: false, refreshing: false });
          springReset(SNAP_TRANSITION, 270);
        }
        pullReadyRef.current = false;
        return;
      }

      if (mode === 'swipe') {
        const commitDir = isCancel ? null : shouldCommitSwipe({ dx, durationMs });
        const targetTab = commitDir ? getAdjacentMobileTab(locationPathRef.current, commitDir) : null;

        setSwipePreview({ active: false, direction: null, targetTab: null, progress: 0, willCommit: false });
        swipeCommitRef.current = false;

        if (targetTab) {
          clearContentTransform();
          if (typeof onSwipeNavigateRef.current === 'function') {
            onSwipeNavigateRef.current(commitDir);
          }
          navigateRef.current(targetTab.path);
          window.scrollTo({ top: 0, behavior: 'auto' });
        } else {
          springReset(SWIPE_SNAP_TRANSITION, 250);
        }
      }
    };

    const onTouchEnd = () => finishGesture(false);
    const onTouchCancel = () => finishGesture(true);

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchCancel);
      clearPendingRaf();
      clearTimers();
      clearContentTransform();
    };
  }, [enableTabSwipe, enablePullRefresh]);

  const showPullIndicator = pullState.distance > 6 || pullState.refreshing;
  const pullProgress = Math.min(1, pullState.distance / PULL_READY_PX);
  const pullLabel = pullState.refreshing
    ? 'Menyegarkan…'
    : pullState.ready
      ? 'Lepas untuk segarkan'
      : 'Tarik untuk segarkan';

  return (
    <div ref={shellRef} className="relative">
      {/* Mobile Pull-to-Refresh Liquid Glass Pill */}
      {showPullIndicator && (
        <div
          aria-live="polite"
          role="status"
          className="md:hidden pointer-events-none fixed left-1/2 top-[max(0.75rem,env(safe-area-inset-top))] z-[65]"
          style={{
            transform: `translate3d(-50%, ${Math.round(Math.min(18, pullProgress * 18))}px, 0)`,
            opacity: pullState.refreshing ? 1 : Math.min(1, pullProgress * 1.25),
            transition: pullState.refreshing ? 'transform 220ms ease, opacity 180ms ease' : 'none',
          }}
        >
          <div className="liquid-nav rounded-full px-3.5 py-2 flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100 shadow-lg">
            <RefreshCw
              size={14}
              aria-hidden="true"
              className={pullState.refreshing ? 'animate-spin text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-300'}
              style={
                pullState.refreshing
                  ? undefined
                  : { transform: `rotate(${Math.round(pullProgress * 220)}deg)` }
              }
            />
            <span className="whitespace-nowrap">{pullLabel}</span>
          </div>
        </div>
      )}

      {/* Mobile Edge Tab-Swipe Preview Pill */}
      {swipePreview.active && swipePreview.targetTab && (
        <div
          aria-hidden="true"
          className={`md:hidden pointer-events-none fixed top-1/2 -translate-y-1/2 z-[65] ${
            swipePreview.direction === 'next' ? 'right-3' : 'left-3'
          }`}
          style={{
            opacity: Math.max(0.35, Math.min(1, swipePreview.progress * 1.15)),
            transform: `translate3d(0, -50%, 0) scale(${0.92 + Math.min(0.08, swipePreview.progress * 0.08)})`,
            transition: 'background-color 140ms ease, color 140ms ease',
          }}
        >
          <div
            className={`rounded-full px-3.5 py-2 flex items-center gap-1.5 text-xs font-semibold shadow-lg transition-colors ${
              swipePreview.willCommit
                ? 'liquid-primary text-white'
                : 'liquid-nav text-slate-800 dark:text-slate-100'
            }`}
          >
            {swipePreview.direction === 'prev' && <ArrowLeft size={14} aria-hidden="true" />}
            <span className="whitespace-nowrap">{swipePreview.targetTab.label}</span>
            {swipePreview.direction === 'next' && <ArrowRight size={14} aria-hidden="true" />}
          </div>
        </div>
      )}

      <div ref={contentRef}>{children}</div>
    </div>
  );
}
