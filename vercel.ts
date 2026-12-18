import { type Dirent, existsSync, readdirSync, readFileSync } from 'node:fs';

// Per-app redirects.csv is the platform's "bulk redirects" channel. The
// template ships a header-only file by default; only point Vercel at it once
// at least one redirect row has been added. Row validity is enforced by Vercel
// itself at build time.
// Vercel runs vercel.ts with cwd at the project root (where this file lives).
function hasRedirectRows(): boolean {
  if (!existsSync('redirects.csv')) return false;
  const dataRows = readFileSync('redirects.csv', 'utf8')
    .split('\n')
    .slice(1)
    .filter((line) => line.trim().length > 0);
  return dataRows.length > 0;
}

// The Kite publish writes kite-search.json beside this file on a review copy
// of a site its owner already has, until they publish it to their own domain
// or ask for it public. A missing or unreadable file leaves the site indexable:
// it must never fail a deploy.
function isHiddenFromSearch(): boolean {
  try {
    return (
      JSON.parse(readFileSync('kite-search.json', 'utf8')).hiddenFromSearch ===
      true
    );
  } catch {
    return false;
  }
}

function agentSearchSiteHeaders() {
  if (isHiddenFromSearch()) return [];
  try {
    const value: unknown = JSON.parse(
      readFileSync('kite-agent-search.json', 'utf8'),
    );
    if (
      value &&
      typeof value === 'object' &&
      'siteId' in value &&
      typeof value.siteId === 'string' &&
      /^[0-9a-f-]{36}$/.test(value.siteId)
    ) {
      return [
        {
          source: '/(.*)',
          headers: [{ key: 'X-Kite-Agent-Search-Site', value: value.siteId }],
        },
      ];
    }
  } catch {
    // Local and review builds have no search overlay.
  }
  return [];
}

// Every host of a hidden deployment is a Kite one (the publish never hides a
// site with its own domain connected), so the rule needs no host condition.
const SEARCH_VISIBILITY_HEADERS = isHiddenFromSearch()
  ? [{ source: '/(.*)', headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] }]
  : [];

// Publish copies this file alone into existing sites, so this policy must
// remain self-contained. Keep it aligned with next.config production headers.
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' https: 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' https: 'unsafe-inline'",
  "img-src 'self' https: data: blob:",
  "font-src 'self' https: data:",
  "connect-src 'self' https: wss:",
  "media-src 'self' https: data: blob:",
  "frame-src 'self' https:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https:",
  "frame-ancestors 'self' https://kite.ai https://staging.kite.ai https://*.dp.appsmith.com https://v2.local.com https://v2.local.com:8443 http://localhost:3000 https://kite.appsmith.com https://ship.appsmith.com https://*.kite.localhost",
].join('; ');

// The Next.js layout's security headers; the legacy layout keeps its own.
const NEXT_SECURITY_HEADERS = [
  {
    source: '/(.*)',
    headers: [
      { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
      {
        key: 'Permissions-Policy',
        value: 'camera=(), microphone=(), geolocation=()',
      },
      // Isolates the site's browsing context group from the pages it opens
      // without severing the opener a popup needs (an OAuth or payment
      // window); the `same-origin` form would.
      {
        key: 'Cross-Origin-Opener-Policy',
        value: 'same-origin-allow-popups',
      },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    ],
  },
  // kite.ai's publisher embeds answer with their own policy, framed by the
  // placement's site (its middleware); a second policy here would refuse them.
  // Every other site keeps the policy there: CloudFront reaches kite.ai's
  // marketing origin on that origin's own host, which no customer site has.
  {
    source: '/((?!embed/free-tools/).*)',
    headers: [
      {
        key: 'Content-Security-Policy',
        value: contentSecurityPolicy,
      },
    ],
  },
  {
    source: '/embed/free-tools/(.*)',
    missing: [{ type: 'host', value: { eq: 'kite-v3.kite.space' } }],
    headers: [
      {
        key: 'Content-Security-Policy',
        value: contentSecurityPolicy,
      },
    ],
  },
];

// Indexing headers for both framework layouts.
const SITE_HEADERS = [
  ...['kite-v3.kite.space', 'kite-marketing-website.kite.space'].map(
    (host) => ({
      source: '/(.*)',
      has: [{ type: 'host', value: { eq: host } }],
      // CloudFront always adds this header. Its viewer-domain policy owns indexing,
      // so kite.ai stays indexable and staging adds noindex at CloudFront.
      missing: [{ type: 'header', key: 'x-amz-cf-id' }],
      headers: [{ key: 'X-Robots-Tag', value: 'noindex' }],
    }),
  ),
  ...SEARCH_VISIBILITY_HEADERS,
  ...agentSearchSiteHeaders(),
];

const RESPONSE_HEADERS = [...NEXT_SECURITY_HEADERS, ...SITE_HEADERS];

// Retain the older layout's policy; this adapter also supports legacy deploys.
const LEGACY_RESPONSE_HEADERS = [
  {
    source: '/(.*)',
    headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      {
        key: 'Content-Security-Policy',
        value:
          "default-src * 'self' data: blob: 'unsafe-inline' 'unsafe-eval'; frame-ancestors *",
      },
    ],
  },
  ...SITE_HEADERS,
];

