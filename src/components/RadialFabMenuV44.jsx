import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDownLeft,
  ArrowRightLeft,
  ArrowUpRight,
  Camera,
  CirclePlus,
  Inbox,
  X,
} from 'lucide-react';
import {
  computeRadialFanPositions,
  findHoveredRadialAction,
  RADIAL_FAB_ACTIONS,
} from '../lib/iosSpatialV44';
import { triggerLightHaptic } from '../lib/iosMotionV42';

const HOLD_OPEN_MS = 220;
const FAN_RADIUS = 112;
const NODE_SIZE = 52;
const HUB_SIZE = 48;
const DRAG_CANCEL_PX = 14;
const CLICK_SUPPRESS_MS = 380;

const ICON_BY_ACTION = {
  expense: ArrowUpRight,
  income: ArrowDownLeft,
  scan: Camera,
  transfer: ArrowRightLeft,
  inbox: Inbox,
};

const TONE_RING = {
  rose: 'text-rose-600 dark:text-rose-300',
  emerald: 'text-emerald-700 dark:text-emerald-300',
  sky: 'text-sky-700 dark:text-sky-300',
  amber: 'text-amber-700 dark:text-amber-300',
  slate: 'text-slate-800 dark:text-slate-100',
};

function clearDocumentSelection() {
  try {
    window.getSelection?.()?.removeAllRanges?.();
  } catch {
    // Ignore environments without Selection API
  }
}

