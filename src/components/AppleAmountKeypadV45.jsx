import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Delete, Grid3X3, Keyboard } from 'lucide-react';
import { rupiahPlain } from '../lib/financeDataV35';
import {
  applyKeypadInput,
  computeAmountDisplayScale,
  shouldTriggerSwipeBackspace,
} from '../lib/iosCraftAndShieldV45';
import { triggerLightHaptic } from '../lib/iosMotionV42';
import { evaluateAmountExpression, QUICK_AMOUNT_CHIPS } from '../lib/uiEnhancementsV40';

const formatChipLabel = (value) => `+${Math.round(value / 1000)}rb`;
const CLEAR_HOLD_MS = 450;

export default function AppleAmountKeypadV45({
  rawInput = '',
  formattedAmount = '',
  onRawInputChange,
  onCommitNumeric,
  accentType = 'expense',
}) {
  const [keypadOpen, setKeypadOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : true
  );
  const [useNativeKeyboard, setUseNativeKeyboard] = useState(false);
  const [digitTick, setDigitTick] = useState(0);
  const [swipeNudge, setSwipeNudge] = useState(0);

  const swipeStartRef = useRef(null);
  const lastTouchSwipeMsRef = useRef(0);
  const clearHoldTimerRef = useRef(null);
  const clearHoldFiredRef = useRef(false);
  const inputRef = useRef(null);

  const evalResult = useMemo(() => evaluateAmountExpression(rawInput), [rawInput]);
  const displayFontSize = computeAmountDisplayScale(formattedAmount || '0');

  useEffect(() => () => {
    if (clearHoldTimerRef.current) {
      window.clearTimeout(clearHoldTimerRef.current);
      clearHoldTimerRef.current = null;
    }
  }, []);

  const triggerDisplayBounce = () => {
    setDigitTick((t) => t + 1);
  };

  const handleKey = (key) => {
    if (key === 'EVAL') {
      if (evalResult.valid) {
        triggerLightHaptic(12);
        onCommitNumeric(evalResult.value);
        triggerDisplayBounce();
      }
      return;
    }

    const next = applyKeypadInput(rawInput, key);
    if (next !== String(rawInput ?? '')) {
      triggerLightHaptic(key === 'CLEAR' ? 14 : key === 'BACKSPACE' ? 6 : 5);
      onRawInputChange(next);
      triggerDisplayBounce();
    }
  };

  const handleAddChip = (chipValue) => {
    const base = evalResult.valid ? evalResult.value : 0;
    const next = base + chipValue;
    triggerLightHaptic(8);
    onCommitNumeric(next);
    triggerDisplayBounce();
  };

  const triggerSwipeBackspace = () => {
    if (!String(rawInput ?? '').length) return;
    handleKey('BACKSPACE');
    setSwipeNudge(-14);
    window.setTimeout(() => setSwipeNudge(0), 180);
  };

  const handleDisplayTouchStart = (event) => {
    if (event.touches.length !== 1) return;
    lastTouchSwipeMsRef.current = Date.now();
    swipeStartRef.current = {
      x: event.touches[0].clientX,
      y: event.touches[0].clientY,
    };
  };

  const handleDisplayTouchEnd = (event) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || !event.changedTouches?.length) return;
    const dx = event.changedTouches[0].clientX - start.x;
    const dy = event.changedTouches[0].clientY - start.y;
    if (shouldTriggerSwipeBackspace({ dx, dy })) {
      triggerSwipeBackspace();
    }
  };

  const handleDisplayPointerDown = (event) => {
    if (event.pointerType === 'touch' || Date.now() - lastTouchSwipeMsRef.current < 600) return;
    swipeStartRef.current = { x: event.clientX, y: event.clientY };
  };

  const handleDisplayPointerUp = (event) => {
    if (event.pointerType === 'touch') return;
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (shouldTriggerSwipeBackspace({ dx, dy })) {
      triggerSwipeBackspace();
    }
  };

  const startBackspaceHold = () => {
    clearHoldFiredRef.current = false;
    if (clearHoldTimerRef.current) window.clearTimeout(clearHoldTimerRef.current);
    clearHoldTimerRef.current = window.setTimeout(() => {
      clearHoldTimerRef.current = null;
      clearHoldFiredRef.current = true;
      handleKey('CLEAR');
    }, CLEAR_HOLD_MS);
  };

  const cancelBackspaceHold = () => {
    if (clearHoldTimerRef.current) {
      window.clearTimeout(clearHoldTimerRef.current);
      clearHoldTimerRef.current = null;
    }
  };

  const handleBackspaceClick = () => {
    if (clearHoldFiredRef.current) {
      clearHoldFiredRef.current = false;
      return;
    }
    handleKey('BACKSPACE');
  };

  const toggleKeypadMode = () => {
    triggerLightHaptic(8);
    if (!keypadOpen) {
      setUseNativeKeyboard(false);
      setKeypadOpen(true);
      inputRef.current?.blur?.();
    } else {
      setUseNativeKeyboard(true);
      setKeypadOpen(false);
      window.setTimeout(() => inputRef.current?.focus?.(), 60);
    }
  };

  const keypadRows = [
    [
      { label: '7', key: '7', kind: 'digit' },
      { label: '8', key: '8', kind: 'digit' },
      { label: '9', key: '9', kind: 'digit' },
      { label: '÷', key: '÷', kind: 'op', ariaLabel: 'Bagi' },
    ],
    [
      { label: '4', key: '4', kind: 'digit' },
      { label: '5', key: '5', kind: 'digit' },
      { label: '6', key: '6', kind: 'digit' },
      { label: '×', key: '×', kind: 'op', ariaLabel: 'Kali' },
    ],
    [
      { label: '1', key: '1', kind: 'digit' },
      { label: '2', key: '2', kind: 'digit' },
      { label: '3', key: '3', kind: 'digit' },
      { label: '−', key: '-', kind: 'op', ariaLabel: 'Kurang' },
    ],
    [
      { label: '000', key: '000', kind: 'util', ariaLabel: 'Tiga nol' },
      { label: '0', key: '0', kind: 'digit' },
      { label: 'BACK', key: 'BACKSPACE', kind: 'back', ariaLabel: 'Hapus satu digit (tahan untuk kosongkan)' },
      evalResult.isExpression
        ? { label: '=', key: 'EVAL', kind: 'eval', ariaLabel: 'Hitung hasil' }
        : { label: '+', key: '+', kind: 'op', ariaLabel: 'Tambah' },
    ],
  ];

  return (
    <div className="pt-5 pb-2 space-y-4 w-full min-w-0">
      {/* Apple Cash style auto-scaling amount display with swipe-to-backspace */}
      <div
        onTouchStart={handleDisplayTouchStart}
        onTouchEnd={handleDisplayTouchEnd}
        onPointerDown={handleDisplayPointerDown}
        onPointerUp={handleDisplayPointerUp}
        className="text-center select-none"
      >
        <label
          htmlFor="transaction-amount"
          className={`text-[10px] font-semibold uppercase tracking-[0.16em] block mb-2.5 ${
            accentType === 'expense'
              ? 'text-rose-600 dark:text-rose-300'
              : 'text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {accentType === 'expense'
            ? 'Nominal Pengeluaran · uang keluar'
            : 'Nominal Pemasukan · uang masuk'}
        </label>

        <motion.div
          animate={{ x: swipeNudge, scale: digitTick > 0 ? [1.028, 1] : 1 }}
          transition={{ type: 'spring', stiffness: 520, damping: 32 }}
          onClick={() => {
            if (!keypadOpen || useNativeKeyboard) inputRef.current?.focus?.();
          }}
          className="flex w-full max-w-full min-w-0 items-center justify-center gap-2 px-2 overflow-hidden"
        >
          <span
            aria-hidden="true"
            className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full text-lg font-bold inline-flex items-center justify-center shrink-0 ${
              accentType === 'expense'
                ? 'bg-rose-500/14 text-rose-600 dark:text-rose-300'
                : 'bg-emerald-500/14 text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {accentType === 'expense' ? '−' : '+'}
          </span>
          <span
            className={`text-base sm:text-lg font-semibold shrink-0 ${
              accentType === 'expense'
                ? 'text-rose-500/80 dark:text-rose-300/80'
                : 'text-emerald-600/80 dark:text-emerald-300/80'
            }`}
          >
            Rp
          </span>
          <div className="relative inline-flex items-center justify-center min-w-[2.2rem] max-w-[calc(100%-5.5rem)] overflow-hidden">
            <span
              aria-hidden="true"
              style={{ fontSize: displayFontSize }}
              className="invisible whitespace-pre px-1.5 font-semibold tracking-[-0.05em] leading-[1.15] tabular-nums pointer-events-none select-none truncate max-w-full"
            >
              {formattedAmount || '0'}
            </span>
            <input
              ref={inputRef}
              id="transaction-amount"
              name="amount"
              size={1}
              inputMode={keypadOpen && !useNativeKeyboard ? 'none' : 'text'}
              autoComplete="off"
              value={formattedAmount}
              onChange={(e) => {
                onRawInputChange(e.target.value);
                triggerDisplayBounce();
              }}
              placeholder="0"
              style={{ fontSize: displayFontSize }}
              className={`lf-amount-input absolute inset-0 w-full h-full min-w-0 text-center font-semibold tracking-[-0.05em] leading-[1.15] tabular-nums bg-transparent outline-none transition-[font-size] duration-150 ${
                accentType === 'expense'
                  ? 'text-rose-600 dark:text-rose-400 placeholder:text-rose-400/45'
                  : 'text-emerald-700 dark:text-emerald-400 placeholder:text-emerald-500/45'
              }`}
            />
          </div>
        </motion.div>

        <div className="mt-2 min-h-[20px] flex items-center justify-center gap-2">
          {String(rawInput ?? '').length > 0 ? (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Geser nominal kiri/kanan untuk hapus 1 digit
            </p>
          ) : (
            <p className="text-[11px] text-slate-400 dark:text-slate-500">
              Ketuk keypad kaca atau pilih chip cepat
            </p>
          )}
        </div>
      </div>

      {/* Live expression evaluation bar */}
      <AnimatePresence initial={false}>
        {evalResult.isExpression && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl border text-xs font-medium max-w-md mx-auto ${
              evalResult.valid
                ? accentType === 'income'
                  ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                  : 'bg-slate-900/[0.04] dark:bg-white/[0.06] border-slate-200/70 dark:border-white/10 text-slate-800 dark:text-slate-100'
                : 'bg-amber-500/10 border-amber-500/20 text-amber-800 dark:text-amber-300'
            }`}
            role="status"
            aria-live="polite"
          >
            <span className="lf-money truncate tabular-nums">
              {evalResult.valid ? `= ${rupiahPlain(evalResult.value)}` : evalResult.error}
            </span>
            {evalResult.valid && (
              <button
                type="button"
                onClick={() => handleKey('EVAL')}
                className="shrink-0 min-h-[34px] inline-flex items-center gap-1 px-3 py-1 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 text-[11px] font-semibold"
              >
                <Check size={12} aria-hidden="true" />
                Terapkan
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Quick chips + Keypad/Keyboard toggle */}
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        {QUICK_AMOUNT_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => handleAddChip(chip)}
            className="min-h-[38px] px-3 py-1.5 rounded-xl liquid-nav-pill text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-white/85 dark:hover:bg-white/12 transition active:scale-[0.95] tabular-nums"
          >
            {formatChipLabel(chip)}
          </button>
        ))}

        <button
          type="button"
          onClick={toggleKeypadMode}
          aria-pressed={keypadOpen}
          aria-label={keypadOpen ? 'Ganti ke keyboard HP' : 'Buka keypad kaca'}
          className={`min-h-[38px] px-3 py-1.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1.5 transition active:scale-[0.95] ${
            keypadOpen
              ? 'liquid-primary text-white'
              : 'liquid-nav-pill text-slate-700 dark:text-slate-200'
          }`}
        >
          {keypadOpen ? <Keyboard size={13} aria-hidden="true" /> : <Grid3X3 size={13} aria-hidden="true" />}
          <span>{keypadOpen ? 'Keyboard' : 'Keypad'}</span>
        </button>
      </div>

      {/* Custom Frosted Liquid Glass 4×4 Numpad */}
      <AnimatePresence initial={false}>
        {keypadOpen && (
          <motion.div
            key="glass-keypad"
            initial={{ opacity: 0, height: 0, y: -6 }}
            animate={{ opacity: 1, height: 'auto', y: 0 }}
            exit={{ opacity: 0, height: 0, y: -6 }}
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            className="overflow-hidden"
          >
            <div
              className="lf-no-select w-full max-w-sm mx-auto pt-1 grid grid-cols-4 gap-2"
              role="group"
              aria-label="Keypad nominal kaca"
            >
              {keypadRows.flat().map((btn) => {
                if (btn.kind === 'back') {
                  return (
                    <button
                      key={btn.key}
                      type="button"
                      onClick={handleBackspaceClick}
                      onTouchStart={startBackspaceHold}
                      onTouchEnd={cancelBackspaceHold}
                      onTouchCancel={cancelBackspaceHold}
                      onMouseDown={startBackspaceHold}
                      onMouseUp={cancelBackspaceHold}
                      onMouseLeave={cancelBackspaceHold}
                      aria-label={btn.ariaLabel}
                      title="Tap hapus 1 digit · Tahan untuk kosongkan"
                      className="min-h-[52px] rounded-2xl touch-manipulation bg-slate-900/[0.05] dark:bg-white/[0.07] border border-slate-200/70 dark:border-white/10 text-slate-800 dark:text-slate-100 flex items-center justify-center transition-transform active:scale-[0.93] hover:bg-slate-900/[0.08] dark:hover:bg-white/[0.11]"
                    >
                      <Delete size={19} strokeWidth={2} aria-hidden="true" />
                    </button>
                  );
                }

                const isOp = btn.kind === 'op';
                const isEval = btn.kind === 'eval';
                const isUtil = btn.kind === 'util';

                return (
                  <button
                    key={btn.key}
                    type="button"
                    disabled={isEval && !evalResult.valid}
                    onClick={() => handleKey(btn.key)}
                    aria-label={btn.ariaLabel || btn.label}
                    className={`min-h-[52px] rounded-2xl touch-manipulation tabular-nums transition-transform active:scale-[0.93] disabled:opacity-35 flex items-center justify-center ${
                      isEval
                        ? `${accentType === 'expense' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'} text-white text-xl font-semibold shadow-sm`
                        : isOp
                          ? 'bg-slate-900/[0.07] dark:bg-white/[0.12] border border-slate-200/75 dark:border-white/14 text-slate-900 dark:text-white text-xl font-semibold hover:bg-slate-900/[0.11] dark:hover:bg-white/[0.16]'
                          : isUtil
                            ? 'bg-white/65 dark:bg-white/[0.06] border border-white/75 dark:border-white/10 text-slate-700 dark:text-slate-200 text-sm font-semibold hover:bg-white/85 dark:hover:bg-white/[0.11]'
                            : 'bg-white/75 dark:bg-white/[0.08] border border-white/80 dark:border-white/12 text-slate-950 dark:text-white text-xl font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] hover:bg-white/95 dark:hover:bg-white/[0.13]'
                    }`}
                  >
                    {btn.label}
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
