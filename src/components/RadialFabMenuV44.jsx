import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDownLeft,
  ArrowRightLeft,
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

const HOLD_OPEN_MS = 240;
const FAN_RADIUS = 92;

const ICON_BY_ACTION = {
  income: ArrowDownLeft,
  scan: Camera,
  transfer: ArrowRightLeft,
  inbox: Inbox,
};

const TONE_RING = {
  emerald: 'text-emerald-700 dark:text-emerald-300',
  sky: 'text-sky-700 dark:text-sky-300',
  amber: 'text-amber-700 dark:text-amber-300',
  slate: 'text-slate-800 dark:text-slate-100',
};

export default function RadialFabMenuV44({
  path = '/input',
  label = 'Catat',
  active = false,
  navCompact = false,
  navState,
}) {
  const navigate = useNavigate();
  const buttonRef = useRef(null);
  const holdTimerRef = useRef(null);
  const touchStateRef = useRef({
    active: false,
    openedByHold: false,
    originX: 0,
    originY: 0,
    hoveredId: null,
  });
  const suppressNextClickRef = useRef(false);

  const [menuOpen, setMenuOpen] = useState(false);
  const [anchor, setAnchor] = useState({ x: 0, y: 0 });
  const [hoveredId, setHoveredId] = useState(null);

  const positions = useMemo(() => computeRadialFanPositions(RADIAL_FAB_ACTIONS, FAN_RADIUS), []);

  const clearHoldTimer = () => {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  useEffect(() => () => clearHoldTimer(), []);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        setHoveredId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const computeAnchorFromButton = () => {
    const el = buttonRef.current;
    if (!el) return { x: window.innerWidth / 2, y: window.innerHeight - 54 };
    const rect = el.getBoundingClientRect();
    const rawX = rect.left + rect.width / 2;
    const rawY = rect.top + rect.height / 2;
    // Clamp horizontally so outer arc pills always stay comfortably inside the viewport.
    const clampedX = Math.max(122, Math.min(window.innerWidth - 122, rawX));
    return { x: Math.round(clampedX), y: Math.round(rawY) };
  };

  const openFan = () => {
    setAnchor(computeAnchorFromButton());
    setHoveredId(null);
    setMenuOpen(true);
    triggerLightHaptic(14);
  };

  const closeFan = () => {
    setMenuOpen(false);
    setHoveredId(null);
    touchStateRef.current.hoveredId = null;
  };

  const navigateTo = (targetPath, state) => {
    closeFan();
    navigate(targetPath, state ? { state } : undefined);
  };

  const handleTouchStart = (event) => {
    if (event.touches.length !== 1) return;
    clearHoldTimer();
    const touch = event.touches[0];
    const center = computeAnchorFromButton();
    touchStateRef.current = {
      active: true,
      openedByHold: false,
      originX: center.x || touch.clientX,
      originY: center.y || touch.clientY,
      hoveredId: null,
    };
    suppressNextClickRef.current = false;

    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      if (!touchStateRef.current.active) return;
      touchStateRef.current.openedByHold = true;
      suppressNextClickRef.current = true;
      setAnchor(center);
      setHoveredId(null);
      setMenuOpen(true);
      triggerLightHaptic(14);
    }, HOLD_OPEN_MS);
  };

  const handleTouchMove = (event) => {
    const st = touchStateRef.current;
    if (!st.active || event.touches.length !== 1) return;
    const touch = event.touches[0];
    const dx = touch.clientX - st.originX;
    const dy = touch.clientY - st.originY;

    if (!st.openedByHold) {
      // Cancel pending hold if user starts scrolling away before the arc blooms.
      if (Math.hypot(dx, dy) > 12) {
        clearHoldTimer();
        st.active = false;
      }
      return;
    }

    event.preventDefault();
    const hit = findHoveredRadialAction({ dx, dy, positions });
    const nextId = hit?.id || null;
    if (nextId !== st.hoveredId) {
      st.hoveredId = nextId;
      setHoveredId(nextId);
      if (nextId) triggerLightHaptic(8);
    }
  };

  const handleTouchEnd = () => {
    clearHoldTimer();
    const st = touchStateRef.current;
    if (!st.active) return;
    st.active = false;

    if (st.openedByHold) {
      const selected = positions.find((item) => item.id === st.hoveredId);
      if (selected) {
        triggerLightHaptic(12);
        navigateTo(selected.path);
      }
      st.openedByHold = false;
      st.hoveredId = null;
    }
  };

  const handleClick = (event) => {
    if (suppressNextClickRef.current) {
      event.preventDefault();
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
    if (menuOpen) closeFan();
    else openFan();
  };

  const hoveredAction = hoveredId ? positions.find((item) => item.id === hoveredId) : null;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        data-no-tab-swipe="true"
        onClick={handleClick}
        onContextMenu={handleContextMenu}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        aria-label="Catat transaksi (tahan untuk shortcut cepat)"
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        className={`lf-no-select flex flex-col items-center justify-center relative transition-transform duration-200 ${
          navCompact ? 'top-0' : '-top-1'
        }`}
      >
        <motion.span
          animate={{ rotate: menuOpen ? 45 : 0, scale: menuOpen ? 1.08 : 1 }}
          whileTap={{ scale: 0.92 }}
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

      <AnimatePresence>
        {menuOpen && (
          <div
            data-no-tab-swipe="true"
            className="lf-no-select md:hidden fixed inset-0 z-[120]"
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
              className="absolute inset-0 bg-slate-950/36 backdrop-blur-[6px]"
            />

            {/* Floating dynamic label above the radial arc */}
            <div
              style={{ left: anchor.x, top: Math.max(88, anchor.y - FAN_RADIUS - 56) }}
              className="pointer-events-none fixed -translate-x-1/2 z-[122]"
            >
              <motion.div
                key={hoveredAction?.id || 'hint'}
                initial={{ opacity: 0, y: 6, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.94 }}
                transition={{ duration: 0.15 }}
                style={{ backgroundColor: 'rgba(9, 13, 24, 0.94)' }}
                className="px-3.5 py-1.5 rounded-full text-xs font-semibold text-[#ffffff] border border-white/15 shadow-lg whitespace-nowrap"
              >
                {hoveredAction ? hoveredAction.label : 'Geser jari ke shortcut'}
              </motion.div>
            </div>

            {/* Radial Spring Nodes */}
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
                    left: anchor.x - 27,
                    top: anchor.y - 27,
                    backgroundColor: isHovered ? '#090d18' : undefined,
                  }}
                  className={`fixed z-[122] w-[54px] h-[54px] rounded-full flex items-center justify-center shadow-[0_14px_34px_rgba(2,6,23,0.34)] transition-colors ${
                    isHovered
                      ? 'bg-[#090d18] text-[#ffffff] border border-white/25'
                      : `bg-[#ffffff]/[0.96] dark:bg-[#0f172a]/[0.96] border border-slate-200/80 dark:border-white/15 ${TONE_RING[action.tone] || TONE_RING.slate}`
                  }`}
                >
                  <ActionIcon size={21} strokeWidth={2.1} aria-hidden="true" />
                </motion.button>
              );
            })}
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
