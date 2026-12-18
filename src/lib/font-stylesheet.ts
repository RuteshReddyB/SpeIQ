// Google Fonts served from the site's own origin. A stylesheet on
// fonts.googleapis.com and files on fonts.gstatic.com are two more origins a
// phone opens before the first font byte, and on a slow connection those
// handshakes hold back the page's largest paint. The site's routes
// (app/kite-fonts) serve the stylesheet with its files pointed at a path of
// their own, so every font request rides the page's own connection. Routes,
// not next.config rewrites: a migrated site may keep its own next.config.

import fontMetrics from './font-metrics.json';

export const FONT_STYLESHEET_PATH = '/kite-fonts/css2';
export const FONT_FILES_PATH = '/kite-fonts/s';
export const GOOGLE_FONT_FILES = 'https://fonts.gstatic.com/s';
const GOOGLE_STYLESHEET = 'https://fonts.googleapis.com/css2';
// Google picks the font format by user agent; a current browser's gets WOFF2.
const BROWSER =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const FETCH_TIMEOUT_MS = 5_000;
const MAX_QUERY = 2_000;

/** Google's stylesheet address for a query this route answers, else null. */
export function googleStylesheetUrl(search: string): string | null {
  if (search.length > MAX_QUERY) return null;
  const params = new URLSearchParams(search);
  const keys = [...params.keys()];
  if (!keys.includes('family')) return null;
  if (keys.some((key) => key !== 'family' && key !== 'display')) return null;
  return `${GOOGLE_STYLESHEET}${search.startsWith('?') ? search : `?${search}`}`;
}

/** Google's stylesheet with its font files moved onto the site's origin. */
export function sameOriginStylesheet(css: string): string {
  return css.replaceAll(`${GOOGLE_FONT_FILES}/`, `${FONT_FILES_PATH}/`);
}

/**
 * The stylesheet response for `search`. A query names its families and
 * weights, so a site that changes fonts asks for a new address, and the files
 * an answer names stay at Google: the answer is cached like a file. A failed
 * read is not cached, so the page keeps its fallback face and the next visit
 * asks again. Google answers 400 when it serves none of the family names
 * asked for (an uploaded brand font, Arial, or a name in the wrong case: names
 * are case-sensitive); a batch with one Google family gets 200. There is
 * nothing to load then, so the answer is an empty stylesheet, kept a day in
 * case Google adds a family.
 */
export async function fontStylesheetResponse(
  search: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const upstream = googleStylesheetUrl(search);
  if (!upstream) return new Response('Not found', { status: 404 });
  const failed = () =>
    new Response(null, {
      status: 502,
      headers: { 'cache-control': 'no-store' },
    });
  const stylesheet = (css: string, maxAge: number) =>
    new Response(css, {
      headers: {
        'content-type': 'text/css; charset=utf-8',
        'cache-control': `public, max-age=${maxAge}`,
      },
    });
  try {
    const response = await fetchImpl(upstream, {
      headers: { 'user-agent': BROWSER },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      next: { revalidate: 31_536_000 },
    } as RequestInit);
    if (!response.ok) {
      await response.body?.cancel();
      return response.status === 400 ? stylesheet('', 86_400) : failed();
    }
    return stylesheet(sameOriginStylesheet(await response.text()), 31_536_000);
  } catch {
    return failed();
  }
}

// Fallback faces sized to each brand family, so text painted before the
// family arrives takes the room it will take, and the swap barely moves the
// page. next/font's adjustFontFallback makes the same faces, but needs the
// family written in code at build time; Site Settings name it at request
// time. So this applies next/font's formula to the numbers of the table
// next/font reads, committed as font-metrics.json (scripts/font-metrics.mjs).
// Each family gets faces on each platform's stock fonts, by its category:
// Arial, Times New Roman or Courier New (macOS, iOS, Windows), or a font of
// the same widths (Liberation on Linux, Arimo, Tinos and Cousine on ChromeOS),
// then Roboto, Noto Serif or Cutive Mono (Android). A bold face, sized from
// the family's 700 weight, keeps bold headings close too. A face whose local
// fonts are all missing is skipped by the browser.
const FALLBACK_FONTS = [
  {
    suffix: 'Fallback',
    sans: {
      regular: [
        'Arial',
        'ArialMT',
        'Liberation Sans',
        'LiberationSans',
        'Arimo',
        'Arimo-Regular',
      ],
      bold: [
        'Arial Bold',
        'Arial-BoldMT',
        'Liberation Sans Bold',
        'LiberationSans-Bold',
        'Arimo Bold',
        'Arimo-Bold',
      ],
    },
    serif: {
      regular: [
        'Times New Roman',
        'TimesNewRomanPSMT',
        'Liberation Serif',
        'LiberationSerif',
        'Tinos',
        'Tinos-Regular',
      ],
      bold: [
        'Times New Roman Bold',
        'TimesNewRomanPS-BoldMT',
        'Liberation Serif Bold',
        'LiberationSerif-Bold',
        'Tinos Bold',
        'Tinos-Bold',
      ],
    },
    monospace: {
      regular: [
        'Courier New',
        'CourierNewPSMT',
        'Liberation Mono',
        'LiberationMono',
        'Cousine',
        'Cousine-Regular',
      ],
      bold: [
        'Courier New Bold',
        'CourierNewPS-BoldMT',
        'Liberation Mono Bold',
        'LiberationMono-Bold',
        'Cousine Bold',
        'Cousine-Bold',
      ],
    },
  },
  {
    suffix: 'Fallback Android',
    sans: {
      regular: ['Roboto', 'Roboto-Regular'],
      bold: ['Roboto Bold', 'Roboto-Bold'],
    },
    serif: {
      regular: [
        'Noto Serif',
        'NotoSerif',
        'Noto Serif Regular',
        'NotoSerif-Regular',
      ],
      bold: ['Noto Serif Bold', 'NotoSerif-Bold'],
    },
    monospace: { regular: ['Cutive Mono', 'CutiveMono-Regular'], bold: [] },
  },
] as const;

