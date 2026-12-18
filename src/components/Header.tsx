'use client';

import type { SiteSetting } from '@/payload-types';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  BarChart3,
  House,
  LayoutDashboard,
  Menu,
  Newspaper,
  PanelLeft,
  SquarePen,
  User,
  X,
} from 'lucide-react';
import { KiteImage } from './blocks/KiteImage';
import {
  type ImageDimensions,
  scaleToHeight,
} from '@/lib/kite-image-dimensions';
import { dispatchDemoReset } from '@/lib/demo-events';
import { dashboardNav } from '@/lib/dashboard-nav';

const LOGO_HEIGHT = 28;
const CTA_LABEL = 'Get Started for Free';
const MENU_ID = 'site-mobile-menu';
const DRAWER_QUERY = '(max-width: 820px)';

const ICONS = {
  dashboard: LayoutDashboard,
  composer: SquarePen,
  analytics: BarChart3,
  feed: Newspaper,
} as const;

const primaryPill =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-ink px-6 text-[15px] font-medium text-white transition-[transform,background-color] duration-150 hover:bg-charcoal active:scale-[0.97]';
const iconBtn =
  'inline-flex size-11 items-center justify-center rounded-full text-ink transition-colors duration-150 hover:bg-soft';

export function Header({
  settings,
  logoSize,
}: {
  settings: SiteSetting;
  logoSize?: ImageDimensions | null;
}) {
  const pathname = usePathname() ?? '/';
  const isDash = pathname.startsWith('/dashboard');
  const navItems = settings.navItems ?? [];
  const logoBox = logoSize ? scaleToHeight(logoSize, LOGO_HEIGHT) : null;

  const [menuOpen, setMenuOpen] = useState(false);
  const [compact, setCompact] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [popover, setPopover] = useState<null | 'bell' | 'user'>(null);

  const wrapRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  const logo = settings.logoUrl ? (
    logoBox ? (
      <KiteImage
        src={settings.logoUrl}
        alt={settings.brandName}
        width={logoBox.width}
        height={logoBox.height}
        loading="eager"
        className="h-7 w-auto"
      />
    ) : (
      <KiteImage
        src={settings.logoUrl}
        alt={settings.brandName}
        height={LOGO_HEIGHT}
        loading="eager"
        className="h-7 w-auto"
      />
    )
  ) : (
    <span className="font-medium text-ink">{settings.brandName}</span>
  );

  // route change closes things
  useEffect(() => {
    setMenuOpen(false);
    setDrawerOpen(false);
    setPopover(null);
  }, [pathname]);

  // media query
  useEffect(() => {
    const mq = window.matchMedia(DRAWER_QUERY);
    const sync = () => setMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (!mobile) setDrawerOpen(false);
  }, [mobile]);

  // data-dash
  useEffect(() => {
    if (!isDash) return;
    const el = document.documentElement;
    el.dataset.dash = compact ? 'compact' : 'expanded';
    return () => {
      delete el.dataset.dash;
    };
  }, [isDash, compact]);

  // --dash-top
  useEffect(() => {
    if (!isDash || !wrapRef.current) return;
    const el = wrapRef.current;
    const set = () =>
      document.documentElement.style.setProperty(
        '--dash-top',
        el.getBoundingClientRect().height + 'px',
      );
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isDash]);

  // Escape handling
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setMenuOpen(false);
      setPopover(null);
      if (drawerOpen) {
        setDrawerOpen(false);
        toggleRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  // outside click for popovers
  useEffect(() => {
    if (!popover) return;
    const onDown = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node))
        setPopover(null);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [popover]);

  // focus first row on drawer open
  useEffect(() => {
    if (drawerOpen)
      drawerRef.current?.querySelector<HTMLElement>('a')?.focus();
  }, [drawerOpen]);

  const trapTab = useCallback((e: React.KeyboardEvent) => {
    if (e.key !== 'Tab' || !drawerRef.current) return;
    const f = drawerRef.current.querySelectorAll<HTMLElement>('a,button');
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
  }, []);

  const onToggle = () => {
    if (mobile) setDrawerOpen((o) => !o);
    else setCompact((c) => !c);
  };

  if (!isDash) {
    return (
      <header className="sticky top-0 z-50 border-b border-line bg-page">
        <nav
          aria-label="Main"
          className="mx-auto flex h-[76px] w-full max-w-[1280px] items-center justify-between px-[14px] sm:px-7"
        >
          <Link
            href="/"
            data-kite-nav="home"
            data-kite-nav-location="header"
            className="flex min-h-11 items-center gap-2"
          >
            {logo}
          </Link>
          <ul className="max-md:hidden items-center gap-1 md:flex">
            {navItems.map((item) => (
              <li key={item.id ?? item.href}>
                <Link
                  href={item.href}
                  data-kite-nav="header-link"
                  data-kite-nav-location="header"
                  className="inline-flex min-h-11 items-center px-3 text-[15px] font-medium text-charcoal transition-colors duration-150 hover:text-ink"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="max-md:hidden md:block">
            <Link
              href="/dashboard"
              data-kite-cta-id="header-get-started"
              data-kite-role="primary"
              data-kite-event="get_started_clicked"
              className={primaryPill}
            >
              {CTA_LABEL}
            </Link>
          </div>
          <button
            type="button"
            className={`${iconBtn} md:hidden`}
            aria-expanded={menuOpen}
            aria-controls={MENU_ID}
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            onClick={() => setMenuOpen((o) => !o)}
          >
            {menuOpen ? (
              <X className="size-5" strokeWidth={1.8} />
            ) : (
              <Menu className="size-5" strokeWidth={1.8} />
            )}
          </button>
        </nav>

        <div
          aria-hidden="true"
          onClick={() => setMenuOpen(false)}
          className={`fixed inset-x-0 bottom-0 top-[76px] z-40 bg-ink/40 transition-opacity duration-[250ms] ease-[var(--ease-out-quart)] md:hidden ${
            menuOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
          }`}
        />
        <div
          id={MENU_ID}
          className={`fixed inset-x-0 top-[76px] z-50 border-b border-line bg-page px-[14px] pb-5 pt-2 transition-transform duration-[250ms] ease-[var(--ease-out-quart)] md:hidden ${
            menuOpen ? 'visible translate-y-0' : 'invisible -translate-y-full'
          }`}
        >
          <ul>
            {navItems.map((item) => (
              <li key={item.id ?? item.href}>
                <Link
                  href={item.href}
                  data-kite-nav="header-link"
                  data-kite-nav-location="header"
                  className="flex h-12 items-center text-[15px] font-medium text-charcoal hover:text-ink"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
          <Link
            href="/dashboard"
            data-kite-cta-id="header-get-started"
            data-kite-role="primary"
            data-kite-event="get_started_clicked"
            className={`${primaryPill} mt-3 w-full`}
          >
            {CTA_LABEL}
          </Link>
        </div>
      </header>
    );
  }

  const railOpenMobile = mobile && drawerOpen;
  const showLabels = mobile ? true : !compact;
  const railClass = mobile
    ? `fixed left-0 z-[60] w-[272px] bg-page px-[14px] py-4 flex flex-col transition-transform duration-[250ms] ease-[var(--ease-out-quart)] ${
        railOpenMobile ? 'visible translate-x-0' : 'invisible translate-x-[-100%]'
      }`
    : `fixed left-0 z-40 bg-page px-[14px] py-4 flex flex-col transition-[width] duration-[250ms] ease-[var(--ease-out-quart)] ${
        compact ? 'w-20' : 'w-[232px]'
      }`;

  const popoverClass = (open: boolean) =>
    `absolute right-0 top-full mt-2 w-72 origin-top-right rounded-[22px] border border-line bg-white p-4 transition-[transform,opacity] duration-150 ${
      open ? 'visible scale-100 opacity-100' : 'invisible scale-[0.97] opacity-0'
    }`;
  const popBtn =
    'flex min-h-11 w-full items-center rounded-full px-3 text-left text-[15px] font-medium text-charcoal transition-colors duration-150 hover:bg-soft';

  return (
    <>
      <div ref={wrapRef} className="sticky top-0 z-50">
        <div className="bg-ink text-[13px] text-white">
          <div className="mx-auto flex min-h-10 w-full max-w-[1280px] flex-wrap items-center justify-between gap-x-4 gap-y-1 px-[14px] py-1 sm:px-7">
            <p>
              Demo dashboard. Sample data only. Nothing connects to an account,
              posts, or schedules.
            </p>
            <button
              type="button"
              onClick={() => dispatchDemoReset()}
              className="min-h-8 rounded-full bg-white px-4 text-ink transition-colors duration-150 hover:bg-soft"
            >
              Reset demo
            </button>
          </div>
        </div>
        <div className="flex h-[76px] items-center justify-between border-b border-line bg-page px-[14px] md:px-7">
          <div className="flex items-center gap-2">
            <button
              ref={toggleRef}
              type="button"
              aria-label="Toggle sidebar"
              aria-expanded={mobile ? drawerOpen : !compact}
              onClick={onToggle}
              className={`${iconBtn} bg-soft`}
            >
              <PanelLeft className="size-5" strokeWidth={1.8} />
            </button>
            <Link
              href="/dashboard"
              data-kite-nav="dashboard-home"
              data-kite-nav-location="header"
              className="flex min-h-11 items-center"
            >
              {logo}
            </Link>
          </div>
          <div ref={popRef} className="flex items-center gap-1">
            <Link
              href="/"
              aria-label="Home"
              data-kite-nav="home-site"
              data-kite-nav-location="header"
              className={iconBtn}
            >
              <House className="size-5" strokeWidth={1.8} />
            </Link>
            <div className="relative">
              <button
                type="button"
                aria-label="Notifications"
                aria-expanded={popover === 'bell'}
                onClick={() => setPopover((p) => (p === 'bell' ? null : 'bell'))}
                className={iconBtn}
              >
                <Bell className="size-5" strokeWidth={1.8} />
              </button>
              <div className={popoverClass(popover === 'bell')}>
                <p className="text-[15px] font-medium text-ink">Notifications</p>
                <p className="mt-3 text-[15px] text-charcoal">
                  You&apos;re all caught up
                </p>
                <p className="mt-1 text-[13.5px] text-muted">
                  Reminders and publishing updates will show up here.
                </p>
              </div>
            </div>
            <div className="relative">
              <button
                type="button"
                aria-label="Your account"
                aria-expanded={popover === 'user'}
                onClick={() => setPopover((p) => (p === 'user' ? null : 'user'))}
                className={iconBtn}
              >
                <User className="size-5" strokeWidth={1.8} />
              </button>
              <div className={popoverClass(popover === 'user')}>
                <p className="text-[15px] font-medium text-ink">Your account</p>
                <p className="mb-2 mt-1 text-[13.5px] text-muted">
                  Demo menu, no real details
                </p>
                {['Account Settings', 'Billing & Plan', 'Sign out'].map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setPopover(null)}
                    className={popBtn}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {mobile ? (
        <div
          aria-hidden="true"
          onClick={() => setDrawerOpen(false)}
          className={`fixed inset-0 z-[55] bg-ink/50 transition-opacity duration-[250ms] ${
            drawerOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
          }`}
        />
      ) : null}

      <nav
        ref={drawerRef}
        aria-label="Dashboard"
        onKeyDown={mobile && drawerOpen ? trapTab : undefined}
        className={railClass}
        style={{ top: 'var(--dash-top)', bottom: 0 }}
      >
        <ul className="flex flex-col gap-1">
          {dashboardNav.map((item) => {
            const Icon = ICONS[item.icon];
            const active = pathname === item.href;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  data-kite-nav={`dash-${item.icon}`}
                  data-kite-nav-location="header"
                  onClick={() => setDrawerOpen(false)}
                  className={`flex h-12 items-center gap-3 rounded-full px-4 text-[15px] font-medium transition-colors duration-150 ${
                    showLabels ? '' : 'justify-center'
                  } ${
                    active
                      ? 'bg-ink text-white hover:bg-ink'
                      : 'text-charcoal hover:bg-soft'
                  }`}
                >
                  <Icon className="size-5 shrink-0" strokeWidth={1.8} />
                  <span className={showLabels ? '' : 'sr-only'}>{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
        {showLabels ? (
          <div className="mt-auto rounded-[22px] border border-line bg-white p-4">
            <p className="text-[13.5px] text-muted">
              Unlock more platforms, deeper analytics and priority support.
            </p>
            <button
              type="button"
              className="mt-3 inline-flex min-h-[38px] w-full items-center justify-center rounded-full bg-ink px-5 text-[15px] font-medium text-white transition-[transform,background-color] duration-150 hover:bg-charcoal active:scale-[0.97]"
            >
              Upgrade to Pro
            </button>
          </div>
        ) : null}
      </nav>
    </>
  );
}
