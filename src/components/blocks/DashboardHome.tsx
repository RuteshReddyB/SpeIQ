'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Check, X } from 'lucide-react';
import type { DashboardHomeBlock as DashboardHomeBlockType } from '@/payload-types';
import { TextAreaField, DateField } from '@/components/form-controls';
import { useDemoReset } from '@/lib/demo-events';
import {
  DashFrame,
  DashHeading,
  panelClass,
  insetClass,
  primaryBtn,
  lightBtn,
  pillToggle,
} from './dash-ui';

const PLATFORMS = ['X (Twitter)', 'LinkedIn', 'Instagram', 'Facebook'];
const PLAN_PLATFORMS = ['X', 'LinkedIn', 'Instagram', 'Facebook'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const BAR_HEIGHTS = [40, 72, 100, 60, 84, 48];

type Plan = { id: number; text: string; date: string; time: string; platforms: string[] };

function initials(name: string) {
  return name
    .replace(/\(.*\)/, '')
    .trim()
    .slice(0, 2)
    .toUpperCase();
}

function iso(y: number, m: number, d: number) {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function DashboardHome({ title, subtitle }: DashboardHomeBlockType) {
  const [connected, setConnected] = useState<boolean[]>([false, false, false, false]);
  const [feedVisited, setFeedVisited] = useState(false);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [ref, setRef] = useState<{ y: number; m: number; today: number } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [idea, setIdea] = useState('');
  const [time, setTime] = useState('09:00');
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);

  useEffect(() => {
    const n = new Date();
    setRef({ y: n.getFullYear(), m: n.getMonth(), today: n.getDate() });
    setSelected(iso(n.getFullYear(), n.getMonth(), n.getDate()));
  }, []);

  const reset = useCallback(() => {
    setConnected([false, false, false, false]);
    setFeedVisited(false);
    setPlans([]);
    setOpen(false);
    setIdea('');
    setChosen([]);
    setError(false);
  }, []);
  useDemoReset(reset);

  const close = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const el = dialogRef.current;
    el?.querySelector<HTMLElement>('textarea')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
        return;
      }
      if (e.key !== 'Tab' || !el) return;
      const f = el.querySelectorAll<HTMLElement>(
        'button, textarea, input, select, [href]',
      );
      if (!f.length) return;
      const first = f[0];
      const last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, close]);

  const count = connected.filter(Boolean).length;
  const done = [count > 0, feedVisited, plans.length > 0];
  const doneN = done.filter(Boolean).length;

  const steps = [
    { t: 'Connect an account', h: 'Choose a platform below' },
    { t: 'Find a topic', h: 'Open your Feed', href: '/dashboard/feed' },
    { t: 'Plan your first post', h: 'Pick a day on the calendar' },
  ];

  const daysInMonth = ref ? new Date(ref.y, ref.m + 1, 0).getDate() : 0;
  const offset = ref ? (new Date(ref.y, ref.m, 1).getDay() + 6) % 7 : 0;
  const monthLabel = ref
    ? new Date(ref.y, ref.m, 1).toLocaleString('en', { month: 'long', year: 'numeric' })
    : '';
  const sorted = [...plans].sort((a, b) =>
    (a.date + a.time).localeCompare(b.date + b.time),
  );

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!idea.trim() || !selected) {
      setError(true);
      return;
    }
    setPlans((p) => [
      ...p,
      { id: nextId.current++, text: idea.trim(), date: selected, time, platforms: chosen },
    ]);
    setIdea('');
    setChosen([]);
    setError(false);
    close();
  };

  return (
    <DashFrame>
      <DashHeading title={title} subtitle={subtitle ?? ''} showBack={false} />
      <div className="flex flex-col gap-6">
        <section className="on-dark relative overflow-hidden rounded-[28px] bg-ink p-[22px] text-white md:rounded-[32px] md:p-9">
          <div className="relative z-10 flex flex-col gap-4 md:max-w-[75%]">
            <span className="inline-flex min-h-8 w-fit items-center rounded-full bg-white/10 px-3 text-[13px] font-medium text-white">
              Get started · {doneN} of 3 done
            </span>
            <h2 className="!text-white text-[28px] font-medium leading-[1.15] tracking-[-0.03em] md:text-[44px]">
              Connect an account to plan your first post
            </h2>
            <p className="max-w-prose text-[15px] leading-[1.55] text-white/80">
              Link a platform, find a topic worth posting about, then drop your first idea on the calendar.
            </p>
            <div className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-3">
              {steps.map((s, i) => {
                const inner = (
                  <>
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-sm font-medium">
                      {done[i] ? <Check className="size-5" strokeWidth={1.8} /> : i + 1}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[15px] font-medium text-white">{s.t}</span>
                      <span className="block text-[13.5px] text-white/70">{s.h}</span>
                    </span>
                  </>
                );
                const cls = 'flex items-center gap-3 rounded-[22px] bg-white/10 p-4';
                return s.href ? (
                  <Link
                    key={s.t}
                    href={s.href}
                    onClick={() => setFeedVisited(true)}
                    data-kite-cta-id="dash-step-feed"
                    data-kite-role="secondary"
                    data-kite-event="feed_step_clicked"
                    className={`${cls} transition-colors duration-150 hover:bg-white/20`}
                  >
                    {inner}
                  </Link>
                ) : (
                  <div key={s.t} className={cls}>
                    {inner}
                  </div>
                );
              })}
            </div>
          </div>
          <div
            aria-hidden="true"
            className="absolute right-10 top-1/2 max-md:hidden h-40 -translate-y-1/2 items-center gap-2 md:flex"
          >
            {BAR_HEIGHTS.map((h, i) => (
              <span
                key={i}
                className="pill-bar w-3 rounded-full bg-white"
                style={{ height: `${h}%`, animationDelay: `${i * 160}ms` }}
              />
            ))}
          </div>
        </section>

        <section className={panelClass}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-medium tracking-[-0.02em] md:text-2xl">
              Connect the accounts you post to.
            </h2>
            <span className="inline-flex min-h-8 items-center rounded-full bg-soft px-3 text-[13px] font-medium text-charcoal">
              {count} of 4 connected
            </span>
          </div>
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {PLATFORMS.map((p, i) => (
              <div key={p} className={`${insetClass} flex items-center gap-3 p-4`}>
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-soft text-sm font-medium text-ink">
                  {initials(p)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-medium text-ink">{p}</div>
                  <div className="text-[13.5px] text-muted">
                    {connected[i] ? 'Connected' : 'Not connected'}
                  </div>
                </div>
                <button
                  type="button"
                  aria-pressed={connected[i]}
                  onClick={() =>
                    setConnected((c) => c.map((v, j) => (j === i ? !v : v)))
                  }
                  className={`${pillToggle} shrink-0`}
                >
                  {connected[i] ? 'Disconnect' : 'Connect'}
                </button>
              </div>
            ))}
          </div>
          <p className="mt-4 text-[13.5px] text-muted">
            In this demo, Connect only flips a local state. No real account is linked, and you can disconnect at any time.
          </p>
        </section>

        <section className={`${panelClass} flex flex-wrap items-center justify-between gap-4`}>
          <div>
            <h2 className="text-xl font-medium tracking-[-0.02em] md:text-2xl">From your Feed</h2>
            <p className="mt-1 text-[15px] text-muted">
              Fresh posts from businesses and organisations on SpeIQ.
            </p>
          </div>
          <Link
            href="/dashboard/feed"
            data-kite-cta-id="dash-open-feed"
            data-kite-role="secondary"
            data-kite-event="feed_opened"
            className={lightBtn}
          >
            Open Feed
          </Link>
        </section>

        <section className={panelClass}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-medium tracking-[-0.02em] md:text-2xl">Content calendar</h2>
              <p className="mt-1 text-[15px] text-muted">Pick a day, then plan a post for it.</p>
            </div>
            <button
              ref={triggerRef}
              type="button"
              onClick={() => setOpen(true)}
              data-kite-cta-id="dash-plan-post"
              data-kite-role="primary"
              data-kite-event="plan_dialog_opened"
              className={primaryBtn}
            >
              Plan a post
            </button>
          </div>
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div>
              <div className="mb-3 text-[15px] font-medium text-ink">{monthLabel}</div>
              <div className="grid grid-cols-7 gap-1 text-center">
                {WEEKDAYS.map((w) => (
                  <div key={w} className="py-1 text-[12px] text-muted">
                    {w}
                  </div>
                ))}
                {ref &&
                  Array.from({ length: offset }).map((_, i) => <div key={`o${i}`} />)}
                {ref &&
                  Array.from({ length: daysInMonth }).map((_, i) => {
                    const d = i + 1;
                    const key = iso(ref.y, ref.m, d);
                    const sel = selected === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={sel}
                        onClick={() => setSelected(key)}
                        className={`mx-auto flex size-11 items-center justify-center rounded-full text-[15px] transition-colors duration-150 ${
                          sel ? 'bg-ink text-white' : 'text-ink hover:bg-soft'
                        }`}
                      >
                        {d}
                      </button>
                    );
                  })}
              </div>
            </div>
            <div>
              <div className="mb-3 text-[15px] font-medium text-ink">Scheduled {plans.length}</div>
              {sorted.length === 0 ? (
                <div className={`${insetClass} p-4`}>
                  <div className="text-[15px] font-medium text-ink">Nothing scheduled yet</div>
                  <p className="text-[13.5px] text-muted">
                    Posts you plan will appear here, in date order.
                  </p>
                </div>
              ) : (
                <ul className="flex flex-col gap-3">
                  {sorted.map((p) => (
                    <li key={p.id} className={`${insetClass} p-4`}>
                      <div className="text-[13.5px] text-muted">
                        {p.date} · {p.time}
                        {p.platforms.length ? ` · ${p.platforms.join(', ')}` : ''}
                      </div>
                      <p className="mt-1 break-words text-[15px] text-ink">{p.text}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      </div>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-ink/50" onClick={close} aria-hidden="true" />
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="plan-title"
            className="relative max-h-full w-full max-w-lg overflow-y-auto rounded-[28px] bg-white p-[22px] md:p-7"
            style={{ animation: 'plan-in 200ms var(--ease-out-quart)' }}
          >
            <style>{`@keyframes plan-in{from{opacity:0;transform:scale(.97)}to{opacity:1;transform:scale(1)}}`}</style>
            <div className="flex items-center justify-between">
              <h2 id="plan-title" className="text-xl font-medium tracking-[-0.02em]">
                Plan a post
              </h2>
              <button
                type="button"
                onClick={close}
                aria-label="Close"
                className="inline-flex size-11 items-center justify-center rounded-full text-ink transition-colors duration-150 hover:bg-soft"
              >
                <X className="size-5" strokeWidth={1.8} />
              </button>
            </div>
            <form onSubmit={submit} className="mt-4 flex flex-col gap-4" data-kite-form-type="plan_post">
              <TextAreaField
                label="Post idea"
                value={idea}
                onChange={(e) => setIdea(e.target.value)}
                error={error && !idea.trim() ? 'Add a short idea for the post.' : undefined}
                className="flex flex-col gap-2"
                labelClassName="text-[13.5px] font-medium text-ink"
                controlClassName="rounded-[22px] border border-edge bg-white px-4 py-3 text-ink placeholder:text-mute focus-visible:outline-2 focus-visible:outline-ink"
                messageClassName="text-[13.5px] text-[#B42318]"
              />
              <DateField
                type="time"
                label="Time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="flex flex-col gap-2"
                labelClassName="text-[13.5px] font-medium text-ink"
                controlClassName="rounded-[22px] border border-edge bg-white px-4 py-3 text-ink focus-visible:outline-2 focus-visible:outline-ink"
                messageClassName="text-[13.5px] text-muted"
              />
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 text-[13.5px] font-medium text-ink">Platforms</legend>
                <div className="flex flex-wrap gap-2">
                  {PLAN_PLATFORMS.map((p) => {
                    const on = chosen.includes(p);
                    return (
                      <label
                        key={p}
                        className={`inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-[15px] font-medium transition-colors duration-150 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink ${
                          on ? 'border-ink bg-ink text-white' : 'border-edge text-ink hover:bg-soft'
                        }`}
                      >
                        <input
                          type="checkbox"
                          className="sr-only"
                          checked={on}
                          onChange={() =>
                            setChosen((c) => (on ? c.filter((x) => x !== p) : [...c, p]))
                          }
                        />
                        {p}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
              <div className="flex flex-wrap justify-end gap-3">
                <button type="button" onClick={close} className={lightBtn}>
                  Cancel
                </button>
                <button
                  type="submit"
                  data-kite-cta-id="dash-add-plan"
                  data-kite-role="primary"
                  data-kite-event="post_planned"
                  className={primaryBtn}
                >
                  Add to plan
                </button>
              </div>
              <p className="text-[13.5px] text-muted">
                Simulated. This only adds a placeholder to the list on this page. Nothing is sent, posted or scheduled.
              </p>
            </form>
          </div>
        </div>
      ) : null}
    </DashFrame>
  );
}
