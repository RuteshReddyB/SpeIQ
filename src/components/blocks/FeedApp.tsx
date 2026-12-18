'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Bookmark, Heart, MessageCircle, Share2 } from 'lucide-react';
import type { FeedAppBlock as FeedAppBlockType } from '@/payload-types';
import { KiteImage } from './KiteImage';
import { fetchFeed, relativeTime, type FeedPost, type SamplePost } from '@/lib/feed-data';
import { useDemoReset } from '@/lib/demo-events';

const FADE_MS = 200;
const STAGGER_MS = 40;

const ACTIONS = [
  { key: 'like', label: 'Like', Icon: Heart },
  { key: 'comment', label: 'Comment', Icon: MessageCircle },
  { key: 'share', label: 'Share', Icon: Share2 },
  { key: 'save', label: 'Save', Icon: Bookmark },
] as const;

const cardCls = 'rounded-[28px] md:rounded-[32px] bg-white p-[22px] md:p-7';

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
}

function PostCard({ post, index, nowMs }: { post: FeedPost; index: number; nowMs: number }) {
  const [expanded, setExpanded] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const [pressed, setPressed] = useState<Record<string, boolean>>({});
  const [shown, setShown] = useState(false);
  const textRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const t = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(t);
  }, []);

  useEffect(() => {
    const el = textRef.current;
    if (el && !expanded) setTruncated(el.scrollHeight > el.clientHeight + 1);
  }, [post.text, expanded]);

  useDemoReset(() => setPressed({}));

  const date = new Date(post.publishedAt);
  const media = post.media;
  const ratio = media ? Math.max(4 / 3, media.width / media.height) : 4 / 3;

  return (
    <article
      className={`${cardCls} transition-opacity ease-out`}
      style={{
        opacity: shown ? 1 : 0,
        transitionDuration: `${FADE_MS}ms`,
        transitionDelay: `${index * STAGGER_MS}ms`,
      }}
    >
      <div className="flex items-center gap-3">
        {post.organisation.avatarUrl ? (
          <KiteImage
            src={post.organisation.avatarUrl}
            alt=""
            width={44}
            height={44}
            className="size-11 rounded-full object-cover"
          />
        ) : (
          <span
            aria-hidden="true"
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-soft text-[15px] font-medium text-ink"
          >
            {initials(post.organisation.name)}
          </span>
        )}
        <div className="min-w-0">
          <div className="break-words text-[15px] font-medium text-ink">{post.organisation.name}</div>
          <time
            dateTime={post.publishedAt}
            title={date.toUTCString()}
            className="text-[13.5px] text-muted"
          >
            {relativeTime(post.publishedAt, nowMs)}
          </time>
        </div>
      </div>

      <p
        ref={textRef}
        className={`mt-4 whitespace-pre-line break-words text-[15px] leading-[1.5] text-charcoal ${
          expanded ? '' : 'line-clamp-6'
        }`}
      >
        {post.text}
      </p>
      {truncated || expanded ? (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="min-h-11 text-[15px] font-medium text-ink underline-offset-4 hover:underline"
        >
          {expanded ? 'Show less' : 'Show more'}
        </button>
      ) : null}

      {media ? (
        <div
          className="mt-4 overflow-hidden rounded-[22px] bg-soft"
          style={{ aspectRatio: ratio }}
        >
          <KiteImage
            src={media.url}
            alt={media.alt}
            sizes="(min-width:1024px) 740px, 100vw"
            className="h-full w-full rounded-[22px] object-cover"
          />
        </div>
      ) : null}

      <div className="mt-5 flex flex-wrap gap-1 border-t border-line pt-3">
        {ACTIONS.map(({ key, label, Icon }) => {
          const on = !!pressed[key];
          return (
            <button
              key={key}
              type="button"
              aria-label={label}
              aria-pressed={on}
              onClick={() => setPressed((p) => ({ ...p, [key]: !p[key] }))}
              className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full px-3 text-[14px] text-charcoal transition-colors duration-150 hover:bg-soft aria-pressed:bg-soft aria-pressed:text-ink"
            >
              <Icon
                className="size-5"
                strokeWidth={1.8}
                fill={on && (key === 'like' || key === 'save') ? 'currentColor' : 'none'}
              />
              <span className="max-sm:hidden sm:inline">{label}</span>
            </button>
          );
        })}
      </div>
    </article>
  );
}

