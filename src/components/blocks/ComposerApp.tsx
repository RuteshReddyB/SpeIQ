'use client';

import { useState } from 'react';
import { ArrowLeft, Trash2 } from 'lucide-react';
import Link from 'next/link';
import type { ComposerAppBlock as ComposerAppBlockType } from '@/payload-types';
import { TextAreaField } from '@/components/form-controls';
import { useDemoReset } from '@/lib/demo-events';

const PLATFORMS = ['X (Twitter)', 'LinkedIn', 'Instagram', 'Facebook'] as const;
const TONES = ['Friendly', 'Professional', 'Playful'] as const;
type Tone = (typeof TONES)[number];

const SAMPLES: Record<Tone, string> = {
  Friendly:
    'Happy Friday, everyone! Thanks for being part of our community this week. What are you working on next? #community #weekend',
  Professional:
    'We are pleased to share our latest update. Our team has focused on delivering reliable results for our customers this quarter. #business #update',
  Playful:
    'Plot twist: Monday showed up early again. We brought snacks, so it is fine. What is powering your week? #mondaymood #fun',
};

const LIMITS = { X: 280, LinkedIn: 3000 } as const;

const panel = 'rounded-[28px] md:rounded-[32px] bg-white p-[22px] md:p-7';
const primaryBtn =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-ink px-6 text-[15px] font-medium text-white transition-[transform,background-color] duration-150 hover:bg-charcoal active:scale-[0.97]';
const lightBtn =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-edge bg-page px-6 text-[15px] font-medium text-ink transition-[transform,background-color] duration-150 hover:bg-soft active:scale-[0.97]';
const toggle =
  'min-h-11 rounded-full border border-edge px-4 text-[15px] font-medium transition-colors duration-150 aria-pressed:bg-ink aria-pressed:text-white aria-pressed:border-ink';

