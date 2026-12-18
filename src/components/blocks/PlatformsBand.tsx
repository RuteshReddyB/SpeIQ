'use client';

import { useRef, useState } from 'react';
import type { PlatformsBandBlock as PlatformsBandBlockType } from '@/payload-types';
import { useInView } from '../scroll-reveal';

// ANIMATION STORYBOARD
const COUNT_DURATION_MS = 1100;
const STAT_STAGGER_MS = 60;
const BAR_COUNT = 24;
const BAR_DELAY_STEP_MS = 90;
const BAR_DELAY_CYCLE = 7;

const BARS = Array.from({ length: BAR_COUNT }, (_, i) => i);

function CountStat({
  value,
  label,
  index,
  started,
}: {
  value: string;
  label: string;
  index: number;
  started: boolean;
}) {
  const target = parseInt(value, 10);
  const numeric = Number.isFinite(target);
  const [shown, setShown] = useState<number>(0);
  const [begun, setBegun] = useState(false);

  if (started && !begun) {
    setBegun(true);
    if (numeric) {
      const delay = index * STAT_STAGGER_MS;
      setTimeout(() => {
        const t0 = performance.now();
        const tick = (now: number) => {
          const p = Math.min(1, (now - t0) / COUNT_DURATION_MS);
          const eased = 1 - Math.pow(1 - p, 3);
          setShown(Math.round(target * eased));
          if (p < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }, delay);
    }
  }

  return (
    <div className="rounded-[22px] bg-white/10 p-6">
      <div className="text-6xl font-medium leading-[1.1] tracking-[-0.03em] text-white">
        {numeric ? (started ? shown : 0) : value}
      </div>
      <p className="mt-2 text-[15px] leading-[1.5] text-white/70">{label}</p>
    </div>
  );
}

export function PlatformsBand({
  heading,
  body,
  platforms,
  stats,
  storeLabels,
}: PlatformsBandBlockType) {
  const ref = useRef<HTMLDivElement>(null);
  const [started, setStarted] = useState(false);
  useInView(ref, () => setStarted(true));

  return (
    <section className="py-14 md:py-20">
      <div className="mx-auto w-full max-w-[1280px] px-[14px] sm:px-7">
        <div
          ref={ref}
          className="on-dark overflow-clip rounded-[28px] bg-ink p-[22px] text-white md:rounded-[32px] md:p-12"
        >
          <div className="grid grid-cols-1 gap-10 md:grid-cols-[1.2fr_1fr]">
            <div className="min-w-0">
              <h2 className="text-[30px] font-medium leading-[1.12] tracking-[-0.03em] text-white sm:text-4xl md:text-5xl">
                {heading}
              </h2>
              {body ? (
                <p className="mt-4 max-w-prose text-base leading-[1.55] text-white/70 md:text-lg">
                  {body}
                </p>
              ) : null}
              {platforms?.length ? (
                <ul className="mt-6 flex flex-wrap gap-2">
                  {platforms.map((p, i) => (
                    <li
                      key={p.id ?? i}
                      className="inline-flex min-h-11 items-center rounded-full border border-white/30 px-4 text-[15px] font-medium text-white"
                    >
                      {p.name}
                    </li>
                  ))}
                </ul>
              ) : null}
              {storeLabels?.length ? (
                <ul className="mt-3 flex flex-wrap gap-2">
                  {storeLabels.map((s, i) => (
                    <li
                      key={s.id ?? i}
                      className="inline-flex min-h-9 items-center rounded-full border border-white/20 px-4 text-[13.5px] text-white/70"
                    >
                      {s.label}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            {stats?.length ? (
              <div className="flex min-w-0 flex-col gap-4">
                {stats.map((s, i) => (
                  <CountStat
                    key={s.id ?? i}
                    value={s.value}
                    label={s.label}
                    index={i}
                    started={started}
                  />
                ))}
              </div>
            ) : null}
          </div>
          <div
            aria-hidden="true"
            className="mt-10 flex h-10 items-center justify-between gap-1"
          >
            {BARS.map((i) => (
              <span
                key={i}
                className="pill-bar block h-10 w-2 shrink-0 rounded-full bg-white"
                style={{
                  animationDelay: `${(i % BAR_DELAY_CYCLE) * BAR_DELAY_STEP_MS}ms`,
                }}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
