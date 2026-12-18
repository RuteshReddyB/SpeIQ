'use client';

import type { SiteSetting } from '@/payload-types';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { KiteImage } from './blocks/KiteImage';

const STORE_PILL =
  'inline-flex min-h-9 items-center rounded-full border border-edge px-4 text-[13.5px] text-charcoal';
const LABEL = 'text-[13px] font-medium text-muted';

export function Footer({ settings }: { settings: SiteSetting }) {
  const pathname = usePathname();
  if (pathname?.startsWith('/dashboard')) return null;

  const links = settings.footer?.links ?? [];
  const socials = settings.socialLinks ?? [];
  const { email, phone, address } = settings.contact ?? {};

  return (
    <footer className="bg-page py-14 md:py-20">
      <div className="mx-auto w-full max-w-[1280px] px-[14px] sm:px-7">
        <div className="rounded-[28px] bg-white p-[22px] md:rounded-[32px] md:p-9">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-[1.4fr_1fr_1fr]">
            <div className="min-w-0">
              {settings.logoUrl ? (
                <KiteImage
                  src={settings.logoUrl}
                  alt={settings.brandName}
                  height={28}
                  className="h-7 w-auto"
                />
              ) : (
                <div className="text-xl font-medium tracking-[-0.02em] text-ink">
                  {settings.brandName}
                </div>
              )}
              {settings.footer?.tagline ? (
                <p className="mt-4 max-w-sm text-muted">
                  {settings.footer.tagline}
                </p>
              ) : null}
              <div className="mt-5 flex flex-wrap gap-2">
                <span className={STORE_PILL}>Download on the App Store</span>
                <span className={STORE_PILL}>Get it on Google Play</span>
              </div>
            </div>

            <div className="min-w-0">
              <h2 className={LABEL}>Explore</h2>
              <ul className="mt-2 flex flex-col">
                {links.map((link) => (
                  <li key={link.id ?? link.href}>
                    <Link
                      href={link.href}
                      data-kite-nav="footer-link"
                      data-kite-nav-location="footer"
                      className="inline-flex min-h-11 items-center text-charcoal decoration-1 underline-offset-4 hover:underline"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="min-w-0">
              <h2 className={LABEL}>Contact</h2>
              {email || phone || address ? (
                <address className="mt-2 text-charcoal not-italic">
                  {email ? (
                    <div>
                      <a
                        href={`mailto:${email}`}
                        className="inline-flex min-h-11 items-center break-all underline-offset-4 hover:underline"
                        data-kite-cta-id="footer-email"
                        data-kite-role="secondary"
                        data-kite-event="footer_email_clicked"
                      >
                        {email}
                      </a>
                    </div>
                  ) : null}
                  {phone ? (
                    <div>
                      <a
                        href={`tel:${phone}`}
                        className="inline-flex min-h-11 items-center underline-offset-4 hover:underline"
                        data-kite-cta-id="footer-phone"
                        data-kite-role="secondary"
                        data-kite-event="footer_phone_clicked"
                      >
                        {phone}
                      </a>
                    </div>
                  ) : null}
                  {address ? (
                    <div className="mt-1 whitespace-pre-line break-words">
                      {address}
                    </div>
                  ) : null}
                </address>
              ) : null}
              {socials.length > 0 ? (
                <ul className="mt-3 flex flex-wrap gap-x-5">
                  {socials.map((social) => (
                    <li key={social.id ?? social.href}>
                      <a
                        href={social.href}
                        data-kite-nav="social-link"
                        data-kite-nav-location="social"
                        className="inline-flex min-h-11 items-center text-charcoal underline-offset-4 hover:underline"
                      >
                        {social.platform}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>

          {settings.footer?.copyright ? (
            <div className="mt-10 border-t border-line pt-6">
              <p className="text-[13.5px] text-muted">
                {settings.footer.copyright}
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </footer>
  );
}
