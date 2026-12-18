// Contract for the site's own Google Fonts (lib/font-stylesheet.ts and the
// app/kite-fonts routes): the page asks its own origin for the families Site
// Settings name, the stylesheet route answers with Google's stylesheet whose
// font files are on that origin too, the file route serves only Google font
// files, and neither turns a bad request or a Google failure into a cached
// answer. Google's 400 for families it does not serve is not a failure: it
// is an empty stylesheet. Each brand family gets fallback faces sized as
// next/font sizes them, from a committed copy of next/font's metrics that
// matches the installed Next. Needs no network.
//
// Run locally: pnpm exec tsx src/lib/font-stylesheet.test.ts

import { isDeepStrictEqual } from 'node:util';
import nextFontMetrics from 'next/dist/server/capsize-font-metrics.json';
import { calculateSizeAdjustValues } from 'next/dist/server/font-utils';
import { slimFontMetrics } from '../../scripts/font-metrics.mjs';
import fontMetrics from './font-metrics.json';
import {
  FONT_FILES_PATH,
  FONT_STYLESHEET_PATH,
  fallbackFontFaces,
  fontFileResponse,
  fontStylesheetResponse,
} from './font-stylesheet';
import { googleFontsHref, siteThemeRule, siteThemeStyle } from './site-theme';

const EVERY_WEIGHT = 'wght@100%3B200%3B300%3B400%3B500%3B600%3B700%3B800%3B900';

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.error(`  FAIL ${name}${detail ? `\n        ${detail}` : ''}`);
  }
}

const GOOGLE_CSS = `@font-face {
  font-family: 'Antonio';
  font-display: optional;
  src: url(https://fonts.gstatic.com/s/antonio/v22/gNMEW3NwSYq_9WD3yHQiFaWw9MM.woff2) format('woff2');
}`;

function fakeFetch(answer: () => Response) {
  const calls: { url: string; userAgent: string | null }[] = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(url),
      userAgent: new Headers(init?.headers).get('user-agent'),
    });
    return answer();
  }) as typeof fetch;
  return { calls, impl };
}

