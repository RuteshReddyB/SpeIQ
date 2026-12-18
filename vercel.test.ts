import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { config } from './vercel';

const MARKETING_RULES = [
  'kite-v3.kite.space',
  'kite-marketing-website.kite.space',
].map((host) => ({
  source: '/(.*)',
  has: [{ type: 'host', value: { eq: host } }],
  missing: [{ type: 'header', key: 'x-amz-cf-id' }],
  headers: [{ key: 'X-Robots-Tag', value: 'noindex' }],
}));

const indexingRules = (headers: typeof config.headers) =>
  headers.filter((rule) =>
    rule.headers.some((header) => header.key === 'X-Robots-Tag'),
  );

test('only marketing copies are excluded; customer sites and CloudFront remain indexable', () => {
  // Vercel consumes this shape directly; pin the domain and proxy boundary.
  assert.deepEqual(indexingRules(config.headers), MARKETING_RULES);
});

// vercel.ts reads its project files from cwd at import, so each case loads a
// fresh copy in a child process (on this run's tsx loader) inside its own dir.
function headersFor(
  layout: 'nextjs' | 'legacy',
  kiteSearch: string | null,
  siteId?: string,
): typeof config.headers {
  const dir = mkdtempSync(join(tmpdir(), 'kite-search-'));
  try {
    if (layout === 'nextjs') writeFileSync(join(dir, 'next.config.mjs'), '');
    if (kiteSearch !== null) {
      writeFileSync(join(dir, 'kite-search.json'), kiteSearch);
    }
    if (siteId) {
      writeFileSync(
        join(dir, 'kite-agent-search.json'),
        JSON.stringify({ siteId }),
      );
    }
    const output = execFileSync(
      process.execPath,
      [
        ...process.execArgv,
        '-e',
        `console.log(JSON.stringify(require(${JSON.stringify(resolve('vercel.ts'))}).config.headers))`,
      ],
      { cwd: dir, encoding: 'utf8' },
    );
    return JSON.parse(output);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

for (const layout of ['nextjs', 'legacy'] as const) {
  test(`a review copy answers noindex on every route of every host (${layout})`, () => {
    assert.deepEqual(
      indexingRules(headersFor(layout, '{"hiddenFromSearch": true}')),
      [
        ...MARKETING_RULES,
        {
          source: '/(.*)',
          headers: [{ key: 'X-Robots-Tag', value: 'noindex' }],
        },
      ],
    );
  });

  test(`a site not hidden, or with no readable flag, stays indexable (${layout})`, () => {
    for (const kiteSearch of [
      '{"hiddenFromSearch": false}',
      null,
      '{"hiddenFromSearch": tru',
      'null',
    ]) {
      assert.deepEqual(
        indexingRules(headersFor(layout, kiteSearch)),
        MARKETING_RULES,
        String(kiteSearch),
      );
    }
  });
}

function ruleSetting(key: string) {
  return config.headers.find((rule) =>
    rule.headers.some((header) => header.key === key),
  );
}

test('only kite.ai leaves its publisher embeds out of the content policy', () => {
  type Condition = { type: string; value?: unknown };
  const policyRules = config.headers.filter((rule) =>
    rule.headers.some((header) => header.key === 'Content-Security-Policy'),
  ) as { source: string; missing?: Condition[] }[];
  const covered = (host: string, path: string) =>
    policyRules.some(
      (rule) =>
        new RegExp(`^${rule.source}$`).test(path) &&
        !(rule.missing ?? []).some(
          (condition) =>
            condition.type === 'host' &&
            (condition.value as { eq?: string } | undefined)?.eq === host,
        ),
    );
  const kiteAi = 'kite-v3.kite.space';
  for (const host of ['customer.example', kiteAi]) {
    for (const path of [
      '/',
      '/pricing',
      '/blog/embed/free-tools/x',
      '/embed',
    ]) {
      assert.ok(covered(host, path), `${host}${path}`);
    }
  }
  assert.ok(covered('customer.example', '/embed/free-tools/publisher-a'));
  assert.ok(!covered(kiteAi, '/embed/free-tools/publisher-a'));
  assert.equal(ruleSetting('Strict-Transport-Security')?.source, '/(.*)');
});

test('a legacy site keeps only its own content policy on every path', () => {
  const policies = headersFor('legacy', null).flatMap((rule) =>
    rule.headers.filter((header) => header.key === 'Content-Security-Policy'),
  );
  assert.deepEqual(
    policies.map((header) => header.value),
    [
      "default-src * 'self' data: blob: 'unsafe-inline' 'unsafe-eval'; frame-ancestors *",
    ],
  );
});

test('published and locally served pages share the production security policy', () => {
  const nextHeaders = JSON.parse(
    execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        "const {default: config} = await import('./next.config.mjs'); console.log(JSON.stringify(await (await config()).headers()));",
      ],
      { env: { ...process.env, NODE_ENV: 'production' }, encoding: 'utf8' },
    ),
  );
  const vercelHeaders = [
    ...(ruleSetting('Strict-Transport-Security')?.headers ?? []),
    ...(ruleSetting('Content-Security-Policy')?.headers ?? []),
  ];
  assert.ok(vercelHeaders.length);
  const securityHeaders = Object.fromEntries(
    vercelHeaders.map(({ key, value }) => [key, value]),
  );
  assert.deepEqual(
    nextHeaders.filter((rule: { headers: { key: string }[] }) =>
      rule.headers.some(({ key }) => key === 'Content-Security-Policy'),
    ),
    [{ source: '/:path*', headers: nextHeaders[0].headers }],
  );
  assert.deepEqual(
    Object.fromEntries(
      nextHeaders[0].headers
        .filter(({ key }: { key: string }) => key !== 'X-Kite-Preview-Framing')
        .map(({ key, value }: { key: string; value: string }) => [key, value]),
    ),
    securityHeaders,
  );
  assert.ok(
    nextHeaders[0].headers.some(
      ({ key, value }: { key: string; value: string }) =>
        key === 'X-Kite-Preview-Framing' && value === 'payload',
    ),
  );
  assert.equal(
    securityHeaders['Strict-Transport-Security'],
    'max-age=31536000',
  );
  const csp = securityHeaders['Content-Security-Policy'];
  assert.ok(csp);
  const directives = new Map(
    csp.split('; ').map((directive) => {
      const [name, ...sources] = directive.split(' ');
      return [name, sources];
    }),
  );
  assert.deepEqual(directives.get('default-src'), ["'self'"]);
  assert.deepEqual(directives.get('object-src'), ["'none'"]);
  assert.deepEqual(directives.get('base-uri'), ["'self'"]);
  assert.ok(csp.includes("'unsafe-eval'"));
  assert.ok(!csp.split(' ').includes('*'));
});

