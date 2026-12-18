import type { CtaBlock as CtaBlockType } from '@/payload-types';
import Link from 'next/link';

// Closing band: one dark panel with the signature row of breathing pill bars.
// The `background` field is intentionally ignored; the panel is always ink.
const RISE_STEP_MS = 70;
const rise = (step: number) => ({
  transitionDelay: `${step * RISE_STEP_MS}ms`,
});

// Heights in px and animation delays in ms for the 12 decorative bars.
const BAR_HEIGHTS = [32, 48, 24, 64, 40, 56, 28, 64, 36, 52, 24, 44];
const BAR_DELAY_MS = 130;

export function Cta({ heading, body, ctaLabel, ctaHref }: CtaBlockType) {
  return (
    <section className="py-16 md:py-24">
      <div className="mx-auto w-full max-w-[1280px] px-[14px] sm:px-7">
        <div className="on-dark relative overflow-clip rounded-[28px] bg-ink p-[22px] text-white md:rounded-[32px] md:p-16">
          <div className="flex flex-col items-start gap-6 md:flex-row md:items-center md:justify-between md:gap-10">
            <div className="flex min-w-0 flex-col items-start gap-5">
              <h2
                className="reveal max-w-2xl text-[30px] font-medium leading-[1.12] tracking-[-0.03em] text-white sm:text-4xl md:text-5xl"
                style={rise(0)}
              >
                {heading}
              </h2>
              {body ? (
                <p
                  className="reveal max-w-prose text-base leading-[1.55] text-white/70 md:text-lg"
                  style={rise(1)}
                >
                  {body}
                </p>
              ) : null}
              {ctaLabel && ctaHref ? (
                <div className="reveal mt-2" style={rise(2)}>
                  <Link
                    href={ctaHref}
                    data-kite-cta-id="cta-block"
                    data-kite-role="primary"
                    data-kite-event="get_started_clicked"
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-white px-6 text-[15px] font-medium text-ink transition-[transform,background-color] duration-150 hover:bg-soft active:scale-[0.97]"
                  >
                    {ctaLabel}
                  </Link>
                </div>
              ) : null}
            </div>
            <div
              aria-hidden="true"
              className="max-md:hidden h-16 shrink-0 items-center gap-2 md:flex"
            >
              {BAR_HEIGHTS.map((h, i) => (
                <span
                  key={i}
                  className="pill-bar block w-2 rounded-full bg-white"
                  style={{
                    height: `${h}px`,
                    animationDelay: `${i * BAR_DELAY_MS}ms`,
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
