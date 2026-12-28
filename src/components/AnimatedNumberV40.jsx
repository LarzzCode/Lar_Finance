import { useEffect, useMemo, useState } from 'react';
import { rupiah } from '../lib/financeDataV35';
import { usePrivacy } from '../context/PrivacyContext';
import { splitRollingNumberTokens } from '../lib/iosMotionV42';

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

function RollingDigitColumn({ digit, reducedMotion }) {
  const [renderedDigit, setRenderedDigit] = useState(digit);

  useEffect(() => {
    if (reducedMotion) {
      setRenderedDigit(digit);
      return undefined;
    }
    const raf = window.requestAnimationFrame(() => setRenderedDigit(digit));
    return () => window.cancelAnimationFrame(raf);
  }, [digit, reducedMotion]);

  if (reducedMotion) {
    return <span className="inline-block tabular-nums">{digit}</span>;
  }

  return (
    <span
      aria-hidden="true"
      className="inline-block overflow-hidden h-[1.15em] leading-[1.15em] align-bottom tabular-nums"
    >
      <span
        className="flex flex-col will-change-transform"
        style={{
          transform: `translate3d(0, -${renderedDigit * 10}%, 0)`,
          transition: 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {DIGITS.map((d) => (
          <span key={d} className="block h-[1.15em] leading-[1.15em] text-center">
            {d}
          </span>
        ))}
      </span>
    </span>
  );
}

export default function AnimatedNumberV40({
  value,
  formatFn = rupiah,
  className = '',
  prefix = '',
  suffix = '',
}) {
  const { isStealth } = usePrivacy();
  const target = Number.isFinite(Number(value)) ? Number(value) : 0;

  const prefersReduced = useMemo(
    () =>
      typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    []
  );

  const formatted = useMemo(() => {
    if (isStealth) return rupiah(0);
    return formatFn(target);
  }, [isStealth, formatFn, target]);

  const tokens = useMemo(
    () => splitRollingNumberTokens(formatted),
    [formatted]
  );

  const fullText = `${prefix}${formatted}${suffix}`;

  if (isStealth || prefersReduced) {
    return <span className={className}>{fullText}</span>;
  }

  return (
    <span className={`inline-flex items-baseline ${className}`} aria-label={fullText}>
      {prefix && <span aria-hidden="true">{prefix}</span>}
      {tokens.map((tok) =>
        tok.isDigit ? (
          <RollingDigitColumn key={tok.key} digit={tok.digit} reducedMotion={prefersReduced} />
        ) : (
          <span key={tok.key} aria-hidden="true" className="inline-block whitespace-pre">
            {tok.char}
          </span>
        )
      )}
      {suffix && <span aria-hidden="true">{suffix}</span>}
    </span>
  );
}