const NEXT_CONFIG_NAMES = [
  'next.config.js',
  'next.config.mjs',
  'next.config.ts',
  'next.config.cjs',
];

// AI agents read a page as markdown at `/<page>.md` (the home page is
// `/index.md`), or at the page's own URL by accepting text/markdown. Both go to
// the platform's markdown route.
const MARKDOWN_ROUTE = '/api/v1/kite-markdown';
// Pages only: not the API, Next's assets, or the CMS admin, API and form routes.
const PAGE_PATH =
  '(?!(?:api|_next|admin|admin-login|cms-api|kite-form|kite-facet)(?:/|$))[^.]+';
const ACCEPTS_MARKDOWN = [
  { type: 'header', key: 'accept', value: '.*text/markdown.*' },
];
const MARKDOWN_REWRITES = [
  { source: '/index.md', destination: MARKDOWN_ROUTE },
  {
    source: `/:path(${PAGE_PATH})\\.md`,
    destination: `${MARKDOWN_ROUTE}/:path`,
  },
  { source: '/', has: ACCEPTS_MARKDOWN, destination: MARKDOWN_ROUTE },
  {
    source: `/:path(${PAGE_PATH})`,
    has: ACCEPTS_MARKDOWN,
    destination: `${MARKDOWN_ROUTE}/:path`,
  },
];
// Every page names its markdown version, the header form of
// <link rel="alternate" type="text/markdown">.
// On page routes a Link header set here replaces the one the site's
// next.config sends, so the agent files the site serves (a route folder under
// src/app or a file in public/) are named here beside the markdown link.
function servesFile(name: string): boolean {
  if (existsSync(`public/${name}`)) return true;
  const folders = ['src/app'];
  while (folders.length) {
    const folder = folders.pop() as string;
    let entries: Dirent[];
    try {
      entries = readdirSync(folder, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name === 'node_modules') continue;
      if (entry.name === name) return true;
      folders.push(`${folder}/${entry.name}`);
    }
  }
  return false;
}
const SITE_LINKS = [
  ...(servesFile('llms.txt')
    ? ['</llms.txt>; rel="help"; type="text/plain"']
    : []),
  ...(servesFile('openapi.json')
    ? ['</openapi.json>; rel="service-desc"; type="application/json"']
    : []),
];
const pageLinks = (markdown: string) =>
  [`<${markdown}>; rel="alternate"; type="text/markdown"`, ...SITE_LINKS].join(
    ', ',
  );
const MARKDOWN_LINK_HEADERS = [
  {
    source: '/',
    headers: [{ key: 'Link', value: pageLinks('/index.md') }],
  },
  {
    source: `/:path(${PAGE_PATH})`,
    headers: [{ key: 'Link', value: pageLinks('/:path.md') }],
  },
];

const REDIRECTS_CONFIG = hasRedirectRows()
  ? { bulkRedirectsPath: 'redirects.csv' }
  : {};

// Layout detection: new apps generated from the Next.js templates always ship
// `next.config.*` at the project root (this Payload template uses
// `next.config.mjs`). Legacy apps generated from the older Vite + Fastify
// template don't — they have a `frontend/` + `backend/` split and own a frozen
// `package.json` from when they were created. Each layout needs different
// Vercel project settings, so this single file branches on the marker file.
// Keep in sync with NEXT_CONFIG_NAMES in backend/app/utils/nextjs_detection.py.
const isNextjs = NEXT_CONFIG_NAMES.some((name) => existsSync(name));

// Plain object export — no `@vercel/config` import. Each deployed app has a
// frozen package.json from when it was generated; importing `@vercel/config`
// here would force every existing app to add the package as a dep before its
// next deploy. The Vercel docs explicitly support a bare typed export.
export const config = isNextjs
  ? {
      // Let Vercel use its built-in Next.js handling — it picks the right
      // build command, install command, and output directory based on the
      // detected lockfile and the `next` dep in package.json.
      framework: 'nextjs',
      ...REDIRECTS_CONFIG,
      headers: [...RESPONSE_HEADERS, ...MARKDOWN_LINK_HEADERS],
      rewrites: MARKDOWN_REWRITES,
    }
  : {
      framework: null,
      cleanUrls: true,
      outputDirectory: 'frontend/dist/client',
      ...REDIRECTS_CONFIG,
      headers: LEGACY_RESPONSE_HEADERS,
      rewrites: [
        { source: '/api/(.*)', destination: '/api' },
        { source: '/(.*)', destination: '/api' },
      ],
      functions: {
        'api/index.ts': {
          includeFiles:
            '{shared/openapi_spec.yaml,node_modules/.pnpm/@seriousme+openapi-schema-validator@*/node_modules/@seriousme/openapi-schema-validator/schemas/**/*.json,frontend/dist/client/**}',
        },
      },
    };
