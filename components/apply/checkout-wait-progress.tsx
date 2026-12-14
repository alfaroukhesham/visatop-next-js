"use client";

import { useEffect, useState, type FC } from "react";

interface ICheckoutWaitProgressProps {
  active: boolean;
  label: string;
  delayMs?: number;
}

/** After the wait starts, a filling bar and a reassurance line. Hidden from 1025px up. */
export const CheckoutWaitProgress: FC<ICheckoutWaitProgressProps> = ({
  active,
  label,
  delayMs = 5000,
}) => {
  const [sample, setSample] = useState<{ start: number; now: number } | null>(null);
  const [prevActive, setPrevActive] = useState(active);
  if (active !== prevActive) {
    setPrevActive(active);
    setSample(null);
  }

  useEffect(() => {
    if (!active) return;
    const start = Date.now();
    const id = window.setInterval(() => {
      setSample({ start, now: Date.now() });
    }, 1000);
    return () => window.clearInterval(id);
  }, [active]);

  if (!active || !sample) return null;
  const elapsed = sample.now - sample.start;
  if (elapsed < delayMs) return null;
  const value = Math.min(90, 8 + Math.floor((elapsed - delayMs) / 1000) * 6);

  return (
    <div className="w-full space-y-2 min-[1025px]:hidden">
      <div
        className="bg-muted h-1.5 w-full overflow-hidden rounded-full"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        aria-label={label}
      >
        <div className="bg-primary h-full rounded-full" style={{ width: `${value}%` }} />
      </div>
      <p className="text-muted-foreground text-center text-sm">{label}</p>
    </div>
  );
};
