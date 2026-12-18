import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

// Shared dashboard UI constants and wrappers. No hooks: usable from server
// and client components alike.

export const panelClass =
  'rounded-[28px] md:rounded-[32px] bg-white p-[22px] md:p-7';

export const insetClass = 'rounded-[22px] border border-line bg-white';

export const primaryBtn =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-ink px-6 text-[15px] font-medium text-white transition-[transform,background-color] duration-150 hover:bg-charcoal active:scale-[0.97]';

export const lightBtn =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-edge bg-page px-6 text-[15px] font-medium text-ink transition-[transform,background-color] duration-150 hover:bg-soft active:scale-[0.97]';

export const pillToggle =
  'min-h-11 rounded-full border border-edge px-4 text-[15px] font-medium transition-colors aria-pressed:bg-ink aria-pressed:text-white aria-pressed:border-ink';

export function DashFrame({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-[14px] py-6 sm:px-7 md:gap-6 md:py-8">
      {children}
    </div>
  );
}

export function DashHeading({
  title,
  subtitle,
  chip,
  backHref = '/dashboard',
  showBack = true,
}: {
  title: string;
  subtitle?: string | null;
  chip?: string | null;
  backHref?: string;
  showBack?: boolean;
}) {
  return (
    <div className="flex flex-col items-start gap-3">
      {showBack ? (
        <Link
          href={backHref}
          className="inline-flex min-h-11 items-center gap-2 rounded-full text-[15px] font-medium text-charcoal transition-colors duration-150 hover:text-ink"
        >
          <ArrowLeft className="size-5" strokeWidth={1.8} aria-hidden="true" />
          Back to Dashboard
        </Link>
      ) : null}
      <h1 className="text-[34px] md:text-[56px] font-medium leading-[1.1] tracking-[-0.03em] text-ink">
        {title}
      </h1>
      {subtitle ? (
        <p className="max-w-prose text-base leading-[1.55] text-muted md:text-lg">
          {subtitle}
        </p>
      ) : null}
      {chip ? (
        <span className="inline-flex min-h-8 items-center rounded-full bg-soft px-3 text-[13px] font-medium text-charcoal">
          {chip}
        </span>
      ) : null}
    </div>
  );
}
