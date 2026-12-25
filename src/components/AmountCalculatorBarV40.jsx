import { useMemo, useState } from 'react';
import { Calculator, Check, Delete } from 'lucide-react';
import { rupiahPlain } from '../lib/financeDataV35';
import { evaluateAmountExpression, QUICK_AMOUNT_CHIPS } from '../lib/uiEnhancementsV40';

const formatChipLabel = (value) => `+${Math.round(value / 1000)}rb`;

export default function AmountCalculatorBarV40({
  rawInput = '',
  onRawInputChange,
  onCommitNumeric,
  accentType = 'expense',
  compact = false,
}) {
  const [showOps, setShowOps] = useState(false);

  const evalResult = useMemo(() => evaluateAmountExpression(rawInput), [rawInput]);

  const handleAddChip = (chipValue) => {
    const base = evalResult.valid ? evalResult.value : 0;
    const next = base + chipValue;
    onCommitNumeric(next);
  };

  const appendOperator = (symbol) => {
    const trimmed = String(rawInput || '').trim();
    if (symbol === 'C') {
      onRawInputChange('');
      return;
    }
    if (symbol === '=') {
      if (evalResult.valid) {
        onCommitNumeric(evalResult.value);
      }
      return;
    }
    if (!trimmed) return;
    if (/[+\-*×/÷]$/.test(trimmed)) {
      onRawInputChange(`${trimmed.slice(0, -1)}${symbol}`);
      return;
    }
    onRawInputChange(`${trimmed}${symbol}`);
  };

  return (
    <div className={compact ? 'space-y-2.5' : 'space-y-3'}>
      {/* Live Expression Result Bar */}
      {evalResult.isExpression && (
        <div
          className={`flex items-center justify-between gap-2 px-3.5 py-2 rounded-2xl border text-xs font-medium ${
            evalResult.valid
              ? accentType === 'income'
                ? 'bg-emerald-500/8 border-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                : 'bg-slate-900/[0.04] dark:bg-white/[0.05] border-slate-200/70 dark:border-white/10 text-slate-700 dark:text-slate-200'
              : 'bg-amber-500/8 border-amber-500/20 text-amber-700 dark:text-amber-300'
          }`}
          role="status"
          aria-live="polite"
        >
          <span className="lf-money truncate">
            {evalResult.valid ? `= ${rupiahPlain(evalResult.value)}` : evalResult.error}
          </span>
          {evalResult.valid && (
            <button
              type="button"
              onClick={() => onCommitNumeric(evalResult.value)}
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 text-[11px] font-semibold"
            >
              <Check size={12} aria-hidden="true" />
              Terapkan
            </button>
          )}
        </div>
      )}

      {/* Quick Chips + Operator Strip Toggle */}
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        {QUICK_AMOUNT_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => handleAddChip(chip)}
            className="min-h-[34px] px-2.5 py-1 rounded-xl liquid-nav-pill text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-white/85 dark:hover:bg-white/12 transition active:scale-[0.97] tabular-nums"
          >
            {formatChipLabel(chip)}
          </button>
        ))}

        <button
          type="button"
          onClick={() => setShowOps((open) => !open)}
          aria-expanded={showOps}
          aria-label="Tampilkan tombol kalkulator"
          title="Hitung langsung (+, -, ×, ÷)"
          className={`min-h-[34px] px-2.5 py-1 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 transition ${
            showOps
              ? 'liquid-primary text-white'
              : 'liquid-nav-pill text-slate-600 dark:text-slate-300'
          }`}
        >
          <Calculator size={13} aria-hidden="true" />
          <span className="hidden sm:inline">Hitung</span>
        </button>
      </div>

      {/* Compact Mobile-Friendly Operator Strip */}
      {showOps && (
        <div className="grid grid-cols-6 gap-1.5 max-w-sm mx-auto pt-0.5">
          {['+', '-', '×', '÷', '='].map((op) => (
            <button
              key={op}
              type="button"
              onClick={() => appendOperator(op)}
              disabled={op === '=' && !evalResult.valid}
              className={`min-h-[40px] rounded-xl text-sm font-semibold transition active:scale-[0.96] disabled:opacity-35 ${
                op === '='
                  ? 'liquid-primary text-white'
                  : 'liquid-nav-pill text-slate-800 dark:text-slate-100'
              }`}
              aria-label={op === '=' ? 'Hitung hasil' : `Operator ${op}`}
            >
              {op}
            </button>
          ))}
          <button
            type="button"
            onClick={() => appendOperator('C')}
            className="min-h-[40px] rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-300 text-xs font-semibold flex items-center justify-center transition active:scale-[0.96]"
            aria-label="Bersihkan nominal"
            title="Bersihkan"
          >
            <Delete size={15} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
