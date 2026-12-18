// Site Settings → CSS custom properties / Google Fonts URL.
// Pure helpers consumed by `(frontend)/layout.tsx` so sanitizers stay
// testable and typed against the generated Payload `SiteSetting` shape
// (not a hand-rolled parallel of colors/fonts fields).

import { FONT_STYLESHEET_PATH, fallbackFamilies } from './font-stylesheet';
import type { CSSProperties } from 'react';
import type { SiteSetting } from '@/payload-types';

export type SiteColors = SiteSetting['colors'];
export type SiteFonts = SiteSetting['fonts'];

// Allow only safe CSS color literals from the CMS Site Settings global —
// anything else is dropped so a crafted value cannot inject arbitrary CSS
// into the page.
const CSS_COLOR_RE =
  /^(#[0-9a-fA-F]{3,8}|rgba?\([\d\s.,%/]+\)|hsla?\([\d\s.,%/]+\))$/;

// Google Font family names: letters/digits, spaces, hyphens. Reject anything
// else so a CMS value cannot break font-family or craft a hostile URL.
const FONT_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9 -]*$/;

// CSS generic families — not loadable from Google Fonts, so they stay out of
// the css2?family=… URL. Google answers 400 when no family name in the URL is
// one it serves; the stylesheet route turns that into an empty stylesheet.
const GENERIC_FONT_FAMILIES = new Set([
  'inherit',
  'sans-serif',
  'serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
]);

function sanitizeCssColor(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return CSS_COLOR_RE.test(trimmed) ? trimmed : undefined;
}

function sanitizeFontName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (GENERIC_FONT_FAMILIES.has(trimmed.toLowerCase())) return undefined;
  return FONT_NAME_RE.test(trimmed) ? trimmed : undefined;
}

function fontStack(name: string): string {
  return `'${name}', ${fallbackFamilies(name)}, ui-sans-serif, system-ui, sans-serif`;
}

function monoStack(name: string): string {
  return `'${name}', ${fallbackFamilies(name)}, ui-monospace, monospace`;
}

export type SiteTheme = {
  style?: CSSProperties;
  hasFontVars: boolean;
  /** The families whose stacks name fallback faces (fallbackFontFaces). */
  fallbackNames: string[];
};

export function siteThemeStyle(
  colors: SiteColors | undefined,
  fonts: SiteFonts | undefined,
): SiteTheme {
  const vars: Record<string, string> = {};
  const primary = sanitizeCssColor(colors?.primary);
  const accent = sanitizeCssColor(colors?.accent);
  if (primary) vars['--brand-primary'] = primary;
  if (accent) vars['--brand-accent'] = accent;

  const heading = sanitizeFontName(fonts?.heading);
  const body = sanitizeFontName(fonts?.body);
  const display = sanitizeFontName(fonts?.display);
  const mono = sanitizeFontName(fonts?.mono);
  if (heading) vars['--brand-font-heading'] = fontStack(heading);
  if (body) vars['--brand-font-body'] = fontStack(body);
  if (display) vars['--brand-font-display'] = fontStack(display);
  if (mono) vars['--brand-font-mono'] = monoStack(mono);
  // A site's own @theme font tokens (`--font-heading`, …) are left alone. Site
  // Settings may hold a seeded family no one chose (the CMS migration seeds it
  // from `font-family` rules only), and nothing records whether the owner set
  // it, so taking it over a token could change a site's typeface unasked.

  return {
    style: Object.keys(vars).length ? (vars as CSSProperties) : undefined,
    hasFontVars: Boolean(heading || body || display || mono),
    fallbackNames: [
      ...new Set(
        [heading, body, display, mono].filter(
          (n): n is string => n !== undefined,
        ),
      ),
    ],
  };
}

// The theme's custom properties as a rule for a <style> in the layout head.
// On <html style> they would sit ahead of the page's title, where a crawler
// that reads only the start of the HTML spends its budget on them. As inline
// style they beat every stylesheet rule that sets them; `!important` keeps
// that. The values passed the sanitizers above, so none can close the element.
export function siteThemeRule(style: CSSProperties | undefined): string | null {
  const declarations = Object.entries(style ?? {}).map(
    ([name, value]) => `${name}:${value}!important`,
  );
  return declarations.length ? `:root{${declarations.join(';')}}` : null;
}

const ALL_WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900].join('%3B');

export function googleFontsHref(fonts: SiteFonts | undefined): string | null {
  const names = [fonts?.heading, fonts?.body, fonts?.display, fonts?.mono]
    .map(sanitizeFontName)
    .filter((n): n is string => n !== undefined);
  const unique = [...new Set(names)];
  if (unique.length === 0) return null;
  // Every weight, so a brand heading at 800 or 900 gets its own cut. Google
  // leaves out the weights a family lacks and still answers 200; a range such
  // as 100..900 would get a 400 for any family whose axis is narrower.
  // `;` is percent-encoded: the sandbox preview's proxy drops any query pair
  // holding a raw semicolon, which left every design preview on system fonts.
  const families = unique
    .map(
      (n) =>
        `family=${encodeURIComponent(n).replace(/%20/g, '+')}:wght@${ALL_WEIGHTS}`,
    )
    .join('&');
  return `${FONT_STYLESHEET_PATH}?${families}&display=swap`;
}

/**
 * An inline script that attaches `href` as a stylesheet once it runs. A
 * stylesheet a script inserts does not block rendering, so the first paint
 * does not wait on Google Fonts. `display=swap` in the URL shows the brand's
 * family as soon as it arrives, on the first visit too; the fallback faces
 * sized to it (font-stylesheet.ts) keep that swap from moving the page much.
 * `<` is escaped so no URL can close the inline `<script>`.
 */
export function nonBlockingStylesheetScript(href: string): string {
  const url = JSON.stringify(href).replace(/</g, '\\u003c');
  return `(function(){var l=document.createElement('link');l.rel='stylesheet';l.href=${url};document.head.appendChild(l);})();`;
}

// Element-level rules so CMS fonts apply on migrated classic sites that never
// registered Tailwind `font-heading` / `font-body` utilities. Vars are set on
// <html>; these rules only fire when the matching var is present.
export const BRAND_FONT_ELEMENT_CSS = `
body { font-family: var(--brand-font-body, inherit); }
h1, h2, h3, h4, h5, h6 { font-family: var(--brand-font-heading, inherit); }
.font-display { font-family: var(--brand-font-display, inherit); }
code, pre, kbd, samp { font-family: var(--brand-font-mono, ui-monospace, monospace); }
`.trim();
