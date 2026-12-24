"use client";
import { useEffect, useId, useRef, useState } from "react";
import { formatMatchScore, prefersReducedMotion } from "../_helpers";
const DEFAULT_SIZE = 108;
function metrics(size: number) {
  const stroke = Math.max(3, Math.round(size * 0.046));
  const radius = (size - stroke) / 2;
  return { stroke, radius, circumference: 2 * Math.PI * radius };
}
export function ScoreArc({
  score,
  caption,
  size = DEFAULT_SIZE,
  toneHex,
  className = "",
}: {
  score: number;
  caption?: string;
  size?: number;
  toneHex?: string;
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, score));
  const gradientId = useId();
  const [drawn, setDrawn] = useState(0);
  const paintedRef = useRef(0);
  const { stroke, radius, circumference } = metrics(size);
  useEffect(() => {
    const to = clamped;
    if (prefersReducedMotion()) {
      const frame = requestAnimationFrame(() => {
        paintedRef.current = to;
        setDrawn(to);
      });
      return () => cancelAnimationFrame(frame);
    }
    const from = paintedRef.current;
    if (from === to) return;
    const duration = 700;
    let startTs: number | null = null;
    let frame = 0;
    const step = (ts: number) => {
      if (startTs === null) startTs = ts;
      const t = Math.min(1, (ts - startTs) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const value = from + (to - from) * eased;
      paintedRef.current = value;
      setDrawn(value);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [clamped]);
  const offset = circumference - (drawn / 100) * circumference;
  return (
    <div
      className={`relative shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={`${formatMatchScore(clamped)} percent match${caption ? `, ${caption}` : ""}`}
        className="-rotate-90"
      >
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--color-accent-deep)" />
            <stop offset="100%" stopColor="var(--color-accent)" />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--color-cerulean-200)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={toneHex ?? `url(#${gradientId})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>

      {/* See the note above: sibling of the svg, because an inset on its parent
          paints beneath it. `rounded-full` because the box is a circle. */}
      <span aria-hidden="true" className="groove pointer-events-none absolute inset-0 rounded-full" />

      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className="num leading-none text-ink"
          style={{ fontSize: Math.round(size * 0.21) }}
          aria-hidden="true"
        >
          {formatMatchScore(drawn)}
          <span
            className="text-ink-muted"
            style={{ fontSize: Math.round(size * 0.115) }}
          >
            %
          </span>
        </span>
        {caption && (
          <span
            className="meta mt-0.5"
            style={{ fontSize: Math.max(8, Math.round(size * 0.085)) }}
          >
            {caption}
          </span>
        )}
      </div>
    </div>
  );
}
