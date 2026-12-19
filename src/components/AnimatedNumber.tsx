import { useEffect, useRef, useState } from "react";

/**
 * Odometer-style number ticker (ARTHA-inspired): counts from the previous
 * value to the new one with an ease-out-expo curve. Display only — the
 * underlying value is never altered. Respects prefers-reduced-motion.
 */
export default function AnimatedNumber({
  value,
  digits = 2,
}: {
  value: number | null | undefined;
  digits?: number;
}) {
  const [display, setDisplay] = useState<number | null>(null);
  const prev = useRef<number | null>(null);
  const raf = useRef<number>(0);

  useEffect(() => {
    cancelAnimationFrame(raf.current);
    if (value === null || value === undefined || !Number.isFinite(value)) {
      prev.current = null;
      setDisplay(null);
      return;
    }
    const from = prev.current ?? 0;
    prev.current = value;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || from === value) {
      setDisplay(value);
      return;
    }
    const start = performance.now();
    const duration = 900;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(2, -10 * t);
      setDisplay(from + (value - from) * eased);
      if (t < 1) raf.current = requestAnimationFrame(tick);
      else setDisplay(value);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [value]);

  if (display === null) return <>—</>;
  return (
    <span aria-label={value?.toLocaleString("en-IN", { maximumFractionDigits: digits, minimumFractionDigits: digits })}>
      {display.toLocaleString("en-IN", {
        maximumFractionDigits: digits,
        minimumFractionDigits: digits,
      })}
    </span>
  );
}
