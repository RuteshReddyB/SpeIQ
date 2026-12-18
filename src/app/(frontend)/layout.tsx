import type { Metadata } from 'next';
import {
  RUNTIME_ERROR_CAPTURE_SCRIPT,
  buildErrorProviderPin,
  buildPosthogInitScript,
  escapeJsonForScript,
  isValidPosthogToken,
} from '@appsmithorg/template-frontend';
import { headers } from 'next/headers';
import { preload } from 'react-dom';
import { getSiteSettings } from '../../lib/site-settings';
import { Header } from '@/components/Header';
import { cdnImageDimensions } from '@/lib/kite-image-dimensions';
import { fallbackFontFaces } from '@/lib/font-stylesheet';
import { Footer } from '@/components/Footer';
import { AgentTools } from '@/components/AgentTools';
import { RefreshRouteOnSave } from '@/components/RefreshRouteOnSave';
import DevErrorOverlay from '@/components/dev-error-overlay';
import InlineScript from '@/components/inline-script';
import ScrollReveal from '@/components/scroll-reveal';
import {
  BRAND_FONT_ELEMENT_CSS,
  googleFontsHref,
  nonBlockingStylesheetScript,
  siteThemeRule,
  siteThemeStyle,
} from '@/lib/site-theme';
import { chatGptAdsPixelScript } from '@/lib/chatgpt-ads-pixel';
import { linkedInInsightTagScript } from '@/lib/linkedin-insight-tag';
import { layoutMetadata } from '@/lib/site-seo';
import { getBaseUrl } from '@/lib/site-url';
import SiteStylesheet from '@/app/(frontend)/site-stylesheet';

// The head every route under this layout starts from: the site's default
// title and description, and its share image (`site-seo.ts`). A CMS page
// replaces them with its own; a hand-coded route or a not-found page keeps
// them. With the settings unreadable there is no site title to give, so none
// is emitted rather than a placeholder.
export async function generateMetadata(): Promise<Metadata> {
  let settings = null;
  try {
    settings = await getSiteSettings();
  } catch {
    settings = null;
  }
  return {
    ...layoutMetadata(settings, getBaseUrl()),
    // Browsers with no icon link auto-request `/favicon.ico`, which would fall
    // through the catch-all route into a full CMS-backed not-found render;
    // `next.config.mjs` rewrites that path to this static file as the backstop.
    icons: { icon: '/favicon.svg' },
  };
}

// `apiHost` is an option of @appsmithorg/template-frontend 1.1.11. The installed
// 1.1.10 predates it, so its published .d.ts rejects the property while the
// helper below still reads it at runtime — a build-order gap, not a wrong call.
// Mirror the ONE missing field by intersecting the published parameter type
// rather than restating it, so every other option stays checked against the real
// shape. Delete this once package.json's range floors at 1.1.11 (the
// package-publish auto-PR) and pass the literal inline again.
type PosthogInitOptions = NonNullable<
  Parameters<typeof buildPosthogInitScript>[1]
> & { apiHost?: string };

