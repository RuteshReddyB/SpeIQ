// Contract for the middleware on a published site (middleware.ts): an AI
// agent's request is sent to the site's PostHog project as one `agent_visit`
// after the response, without the visitor's address; an ordinary page load
// makes no network call and gets no cookie; prefetches, the CMS admin and its
// API are never recorded; and the address is trusted only where Vercel sets it.
//
// Run locally: pnpm exec tsx middleware.test.ts

import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { test } from 'node:test';
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { NextRequest, type NextFetchEvent } from 'next/server';

// The published deployment, read when the middleware module loads.
process.env.VERCEL_ENV = 'production';
process.env.NEXT_PUBLIC_KITE_POSTHOG_KEY = 'phc_test';
process.env.NEXT_PUBLIC_KITE_POSTHOG_HOST = 'https://eu.i.posthog.com/';
process.env.NEXT_PUBLIC_KITE_WEBSITE_ID = 'site-1';

// A Web Bot Auth signer whose key directory the stubbed network serves.
const SIGNER = 'https://agents.signer.test';
const signerKey = generateKeyPairSync('ed25519');
const signerX = signerKey.publicKey.export({ format: 'jwk' }).x as string;
const signerKid = createHash('sha256')
  .update(`{"crv":"Ed25519","kty":"OKP","x":"${signerX}"}`)
  .digest('base64url');

const sent: { url: string; body: Record<string, unknown> }[] = [];
globalThis.fetch = (async (url: string, init?: RequestInit) => {
  if (String(url).startsWith(SIGNER)) {
    return new Response(
      JSON.stringify({
        keys: [{ kty: 'OKP', crv: 'Ed25519', x: signerX, kid: signerKid }],
      }),
    );
  }
  sent.push({ url: String(url), body: JSON.parse(String(init?.body)) });
  return new Response('{}');
}) as typeof fetch;

function signedFor(authority: string): Record<string, string> {
  const now = Math.floor(Date.now() / 1000);
  const params = `("@authority" "signature-agent");created=${now - 1};keyid="${signerKid}";alg="ed25519";expires=${now + 60};tag="web-bot-auth"`;
  const base = `"@authority": ${authority}\n"signature-agent": "${SIGNER}"\n"@signature-params": ${params}`;
  return {
    'signature-agent': `"${SIGNER}"`,
    'signature-input': `sig1=${params}`,
    signature: `sig1=:${sign(null, Buffer.from(base), signerKey.privateKey).toString('base64')}:`,
  };
}

const CHROME =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36';
const CHATGPT_USER =
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot';
// On openai.com/chatgpt-user.json (agent-ip-ranges.json).
const OPENAI_IP = '104.210.139.200';

async function run(
  path: string,
  headers: Record<string, string>,
  method = 'GET',
) {
  const { default: middleware } = await import('./middleware');
  const waits: Promise<unknown>[] = [];
  const event = {
    waitUntil: (p: Promise<unknown>) => waits.push(p),
  } as unknown as NextFetchEvent;
  sent.length = 0;
  const response = await middleware(
    new NextRequest(`https://fernhill.test${path}`, { headers, method }),
    event,
  );
  await Promise.all(waits);
  return { response, waits: waits.length, sent: [...sent] };
}

test('an AI agent is sent to the site PostHog project once, after the response', async () => {
  const { response, waits, sent } = await run('/pricing', {
    'user-agent': CHATGPT_USER,
    'x-real-ip': OPENAI_IP,
  });
  assert.equal(response.headers.get('x-middleware-next'), '1');
  assert.equal(waits, 1);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, 'https://eu.i.posthog.com/i/v0/e/');
  const body = sent[0].body as {
    api_key: string;
    event: string;
    distinct_id: string;
    properties: Record<string, unknown>;
  };
  assert.equal(body.api_key, 'phc_test');
  assert.equal(body.event, 'agent_visit');
  assert.equal(body.distinct_id, 'agent:chatgpt');
  assert.equal(body.properties.visitor_type, 'ai_user_fetch');
  assert.equal(body.properties.agent_confidence, 'verified');
  assert.equal(body.properties.detection_method, 'ip_verified');
  assert.equal(body.properties.website_id, 'site-1');
  assert.equal(body.properties.$process_person_profile, false);
  assert.ok(!JSON.stringify(body).includes(OPENAI_IP));
  assert.match(response.headers.get('set-cookie') ?? '', /^kite_visitor=/);
});

test('an ordinary page load makes no network call and gets no cookie', async () => {
  const { waits, sent, response } = await run('/pricing', {
    'user-agent': CHROME,
    'sec-fetch-dest': 'document',
    'sec-fetch-mode': 'navigate',
  });
  assert.equal(waits, 0);
  assert.equal(sent.length, 0);
  assert.equal(response.headers.get('set-cookie'), null);
});

