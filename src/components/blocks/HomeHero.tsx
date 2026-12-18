import type { HomeHeroBlock as HomeHeroBlockType } from '@/payload-types';
import Link from 'next/link';
import { Calendar, Facebook, Instagram, Linkedin } from 'lucide-react';
import type { ReactNode } from 'react';

const STEP_MS = 70;
const MOCK_DELAY_MS = 280;
const BAR_HEIGHTS = ['h-4', 'h-7', 'h-5', 'h-9', 'h-6', 'h-4'];
const BAR_STEP_MS = 160;

const rise = (step: number) => ({ transitionDelay: `${step * STEP_MS}ms` });

function platformIcon(name: string): ReactNode {
  const n = name.toLowerCase();
  if (n.includes('linkedin')) return <Linkedin className="size-4" strokeWidth={1.8} aria-hidden="true" />;
  if (n.includes('facebook')) return <Facebook className="size-4" strokeWidth={1.8} aria-hidden="true" />;
  if (n.includes('instagram')) return <Instagram className="size-4" strokeWidth={1.8} aria-hidden="true" />;
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-4 items-center justify-center text-[13px] font-medium leading-none"
    >
      X
    </span>
  );
}

const TOGGLES = [
  { name: 'LinkedIn', on: true },
  { name: 'X', on: true },
  { name: 'Instagram', on: false },
  { name: 'Facebook', on: false },
];

export function HomeHero({
  heading,
  subheading,
  ctaLabel,
  ctaHref,
  platforms,
}: HomeHeroBlockType) {
  return (
    <section data-hero className="relative overflow-clip bg-page py-12 md:py-20">
      <div className="mx-auto w-full max-w-[1280px] px-[14px] sm:px-7">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[1.05fr_1fr] lg:gap-14">
          <div className="flex min-w-0 flex-col items-start gap-6">
            <h1
              className="reveal text-[38px] font-medium leading-[1.1] tracking-[-0.03em] text-ink sm:text-6xl lg:text-[72px]"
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
            <div className="reveal" style={rise(2)}>
              <Link
                href={ctaHref}
                data-kite-cta-id="home-hero-primary"
                data-kite-role="primary"
                data-kite-event="get_started_clicked"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-ink px-6 text-[15px] font-medium text-white transition-[transform,background-color] duration-150 hover:bg-charcoal active:scale-[0.97]"
              >
                {ctaLabel}
              </Link>
            </div>
            {platforms && platforms.length > 0 ? (
              <ul className="reveal flex flex-wrap gap-2" style={rise(3)}>
                {platforms.map((p, i) => (
                  <li
                    key={p.id ?? i}
                    className="inline-flex min-h-8 items-center gap-2 rounded-full bg-soft px-3 text-[13px] font-medium text-charcoal"
                  >
                    {platformIcon(p.name)}
                    {p.name}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div
            className="reveal relative min-w-0"
            style={{ transitionDelay: `${MOCK_DELAY_MS}ms` }}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none select-none rounded-[28px] bg-white p-[22px] text-[13px] text-charcoal md:rounded-[32px] md:p-7"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-[15px] font-medium text-ink">New post</span>
                <span className="inline-flex min-h-8 items-center rounded-full bg-soft px-3 text-[13px] font-medium text-charcoal">
                  Draft
                </span>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {TOGGLES.map((t) => (
                  <span
                    key={t.name}
                    className={`inline-flex min-h-9 items-center rounded-full border px-4 text-[13px] font-medium ${
                      t.on
                        ? 'border-ink bg-ink text-white'
                        : 'border-edge bg-white text-ink'
                    }`}
                  >
                    {t.name}
                  </span>
                ))}
              </div>
              <div className="mt-4 rounded-[22px] border border-line bg-white p-4 text-[13px] leading-[1.55] text-ink">
                Three things we learned from our first month of posting on a steady schedule.
                <span className="ml-0.5 inline-block h-[14px] w-px translate-y-0.5 animate-pulse bg-ink" />
              </div>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-muted">
                <span>X 78 / 280</span>
                <span>LinkedIn 78 / 3,000</span>
              </div>
              <div className="mt-4 flex items-center gap-3 rounded-[22px] border border-line bg-white px-4 py-3 text-ink">
                <Calendar className="size-4" strokeWidth={1.8} />
                <span>Wed, 10:30</span>
              </div>
              <div className="mt-4 inline-flex min-h-11 items-center justify-center rounded-full bg-ink px-6 text-[13px] font-medium text-white">
                Schedule post
              </div>
            </div>

            <div className="on-dark mt-4 flex w-fit items-center gap-4 rounded-[22px] bg-ink p-4 text-white md:absolute md:-bottom-6 md:-left-6 md:mt-0">
              <div className="flex h-9 items-center gap-1.5" aria-hidden="true">
                {BAR_HEIGHTS.map((h, i) => (
                  <span
                    key={i}
                    className={`pill-bar w-1.5 rounded-full bg-white ${h}`}
                    style={{ animationDelay: `${i * BAR_STEP_MS}ms` }}
                  />
                ))}
              </div>
              <span className="text-[13px] font-medium">Ready to publish</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
