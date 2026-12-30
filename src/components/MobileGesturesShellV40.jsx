import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  CirclePlus,
  Home,
  PiggyBank,
  RefreshCw,
  WalletCards,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  computeDampedPull,
  computeDampedSwipe,
  computeScrollRatio,
  computeTargetScrollTop,
  dispatchUiEvent,
  getAdjacentMobileTab,
  MOBILE_TAB_ROUTES,
  shouldCommitSwipe,
  UI_EVENTS,
} from '../lib/uiEnhancementsV40';
import { getTabHeight, setTabHeight } from '../lib/tabViewCacheV43';

const PULL_READY_PX = 64;
const SETTLE_PULL_PX = 56;
const EDGE_GUARD_PX = 18;
const SNAP_TRANSITION = 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)';
const SWIPE_SNAP_TRANSITION = 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease';
const SWIPE_COMMIT_TRANSITION = 'transform 115ms cubic-bezier(0.32, 0.72, 0, 1), opacity 115ms ease-out';
const SWIPE_COMMIT_DURATION_MS = 115;

const RING_RADIUS = 16;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const TAB_ICON_BY_PATH = {
  '/': Home,
  '/rekap': BarChart3,
  '/input': CirclePlus,
  '/wallet': WalletCards,
  '/planning': PiggyBank,
};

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
  const commitTimerRef = useRef(0);
  const pullReadyRef = useRef(false);
  const swipeCommitRef = useRef(false);
  const refreshingRef = useRef(false);
  const committingSwipeRef = useRef(false);
  const scrollSyncCleanupRef = useRef(null);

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
    const activePath = location.pathname;
    locationPathRef.current = activePath;
    return () => {
      const currentHeight = Math.max(
        document.documentElement?.scrollHeight || 0,
        document.body?.scrollHeight || 0,
      );
      setTabHeight(activePath, currentHeight);
    };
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
      if (commitTimerRef.current) {
        window.clearTimeout(commitTimerRef.current);
        commitTimerRef.current = 0;
      }
    };

    // Always strip transform, opacity & will-change after gestures so position:fixed children never get trapped.
    const clearContentTransform = () => {
      const content = contentRef.current;
      if (!content) return;
      content.style.transition = '';
      content.style.transform = '';
      content.style.opacity = '';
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
      content.style.transform = 'translate3d(0, 0, 0) scale(1)';
      content.style.opacity = '1';
      if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = window.setTimeout(() => {
        clearContentTransform();
        resetTimerRef.current = 0;
      }, delayMs);
    };

    const applyInstantScroll = (top) => {
      const safeTop = Math.max(0, Math.round(Number(top) || 0));
      const rootEl = document.documentElement;
      if (rootEl) rootEl.style.scrollBehavior = 'auto';
      try {
        window.scrollTo({ top: safeTop, behavior: 'instant' });
      } catch {
        window.scrollTo(0, safeTop);
      }
      if (Math.abs(window.scrollY - safeTop) > 1) {
        if (rootEl) rootEl.scrollTop = safeTop;
        if (document.body) document.body.scrollTop = safeTop;
      }
    };

    const cancelScrollSync = () => {
      if (typeof scrollSyncCleanupRef.current === 'function') {
        scrollSyncCleanupRef.current();
      }
    };

    const syncSwipeScrollPosition = (targetRatio, { cachedHeight = 0, onFirstPosition } = {}) => {
      cancelScrollSync();

      const rootEl = document.documentElement;
      const contentEl = contentRef.current;
      const prevScrollBehavior = rootEl ? rootEl.style.scrollBehavior : '';
      if (rootEl) rootEl.style.scrollBehavior = 'auto';

      let didReveal = false;
      const revealOnce = () => {
        if (didReveal) return;
        didReveal = true;
        if (typeof onFirstPosition === 'function') {
          onFirstPosition();
        }
      };

      if (targetRatio <= 0) {
        let active = true;
        let rafId = 0;
        const cleanup = () => {
          if (!active) return;
          active = false;
          if (rafId) window.cancelAnimationFrame(rafId);
          if (rootEl) rootEl.style.scrollBehavior = prevScrollBehavior;
          revealOnce();
          if (scrollSyncCleanupRef.current === cleanup) {
            scrollSyncCleanupRef.current = null;
          }
        };
        scrollSyncCleanupRef.current = cleanup;
        applyInstantScroll(0);
        rafId = window.requestAnimationFrame(() => {
          rafId = 0;
          if (!active) return;
          applyInstantScroll(0);
          cleanup();
        });
        return;
      }

      if (contentEl && cachedHeight > window.innerHeight) {
        contentEl.style.minHeight = `${Math.round(cachedHeight)}px`;
      }

      let active = true;
      let raf1 = 0;
      let resizeRaf = 0;
      let timer = 0;
      let observer = null;

      const clearMinHeight = () => {
        if (contentRef.current) {
          contentRef.current.style.minHeight = '';
        }
      };

      const cleanup = () => {
        if (!active) return;
        active = false;
        if (raf1) window.cancelAnimationFrame(raf1);
        if (resizeRaf) window.cancelAnimationFrame(resizeRaf);
        if (timer) window.clearTimeout(timer);
        if (observer) observer.disconnect();
        window.removeEventListener('touchstart', cleanup);
        window.removeEventListener('wheel', cleanup);
        clearMinHeight();
        if (rootEl) rootEl.style.scrollBehavior = prevScrollBehavior;
        revealOnce();
        if (scrollSyncCleanupRef.current === cleanup) {
          scrollSyncCleanupRef.current = null;
        }
      };

      const applyTargetScroll = () => {
        if (!active) return;
        const scrollHeight = Math.max(
          document.documentElement?.scrollHeight || 0,
          document.body?.scrollHeight || 0,
        );
        const targetTop = computeTargetScrollTop({
          ratio: targetRatio,
          targetScrollHeight: scrollHeight,
          innerHeight: window.innerHeight,
        });
        if (Math.abs(window.scrollY - targetTop) > 1) {
          applyInstantScroll(targetTop);
        }
      };

      scrollSyncCleanupRef.current = cleanup;

      raf1 = window.requestAnimationFrame(() => {
        raf1 = 0;
        if (!active) return;
        applyTargetScroll();
        revealOnce();
      });

      if (typeof ResizeObserver === 'function' && contentRef.current) {
        observer = new ResizeObserver(() => {
          if (!active || resizeRaf) return;
          resizeRaf = window.requestAnimationFrame(() => {
            resizeRaf = 0;
            if (!active) return;
            applyTargetScroll();
          });
        });
        observer.observe(contentRef.current);
        if (contentRef.current.firstElementChild) {
          observer.observe(contentRef.current.firstElementChild);
        }
      }

      window.addEventListener('touchstart', cleanup, { passive: true, once: true });
      window.addEventListener('wheel', cleanup, { passive: true, once: true });
      timer = window.setTimeout(cleanup, 900);
    };

    const onTouchStart = (event) => {
      cancelScrollSync();
      if (!isMobileViewport() || refreshingRef.current || committingSwipeRef.current) return;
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
      if (!g.active || refreshingRef.current || committingSwipeRef.current) return;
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
            contentRef.current.style.willChange = 'transform, opacity';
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
        const dampedX = computeDampedSwipe(dx, { hasTarget: Boolean(targetTab), maxDrag: 132 });
        const progress = targetTab ? Math.min(1, Math.abs(dx) / 68) : 0;
        const willCommit = Boolean(targetTab) && Math.abs(dx) >= 68;

        if (willCommit && !swipeCommitRef.current) {
          swipeCommitRef.current = true;
          tryVibrate(10);
        } else if (!willCommit && swipeCommitRef.current) {
          swipeCommitRef.current = false;
        }

        clearPendingRaf();
        rafRef.current = window.requestAnimationFrame(() => {
          rafRef.current = 0;
          if (contentRef.current && !prefersReducedMotion()) {
            if (targetTab) {
              const scale = 1 - progress * 0.032;
              const opacity = 1 - progress * 0.16;
              contentRef.current.style.transform = `translate3d(${dampedX}px, 0, 0) scale(${scale.toFixed(4)})`;
              contentRef.current.style.opacity = opacity.toFixed(3);
            } else {
              contentRef.current.style.transform = `translate3d(${dampedX}px, 0, 0)`;
              contentRef.current.style.opacity = '1';
            }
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

        if (!isCancel && targetTab) {
          const sourceHeight = Math.max(
            document.documentElement?.scrollHeight || 0,
            document.body?.scrollHeight || 0,
          );
          setTabHeight(locationPathRef.current, sourceHeight);
          const cachedHeight = getTabHeight(targetTab.path);
          const sourceRatio = computeScrollRatio({
            scrollY: window.scrollY,
            scrollHeight: sourceHeight,
            innerHeight: window.innerHeight,
          });

          if (!prefersReducedMotion() && contentRef.current) {
            committingSwipeRef.current = true;
            const exitX = commitDir === 'next' ? -78 : 78;
            contentRef.current.style.transition = SWIPE_COMMIT_TRANSITION;
            contentRef.current.style.transform = `translate3d(${exitX}px, 0, 0) scale(0.955)`;
            contentRef.current.style.opacity = '0';

            commitTimerRef.current = window.setTimeout(() => {
              commitTimerRef.current = 0;
              committingSwipeRef.current = false;
              if (typeof onSwipeNavigateRef.current === 'function') {
                onSwipeNavigateRef.current(commitDir);
              }
              navigateRef.current(targetTab.path);
              syncSwipeScrollPosition(sourceRatio, {
                cachedHeight,
                onFirstPosition: clearContentTransform,
              });
            }, SWIPE_COMMIT_DURATION_MS);
          } else {
            clearContentTransform();
            if (typeof onSwipeNavigateRef.current === 'function') {
              onSwipeNavigateRef.current(commitDir);
            }
            navigateRef.current(targetTab.path);
            syncSwipeScrollPosition(sourceRatio, { cachedHeight });
          }
        } else {
          springReset(SWIPE_SNAP_TRANSITION, 290);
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
      cancelScrollSync();
      committingSwipeRef.current = false;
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

  const TargetIcon = swipePreview.targetTab
    ? (TAB_ICON_BY_PATH[swipePreview.targetTab.path] || Home)
    : Home;
  const targetIndex = swipePreview.targetTab
    ? MOBILE_TAB_ROUTES.findIndex((tab) => tab.path === swipePreview.targetTab.path)
    : -1;
  const peekOffsetX = swipePreview.direction === 'next'
    ? Math.round((1 - swipePreview.progress) * 34)
    : -Math.round((1 - swipePreview.progress) * 34);
  const peekScale = swipePreview.willCommit
    ? 1.05
    : 0.9 + Math.min(0.1, swipePreview.progress * 0.1);
  const ringOffset = RING_CIRCUMFERENCE * (1 - swipePreview.progress);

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

      {/* Subtle Edge Depth Vignette during Swipe */}
      {swipePreview.active && swipePreview.targetTab && (
        <div
          aria-hidden="true"
          className={`md:hidden pointer-events-none fixed inset-y-0 z-[60] w-14 ${
            swipePreview.direction === 'next' ? 'right-0' : 'left-0'
          }`}
          style={{
            opacity: swipePreview.progress * 0.28,
            background: swipePreview.direction === 'next'
              ? 'linear-gradient(to left, rgba(2, 6, 23, 0.48), transparent)'
              : 'linear-gradient(to right, rgba(2, 6, 23, 0.48), transparent)',
          }}
        />
      )}

      {/* iOS Frosted Edge Peek Card with Progress Ring & 5-Dot Tab Rail */}
      {swipePreview.active && swipePreview.targetTab && (
        <div
          aria-hidden="true"
          className={`md:hidden pointer-events-none fixed top-1/2 z-[65] ${
            swipePreview.direction === 'next' ? 'right-3' : 'left-3'
          }`}
          style={{
            opacity: Math.max(0.25, Math.min(1, swipePreview.progress * 1.2)),
            transform: `translate3d(${peekOffsetX}px, -50%, 0) scale(${peekScale.toFixed(3)})`,
            transition: 'background-color 150ms ease, color 150ms ease, border-color 150ms ease',
          }}
        >
          <div
            style={swipePreview.willCommit ? { backgroundColor: 'rgba(9, 13, 24, 0.96)' } : undefined}
            className={`w-[78px] rounded-[24px] px-2.5 py-3 flex flex-col items-center gap-1.5 backdrop-blur-xl shadow-[0_18px_42px_rgba(2,6,23,0.34)] transition-colors ${
              swipePreview.willCommit
                ? 'bg-[#090d18]/[0.96] text-[#ffffff] border border-white/15'
                : 'bg-[#ffffff]/[0.92] dark:bg-[#0f172a]/[0.92] text-slate-900 dark:text-slate-100 border border-slate-200/80 dark:border-white/15'
            }`}
          >
            <div className="relative w-10 h-10 flex items-center justify-center">
              <svg width="40" height="40" viewBox="0 0 40 40" className="-rotate-90" aria-hidden="true">
                <circle
                  cx="20"
                  cy="20"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity={swipePreview.willCommit ? 0.18 : 0.14}
                  strokeWidth="2.5"
                />
                <circle
                  cx="20"
                  cy="20"
                  r={RING_RADIUS}
                  fill="none"
                  stroke={swipePreview.willCommit ? '#34d399' : 'currentColor'}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={ringOffset}
                />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center">
                <TargetIcon size={17} strokeWidth={2.1} aria-hidden="true" />
              </span>
            </div>

            <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap leading-none">
              {swipePreview.targetTab.label}
            </span>

            <div className="flex items-center gap-1 pt-0.5">
              {MOBILE_TAB_ROUTES.map((tab, idx) => {
                const isTarget = idx === targetIndex;
                return (
                  <span
                    key={tab.path}
                    className={`h-1 rounded-full transition-all ${
                      isTarget
                        ? swipePreview.willCommit
                          ? 'w-3.5 bg-emerald-400'
                          : 'w-3.5 bg-slate-900 dark:bg-[#ffffff]'
                        : swipePreview.willCommit
                          ? 'w-1 bg-white/30'
                          : 'w-1 bg-slate-400/45 dark:bg-white/25'
                    }`}
                  />
                );
              })}
            </div>
          </div>
        </div>
      )}

      <div ref={contentRef}>{children}</div>
    </div>
  );
}