test('a forged address header does not verify an agent', async () => {
  // Off Vercel nothing sets x-real-ip, so a sent value is not believed.
  const vercelEnv = process.env.VERCEL_ENV;
  delete process.env.VERCEL_ENV;
  try {
    const { sent } = await run('/pricing', {
      'user-agent': CHATGPT_USER,
      'x-real-ip': OPENAI_IP,
    });
    // Recording is decided when the module loads, so this still sends.
    const props = sent[0].body.properties as Record<string, unknown>;
    assert.equal(props.agent_confidence, 'declared');
    assert.equal(props.ip_check, 'unavailable');
  } finally {
    process.env.VERCEL_ENV = vercelEnv;
  }
  // Other headers that name a client address are never read.
  const { sent } = await run('/pricing', {
    'user-agent': CHATGPT_USER,
    'x-forwarded-for': OPENAI_IP,
    'cf-connecting-ip': OPENAI_IP,
  });
  const props = sent[0].body.properties as Record<string, unknown>;
  assert.equal(props.agent_confidence, 'declared');
});

test('prefetches, the admin and its API are not recorded', async () => {
  for (const [path, headers] of [
    ['/pricing', { 'sec-purpose': 'prefetch' }],
    ['/pricing', { 'sec-fetch-dest': 'empty', 'sec-fetch-mode': 'cors' }],
    ['/admin/collections/pages', {}],
    ['/cms-api/pages', {}],
    ['/api/v1/send-message', {}],
  ] as const) {
    const { waits, response } = await run(path, {
      'user-agent': CHATGPT_USER,
      ...headers,
    });
    assert.equal(waits, 0, path);
    assert.equal(response.headers.get('set-cookie'), null, path);
  }
});

test('agent files are recorded but get no cookie', async () => {
  const { sent, response } = await run('/llms.txt', {
    'user-agent': 'python-requests/2.32.3',
  });
  assert.equal(sent.length, 1);
  const props = sent[0].body.properties as Record<string, unknown>;
  assert.equal(props.request_kind, 'llms_txt');
  assert.equal(props.visitor_type, 'automation');
  assert.equal(props.agent_confidence, 'declared');
  assert.equal(response.headers.get('set-cookie'), null);
  // A page's script fetching it, with nothing naming the client.
  const unnamed = await run('/llms.txt', {
    'user-agent': CHROME,
    'sec-fetch-dest': 'empty',
    'sec-fetch-mode': 'cors',
  });
  const fetched = unnamed.sent[0].body.properties as Record<string, unknown>;
  assert.equal(fetched.detection_method, 'agent_file_request');
  assert.equal(fetched.agent_confidence, 'suspected');
});

test('a signed agent is verified for the host its request was sent to', async () => {
  // The request's Host header, which Next.js may normalise in nextUrl.
  const { sent, response } = await run('/pricing', {
    'user-agent': CHROME,
    host: 'www.fernhill.test',
    ...signedFor('www.fernhill.test'),
  });
  const props = sent[0].body.properties as Record<string, unknown>;
  assert.equal(props.visitor_type, 'browser_agent');
  assert.equal(props.agent_confidence, 'verified');
  assert.equal(props.detection_method, 'web_bot_auth');
  assert.equal(props.signature_status, 'verified');
  assert.match(response.headers.get('set-cookie') ?? '', /web_bot_auth/);
  // Signed for another site: the signature proves nothing, so this is a
  // script, not a recorded agent; the page's analytics see it as automation.
  const other = await run('/pricing', {
    'user-agent': CHROME,
    ...signedFor('elsewhere.test'),
  });
  assert.equal(other.sent.length, 0);
  const cookie = decodeURIComponent(
    other.response.headers.get('set-cookie') ?? '',
  );
  assert.match(cookie, /"automation"/);
  assert.doesNotMatch(cookie, /verified/);
});

test('only GET is a visit: HEAD and CORS preflights are not counted', async () => {
  for (const method of ['HEAD', 'OPTIONS']) {
    const { waits, response } = await run(
      '/pricing',
      { 'user-agent': CHATGPT_USER },
      method,
    );
    assert.equal(waits, 0, method);
    assert.equal(response.headers.get('set-cookie'), null, method);
  }
});

test('a browser that stops looking like an agent loses the verdict cookie', async () => {
  const { response } = await run('/pricing', {
    'user-agent': CHROME,
    'sec-fetch-dest': 'document',
    cookie: 'kite_visitor=%5B%22crawler%22%5D',
  });
  assert.match(
    response.headers.get('set-cookie') ?? '',
    /^kite_visitor=;.*(Max-Age=0|Expires=Thu, 01 Jan 1970)/,
  );
});

test('the middleware runs on pages and agent files, not on assets', async () => {
  const { config } = await import('./middleware');
  const runsOn = (url: string) =>
    unstable_doesMiddlewareMatch({ config, url, nextConfig: {} });
  for (const url of [
    '/',
    '/pricing',
    '/blog/first-post',
    '/llms.txt',
    '/llms-full.txt',
    '/blog/llms.txt',
    '/blog/llms-full.txt',
    '/openapi.json',
    '/robots.txt',
    '/sitemap.xml',
    '/.well-known/poppy.json',
    '/pricing.md',
  ])
    assert.ok(runsOn(url), url);
  for (const url of [
    '/_next/static/chunks/main.js',
    '/favicon.svg',
    '/kite-analytics.js',
    '/og-image.png',
    '/.well-known/vercel/flags',
  ])
    assert.ok(!runsOn(url), url);
});
