'use client';

import { Fragment, useEffect, useRef } from 'react';
import type { StatementRevealBlock as StatementRevealBlockType } from '@/payload-types';

// ANIMATION STORYBOARD
// Each word brightens inside its own window of the scroll progress.
const REST_OPACITY = 0.25;
const REVEAL_SPAN = 0.8;
const WORD_WINDOW = 0.2;
const DESKTOP_QUERY = '(min-width: 768px)';
const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';
const BAR_COUNT = 8;
const BAR_DELAY_STEP_MS = 140;

function wordOpacity(progress: number, index: number, count: number): number {
  const start = count <= 1 ? 0 : (index / (count - 1)) * REVEAL_SPAN;
  const end = Math.min(1, start + WORD_WINDOW);
  if (progress <= start) return REST_OPACITY;
  if (progress >= end) return 1;
  const t = (progress - start) / (end - start);
  return REST_OPACITY + (1 - REST_OPACITY) * t;
}

export function StatementReveal({ kicker, statement }: StatementRevealBlockType) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const wordRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const barRef = useRef<HTMLSpanElement>(null);
  const words = (statement ?? '').split(/\s+/).filter(Boolean);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const desktop = window.matchMedia(DESKTOP_QUERY);
    const reduced = window.matchMedia(REDUCED_QUERY);
    let raf = 0;

    const showAll = () => {
      wordRefs.current.forEach((el) => {
        if (el) el.style.opacity = '1';
      });
      if (barRef.current) barRef.current.style.transform = 'scaleY(1)';
    };

    const update = () => {
      raf = 0;
      if (!desktop.matches || reduced.matches) {
        showAll();
        return;
      }
      const rect = wrapper.getBoundingClientRect();
      const range = rect.height - window.innerHeight;
      const progress =
        range <= 0 ? 1 : Math.min(1, Math.max(0, -rect.top / range));
      const count = wordRefs.current.length;
      wordRefs.current.forEach((el, i) => {
        if (el) el.style.opacity = String(wordOpacity(progress, i, count));
      });
      if (barRef.current)
        barRef.current.style.transform = `scaleY(${progress})`;
    };

    const schedule = () => {
      if (raf) return;
      raf = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    desktop.addEventListener('change', schedule);
    reduced.addEventListener('change', schedule);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      desktop.removeEventListener('change', schedule);
      reduced.removeEventListener('change', schedule);
    };
  }, [statement]);

  return (
    <section className="px-[14px] py-14 sm:px-7 md:py-20">
      <div
        ref={wrapperRef}
        className="mx-auto w-full max-w-[1280px] overflow-clip md:h-[200vh]"
      >
        <div className="md:sticky md:top-24">
          <div className="on-dark relative flex min-h-[60vh] flex-col justify-center overflow-clip rounded-[28px] bg-ink p-[22px] text-white md:rounded-[32px] md:p-14">
            <div
              className="absolute bottom-0 left-0 top-0 w-0.5 bg-white/15"
              aria-hidden="true"
            >
              <span
                ref={barRef}
                className="block h-full w-full origin-top bg-white"
                style={{ transform: 'scaleY(1)' }}
              />
            </div>
            <div className="md:pl-6">
              {kicker ? (
                <p className="mb-5 text-[13px] font-medium uppercase tracking-[0.06em] text-white/60">
                  {kicker}
                </p>
              ) : null}
              <h2
                className="max-w-4xl text-[28px] font-medium leading-[1.2] tracking-[-0.02em] text-white md:text-5xl"
                aria-label={statement}
              >
                {words.map((word, index) => (
                  <Fragment key={`${word}-${index}`}>
                    <span
                      ref={(el) => {
                        wordRefs.current[index] = el;
                      }}
                      aria-hidden="true"
                    >
                      {word}
                    </span>
                    {index < words.length - 1 ? ' ' : null}
                  </Fragment>
                ))}
              </h2>
              <div
                className="mt-10 flex h-12 items-center gap-2"
                aria-hidden="true"
              >
                {Array.from({ length: BAR_COUNT }).map((_, i) => (
                  <span
                    key={i}
                    className="pill-bar block h-12 w-2.5 rounded-full bg-white"
                    style={{ animationDelay: `${i * BAR_DELAY_STEP_MS}ms` }}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
