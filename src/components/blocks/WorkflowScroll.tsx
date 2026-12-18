'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Sparkles, Linkedin, Facebook, Instagram, Twitter } from 'lucide-react';
import type { WorkflowScrollBlock } from '@/payload-types';

type Visual = 'compose' | 'schedule' | 'publish' | 'track';

const FADE_MS = 250;

function ComposeVisual() {
  return (
    <div className="flex h-full w-full flex-col gap-3 text-left">
      <div className="text-[13.5px] text-muted">New post</div>
      <div className="flex-1 rounded-[22px] border border-line bg-white p-4 text-[15px] leading-[1.55] text-charcoal">
        Our spring menu is here: three new loaves, one very good lemon bun. Come early, they go fast.
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex min-h-8 items-center gap-2 rounded-full bg-ink px-3 text-[13px] font-medium text-white">
          <Sparkles className="size-4" strokeWidth={1.8} aria-hidden="true" />
          Refine
        </span>
        <span className="text-[13.5px] text-muted">96 / 280</span>
      </div>
    </div>
  );
}

function ScheduleVisual() {
  const days = Array.from({ length: 28 }, (_, i) => i + 1);
  return (
    <div className="flex h-full w-full flex-col gap-3 text-left">
      <div className="text-[13.5px] text-muted">Pick a day</div>
      <div className="grid grid-cols-7 gap-1 text-center text-[13px]">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
          <div key={i} className="text-mute">{d}</div>
        ))}
        {days.map((d) => (
          <div
            key={d}
            className={`flex aspect-square items-center justify-center rounded-full ${
              d === 18 ? 'bg-ink font-medium text-white' : 'text-charcoal'
            }`}
          >
            {d}
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between rounded-[22px] border border-line px-4 py-3 text-[15px]">
        <span className="text-muted">Post time</span>
        <span className="font-medium text-ink">9:30 AM</span>
      </div>
    </div>
  );
}

function PublishVisual() {
  const rows = [
    { name: 'LinkedIn', Icon: Linkedin },
    { name: 'Facebook', Icon: Facebook },
    { name: 'Instagram', Icon: Instagram },
    { name: 'X (Twitter)', Icon: Twitter },
  ];
  return (
    <div className="flex h-full w-full flex-col gap-2 text-left">
      <div className="text-[13.5px] text-muted">Publishing to 4 platforms</div>
      {rows.map(({ name, Icon }) => (
        <div
          key={name}
          className="flex items-center justify-between rounded-[22px] border border-line px-4 py-3"
        >
          <span className="flex items-center gap-3 text-[15px] text-ink">
            <Icon className="size-5" strokeWidth={1.8} aria-hidden="true" />
            {name}
          </span>
          <span className="flex items-center gap-2 text-[13.5px] text-muted">
            <Check className="size-4 text-ink" strokeWidth={2} aria-hidden="true" />
            Published
          </span>
        </div>
      ))}
    </div>
  );
}

function TrackVisual() {
  const pts = [18, 30, 24, 42, 38, 58, 66];
  const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${10 + i * 46.67} ${90 - p}`).join(' ');
  return (
    <div className="flex h-full w-full flex-col gap-3 text-left">
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="text-[13.5px] text-muted">Engagement rate</div>
          <div className="text-2xl font-medium tracking-[-0.02em] text-ink">7.3% engagement</div>
        </div>
        <span className="text-[13px] text-muted">Last 7 days</span>
      </div>
      <svg viewBox="0 0 300 100" className="h-full min-h-[100px] w-full" role="img" aria-label="Engagement over the last seven days">
        <line x1="10" y1="90" x2="290" y2="90" stroke="#e1e3e8" />
        <path d={path} fill="none" stroke="#0a0a0a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        {pts.map((p, i) => (
          <circle key={i} cx={10 + i * 46.67} cy={90 - p} r="3" fill="#0a0a0a" />
        ))}
      </svg>
      <div className="flex justify-between text-[12px] text-mute">
        {labels.map((l) => (
          <span key={l}>{l}</span>
        ))}
      </div>
    </div>
  );
}

function VisualFor({ visual }: { visual: Visual }) {
  if (visual === 'schedule') return <ScheduleVisual />;
  if (visual === 'publish') return <PublishVisual />;
  if (visual === 'track') return <TrackVisual />;
  return <ComposeVisual />;
}

export function WorkflowScroll({ heading, steps }: WorkflowScrollBlock) {
  const rootRef = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  const [reduced, setReduced] = useState(false);
  const list = steps ?? [];

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const chapters = root.querySelectorAll<HTMLElement>('[data-scroll-chapter]');
    if (chapters.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setActive(Number((entry.target as HTMLElement).dataset.chapterIndex));
          }
        });
      },
      { rootMargin: '-40% 0px -40% 0px', threshold: 0 },
    );
    chapters.forEach((c) => observer.observe(c));
    return () => observer.disconnect();
  }, [list.length]);

  const fade = reduced ? 'none' : `opacity ${FADE_MS}ms ease-out`;

  return (
    <section
      ref={rootRef}
      data-website-scroll-management
      data-scroll-pattern="sticky-text"
      className="overflow-clip py-14 md:py-20"
    >
      <div className="mx-auto w-full max-w-[1280px] px-[14px] sm:px-7">
        <div className="mb-8 max-w-3xl md:mb-12">
          <h2 className="text-[30px] font-medium leading-[1.12] tracking-[-0.03em] text-ink sm:text-4xl md:text-5xl">
            {heading}
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
          <div className="max-md:hidden md:block">
            <div
              data-scroll-image
              className="sticky top-28 h-[70vh] overflow-hidden rounded-[32px] bg-white p-7"
            >
              {list.map((s, i) => (
                <div
                  key={i}
                  data-chapter-index={i}
                  aria-hidden={i !== active}
                  className="absolute inset-0 p-7"
                  style={{ opacity: i === active ? 1 : 0, transition: fade }}
                >
                  <VisualFor visual={s.visual as Visual} />
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-4 md:block md:space-y-[40vh] md:py-[10vh]">
            {list.map((s, i) => (
              <article
                key={i}
                data-scroll-chapter
                data-chapter-index={i}
                className="rounded-[28px] bg-white p-[22px] md:rounded-none md:bg-transparent md:p-0"
                style={
                  {
                    opacity: undefined,
                  } as React.CSSProperties
                }
              >
                <div
                  className={`flex flex-col gap-4 transition-opacity duration-300 md:gap-0 ${
                    i === active ? 'md:opacity-100' : 'md:opacity-45'
                  }`}
                  style={reduced ? { transition: 'none' } : undefined}
                >
                  <div className="flex items-center gap-4">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-ink text-[15px] font-medium text-white">
                      {i + 1}
                    </span>
                    <span className="text-[13.5px] text-muted">{s.label}</span>
                  </div>
                  <h3 className="mt-0 text-2xl font-medium leading-[1.2] tracking-[-0.02em] text-ink md:mt-4">
                    {s.title}
                  </h3>
                  <p className="max-w-prose text-[15px] leading-[1.55] text-charcoal md:mt-2">
                    {s.text}
                  </p>
                  <div className="h-[220px] rounded-[22px] border border-line p-4 md:hidden">
                    <VisualFor visual={s.visual as Visual} />
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
