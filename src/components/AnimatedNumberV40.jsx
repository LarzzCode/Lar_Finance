import { useEffect, useRef, useState } from 'react';
import { rupiah } from '../lib/financeDataV35';
import { usePrivacy } from '../context/PrivacyContext';

export default function AnimatedNumberV40({
  value,
  formatFn = rupiah,
  className = '',
  prefix = '',
  suffix = '',
}) {
  const { isStealth } = usePrivacy();
  const target = Number.isFinite(Number(value)) ? Number(value) : 0;
  const [displayValue, setDisplayValue] = useState(target);
  const currentRef = useRef(target);
  const mountedRef = useRef(false);

  useEffect(() => {
    if (isStealth) {
      currentRef.current = target;
      setDisplayValue(target);
      return undefined;
    }

    const prefersReduced =
      typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!mountedRef.current || prefersReduced) {
      mountedRef.current = true;
      currentRef.current = target;
      setDisplayValue(target);
      return undefined;
    }

    const from = currentRef.current;
    if (Math.abs(target - from) < 0.5) {
      currentRef.current = target;
      setDisplayValue(target);
      return undefined;
    }

    const duration = 300;
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - ((1 - progress) ** 3);
      const next = from + ((target - from) * eased);
      currentRef.current = next;
      setDisplayValue(progress >= 1 ? target : Math.round(next));

      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        currentRef.current = target;
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [target, isStealth]);

  if (isStealth) {
    return <span className={className}>{prefix}{rupiah(0)}{suffix}</span>;
  }

  return (
    <span className={className}>
      {prefix}{formatFn(displayValue)}{suffix}
    </span>
  );
}