export function ComposerApp({
  title,
  subtitle,
  chip,
  suggestions,
}: ComposerAppBlockType) {
  const [text, setText] = useState('');
  const [selected, setSelected] = useState<string[]>(['X (Twitter)', 'LinkedIn']);
  const [tone, setTone] = useState<Tone>('Friendly');
  const [tab, setTab] = useState<'X' | 'LinkedIn'>('X');
  const [drafts, setDrafts] = useState<{ id: number; text: string }[]>([]);
  const [nextId, setNextId] = useState(1);
  const [planned, setPlanned] = useState(false);
  const [pressed, setPressed] = useState<string[]>([]);

  useDemoReset(() => {
    setText('');
    setSelected(['X (Twitter)', 'LinkedIn']);
    setTone('Friendly');
    setTab('X');
    setDrafts([]);
    setPlanned(false);
    setPressed([]);
  });

  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const hashtags = (text.match(/#\w+/g) ?? []).length;
  const chars = text.length;

  const togglePlatform = (p: string) =>
    setSelected((s) => (s.includes(p) ? s.filter((x) => x !== p) : [...s, p]));

  const save = () => {
    if (!text.trim()) return;
    setDrafts((d) => [{ id: nextId, text }, ...d]);
    setNextId((n) => n + 1);
  };
  const plan = () => {
    if (!text.trim()) return;
    setPlanned(true);
    setTimeout(() => setPlanned(false), 2500);
  };
  const togglePress = (a: string) =>
    setPressed((s) => (s.includes(a) ? s.filter((x) => x !== a) : [...s, a]));

  const counter = (name: 'X' | 'LinkedIn') => {
    const limit = LIMITS[name];
    const over = chars > limit;
    return (
      <span className={over ? 'text-[#B42318]' : 'text-muted'}>
        {name} {chars.toLocaleString('en-US')} / {limit.toLocaleString('en-US')}
      </span>
    );
  };

  return (
    <div className="mx-auto w-full max-w-[1280px] px-[14px] py-6 sm:px-7 md:py-8">
      <Link
        href="/dashboard"
        className="inline-flex min-h-11 items-center gap-2 text-[15px] font-medium text-charcoal transition-colors duration-150 hover:text-ink"
      >
        <ArrowLeft className="size-5" strokeWidth={1.8} aria-hidden="true" />
        Back to Dashboard
      </Link>
      <h1 className="mt-2 text-[34px] font-medium leading-[1.1] tracking-[-0.03em] text-ink md:text-[56px]">
        {title}
      </h1>
      {subtitle ? <p className="mt-2 text-base text-muted">{subtitle}</p> : null}
      {chip ? (
        <span className="mt-3 inline-flex min-h-8 items-center rounded-full bg-soft px-3 text-[13px] font-medium text-charcoal">
          {chip}
        </span>
      ) : null}

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[1.2fr_1fr]">
        <section className={panel}>
          <h2 className="text-xl font-medium tracking-[-0.02em] text-ink md:text-2xl">
            Write your post, then pick where it would go.
          </h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {PLATFORMS.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={selected.includes(p)}
                onClick={() => togglePlatform(p)}
                className={toggle}
              >
                {p}
              </button>
            ))}
          </div>
          <TextAreaField
            className="mt-4 flex flex-col gap-2"
            labelClassName="text-[13.5px] font-medium text-ink"
            controlClassName="rounded-[22px] border border-edge bg-white px-4 py-3 text-ink placeholder:text-mute focus-visible:outline-2 focus-visible:outline-ink"
            messageClassName="text-[13.5px] text-muted"
            label="Post text"
            rows={8}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13.5px] text-muted">
            <span>
              {words} words · {hashtags} hashtags
            </span>
            <span>{chars} characters</span>
            {counter('X')}
            {counter('LinkedIn')}
          </div>

          {suggestions && suggestions.length > 0 ? (
            <div className="mt-6">
              <h3 className="text-[15px] font-medium text-ink">Need a start?</h3>
              <div className="mt-2 flex flex-col gap-2">
                {suggestions.map((s, i) => (
                  <button
                    key={s.id ?? i}
                    type="button"
                    onClick={() => setText(s.text)}
                    className="min-h-11 rounded-[22px] border border-line bg-white px-4 py-2 text-left text-[15px] text-charcoal transition-colors duration-150 hover:bg-soft"
                  >
                    {s.text}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="mt-6">
            <h3 className="text-[15px] font-medium text-ink">Suggest a draft</h3>
            <div className="mt-2 flex flex-wrap gap-2">
              {TONES.map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={tone === t}
                  onClick={() => setTone(t)}
                  className={toggle}
                >
                  {t}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setText(SAMPLES[tone])}
              className={`${lightBtn} mt-3`}
            >
              Use a {tone.toLowerCase()} sample
            </button>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button type="button" onClick={plan} className={primaryBtn}>
              Add to sample plan
            </button>
            <button type="button" onClick={save} className={primaryBtn}>
              Save draft
            </button>
            <button type="button" onClick={() => setText('')} className={lightBtn}>
              Clear
            </button>
          </div>
          {planned ? (
            <p role="status" className="mt-3 text-[13.5px] text-charcoal">
              Added to your sample plan.
            </p>
          ) : null}
          <p className="mt-4 text-[13.5px] text-muted">
            This demo never posts, schedules or connects to an account. Limits shown
            are typical public limits, for guidance.
          </p>
        </section>

        <div className="flex flex-col gap-6">
          <section className={panel}>
            <h2 className="text-xl font-medium tracking-[-0.02em] text-ink md:text-2xl">
              Preview
            </h2>
            <div role="tablist" className="mt-4 flex flex-wrap gap-2">
              {(['X', 'LinkedIn'] as const).map((t) => (
                <button
                  key={t}
                  role="tab"
                  type="button"
                  aria-selected={tab === t}
                  aria-pressed={tab === t}
                  onClick={() => setTab(t)}
                  className={toggle}
                >
                  {t === 'X' ? 'X (Twitter)' : 'LinkedIn'}
                </button>
              ))}
            </div>
            <div role="tabpanel" className="mt-4 rounded-[22px] border border-line bg-white p-4">
              <p className="text-[13.5px] text-muted">
                Your brand · Sample company · Just now
              </p>
              <p className="mt-2 whitespace-pre-wrap break-words text-[15px] text-charcoal">
                {text || 'Your post preview appears here as you type.'}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {['Like', 'Comment', 'Repost', 'Send'].map((a) => (
                  <button
                    key={a}
                    type="button"
                    aria-pressed={pressed.includes(a)}
                    onClick={() => togglePress(a)}
                    className={toggle}
                  >
                    {a}
                  </button>
                ))}
              </div>
            </div>
            <p className="mt-3 text-[13.5px] text-muted">
              Sample name and handle shown. Previews are approximations of each
              platform.
            </p>
          </section>

          <section className={panel}>
            <h2 className="text-xl font-medium tracking-[-0.02em] text-ink md:text-2xl">
              Saved drafts
            </h2>
            <p className="mt-1 text-[13.5px] text-muted">
              Kept on this page only and cleared when you leave or reset.
            </p>
            <p className="mt-2 text-[13.5px] text-charcoal">
              {drafts.length} saved
            </p>
            {drafts.length === 0 ? (
              <div className="mt-3 rounded-[22px] border border-line p-4">
                <p className="text-[15px] font-medium text-ink">No saved drafts</p>
                <p className="text-[13.5px] text-muted">
                  Save a draft above and it will appear here.
                </p>
              </div>
            ) : (
              <ul className="mt-3 flex flex-col gap-2">
                {drafts.map((d) => (
                  <li
                    key={d.id}
                    className="flex items-start justify-between gap-2 rounded-[22px] border border-line p-4"
                  >
                    <p className="min-w-0 whitespace-pre-wrap break-words text-[15px] text-charcoal">
                      {d.text}
                    </p>
                    <button
                      type="button"
                      aria-label="Delete draft"
                      onClick={() => setDrafts((x) => x.filter((y) => y.id !== d.id))}
                      className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink transition-colors duration-150 hover:bg-soft"
                    >
                      <Trash2 className="size-5" strokeWidth={1.8} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
