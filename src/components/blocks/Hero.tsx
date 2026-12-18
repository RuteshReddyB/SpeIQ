import type { HeroBlock as HeroBlockType } from '@/payload-types';
import Link from 'next/link';

// Typographic page opener: no media, no overlay, left-aligned on the canvas.
// `data-hero` marks the hero whose `reveal` elements rise from first paint.

// Staggered rise: heading, subheading and CTA row, one step apart.
const RISE_STEP_MS = 70;
const rise = (step: number) => ({
  transitionDelay: `${step * RISE_STEP_MS}ms`,
});

const LONG_HEADING_CHARS = 60;

const PRIMARY_BTN =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-ink px-6 text-[15px] font-medium text-white transition-[transform,background-color] duration-150 hover:bg-charcoal active:scale-[0.97]';
const LIGHT_BTN =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-edge bg-page px-6 text-[15px] font-medium text-ink transition-[transform,background-color] duration-150 hover:bg-soft active:scale-[0.97]';
const STATIC_PILL =
  'inline-flex min-h-11 items-center rounded-full border border-edge px-6 text-ink';

export function Hero({
  heading,
  subheading,
  primaryCtaLabel,
  primaryCtaHref,
  secondaryCtaLabel,
  secondaryCtaHref,
}: HeroBlockType) {
  const isLong = (heading?.length ?? 0) > LONG_HEADING_CHARS;
  const h1Cls = isLong
    ? 'max-w-4xl text-[34px] sm:text-5xl lg:text-[64px]'
    : 'max-w-[16ch] text-[40px] sm:text-6xl lg:text-[76px]';

  const hasPrimary = !!(primaryCtaLabel && primaryCtaHref);
  const hasSecondary = !!secondaryCtaLabel;

  return (
    <section data-hero className="bg-page py-14 md:py-20">
      <div className="mx-auto flex w-full max-w-[1280px] flex-col items-start gap-5 px-[14px] sm:px-7">
        <h1
          className={`reveal font-medium leading-[1.1] tracking-[-0.03em] text-ink ${h1Cls}`}
          style={rise(0)}
        >
          {heading}
        </h1>
        {subheading ? (
          <p
            className="reveal max-w-prose text-base leading-[1.55] text-muted md:text-lg"
            style={rise(1)}
          >
            {subheading}
          </p>
        ) : null}
        {hasPrimary || hasSecondary ? (
          <div
            className="reveal mt-2 flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center"
            style={rise(2)}
          >
            {hasPrimary ? (
              <Link
                href={primaryCtaHref as string}
                data-kite-cta-id="hero-primary"
                data-kite-role="primary"
                data-kite-event="get_started_clicked"
                className={PRIMARY_BTN}
              >
                {primaryCtaLabel}
              </Link>
            ) : null}
            {hasSecondary && secondaryCtaHref ? (
              <Link
                href={secondaryCtaHref}
                data-kite-cta-id="hero-secondary"
                data-kite-role="secondary"
                data-kite-event="hero_secondary_clicked"
                className={LIGHT_BTN}
              >
                {secondaryCtaLabel}
              </Link>
            ) : hasSecondary ? (
              <span className={`${STATIC_PILL} justify-center`}>
                {secondaryCtaLabel}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