async function main(): Promise<void> {
  const href = googleFontsHref({
    heading: 'Antonio',
    body: 'Plus Jakarta Sans',
  });
  check(
    'the page asks its own origin for every weight of the families it names',
    href ===
      `${FONT_STYLESHEET_PATH}?family=Antonio:${EVERY_WEIGHT}&family=Plus+Jakarta+Sans:${EVERY_WEIGHT}&display=swap`,
    String(href),
  );
  check(
    'the query carries no raw semicolon, which proxies drop with its pair',
    !href!.includes(';'),
    String(href),
  );

  const search = href!.slice(FONT_STYLESHEET_PATH.length);
  const google = fakeFetch(() => new Response(GOOGLE_CSS, { status: 200 }));
  const served = await fontStylesheetResponse(search, google.impl);
  const css = await served.text();
  check(
    "the route reads Google's stylesheet for the same query as a current browser",
    google.calls.length === 1 &&
      google.calls[0].url === `https://fonts.googleapis.com/css2${search}` &&
      /Chrome\/\d+/.test(google.calls[0].userAgent ?? ''),
    JSON.stringify(google.calls),
  );
  check(
    "the stylesheet's font files are on the site's origin",
    served.status === 200 &&
      css.includes(`url(${FONT_FILES_PATH}/antonio/v22/`) &&
      !css.includes('fonts.gstatic.com'),
    css,
  );
  check(
    'the stylesheet is served as CSS cached like a file (a year)',
    (served.headers.get('content-type') ?? '').startsWith('text/css') &&
      served.headers.get('cache-control') === 'public, max-age=31536000',
    String(served.headers.get('cache-control')),
  );

  for (const [label, query] of [
    ['no family', '?display=optional'],
    ['another parameter', '?family=Antonio&callback=x'],
    ['an oversized query', `?family=${'A'.repeat(2_100)}`],
  ] as const) {
    const unused = fakeFetch(() => new Response(GOOGLE_CSS));
    const answer = await fontStylesheetResponse(query, unused.impl);
    check(
      `${label}: not a font request, so 404 and Google is not asked`,
      answer.status === 404 && unused.calls.length === 0,
    );
  }

  // Google answers 400, with an HTML error page, when it serves none of the
  // family names asked for (an uploaded brand font, Arial); a batch with one
  // Google family gets 200.
  const unknown = fakeFetch(
    () =>
      new Response('<!DOCTYPE html><title>Error 400 (Bad Request)</title>', {
        status: 400,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      }),
  );
  const empty = await fontStylesheetResponse(
    `?family=Arial:${EVERY_WEIGHT}&display=swap`,
    unknown.impl,
  );
  check(
    'none of the families is a Google family: an empty stylesheet a cache may keep for a day',
    unknown.calls.length === 1 &&
      empty.status === 200 &&
      (empty.headers.get('content-type') ?? '').startsWith('text/css') &&
      empty.headers.get('cache-control') === 'public, max-age=86400' &&
      (await empty.text()) === '',
    `${empty.status} ${empty.headers.get('cache-control')}`,
  );

  for (const [label, answer] of [
    ['Google answers 429', () => new Response('', { status: 429 })],
    ['Google answers 404', () => new Response('', { status: 404 })],
    ['Google answers 500', () => new Response('', { status: 500 })],
    [
      'Google cannot be reached',
      () => {
        throw new TypeError('fetch failed');
      },
    ],
  ] as const) {
    const response = await fontStylesheetResponse(
      search,
      fakeFetch(answer).impl,
    );
    check(
      `${label}: 502 that no cache keeps`,
      response.status === 502 &&
        response.headers.get('cache-control') === 'no-store',
    );
  }

  const file = 'antonio/v22/gNMEW3NwSYq_9WD3yHQiFaWw9MM.woff2';
  const gstatic = fakeFetch(
    () =>
      new Response(new Uint8Array([0x77, 0x4f, 0x46, 0x32]), { status: 200 }),
  );
  const font = await fontFileResponse(file, gstatic.impl);
  check(
    'a font file the stylesheet names is read from Google and cached for good',
    font.status === 200 &&
      gstatic.calls[0]?.url === `https://fonts.gstatic.com/s/${file}` &&
      font.headers.get('content-type') === 'font/woff2' &&
      (font.headers.get('cache-control') ?? '').includes('immutable') &&
      (await font.arrayBuffer()).byteLength === 4,
    JSON.stringify(gstatic.calls),
  );
  for (const path of [
    '../css2',
    'antonio/v22/x.js',
    'antonio/latest/x.woff2',
  ]) {
    const unused = fakeFetch(() => new Response(''));
    const answer = await fontFileResponse(path, unused.impl);
    check(
      `${path}: not a Google font file, so 404 and Google is not asked`,
      answer.status === 404 && unused.calls.length === 0,
    );
  }
  const sliced = fakeFetch(
    () => new Response(new Uint8Array([1]), { status: 200 }),
  );
  check(
    "a sliced family's numbered file is served too",
    (
      await fontFileResponse(
        'notosansjp/v52/-F6jfjtqLzI2JPCgQBnw7HFyzSD-AsregP8VFBEj75s.0.woff2',
        sliced.impl,
      )
    ).status === 200,
  );
  const gone = await fontFileResponse(
    file,
    fakeFetch(() => new Response('', { status: 404 })).impl,
  );
  check(
    'a file Google no longer has is a 404 no cache keeps',
    gone.status === 404 && gone.headers.get('cache-control') === 'no-store',
  );

  check(
    "the committed metrics are next/font's table at the installed Next",
    isDeepStrictEqual(fontMetrics, slimFontMetrics(nextFontMetrics)),
    'run: node scripts/font-metrics.mjs && pnpm exec prettier --write src/lib/font-metrics.json',
  );
  const { style, fallbackNames } = siteThemeStyle(undefined, {
    heading: 'Fraunces',
    body: 'Source Sans 3',
    mono: 'JetBrains Mono',
  });
  const vars = style as Record<string, string>;
  check(
    "a brand family's stack names its fallback faces before the generic ones",
    vars['--brand-font-heading'] ===
      "'Fraunces', 'Fraunces Fallback', 'Fraunces Fallback Android', ui-sans-serif, system-ui, sans-serif" &&
      vars['--brand-font-mono'] ===
        "'JetBrains Mono', 'JetBrains Mono Fallback', 'JetBrains Mono Fallback Android', ui-monospace, monospace",
    JSON.stringify(vars),
  );
  // The layout writes the theme as a rule after the page's title; as strong
  // as the inline style it replaces, and only from values the sanitizers pass.
  const themed = siteThemeStyle(
    { primary: '#b5421e', accent: 'red;}</style><script>' },
    { heading: 'Fraunces' },
  );
  check(
    'the theme rule sets the brand properties on the root element, each !important',
    siteThemeRule(themed.style) ===
      ":root{--brand-primary:#b5421e!important;--brand-font-heading:'Fraunces', 'Fraunces Fallback', 'Fraunces Fallback Android', ui-sans-serif, system-ui, sans-serif!important}",
    String(siteThemeRule(themed.style)),
  );
  check(
    'a site with no brand settings gets no theme rule',
    siteThemeRule(siteThemeStyle(undefined, undefined).style) === null,
  );
  // A site whose @theme names Playfair Display for --font-heading, migrated
  // with Site Settings seeded to Inter from its body rule: its own tokens stand.
  const seeded = siteThemeStyle(undefined, {
    heading: 'Inter',
    body: 'Inter',
    display: 'Inter',
  }).style as Record<string, string>;
  check(
    "Site Settings leave a site's own @theme font tokens as the site set them",
    ['--font-heading', '--font-body', '--font-display', '--font-mono'].every(
      (token) => !(token in seeded),
    ) && seeded['--brand-font-heading'].startsWith("'Inter', 'Inter Fallback'"),
    JSON.stringify(seeded),
  );
  const faces = fallbackFontFaces(fallbackNames).split('\n');
  const facesOf = (family: string) =>
    faces.filter((rule) => rule.includes(`font-family:'${family}';`));
  // next/font's own numbers for the same family (its adjustFontFallback), on
  // its fallback font or one of the same widths (Linux, ChromeOS).
  const LOCALS: Record<string, string> = {
    Arial:
      "local('Arial'),local('ArialMT'),local('Liberation Sans'),local('LiberationSans'),local('Arimo'),local('Arimo-Regular')",
    'Times New Roman':
      "local('Times New Roman'),local('TimesNewRomanPSMT'),local('Liberation Serif'),local('LiberationSerif'),local('Tinos'),local('Tinos-Regular')",
  };
  for (const family of ['Fraunces', 'Source Sans 3']) {
    const next = calculateSizeAdjustValues(family);
    const face = facesOf(`${family} Fallback`)[0];
    check(
      `${family}: the first fallback face is next/font's (${next.fallbackFont})`,
      face ===
        `@font-face{font-family:'${family} Fallback';` +
          `src:${LOCALS[next.fallbackFont]};` +
          `size-adjust:${next.sizeAdjust}%;ascent-override:${next.ascent}%;` +
          `descent-override:${next.descent}%;line-gap-override:${next.lineGap}%}`,
      face,
    );
  }
  check(
    "a bold face sized from the family's 700 weight",
    facesOf('Fraunces Fallback')[1] ===
      "@font-face{font-family:'Fraunces Fallback';font-weight:700;src:local('Times New Roman Bold'),local('TimesNewRomanPS-BoldMT'),local('Liberation Serif Bold'),local('LiberationSerif-Bold'),local('Tinos Bold'),local('Tinos-Bold');size-adjust:115.58%;ascent-override:84.62%;descent-override:22.06%;line-gap-override:0.00%}",
    facesOf('Fraunces Fallback')[1],
  );
  check(
    "Android's faces are sized to Noto Serif and Roboto",
    facesOf('Fraunces Fallback Android')[0]?.startsWith(
      "@font-face{font-family:'Fraunces Fallback Android';src:local('Noto Serif'),local('NotoSerif'),local('Noto Serif Regular'),local('NotoSerif-Regular');size-adjust:97.51%;",
    ) &&
      facesOf('Source Sans 3 Fallback Android')[0]?.startsWith(
        "@font-face{font-family:'Source Sans 3 Fallback Android';src:local('Roboto'),local('Roboto-Regular');size-adjust:93.97%;",
      ),
    faces.join('\n'),
  );
  check(
    'a monospace family is sized to Courier New, and to Cutive Mono on Android',
    facesOf('JetBrains Mono Fallback')[0]?.includes(
      "src:local('Courier New'),local('CourierNewPSMT'),local('Liberation Mono'),local('LiberationMono'),local('Cousine'),local('Cousine-Regular');",
    ) &&
      facesOf('JetBrains Mono Fallback Android')[0]?.includes(
        "src:local('Cutive Mono'),local('CutiveMono-Regular');",
      ),
    faces.join('\n'),
  );
  for (const name of ['Not A Google Family', 'Constructor', '__proto__']) {
    check(
      `${name}: a family the metrics table lacks gets no face`,
      fallbackFontFaces([name]) === '',
    );
  }

  if (failures > 0) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log('\nAll font stylesheet checks passed');
}

void main();