function SkeletonCard({ withMedia }: { withMedia?: boolean }) {
  return (
    <div className={cardCls}>
      <div className="flex items-center gap-3">
        <div className="skeleton size-11 rounded-full" />
        <div className="flex-1 space-y-2">
          <div className="skeleton h-4 w-1/3 rounded-full" />
          <div className="skeleton h-3 w-16 rounded-full" />
        </div>
      </div>
      <div className="mt-4 space-y-2">
        <div className="skeleton h-4 w-full rounded-full" />
        <div className="skeleton h-4 w-2/3 rounded-full" />
      </div>
      {withMedia ? <div className="skeleton mt-4 aspect-[4/3] w-full rounded-[22px]" /> : null}
    </div>
  );
}

export function FeedApp({
  title,
  subtitle,
  note,
  emptyTitle,
  emptyBody,
  errorTitle,
  errorBody,
  samplePosts,
}: FeedAppBlockType) {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [nowMs, setNowMs] = useState(0);

  const load = useCallback(async () => {
    setState('loading');
    try {
      const samples = (samplePosts ?? []) as unknown as SamplePost[];
      const result = await fetchFeed(samples);
      setPosts(result);
      setNowMs(Date.now());
      setState('ready');
    } catch {
      setState('error');
    }
  }, [samplePosts]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="mx-auto w-full max-w-[1280px] px-[14px] py-6 sm:px-7 md:py-8">
      <Link
        href="/dashboard"
        className="inline-flex min-h-11 items-center gap-2 rounded-full text-[15px] font-medium text-ink transition-colors duration-150 hover:text-charcoal"
      >
        <ArrowLeft className="size-5" strokeWidth={1.8} />
        Back to Dashboard
      </Link>
      <h1 className="mt-2 text-[34px] font-medium leading-[1.1] tracking-[-0.03em] text-ink md:text-[56px]">
        {title}
      </h1>
      {subtitle ? <p className="mt-2 text-base text-muted md:text-lg">{subtitle}</p> : null}
      {note ? <p className="mt-2 text-[13.5px] text-muted">{note}</p> : null}

      <div className="mt-6 flex w-full flex-col gap-5 lg:max-w-[740px]">
        {state === 'loading' ? (
          <div aria-busy="true" className="flex flex-col gap-5">
            <span className="sr-only-keep">Loading feed</span>
            <SkeletonCard />
            <SkeletonCard withMedia />
            <SkeletonCard />
          </div>
        ) : null}

        {state === 'error' ? (
          <div role="alert" className={`${cardCls} flex flex-col items-start gap-3`}>
            <h2 className="text-2xl font-medium leading-[1.2] tracking-[-0.02em] text-ink">
              {errorTitle || "We couldn't load your feed"}
            </h2>
            <p className="text-[15px] text-charcoal">{errorBody || 'Check your connection and try again.'}</p>
            <button
              type="button"
              onClick={() => void load()}
              data-kite-cta-id="feed-retry"
              data-kite-role="primary"
              data-kite-event="feed_retried"
              className="inline-flex min-h-11 items-center justify-center rounded-full bg-ink px-6 text-[15px] font-medium text-white transition-[transform,background-color] duration-150 hover:bg-charcoal active:scale-[0.97]"
            >
              Try again
            </button>
          </div>
        ) : null}

        {state === 'ready' && posts.length === 0 ? (
          <div className={`${cardCls} text-center`}>
            <h2 className="text-2xl font-medium leading-[1.2] tracking-[-0.02em] text-ink">
              {emptyTitle || 'No posts yet'}
            </h2>
            <p className="mx-auto mt-2 max-w-prose text-[15px] text-charcoal">
              {emptyBody ||
                'When businesses and organisations you may like publish through SpeIQ, their posts will appear here.'}
            </p>
          </div>
        ) : null}

        {state === 'ready'
          ? posts.map((post, i) => <PostCard key={post.id} post={post} index={i} nowMs={nowMs} />)
          : null}
      </div>
    </div>
  );
}
