// Contract for where the colour-scheme client hint headers go (client-hints.mjs):
// the admin keeps them, every other response loses them, and nothing else in a
// header rule is touched. Also pins the shape `withPayload` adds them in, so a
// Payload release that moves them fails here rather than silently reaching
// every generated site's public pages again.
//
// The template ships no unit-test runner, so this is a self-contained tsx
// script (run in CI by nextjs-template-code-quality.yml). Exits non-zero on
// any failure.
//
// Run locally: pnpm exec tsx client-hints.test.ts

import { withPayload } from '@payloadcms/next/withPayload';
import {
  ADMIN_SOURCES,
  scopeClientHintsToAdmin,
  withAdminOnlyClientHints,
} from './client-hints.mjs';

type Header = { key: string; value: string };
type Rule = { source: string; headers: Header[] };

let failures = 0;
function check(name: string, condition: boolean, detail = ''): void {
  if (condition) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.error(`  FAIL ${name}${detail ? `\n        ${detail}` : ''}`);
  }
}

const HINT = 'Sec-CH-Prefers-Color-Scheme';
const keysOf = (rule: Rule | undefined) =>
  (rule?.headers ?? [])
    .map((h) => h.key.toLowerCase())
    .sort()
    .join(',');
const bySource = (rules: Rule[], source: string) =>
  rules.find((rule) => rule.source === source);

// --- the pure rule rewrite ---------------------------------------------------

const siteRule: Rule = {
  source: '/:path*',
  headers: [
    { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
  ],
};
const payloadRule: Rule = {
  source: '/:path*',
  headers: [
    { key: 'Accept-CH', value: HINT },
    { key: 'Vary', value: HINT },
    { key: 'Critical-CH', value: HINT },
    { key: 'X-Powered-By', value: 'Next.js, Payload' },
  ],
};
const scoped = scopeClientHintsToAdmin([siteRule, payloadRule]) as Rule[];

check('a rule without the hint is returned unchanged', scoped[0] === siteRule);
check(
  'the site-wide rule keeps every other header and loses the three hints',
  keysOf(scoped[1]) === 'x-powered-by' && scoped[1].source === '/:path*',
  keysOf(scoped[1]),
);
for (const source of ADMIN_SOURCES) {
  check(
    `${source} carries Accept-CH, Critical-CH and Vary for the hint`,
    keysOf(bySource(scoped, source)) === 'accept-ch,critical-ch,vary' &&
      bySource(scoped, source)!.headers.every((h) => h.value === HINT),
    keysOf(bySource(scoped, source)),
  );
}
check(
  'a rule made only of hint headers is dropped, not left empty',
  scopeClientHintsToAdmin([
    { source: '/x', headers: [{ key: 'Accept-CH', value: HINT }] },
  ]).every((rule: Rule) => rule.source !== '/x'),
);
check(
  'a Vary for something else is not a hint header',
  keysOf(
    scopeClientHintsToAdmin([
      { source: '/y', headers: [{ key: 'Vary', value: 'Accept-Encoding' }] },
    ])[0] as Rule,
  ) === 'vary',
);
const combined = scopeClientHintsToAdmin([
  {
    source: '/:path*',
    headers: [
      {
        key: 'Vary',
        value: 'Accept-Language, Sec-CH-Prefers-Color-Scheme',
      },
    ],
  },
]);
check(
  'a combined Vary keeps its other fields on public pages and stays whole on the admin',
  JSON.stringify(combined) ===
    JSON.stringify([
      {
        source: '/:path*',
        headers: [{ key: 'Vary', value: 'Accept-Language' }],
      },
      ...ADMIN_SOURCES.map((source) => ({
        source,
        headers: [
          {
            key: 'Vary',
            value: 'Accept-Language, Sec-CH-Prefers-Color-Scheme',
          },
        ],
      })),
    ]),
  JSON.stringify(combined),
);
check(
  'a hint name that only contains the colour-scheme hint is not it',
  scopeClientHintsToAdmin([
    {
      source: '/:path*',
      headers: [{ key: 'Vary', value: 'X-Sec-CH-Prefers-Color-Scheme-Old' }],
    },
  ]).length === 1,
);
check(
  'no hint anywhere adds no admin rules',
  scopeClientHintsToAdmin([siteRule]).length === 1,
);

// --- through the real withPayload ----------------------------------------------

const config = withAdminOnlyClientHints(
  withPayload({ headers: async () => [siteRule] }),
);
const rules = (await config.headers()) as Rule[];
const admin = bySource(rules, '/admin/:path*');
check(
  'withPayload still adds the hint headers, and they end up on the admin only',
  admin !== undefined &&
    keysOf(admin) === 'accept-ch,critical-ch,vary' &&
    rules
      .filter((rule) => !ADMIN_SOURCES.includes(rule.source))
      .every((rule) => !rule.headers.some((h) => h.value.includes(HINT))),
  JSON.stringify(rules),
);
check('the site rule survives the wrap untouched', rules[0] === siteRule);

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nclient-hints contract OK');
