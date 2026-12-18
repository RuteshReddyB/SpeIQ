'use client';

import { useMemo, useRef, useState } from 'react';
import type { AnalyticsAppBlock } from '@/payload-types';
import { DashFrame, DashHeading, panelClass, insetClass, pillToggle } from './dash-ui';

type Range = 7 | 30 | 90;
type Platform = 'All platforms' | 'LinkedIn' | 'Instagram' | 'X (Twitter)' | 'Facebook';
type Metric = 'Reach' | 'Engagement' | 'Follower growth';
type SortKey = 'platform' | 'reach' | 'engagement' | 'growth';

const RANGES: Range[] = [7, 30, 90];
const PLATFORMS: Platform[] = ['All platforms', 'LinkedIn', 'Instagram', 'X (Twitter)', 'Facebook'];
const METRICS: Metric[] = ['Reach', 'Engagement', 'Follower growth'];

const RANGE_MULT: Record<Range, number> = { 7: 0.27, 30: 1, 90: 2.8 };
const PLATFORM_SHARE: Record<Platform, number> = {
  'All platforms': 1,
  LinkedIn: 27128 / 79788,
  Instagram: 22341 / 79788,
  'X (Twitter)': 17553 / 79788,
  Facebook: 12766 / 79788,
};

const ROWS = [
  { platform: 'LinkedIn', reach: 27128, engagement: 4.8, growth: 144 },
  { platform: 'Instagram', reach: 22341, engagement: 6.1, growth: 121 },
  { platform: 'X (Twitter)', reach: 17553, engagement: 3.2, growth: 90 },
  { platform: 'Facebook', reach: 12766, engagement: 2.7, growth: 65 },
];

const WEEKDAYS = [
  { d: 'Mon', v: 54 },
  { d: 'Tue', v: 61 },
  { d: 'Wed', v: 82 },
  { d: 'Thu', v: 66 },
  { d: 'Fri', v: 58 },
  { d: 'Sat', v: 39 },
  { d: 'Sun', v: 33 },
];

const TOP_POSTS = [
  { title: 'Behind the scenes: how we plan a launch week', platform: 'LinkedIn', reach: 9420, engaged: 6.4 },
  { title: 'Three tips for a calmer posting routine', platform: 'Instagram', reach: 8110, engaged: 7.9 },
  { title: 'Poll: when do you scroll the most?', platform: 'X (Twitter)', reach: 6385, engaged: 4.1 },
  { title: 'Meet the team: Saturday coffee edition', platform: 'Facebook', reach: 4970, engaged: 3.6 },
];

const N = 30;
function series(metric: Metric, scale: number): number[] {
  const base = metric === 'Reach' ? 2600 : metric === 'Engagement' ? 7.3 : 14;
  return Array.from({ length: N }, (_, i) => {
    const wave = Math.sin(i * 0.55) * 0.14 + Math.cos(i * 0.23) * 0.09 + (i / N) * 0.25;
    const v = base * (0.85 + wave) * (metric === 'Engagement' ? 1 : scale);
    return metric === 'Follower growth' ? Math.round(v) : metric === 'Reach' ? Math.round(v) : Math.round(v * 10) / 10;
  });
}

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const unit = (m: Metric) => (m === 'Engagement' ? '%' : '');