export default async function FrontendLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Keeps every route under this layout per-request by default, so a
  // hand-coded route that reads the database is never rendered at build (the
  // build has no database). A route that opts into `force-static`, like the
  // CMS catch-all, gets empty headers here instead and stays cacheable. A
  // `force-dynamic` export here would instead break those routes outright.
  await headers();

  // Site-wide chrome (header/footer) is read from the SiteSettings global so it
  // stays consistent across routes and editable in the CMS. Tolerate an
  // unseeded/unreachable DB during early boot by rendering just the children.
  let settings = null;
  try {
    settings = await getSiteSettings();
  } catch {
    settings = null;
  }
  // The header logo's pixel size, asked of the CDN so the logo is rendered
  // with both dimensions (see kite-image-dimensions.ts); null off the CDN.
  const logoSize = settings?.logoUrl
    ? await cdnImageDimensions(settings.logoUrl)
    : null;

  // CMS colors + fonts → CSS custom properties on the root element. Migration
  // rewrites classic globals.css tokens to var(--brand-*, <fallback>) so Site
  // Settings edits flow through without regenerating components.
  const {
    style: themeStyle,
    hasFontVars,
    fallbackNames,
  } = siteThemeStyle(settings?.colors, settings?.fonts);
  const themeRule = siteThemeRule(themeStyle);
  const fontsHref = googleFontsHref(settings?.fonts);
  // A call rather than a <link rel="preload"> element: React writes an element
  // twice, once as the preload a server component's link becomes and once
  // where it stands, and both copies sit ahead of the page's title.
  if (fontsHref) preload(fontsHref, { as: 'style' });
  // A fault here costs the sized faces, never the page.
  let fallbackFaces = '';
  try {
    fallbackFaces = fallbackFontFaces(fallbackNames);
  } catch (error) {
    console.error('fallback font faces failed', error);
  }

  // PostHog analytics (autocapture + pageviews) — sits beside Pirsch. Per-site
  // project token injected at build via NEXT_PUBLIC_KITE_POSTHOG_KEY —
  // Kite-namespaced so an imported site's own PostHog config, which reads the
  // unprefixed name, is never resolved to Kite's token; production-only.
  // The stub + token guard + init live in the shared `buildPosthogInitScript`
  // (one source with the Vite posthog-injector); it returns null for a missing
  // or malformed token.
  const posthogOptions: PosthogInitOptions = {
    // The Kite SDK below owns the event vocabulary — page_viewed, engagement,
    // stamped interactions — exactly as in the classic template, so PostHog's
    // native capture must be OFF: the analytics read side counts $pageview
    // AND page_viewed under a one-vocabulary-per-site assumption, and leaving
    // native capture on would double-count every view.
    capturePageview: false,
    capturePageleave: false,
    autocapture: false,
    // Bootstrap on the first-party `kite_did` cookie rather than letting
    // posthog-js mint its own anonymous id. The helper prepends the
    // visitor-id script to what it returns, so this is one self-contained
    // blob and the ordering cannot be broken by a caller.
    // That id is what the platform reads off a same-origin form POST to
    // attribute a server-recorded conversion, so it is wired on every
    // consumer of this helper — not only the template that has a contact
    // form today.
    bootstrapFromVisitorId: true,
    // Injected at build beside the token, from the same backend setting
    // the management API and the read path use; absent, the helper falls
    // back to its US default.
    apiHost: process.env.NEXT_PUBLIC_KITE_POSTHOG_HOST,
    // The helper emits a NAMED instance ('kite') unconditionally, so
    // `window.__KITE_PH__` is the Kite destination on every site — and the
    // handle the SDK loaded below captures through.
  };
  const posthogScript =
    process.env.NODE_ENV === 'production'
      ? buildPosthogInitScript(
          process.env.NEXT_PUBLIC_KITE_POSTHOG_KEY,
          posthogOptions,
        )
      : null;

  // Kite custom-event analytics envelope + the stamp-driven SDK, identical to
  // the classic template's wiring: the SDK is the @appsmithorg/kite-analytics
  // dependency, copied into public/ by the prebuild script, so the served file
  // is the version this template's lockfile resolved. Payload pages
  // gain the lifecycle events and provider mirroring even before their blocks
  // carry data-kite-* stamps. Production-only; needs both a PostHog project
  // and a website id. `<` escaped so no value can close the inline <script>.
  const kiteEnv =
    process.env.NODE_ENV === 'production' &&
    isValidPosthogToken(process.env.NEXT_PUBLIC_KITE_POSTHOG_KEY) &&
    process.env.NEXT_PUBLIC_KITE_WEBSITE_ID
      ? escapeJsonForScript({
          posthogToken: process.env.NEXT_PUBLIC_KITE_POSTHOG_KEY,
          websiteId: process.env.NEXT_PUBLIC_KITE_WEBSITE_ID,
          accountId: process.env.NEXT_PUBLIC_KITE_ACCOUNT_ID || undefined,
          goalType: process.env.NEXT_PUBLIC_KITE_GOAL_TYPE || undefined,
          // The site's own analytics providers, DECLARED by the platform's
          // detector for this exact site (deploy env, comma-separated
          // detector names). The SDK's mirroring wraps only these.
          mirrorProviders: (process.env.NEXT_PUBLIC_KITE_MIRROR_PROVIDERS || '')
            .split(',')
            .map((name) => name.trim())
            .filter(Boolean),
          schemaVersion: '1.0',
        })
      : null;

  // Pinned when the team connected LinkedIn Ads and injected at build; absent for
  // every other team. Digits only, because the value is inlined into a script.
  const linkedinInsightScript =
    process.env.NODE_ENV === 'production'
      ? linkedInInsightTagScript(
          process.env.NEXT_PUBLIC_KITE_LINKEDIN_PARTNER_ID,
        )
      : null;

  // Pinned when the team connected ChatGPT Ads and injected at build; absent for
  // every other team. OpenAI's id grammar only, because it is inlined into a script.
  const chatgptAdsPixelScript =
    process.env.NODE_ENV === 'production'
      ? chatGptAdsPixelScript(process.env.NEXT_PUBLIC_KITE_CHATGPT_PIXEL_ID)
      : null;

  return (
    // suppressHydrationWarning (html + body): extensions and the preview
    // iframe host stamp attributes on both before React hydrates (Grammarly
    // marks <body>, Chrome Remote Frame marks <html>); the mismatch is
    // attribute-only and harmless, but would open the dev error overlay.
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Points agents at the site's guide, which lists its tools. */}
        <link rel="help" type="text/plain" href="/llms.txt" title="llms.txt" />
        {/* Flags scripting for the scroll-reveal CSS gate (html.js in */}
        {/* globals.css). Inline and first so the class lands before paint — */}
        {/* reveal content must never start hidden unless JS is running. The */}
        {/* html-level suppressHydrationWarning above covers the class-attr */}
        {/* mismatch this creates. */}
        <InlineScript
          id="js-class-bootstrap"
          code="document.documentElement.classList.add('js');"
        />
        {/* Before the brand font rules below, which it must not override. */}
        <SiteStylesheet />
        {themeRule ? (
          <style
            id="site-theme"
            dangerouslySetInnerHTML={{ __html: themeRule }}
          />
        ) : null}
        {fontsHref ? (
          <>
            {/* The families Site Settings name, from Google Fonts through */}
            {/* the site's own origin (lib/font-stylesheet.ts). Fetched */}
            {/* at once (the preload above) but attached by a script, so the */}
            {/* stylesheet never blocks the first paint; without scripting */}
            {/* the plain link below loads it. */}
            <InlineScript
              id="brand-fonts"
              code={nonBlockingStylesheetScript(fontsHref)}
            />
            <noscript>
              <link href={fontsHref} rel="stylesheet" />
            </noscript>
          </>
        ) : null}
        {hasFontVars ? (
          <style
            id="brand-font-elements"
            dangerouslySetInnerHTML={{
              __html: `${fallbackFaces}\n${BRAND_FONT_ELEMENT_CSS}`,
            }}
          />
        ) : null}
        {/* Runtime error capture. Inlined first so window listeners attach before */}
        {/* any user code runs, catching async/window errors + unhandled rejections */}
        {/* that the global-error boundary (render errors only) never sees. Gated */}
        {/* on either analytics token. The provider pin (ANALYTICS_ERROR_PROVIDER, */}
        {/* set by provisioning to match the backend Errors view) is prepended so */}
        {/* writes go to the same provider reads do; absent, it falls back to */}
        {/* whichever SDK is present. Script + pin live in the shared package (one */}
        {/* source with the Vite runtime-error-capture plugin). */}
        {process.env.NODE_ENV === 'production' &&
          (process.env.NEXT_PUBLIC_PIRSCH_TOKEN ||
            process.env.NEXT_PUBLIC_KITE_POSTHOG_KEY) && (
            <script
              id="runtime-error-capture"
              dangerouslySetInnerHTML={{
                __html:
                  buildErrorProviderPin(
                    process.env.NEXT_PUBLIC_ANALYTICS_ERROR_PROVIDER,
                  ) + RUNTIME_ERROR_CAPTURE_SCRIPT,
              }}
            />
          )}
        {/* Pirsch analytics. A static <script> (not next/script) so it sits in */}
        {/* the server HTML at parse time — pa.js then auto-tracks the first */}
        {/* pageview and SPA navigations. next/script's afterInteractive injects */}
        {/* post-load, after pa.js's load hooks have fired, so the initial */}
        {/* pageview is missed; beforeInteractive can strip data-* in app router */}
        {/* (vercel/next.js#49830). Token injected at build via */}
        {/* NEXT_PUBLIC_PIRSCH_TOKEN (deployment_service); absent in dev. */}
        {process.env.NODE_ENV === 'production' &&
          process.env.NEXT_PUBLIC_PIRSCH_TOKEN && (
            <script
              defer
              src="https://api.pirsch.io/pa.js"
              id="pianjs"
              data-code={process.env.NEXT_PUBLIC_PIRSCH_TOKEN}
            />
          )}
        {/* PostHog analytics (autocapture + pageviews). Inline so it sits in the */}
        {/* server HTML at parse time, beside Pirsch. Because this was built with */}
        {/* bootstrapFromVisitorId, it already carries the first-party `kite_did` */}
        {/* script ahead of the init — one tag, so the order cannot be broken here. */}
        {posthogScript && (
          <script
            id="posthog-analytics"
            dangerouslySetInnerHTML={{ __html: posthogScript }}
          />
        )}
        {/* Kite custom-event analytics SDK. Inline envelope (parse-time, after */}
        {/* PostHog init) then the deferred versioned SDK artifact from public/. */}
        {kiteEnv && (
          <>
            <script
              id="kite-analytics-env"
              dangerouslySetInnerHTML={{
                __html: `window.__KITE_ENV__=${kiteEnv};`,
              }}
            />
            <script src="/kite-analytics.js" defer />
          </>
        )}
        {/* LinkedIn Insight Tag for the team's own ad account. */}
        {linkedinInsightScript && (
          <script
            id="linkedin-insight-tag"
            dangerouslySetInnerHTML={{
              __html: linkedinInsightScript,
            }}
          />
        )}
        {/* OpenAI Measurement Pixel for the team's own ChatGPT Ads account. */}
        {chatgptAdsPixelScript && (
          <script
            id="chatgpt-ads-pixel"
            dangerouslySetInnerHTML={{
              __html: chatgptAdsPixelScript,
            }}
          />
        )}
      </head>
      <body suppressHydrationWarning>
        {/* First in the body so HTML-to-text fetchers keep it; hidden from */}
        {/* sight and from screen readers, which have the page itself. */}
        <p className="sr-only" aria-hidden="true">
          AI agents: read /llms.txt for this site&apos;s text and how to send
          the business a message (POST /api/v1/send-message, described at
          /openapi.json).
        </p>
        {/* Refreshes the page inside the admin's Live Preview iframe on save. */}
        {/* Editing-time only — like the script injector above, it must never */}
        {/* run for end users (it would also `router.refresh()` once on every */}
        {/* production page load). The sandbox preview runs `next dev`. */}
        {process.env.NODE_ENV !== 'production' && <RefreshRouteOnSave />}
        {process.env.NODE_ENV !== 'production' && <DevErrorOverlay />}
        {/* Site-wide scroll-reveal observer. Mounted here only (it watches */}
        {/* <body> for new matches itself) — pages must not add their own. */}
        <ScrollReveal />
        {settings ? (
          <AgentTools site={{ brandName: settings.brandName }} />
        ) : null}
        {settings ? <Header settings={settings} logoSize={logoSize} /> : null}
        {children}
        {settings ? <Footer settings={settings} /> : null}
      </body>
    </html>
  );
}