// ascent, descent, lineGap, unitsPerEm, xWidthAvg
type Metrics = [number, number, number, number, number];
// category, the regular weight's metrics, then the 700 weight's when known
type FamilyMetrics = [string, Metrics, Metrics?];
const METRICS = fontMetrics as unknown as Record<string, FamilyMetrics>;

// The table's keys, as next/font forms them: 'Source Sans 3' → 'sourceSans3'.
function metricsKey(name: string): string {
  return name
    .replace(/(?:^\w|[A-Z]|\b\w)/g, (c, i) =>
      i === 0 ? c.toLowerCase() : c.toUpperCase(),
    )
    .replace(/\s+/g, '');
}

function familyMetrics(name: string): FamilyMetrics | undefined {
  const key = metricsKey(name);
  return Object.hasOwn(METRICS, key) ? METRICS[key] : undefined;
}

/** The fallback families to name after `name` in its font stack. */
export function fallbackFamilies(name: string): string {
  return FALLBACK_FONTS.map(({ suffix }) => `'${name} ${suffix}'`).join(', ');
}

const percent = (value: number) => `${Math.abs(value * 100).toFixed(2)}%`;

// One face: the local font `locals`, of metrics `local`, given the room the
// brand's `brand` metrics take.
function face(
  family: string,
  descriptors: string,
  locals: readonly string[],
  brand: Metrics,
  local: Metrics,
): string {
  const [ascent, descent, lineGap, unitsPerEm, xWidthAvg] = brand;
  const size = xWidthAvg ? xWidthAvg / unitsPerEm / (local[4] / local[3]) : 1;
  const em = unitsPerEm * size;
  return (
    `@font-face{font-family:'${family}';${descriptors}` +
    `src:${locals.map((l) => `local('${l}')`).join(',')};` +
    `size-adjust:${percent(size)};` +
    `ascent-override:${percent(ascent / em)};` +
    `descent-override:${percent(descent / em)};` +
    `line-gap-override:${percent(lineGap / em)}}`
  );
}

/** The fallback faces' `@font-face` rules for `names`; '' for none known. */
export function fallbackFontFaces(names: readonly string[]): string {
  const rules: string[] = [];
  for (const name of names) {
    const brand = familyMetrics(name);
    if (!brand) continue;
    const [category, regular, bold] = brand;
    const kind =
      category === 'serif' || category === 'monospace' ? category : 'sans';
    for (const fallback of FALLBACK_FONTS) {
      const family = `${name} ${fallback.suffix}`;
      const locals = fallback[kind];
      const [, local, localBold] = familyMetrics(locals.regular[0])!;
      rules.push(face(family, '', locals.regular, regular, local));
      if (bold && localBold && locals.bold.length > 0) {
        rules.push(
          face(family, 'font-weight:700;', locals.bold, bold, localBold),
        );
      }
    }
  }
  return rules.join('\n');
}

// Google's font file addresses: a family, its version and a hashed file name.
const FONT_FILE = /^[a-z0-9]+\/v\d+\/[A-Za-z0-9_-][A-Za-z0-9_.-]*\.woff2$/;

/**
 * The font file at `path` (below `FONT_FILES_PATH`), read from Google. A file
 * at a given address never changes, so a found one is cached for a year.
 */
export async function fontFileResponse(
  path: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  if (!FONT_FILE.test(path)) return new Response('Not found', { status: 404 });
  try {
    const response = await fetchImpl(`${GOOGLE_FONT_FILES}/${path}`, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      next: { revalidate: 31_536_000 },
    } as RequestInit);
    if (!response.ok) {
      return new Response(null, {
        status: response.status === 404 ? 404 : 502,
        headers: { 'cache-control': 'no-store' },
      });
    }
    return new Response(response.body, {
      headers: {
        'content-type': 'font/woff2',
        'cache-control': 'public, max-age=31536000, immutable',
      },
    });
  } catch {
    return new Response(null, {
      status: 502,
      headers: { 'cache-control': 'no-store' },
    });
  }
}
