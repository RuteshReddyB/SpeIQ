import assert from 'node:assert/strict';
import { test } from 'node:test';

import { GET } from '../src/app/api/v1/kite-markdown/[[...path]]/route';

// The converter is tested once, in nextjs-template; this copy of the route is
// tested for what only the route decides.
test('a page behind CloudFront is read and named the way the visitor got it', async (t) => {
  // kite.ai's CloudFront reaches the site under the origin's own host, which
  // adds noindex to any request that did not come through CloudFront (marked
  // by x-amz-cf-id). The visitor used the published address.
  process.env.NEXT_PUBLIC_SITE_URL = 'https://kite.test';
  t.after(() => delete process.env.NEXT_PUBLIC_SITE_URL);
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/old-pricing'))
      return new Response(null, {
        status: 308,
        headers: { location: '/pricing' },
      });
    return new Response(
      '<html><body><main><h1>Pricing</h1><a href="/signup">Sign up</a></main></body></html>',
      {
        headers: {
          'content-type': 'text/html',
          ...(new Headers(init.headers).has('x-amz-cf-id')
            ? {}
            : { 'x-robots-tag': 'noindex' }),
        },
      },
    );
  });
  const read = (page: string, headers: Record<string, string>) =>
    GET(
      new Request(`https://origin.kite.test/api/v1/kite-markdown/${page}`, {
        headers,
      }),
      { params: Promise.resolve({ path: [page] }) },
    );
  const cloudFront = { 'x-amz-cf-id': 'abc123' };

  const viaCloudFront = await read('pricing', cloudFront);
  assert.equal(viaCloudFront.status, 200);
  const markdown = await viaCloudFront.text();
  assert.match(markdown, /# Pricing/);
  assert.match(markdown, /Source: https:\/\/kite\.test\/pricing/);
  assert.match(markdown, /\(https:\/\/kite\.test\/signup\)/);
  assert.equal(
    viaCloudFront.headers.get('link'),
    '<https://kite.test/pricing>; rel="canonical"',
  );
  const moved = await read('old-pricing', cloudFront);
  assert.equal(moved.headers.get('location'), 'https://kite.test/pricing.md');
  // A request straight to the origin still gets the origin's noindex.
  assert.equal((await read('pricing', {})).status, 404);
});