test('Next dev keeps production script permissions and adds its websocket tooling', () => {
  const output = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      "const {default: config} = await import('./next.config.mjs'); console.log(JSON.stringify(await (await config()).headers()));",
    ],
    { env: { ...process.env, NODE_ENV: 'development' }, encoding: 'utf8' },
  );
  const [{ headers }] = JSON.parse(output);
  const csp = headers.find(
    ({ key }: { key: string }) => key === 'Content-Security-Policy',
  ).value;
  assert.ok(csp.includes("'unsafe-eval'"));
  assert.ok(csp.includes(' ws:'));
  const production = config.headers
    .flatMap((rule) => rule.headers)
    .find(({ key }) => key === 'Content-Security-Policy')?.value;
  assert.equal(
    csp.match(/script-src[^;]*/)?.[0],
    production?.match(/script-src[^;]*/)?.[0],
  );
  assert.equal(
    csp.match(/frame-ancestors[^;]*/)?.[0],
    production?.match(/frame-ancestors[^;]*/)?.[0],
  );
});

test('agents reach every page as markdown, by .md address or by Accept', () => {
  const rewrites =
    (config as { rewrites?: { source: string; destination: string }[] })
      .rewrites ?? [];
  const destinations = new Set(
    rewrites.map((rule) => rule.destination.split('/:')[0]),
  );
  assert.deepEqual([...destinations], ['/api/v1/kite-markdown']);
  const sources = rewrites.map((rule) => rule.source);
  assert.ok(sources.includes('/index.md'));
  assert.ok(sources.some((source) => source.endsWith('\\.md')));
  for (const source of sources) {
    assert.ok(
      !new RegExp(`^${source.replace(/:path\((.*)\)/, '($1)')}$`).test(
        '/api/v1/x',
      ),
    );
  }
});

test("a site's page links keep the llms.txt and openapi.json it serves beside the markdown one", () => {
  const link = config.headers
    .filter((rule) => rule.source !== '/(.*)')
    .flatMap((rule) => rule.headers)
    .filter((header) => header.key === 'Link')
    .map((header) => header.value);
  assert.equal(link.length, 2);
  for (const value of link) {
    assert.match(value, /rel="alternate"; type="text\/markdown"/);
    assert.match(value, /<\/llms\.txt>; rel="help"/);
    assert.match(value, /<\/openapi\.json>; rel="service-desc"/);
  }
});

test('only the public search build stamps its site identity', () => {
  const siteId = '608fffbc-9736-459c-b222-0b6f4608039c';
  const marker = (headers: typeof config.headers) =>
    headers.flatMap((rule) =>
      rule.headers.filter(
        (header) => header.key === 'X-Kite-Agent-Search-Site',
      ),
    );
  assert.deepEqual(marker(headersFor('nextjs', null)), []);
  assert.deepEqual(
    marker(headersFor('nextjs', '{"hiddenFromSearch": true}', siteId)),
    [],
  );
  assert.deepEqual(marker(headersFor('nextjs', null, siteId)), [
    { key: 'X-Kite-Agent-Search-Site', value: siteId },
  ]);
});
