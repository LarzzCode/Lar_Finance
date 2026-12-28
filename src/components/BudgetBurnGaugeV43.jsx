import { motion } from 'framer-motion';
import { usePrivacy } from '../context/PrivacyContext';
import { rupiah } from '../lib/financeDataV35';

const STATUS_STYLE = {
  over: { stroke: '#e11d48', badge: 'bg-rose-500/12 text-rose-700 dark:text-rose-300' },
  hot: { stroke: '#ea580c', badge: 'bg-orange-500/12 text-orange-700 dark:text-orange-300' },
  watch: { stroke: '#d97706', badge: 'bg-amber-500/12 text-amber-800 dark:text-amber-300' },
  calm: { stroke: '#10b981', badge: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' },
};

const CX = 90;
const CY = 92;
const R = 68;

function polarPoint(ratio) {
  const clamped = Math.min(1, Math.max(0, ratio));
  const angle = Math.PI - clamped * Math.PI;
  return {
    x: Number((CX + R * Math.cos(angle)).toFixed(2)),
    y: Number((CY - R * Math.sin(angle)).toFixed(2)),
  };
}

export default function BudgetBurnGaugeV43({ metrics, compact = false }) {
  usePrivacy();
  if (!metrics) return null;

  const style = STATUS_STYLE[metrics.status] || STATUS_STYLE.calm;
  const fillRatio = Math.min(1, Math.max(0, (metrics.percent || 0) / 100));
  const expectedRatio = Math.min(1, Math.max(0, (metrics.expectedPercent || 0) / 100));
  const expectedPt = polarPoint(expectedRatio);
  const pointerPt = polarPoint(fillRatio);
  const arcLength = Math.PI * R;
  const velocityLabel = `${Number(metrics.velocity || 0).toFixed(1).replace('.', ',')}×`;

  return (
    <div className={`flex flex-col items-center ${compact ? 'gap-1' : 'gap-2'}`}>
      <div className={`relative ${compact ? 'w-[138px]' : 'w-[176px]'}`}>
        <svg viewBox="0 0 180 106" className="w-full h-auto overflow-visible" aria-hidden="true">
          {/* Track arc */}
          <path
            d={`M ${CX - R} ${CY} A ${R} ${R} 0 0 1 ${CX + R} ${CY}`}
            fill="none"
            className="stroke-slate-200/80 dark:stroke-white/10"
            strokeWidth="12"
            strokeLinecap="round"
          />

          {/* Progress arc */}
          <motion.path
            d={`M ${CX - R} ${CY} A ${R} ${R} 0 0 1 ${CX + R} ${CY}`}
            fill="none"
            stroke={style.stroke}
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={arcLength}
            initial={{ strokeDashoffset: arcLength }}
            animate={{ strokeDashoffset: arcLength * (1 - fillRatio) }}
            transition={{ type: 'spring', stiffness: 85, damping: 18 }}
          />

          {/* Expected month pace tick marker */}
          <circle
            cx={expectedPt.x}
            cy={expectedPt.y}
            r="4.5"
            className="fill-slate-900 dark:fill-white stroke-white dark:stroke-slate-900"
            strokeWidth="2"
          />

          {/* Active knob */}
          {fillRatio > 0 && (
            <circle
              cx={pointerPt.x}
              cy={pointerPt.y}
              r="5.5"
              fill={style.stroke}
              stroke="#ffffff"
              strokeWidth="2"
            />
          )}
        </svg>

        <div className="absolute inset-x-0 bottom-1 flex flex-col items-center">
          <span className={`font-semibold tracking-[-0.03em] tabular-nums ${compact ? 'text-lg' : 'text-2xl'} text-slate-900 dark:text-white leading-none`}>
            {velocityLabel}
          </span>
          <span className={`mt-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${style.badge}`}>
            {metrics.statusLabel}
          </span>
        </div>
      </div>

      {!compact && (
        <div className="w-full text-center space-y-1">
          <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 leading-snug">
            {metrics.projectionText}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            Jatah aman:{' '}
            <strong className="lf-money text-slate-800 dark:text-slate-100">
              {rupiah(metrics.dailySafeSpend)}/hari
            </strong>
            {' '}({metrics.daysRemaining} hari tersisa)
          </p>
        </div>
      )}
    </div>
  );
}