export default function RadialFabMenuV44({
  path = '/input',
  label = 'Catat',
  active = false,
  navCompact = false,
  navState,
  variant = 'mobile',
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const isDesktop = variant === 'desktop';
  const direction = isDesktop ? 'down' : 'up';

  const buttonRef = useRef(null);
  const holdTimerRef = useRef(null);
  const suppressClickTimerRef = useRef(null);
  const suppressNextClickRef = useRef(false);
  const lastTouchTimeRef = useRef(0);
  const mouseCleanupRef = useRef(null);

  const touchStateRef = useRef({
    active: false,
    openedByHold: false,
    touchStartX: 0,
    touchStartY: 0,
    originX: 0,
    originY: 0,
    hoveredId: null,
  });

  const [menuOpen, setMenuOpen] = useState(false);
  const [pressing, setPressing] = useState(false);
  const [anchor, setAnchor] = useState({ x: 0, y: 0 });
  const [hoveredId, setHoveredId] = useState(null);

  const positions = useMemo(
    () => computeRadialFanPositions(RADIAL_FAB_ACTIONS, FAN_RADIUS, direction),
    [direction],
  );

  // Keep latest values accessible inside native DOM touch/mouse handlers without re-binding mid-gesture.
  const positionsRef = useRef(positions);
  const directionRef = useRef(direction);
  const navigateRef = useRef(navigate);

  useEffect(() => {
    positionsRef.current = positions;
  }, [positions]);

  useEffect(() => {
    directionRef.current = direction;
  }, [direction]);

  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);

  const clearHoldTimer = () => {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  const clearSuppressClickTimer = () => {
    if (suppressClickTimerRef.current) {
      window.clearTimeout(suppressClickTimerRef.current);
      suppressClickTimerRef.current = null;
    }
  };

  const scheduleClearSuppressClick = () => {
    clearSuppressClickTimer();
    suppressClickTimerRef.current = window.setTimeout(() => {
      suppressClickTimerRef.current = null;
      suppressNextClickRef.current = false;
    }, CLICK_SUPPRESS_MS);
  };

  const computeAnchorFromButton = () => {
    const dir = directionRef.current;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 844;
    const el = buttonRef.current;
    const rect = el ? el.getBoundingClientRect() : null;
    const rawX = rect ? rect.left + rect.width / 2 : vw / 2;
    const rawY = rect ? rect.top + rect.height / 2 : dir === 'down' ? 68 : vh - 54;

    const minEdgeX = Math.min(FAN_RADIUS + 38, Math.floor(vw / 2));
    const clampedX = Math.max(minEdgeX, Math.min(vw - minEdgeX, rawX));
    const clampedY = dir === 'down'
      ? Math.max(36, Math.min(vh - FAN_RADIUS - 84, rawY))
      : Math.max(FAN_RADIUS + 84, Math.min(vh - 36, rawY));

    return { x: Math.round(clampedX), y: Math.round(clampedY) };
  };

  const closeFan = () => {
    setMenuOpen(false);
    setHoveredId(null);
    setPressing(false);
    touchStateRef.current.hoveredId = null;
  };

  const openFan = () => {
    const center = computeAnchorFromButton();
    clearDocumentSelection();
    setPressing(false);
    setAnchor(center);
    setHoveredId(null);
    touchStateRef.current.hoveredId = null;
    setMenuOpen(true);
    triggerLightHaptic(14);
    return center;
  };

  const navigateTo = (targetPath, state) => {
    closeFan();
    navigateRef.current(targetPath, state ? { state } : undefined);
  };

  useEffect(() => {
    return () => {
      clearHoldTimer();
      clearSuppressClickTimer();
      mouseCleanupRef.current?.();
      mouseCleanupRef.current = null;
    };
  }, []);

  // Close on route or query transitions (including same-route /input?type=... shortcuts).
  useEffect(() => {
    closeFan();
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') closeFan();
    };
    const onResize = () => closeFan();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [menuOpen]);

  // Native DOM touch listeners allow { passive: false } on touchmove so iOS Safari cannot scroll during thumb-slide.
  useEffect(() => {
    const el = buttonRef.current;
    if (!el) return undefined;

    const handleTouchStart = (event) => {
      if (event.touches.length !== 1) return;
      lastTouchTimeRef.current = Date.now();
      clearHoldTimer();
      clearSuppressClickTimer();
      suppressNextClickRef.current = false;

      const touch = event.touches[0];
      touchStateRef.current = {
        active: true,
        openedByHold: false,
        touchStartX: touch.clientX,
        touchStartY: touch.clientY,
        originX: 0,
        originY: 0,
        hoveredId: null,
      };
      setPressing(true);

      holdTimerRef.current = window.setTimeout(() => {
        holdTimerRef.current = null;
        if (!touchStateRef.current.active) return;
        const center = openFan();
        touchStateRef.current.openedByHold = true;
        touchStateRef.current.originX = center.x;
        touchStateRef.current.originY = center.y;
        suppressNextClickRef.current = true;
      }, HOLD_OPEN_MS);
    };

    const handleTouchMove = (event) => {
      const st = touchStateRef.current;
      if (!st.active || event.touches.length !== 1) return;
      const touch = event.touches[0];

      if (!st.openedByHold) {
        if (Math.hypot(touch.clientX - st.touchStartX, touch.clientY - st.touchStartY) > DRAG_CANCEL_PX) {
          clearHoldTimer();
          st.active = false;
          setPressing(false);
        }
        return;
      }

      event.preventDefault();
      const dx = touch.clientX - st.originX;
      const dy = touch.clientY - st.originY;
      const hit = findHoveredRadialAction({ dx, dy, positions: positionsRef.current });
      const nextId = hit?.id || null;
      if (nextId !== st.hoveredId) {
        st.hoveredId = nextId;
        setHoveredId(nextId);
        if (nextId) triggerLightHaptic(8);
      }
    };

    const handleTouchEnd = () => {
      clearHoldTimer();
      setPressing(false);
      const st = touchStateRef.current;
      if (!st.active) return;
      st.active = false;

      if (st.openedByHold) {
        const selected = positionsRef.current.find((item) => item.id === st.hoveredId);
        st.openedByHold = false;
        st.hoveredId = null;
        scheduleClearSuppressClick();
        if (selected) {
          triggerLightHaptic(12);
          navigateTo(selected.path);
        }
      }
    };

    el.addEventListener('touchstart', handleTouchStart, { passive: true });
    el.addEventListener('touchmove', handleTouchMove, { passive: false });
    el.addEventListener('touchend', handleTouchEnd, { passive: true });
    el.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    return () => {
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchmove', handleTouchMove);
      el.removeEventListener('touchend', handleTouchEnd);
      el.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, []);

  const handleMouseDown = (event) => {
    if (event.button !== 0) return;
    if (Date.now() - lastTouchTimeRef.current < 800) return;

    mouseCleanupRef.current?.();
    mouseCleanupRef.current = null;
    clearHoldTimer();
    clearSuppressClickTimer();
    suppressNextClickRef.current = false;

    const startX = event.clientX;
    const startY = event.clientY;
    const st = {
      active: true,
      openedByHold: false,
      originX: 0,
      originY: 0,
      hoveredId: null,
    };
    setPressing(true);

    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      if (!st.active) return;
      const center = openFan();
      st.openedByHold = true;
      st.originX = center.x;
      st.originY = center.y;
      suppressNextClickRef.current = true;
    }, HOLD_OPEN_MS);

    const onWindowMouseMove = (moveEvent) => {
      if (!st.active) return;
      if (!st.openedByHold) {
        if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) > DRAG_CANCEL_PX) {
          clearHoldTimer();
          st.active = false;
          setPressing(false);
          cleanup();
        }
        return;
      }

      const dx = moveEvent.clientX - st.originX;
      const dy = moveEvent.clientY - st.originY;
      const hit = findHoveredRadialAction({ dx, dy, positions: positionsRef.current });
      const nextId = hit?.id || null;
      if (nextId !== st.hoveredId) {
        st.hoveredId = nextId;
        setHoveredId(nextId);
        if (nextId) triggerLightHaptic(8);
      }
    };

    const onWindowMouseUp = () => {
      clearHoldTimer();
      setPressing(false);
      if (st.active && st.openedByHold) {
        const selected = positionsRef.current.find((item) => item.id === st.hoveredId);
        st.openedByHold = false;
        st.hoveredId = null;
        scheduleClearSuppressClick();
        if (selected) {
          triggerLightHaptic(12);
          navigateTo(selected.path);
        }
      }
      st.active = false;
      cleanup();
    };

    const cleanup = () => {
      window.removeEventListener('mousemove', onWindowMouseMove);
      window.removeEventListener('mouseup', onWindowMouseUp);
      if (mouseCleanupRef.current === cleanup) {
        mouseCleanupRef.current = null;
      }
    };

    mouseCleanupRef.current = cleanup;
    window.addEventListener('mousemove', onWindowMouseMove);
    window.addEventListener('mouseup', onWindowMouseUp);
  };

  const handleClick = (event) => {
    if (suppressNextClickRef.current) {
      event.preventDefault();
      clearSuppressClickTimer();
      suppressNextClickRef.current = false;
      return;
    }
    if (menuOpen) {
      event.preventDefault();
      closeFan();
      return;
    }
    triggerLightHaptic(8);
    navigateTo(path, navState);
  };

  const handleContextMenu = (event) => {
    event.preventDefault();
    if (touchStateRef.current.active || touchStateRef.current.openedByHold) return;
    if (menuOpen) closeFan();
    else openFan();
  };

  const hoveredAction = hoveredId ? positions.find((item) => item.id === hoveredId) : null;
  const statusPillTop = direction === 'down'
    ? Math.min((typeof window !== 'undefined' ? window.innerHeight : 844) - 44, anchor.y + FAN_RADIUS + 56)
    : Math.max(72, anchor.y - FAN_RADIUS - 62);

  const portalOverlay = typeof document !== 'undefined'
    ? createPortal(
      <AnimatePresence>
        {menuOpen && (
          <div
            data-no-tab-swipe="true"
            style={{ touchAction: 'none' }}
            className="lf-no-select fixed inset-0 z-[10060]"
            role="dialog"
            aria-modal="true"
            aria-label="Shortcut cepat satu ibu jari"
          >
            <motion.button
              type="button"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={closeFan}
              aria-label="Tutup shortcut cepat"
              style={{ backgroundColor: 'rgba(2, 6, 23, 0.38)' }}
              className="absolute inset-0 backdrop-blur-[6px]"
            />

            {/* Elevated center hub keeping the '+' anchor crisp above the scrim */}
            <motion.button
              type="button"
              onClick={closeFan}
              aria-label="Tutup menu shortcut"
              initial={{ opacity: 0, scale: 0.85, rotate: 0 }}
              animate={{ opacity: 1, scale: 1, rotate: 90 }}
              exit={{ opacity: 0, scale: 0.85, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 480, damping: 28 }}
              style={{
                left: anchor.x - HUB_SIZE / 2,
                top: anchor.y - HUB_SIZE / 2,
              }}
              className="fixed z-[10062] w-12 h-12 rounded-[1.15rem] liquid-primary text-white flex items-center justify-center ring-2 ring-white/40 shadow-xl"
            >
              <X size={21} strokeWidth={2.3} aria-hidden="true" />
            </motion.button>

            {/* Floating dynamic status label pill */}
            <div
              style={{ left: anchor.x, top: statusPillTop }}
              className="pointer-events-none fixed -translate-x-1/2 z-[10062]"
            >
              <motion.div
                key={hoveredAction?.id || 'hint'}
                initial={{ opacity: 0, y: direction === 'down' ? -6 : 6, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: direction === 'down' ? -4 : 4, scale: 0.94 }}
                transition={{ duration: 0.15 }}
                style={{ backgroundColor: 'rgba(9, 13, 24, 0.94)' }}
                className="px-3.5 py-1.5 rounded-full text-xs font-semibold text-[#ffffff] border border-white/15 shadow-lg whitespace-nowrap"
              >
                {hoveredAction ? hoveredAction.label : 'Geser atau ketuk shortcut'}
              </motion.div>
            </div>

            {/* Radial Spring Fan action nodes */}
            {positions.map((action, idx) => {
              const ActionIcon = ICON_BY_ACTION[action.id] || CirclePlus;
              const isHovered = hoveredId === action.id;
              return (
                <motion.button
                  key={action.id}
                  type="button"
                  role="menuitem"
                  aria-label={action.label}
                  onClick={() => {
                    triggerLightHaptic(12);
                    navigateTo(action.path);
                  }}
                  initial={{ opacity: 0, x: 0, y: 0, scale: 0.3 }}
                  animate={{
                    opacity: 1,
                    x: action.x,
                    y: action.y,
                    scale: isHovered ? 1.16 : 1,
                  }}
                  exit={{ opacity: 0, x: 0, y: 0, scale: 0.3 }}
                  transition={{
                    type: 'spring',
                    stiffness: 480,
                    damping: 26,
                    mass: 0.72,
                    delay: idx * 0.025,
                  }}
                  style={{
                    left: anchor.x - NODE_SIZE / 2,
                    top: anchor.y - NODE_SIZE / 2,
                    backgroundColor: isHovered ? '#090d18' : undefined,
                  }}
                  className={`fixed z-[10062] w-[52px] h-[52px] min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center shadow-[0_14px_34px_rgba(2,6,23,0.34)] transition-colors ${
                    isHovered
                      ? 'bg-[#090d18] text-[#ffffff] border border-white/25'
                      : `bg-[#ffffff]/[0.96] dark:bg-[#0f172a]/[0.96] border border-slate-200/80 dark:border-white/15 ${TONE_RING[action.tone] || TONE_RING.slate}`
                  }`}
                >
                  <ActionIcon size={21} strokeWidth={2.1} aria-hidden="true" />
                  <span
                    style={isHovered ? { backgroundColor: '#090d18' } : undefined}
                    className={`pointer-events-none absolute top-[calc(100%+5px)] left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full text-[10px] font-semibold leading-tight whitespace-nowrap shadow-sm border ${
                      isHovered
                        ? 'text-[#ffffff] border-white/20'
                        : 'bg-[#ffffff]/[0.95] dark:bg-[#0f172a]/[0.95] text-slate-800 dark:text-slate-100 border-slate-200/70 dark:border-white/15'
                    }`}
                  >
                    {action.shortLabel || action.label}
                  </span>
                </motion.button>
              );
            })}
          </div>
        )}
      </AnimatePresence>,
      document.body,
    )
    : null;

  return (
    <>
      {isDesktop ? (
        <button
          ref={buttonRef}
          type="button"
          data-no-tab-swipe="true"
          style={{ touchAction: 'none' }}
          onClick={handleClick}
          onMouseDown={handleMouseDown}
          onContextMenu={handleContextMenu}
          aria-label="Catat transaksi (tahan untuk shortcut cepat)"
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          className={`lf-no-select liquid-primary inline-flex items-center gap-2 rounded-2xl text-white px-4 py-2.5 text-[13px] font-semibold transition-transform active:scale-[.98] shrink-0 ${
            pressing ? 'scale-[0.94]' : ''
          }`}
        >
          {menuOpen
            ? <X size={16} strokeWidth={2.2} aria-hidden="true" />
            : <CirclePlus size={16} strokeWidth={2} aria-hidden="true" />}
          <span>{label}</span>
        </button>
      ) : (
        <button
          ref={buttonRef}
          type="button"
          data-no-tab-swipe="true"
          style={{ touchAction: 'none' }}
          onClick={handleClick}
          onMouseDown={handleMouseDown}
          onContextMenu={handleContextMenu}
          aria-label="Catat transaksi (tahan untuk shortcut cepat)"
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          className={`lf-no-select flex flex-col items-center justify-center relative min-h-[44px] transition-transform duration-200 ${
            navCompact ? 'top-0' : '-top-1'
          }`}
        >
          <motion.span
            animate={{
              rotate: menuOpen ? 45 : 0,
              scale: menuOpen ? 1.08 : pressing ? 0.9 : 1,
            }}
            whileTap={{ scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 480, damping: 28 }}
            className={`liquid-primary rounded-[1.1rem] text-white flex items-center justify-center ring-[2.5px] shadow-md transition-all duration-200 ${
              navCompact ? 'w-10 h-10' : 'w-11 h-11'
            } ${
              active || menuOpen
                ? 'ring-slate-900/40 dark:ring-white/60'
                : 'ring-white/70 dark:ring-slate-900/80'
            }`}
          >
            {menuOpen
              ? <X size={navCompact ? 19 : 21} strokeWidth={2.3} aria-hidden="true" />
              : <CirclePlus size={navCompact ? 19 : 21} strokeWidth={2.2} aria-hidden="true" />}
          </motion.span>
          <span className="lf-mobile-nav-label text-[10px] font-semibold text-slate-700 dark:text-slate-300 mt-0.5">
            {label}
          </span>
        </button>
      )}

      {portalOverlay}
    </>
  );
}