export function AnalyticsApp({ title, subtitle, chip }: AnalyticsAppBlock) {
  const [range, setRange] = useState<Range>(30);
  const [platform, setPlatform] = useState<Platform>('All platforms');
  const [metric, setMetric] = useState<Metric>('Reach');
  const [sortKey, setSortKey] = useState<SortKey>('reach');
  const [asc, setAsc] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const share = PLATFORM_SHARE[platform];
  const mult = RANGE_MULT[range];
  const reach = 79788 * mult * share;
  const engRate = platform === 'All platforms' ? 7.3 : ROWS.find((r) => r.platform === platform)!.engagement;
  const growth = 431 * mult * share;
  const interactions = reach * 0.0733;

  const chartScale = mult * share;
  const data = useMemo(() => series(metric, chartScale), [metric, chartScale]);

  const W = 640;
  const H = 220;
  const pad = { l: 48, r: 12, t: 12, b: 26 };
  const min = Math.min(...data);
  const max = Math.max(...data);
  const lo = min - (max - min) * 0.1;
  const hi = max + (max - min) * 0.1;
  const x = (i: number) => pad.l + (i / (N - 1)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);
  const path = data.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const ticks = [0, 1, 2, 3].map((t) => lo + ((hi - lo) * t) / 3);

  const onPointer = (e: React.PointerEvent<SVGRectElement>) => {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box) return;
    const px = ((e.clientX - box.left) / box.width) * W;
    const i = Math.round(((px - pad.l) / (W - pad.l - pad.r)) * (N - 1));
    setHover(Math.max(0, Math.min(N - 1, i)));
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setHover((h) => Math.min(N - 1, (h ?? -1) + 1));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setHover((h) => Math.max(0, (h ?? N) - 1));
    } else if (e.key === 'Escape') setHover(null);
  };

  const rows = useMemo(() => {
    const list = ROWS.filter((r) => platform === 'All platforms' || r.platform === platform).map((r) => ({
      ...r,
      reach: r.reach * mult,
      growth: r.growth * mult,
    }));
    list.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      const c = typeof av === 'string' ? av.localeCompare(bv as string) : (av as number) - (bv as number);
      return asc ? c : -c;
    });
    return list;
  }, [platform, mult, sortKey, asc]);

  const toggleSort = (k: SortKey) => {
    if (k === sortKey) setAsc(!asc);
    else {
      setSortKey(k);
      setAsc(k === 'platform');
    }
  };
  const aria = (k: SortKey) => (k === sortKey ? (asc ? 'ascending' : 'descending') : 'none');

  const kpis = [
    { label: 'Total reach', value: fmt(reach), detail: 'Up 12% on the previous period (sample)' },
    { label: 'Engagement rate', value: `${engRate.toFixed(1)}%`, detail: `${fmt(interactions)} interactions` },
    { label: 'Follower growth', value: `+${fmt(growth)}`, detail: `New followers in the last ${range} days` },
    { label: 'Best day to post', value: 'Wednesday', detail: 'Highest sample engagement' },
  ];

  const maxDay = Math.max(...WEEKDAYS.map((w) => w.v));
  const hv = hover !== null ? data[hover] : null;

  return (
    <DashFrame>
      <DashHeading title={title} subtitle={subtitle ?? ''} chip={chip ?? undefined} />

      <div className="mt-6 flex flex-col gap-4 md:gap-6">
        <div className="flex flex-wrap items-center gap-3">
          <div role="radiogroup" aria-label="Date range" className="inline-flex rounded-full bg-soft p-1">
            {RANGES.map((r) => (
              <button
                key={r}
                type="button"
                role="radio"
                aria-checked={range === r}
                onClick={() => setRange(r)}
                className={`min-h-11 rounded-full px-4 text-[15px] font-medium transition-colors duration-150 ${
                  range === r ? 'bg-ink text-white' : 'text-charcoal hover:bg-white'
                }`}
              >
                {r} days
              </button>
            ))}
          </div>
          <div role="group" aria-label="Platform" className="flex flex-wrap gap-2">
            {PLATFORMS.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={platform === p}
                onClick={() => setPlatform(p)}
                className={pillToggle}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {kpis.map((k) => (
            <div key={k.label} className={panelClass}>
              <p className="text-[13.5px] text-muted">{k.label}</p>
              <p className="mt-2 break-words text-[40px] font-medium leading-[1.1] tracking-[-0.03em] text-ink">{k.value}</p>
              <p className="mt-2 text-[13.5px] text-muted">{k.detail}</p>
            </div>
          ))}
        </div>

        <section className={panelClass}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-medium tracking-[-0.02em] md:text-2xl">Performance over time</h2>
              <p className="mt-1 text-[13.5px] text-muted">Hover or tap the chart to read a point.</p>
            </div>
            <div role="group" aria-label="Metric" className="flex flex-wrap gap-2">
              {METRICS.map((m) => (
                <button key={m} type="button" aria-pressed={metric === m} onClick={() => setMetric(m)} className={pillToggle}>
                  {m}
                </button>
              ))}
            </div>
          </div>
          <div className="relative mt-4">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${W} ${H}`}
              className="h-[220px] w-full"
              role="img"
              aria-label={`${metric} over the last 30 days, sample data`}
            >
              {ticks.map((t, i) => (
                <g key={i}>
                  <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#e1e3e8" />
                  <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#6a6c73">
                    {metric === 'Engagement' ? t.toFixed(1) : fmt(t)}
                    {unit(metric)}
                  </text>
                </g>
              ))}
              <text x={pad.l} y={H - 6} fontSize="11" fill="#6a6c73">30 days ago</text>
              <text x={W - pad.r} y={H - 6} fontSize="11" fill="#6a6c73" textAnchor="end">Today</text>
              <path d={path} fill="none" stroke="#0a0a0a" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              {hover !== null && hv !== null ? (
                <g>
                  <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="#8e9097" strokeDasharray="3 3" />
                  <circle cx={x(hover)} cy={y(hv)} r="5" fill="#0a0a0a" stroke="#fff" strokeWidth="2" />
                </g>
              ) : null}
              <rect
                x={pad.l}
                y={0}
                width={W - pad.l - pad.r}
                height={H - pad.b}
                fill="transparent"
                tabIndex={0}
                role="slider"
                aria-label={`${metric} chart points`}
                aria-valuemin={1}
                aria-valuemax={N}
                aria-valuenow={hover !== null ? hover + 1 : 1}
                aria-valuetext={hv !== null ? `Day ${(hover ?? 0) + 1}: ${metric === 'Engagement' ? hv.toFixed(1) : fmt(hv)}${unit(metric)}` : undefined}
                onPointerMove={onPointer}
                onPointerDown={onPointer}
                onPointerLeave={(e) => e.pointerType === 'mouse' && setHover(null)}
                onKeyDown={onKey}
                onFocus={() => setHover((h) => h ?? N - 1)}
                onBlur={() => setHover(null)}
                style={{ touchAction: 'pan-y' }}
              />
            </svg>
            {hover !== null && hv !== null ? (
              <div
                className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-[14px] bg-ink px-3 py-1.5 text-[13px] text-white"
                style={{ left: `${Math.min(88, Math.max(12, (x(hover) / W) * 100))}%` }}
              >
                {hover === N - 1 ? 'Today' : `${N - 1 - hover} days ago`}: {metric === 'Engagement' ? hv.toFixed(1) : fmt(hv)}
                {unit(metric)}
              </div>
            ) : null}
          </div>
        </section>

        <section className={panelClass}>
          <h2 className="text-xl font-medium tracking-[-0.02em] md:text-2xl">By platform</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-[15px]">
              <thead>
                <tr className="border-b border-line text-[13.5px] text-muted">
                  {(
                    [
                      ['platform', 'Platform', false],
                      ['reach', 'Reach', true],
                      ['engagement', 'Engagement', true],
                      ['growth', 'Follower growth', true],
                    ] as [SortKey, string, boolean][]
                  ).map(([k, label, right]) => (
                    <th key={k} scope="col" aria-sort={aria(k)} className={`py-2 font-medium ${right ? 'text-right' : ''}`}>
                      <button
                        type="button"
                        onClick={() => toggleSort(k)}
                        className="min-h-11 rounded-full px-2 transition-colors duration-150 hover:bg-soft"
                      >
                        {label}
                        {k === sortKey ? (asc ? ' ↑' : ' ↓') : ''}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.platform} className="border-b border-line last:border-0">
                    <td className="py-3 pr-4 text-ink">{r.platform}</td>
                    <td className="py-3 text-right tabular-nums">{fmt(r.reach)}</td>
                    <td className="py-3 text-right tabular-nums">{r.engagement.toFixed(1)}%</td>
                    <td className="py-3 pr-2 text-right tabular-nums">+{fmt(r.growth)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className={panelClass}>
          <h2 className="text-xl font-medium tracking-[-0.02em] md:text-2xl">Engagement by weekday</h2>
          <div className="mt-6 flex h-[180px] items-end gap-2 sm:gap-4" role="img" aria-label="Engagement by weekday, Wednesday highest">
            {WEEKDAYS.map((w) => (
              <div key={w.d} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                <div
                  className={`w-full rounded-full ${w.d === 'Wed' ? 'bg-ink' : 'bg-edge'}`}
                  style={{ height: `${(w.v / maxDay) * 100}%` }}
                />
                <span className="text-[13px] text-muted">{w.d}</span>
              </div>
            ))}
          </div>
          <p className="mt-4 text-[15px] text-charcoal">Wednesday is strongest in this sample. Plan your most important post then.</p>
        </section>

        <section className={panelClass}>
          <h2 className="text-xl font-medium tracking-[-0.02em] md:text-2xl">Top posts</h2>
          <ul className="mt-4 flex flex-col gap-3">
            {TOP_POSTS.map((p) => (
              <li key={p.title} className={`${insetClass} flex flex-wrap items-center justify-between gap-3 p-4`}>
                <div className="min-w-0 flex-1 basis-56">
                  <p className="break-words text-[15px] font-medium text-ink">{p.title}</p>
                  <span className="mt-2 inline-flex min-h-8 items-center rounded-full bg-soft px-3 text-[13px] font-medium text-charcoal">
                    {p.platform}
                  </span>
                </div>
                <div className="text-right text-[13.5px] text-muted">
                  <p className="tabular-nums text-ink">{fmt(p.reach)} reach</p>
                  <p className="tabular-nums">{p.engaged.toFixed(1)}% engaged</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <p className="text-[13.5px] text-muted">
          All figures on this page are synthetic and for demonstration only. No account is connected and no real data is shown.
        </p>
      </div>
    </DashFrame>
  );
}
