import { useId } from 'react';
import { motion } from 'framer-motion';
import { computeLiquidFillLevel, getLiquidJarTheme } from '../lib/goalsAndBurnRateV43';

const JAR_BODY_PATH =
  'M 26 24 C 22 24 18 28 18 34 L 18 116 C 18 131 29 140 46 140 L 74 140 C 91 140 102 131 102 116 L 102 34 C 102 28 98 24 94 24 Z';

export default function LiquidJarV43({
  percent = 0,
  color = 'emerald',
  emoji = '🎯',
  size = 'md',
  className = '',
}) {
  const rawId = useId().replace(/:/g, '');
  const clipId = `lf-jar-clip-${rawId}`;
  const gradId = `lf-jar-grad-${rawId}`;

  const theme = getLiquidJarTheme(color);
  const clampedPct = Math.max(0, Math.min(100, Number(percent) || 0));
  const fillLevel = computeLiquidFillLevel(clampedPct);

  // Body interior spans y=26 (full) down to y=140 (empty).
  const bodyTop = 26;
  const bodyBottom = 140;
  const surfaceY = bodyBottom - (fillLevel / 100) * (bodyBottom - bodyTop);

  const dims = size === 'sm' ? 'w-[74px] h-[92px]' : size === 'lg' ? 'w-[122px] h-[150px]' : 'w-[96px] h-[118px]';
  const emojiSize = size === 'sm' ? 'text-xl' : size === 'lg' ? 'text-3xl' : 'text-2xl';
  const pctClass = size === 'sm' ? 'text-[10px]' : 'text-[11px]';

  return (
    <div className={`relative shrink-0 select-none ${dims} ${className}`}>
      <svg viewBox="0 0 120 148" className="w-full h-full overflow-visible" aria-hidden="true">
        <defs>
          <clipPath id={clipId}>
            <path d={JAR_BODY_PATH} />
          </clipPath>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={theme.topColor} stopOpacity="0.96" />
            <stop offset="100%" stopColor={theme.bottomColor} stopOpacity="0.98" />
          </linearGradient>
        </defs>

        {/* Lid neck & cap */}
        <rect
          x="36"
          y="8"
          width="48"
          height="11"
          rx="4.5"
          className="fill-slate-300/80 dark:fill-slate-600/80 stroke-slate-400/70 dark:stroke-white/20"
          strokeWidth="1.2"
        />
        <rect
          x="30"
          y="16"
          width="60"
          height="9"
          rx="4.5"
          className="fill-white/80 dark:fill-slate-700/80 stroke-slate-300/80 dark:stroke-white/20"
          strokeWidth="1.2"
        />

        {/* Glass jar interior background */}
        <path
          d={JAR_BODY_PATH}
          className="fill-slate-200/50 dark:fill-slate-900/60"
        />

        {/* Animated Liquid Fill inside clipped jar body */}
        <g clipPath={`url(#${clipId})`}>
          {fillLevel > 0 && (
            <motion.g
              initial={{ y: bodyBottom }}
              animate={{ y: surfaceY }}
              transition={{ type: 'spring', stiffness: 75, damping: 16, mass: 1.05 }}
            >
              {/* Back slower wave */}
              <g className="lf-wave-back">
                <path
                  d="M 0 2 Q 30 -7 60 2 T 120 2 T 180 2 T 240 2 L 240 160 L 0 160 Z"
                  fill={theme.backColor}
                  fillOpacity="0.55"
                />
              </g>
              {/* Front crisp wave with subtle meniscus highlight */}
              <g className="lf-wave-front">
                <path
                  d="M 0 4 Q 30 11 60 4 T 120 4 T 180 4 T 240 4 L 240 160 L 0 160 Z"
                  fill={`url(#${gradId})`}
                />
                <path
                  d="M 0 4 Q 30 11 60 4 T 120 4 T 180 4 T 240 4"
                  fill="none"
                  stroke={theme.foamColor}
                  strokeOpacity="0.65"
                  strokeWidth="2"
                />
              </g>
            </motion.g>
          )}

          {/* Subtle glass specular reflection */}
          <path
            d="M 27 36 C 25 36 24 38 24 41 L 24 106 C 24 110 26 112 29 112 C 31 112 32 109 32 105 L 32 41 C 32 38 30 36 27 36 Z"
            fill="#ffffff"
            fillOpacity="0.28"
          />
          <circle cx="30" cy="122" r="3" fill="#ffffff" fillOpacity="0.22" />
        </g>

        {/* Glass outer contour */}
        <path
          d={JAR_BODY_PATH}
          fill="none"
          className="stroke-slate-300/90 dark:stroke-white/25"
          strokeWidth="2"
        />
      </svg>

      {/* Center emoji & percentage pill */}
      <div className="pointer-events-none absolute inset-0 pt-4 flex flex-col items-center justify-center gap-1">
        <span className={`${emojiSize} leading-none drop-shadow-sm`}>{emoji || '🎯'}</span>
        <span
          className={`lf-money px-1.5 py-0.5 rounded-full font-semibold tabular-nums shadow-sm ${pctClass} bg-[#ffffff]/90 text-[#0f172a] border border-black/5`}
        >
          {Math.round(clampedPct)}%
        </span>
      </div>
    </div>
  );
}
