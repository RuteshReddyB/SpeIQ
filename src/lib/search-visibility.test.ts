// Contract for what a review copy (lib/search-visibility.ts) tells crawlers in
// /robots.txt: no Sitemap line, and every allow rule kept, because a crawler
// still has to fetch a page to read the noindex header vercel.ts adds. The
// sitemap's own empty list is pinned in sitemap-entries.test.ts.
//
// The template ships no unit-test runner, so this is a self-contained tsx
// script (run in CI by nextjs-template-code-quality.yml). Exits non-zero on any
// failure.
//
// Run locally: pnpm dlx tsx src/lib/search-visibility.test.ts

import robots from '../app/robots';

const BASE = 'https://example-site.kite.space';
process.env.NEXT_PUBLIC_SITE_URL = BASE;

let failures = 0;
function check(name: string, actual: unknown, expected: unknown): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.error(
      `  FAIL ${name}\n        expected: ${e}\n        actual:   ${a}`,
    );
  }
}

function withFlag<T>(value: string | undefined, read: () => T): T {
  if (value === undefined) {
    delete process.env.NEXT_PUBLIC_KITE_HIDDEN_FROM_SEARCH;
  } else {
    process.env.NEXT_PUBLIC_KITE_HIDDEN_FROM_SEARCH = value;
  }
  return read();
}

const visible = withFlag(undefined, robots);
const hidden = withFlag('1', robots);

check(
  'a site not hidden names its sitemap',
  visible.sitemap,
  `${BASE}/sitemap.xml`,
);
check(
  'an empty flag, as the sandbox writes it, leaves the sitemap named',
  withFlag('', robots).sitemap,
  `${BASE}/sitemap.xml`,
);
check('a review copy names no sitemap', 'sitemap' in hidden, false);
check(
  'a review copy keeps every crawl rule, so its pages stay fetchable',
  hidden.rules,
  visible.rules,
);

if (failures > 0) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log('search visibility contract OK');
