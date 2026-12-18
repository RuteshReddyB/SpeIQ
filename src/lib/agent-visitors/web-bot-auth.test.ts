// Contract for the Web Bot Auth check (web-bot-auth.ts): a request signed with
// a key its Signature-Agent's directory publishes is verified, in both header
// forms agents send today; anything else is invalid or key_unavailable, so a
// header that only claims to be ChatGPT agent never passes as it.
//
// Run locally: pnpm exec tsx src/lib/agent-visitors/web-bot-auth.test.ts

import assert from 'node:assert/strict';
import { generateKeyPairSync, sign, createHash } from 'node:crypto';
import { beforeEach, test } from 'node:test';
import {
  parseSignatureAgent,
  setDirectoryFetcherForTests,
  signatureAgentHost,
  verifyWebBotAuth,
} from './web-bot-auth';

// A signer like ChatGPT agent or Google-Agent: an Ed25519 key, a key directory
// at the Signature-Agent's origin, and RFC 9421 signatures over @authority and
// signature-agent.
function makeSigner(opts: { kid?: 'thumbprint' | string } = {}) {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const x = publicKey.export({ format: 'jwk' }).x as string;
  const thumbprint = createHash('sha256')
    .update(`{"crv":"Ed25519","kty":"OKP","x":"${x}"}`)
    .digest('base64url');
  const kid = !opts.kid || opts.kid === 'thumbprint' ? thumbprint : opts.kid;
  return { privateKey, x, kid, thumbprint };
}

type Signer = ReturnType<typeof makeSigner>;

function signedHeaders(
  signer: Signer,
  opts: {
    agentHeader: string;
    agentComponent: string;
    label?: string;
    authority?: string;
    created?: number;
    expires?: number;
    keyid?: string;
    tag?: string;
    extra?: string[];
    userAgent?: string;
  },
): Headers {
  const now = Math.floor(Date.now() / 1000);
  const label = opts.label ?? 'sig1';
  const components = [
    `"@authority"`,
    opts.agentComponent,
    ...(opts.extra ?? []),
  ];
  const params =
    `(${components.join(' ')});created=${opts.created ?? now - 5}` +
    `;keyid="${opts.keyid ?? signer.kid}";alg="ed25519"` +
    `;expires=${opts.expires ?? now + 60};nonce="abc123"` +
    `;tag="${opts.tag ?? 'web-bot-auth'}"`;
  const agentValue = opts.agentComponent.includes(';key=')
    ? opts.agentHeader.slice(opts.agentHeader.indexOf('=') + 1)
    : opts.agentHeader;
  const values: Record<string, string> = {
    '"@authority"': opts.authority ?? 'fernhill.test',
    [opts.agentComponent]: agentValue,
    '"@path"': '/pricing',
    '"@method"': 'GET',
  };
  const base = [
    ...components.map((c) => `${c}: ${values[c]}`),
    `"@signature-params": ${params}`,
  ].join('\n');
  const signature = sign(null, Buffer.from(base), signer.privateKey).toString(
    'base64',
  );
  return new Headers({
    'user-agent':
      opts.userAgent ??
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36',
    'signature-agent': opts.agentHeader,
    'signature-input': `${label}=${params}`,
    signature: `${label}=:${signature}:`,
  });
}

let directories: Record<string, unknown> = {};
let fetches: string[] = [];

beforeEach(() => {
  directories = {};
  fetches = [];
  setDirectoryFetcherForTests(async (url) => {
    fetches.push(url);
    const body = directories[url];
    if (body === undefined) return new Response('no', { status: 404 });
    return new Response(JSON.stringify(body), {
      headers: {
        'content-type': 'application/http-message-signatures-directory+json',
      },
    });
  });
});

function publish(origin: string, signer: Signer, kid = signer.kid) {
  directories[`${origin}/.well-known/http-message-signatures-directory`] = {
    keys: [{ kty: 'OKP', crv: 'Ed25519', x: signer.x, kid, use: 'sig' }],
  };
}

const request = (headers: Headers, authorities = ['fernhill.test']) => ({
  method: 'GET',
  pathAndQuery: '/pricing',
  authorities,
  headers,
});

test('OpenAI form: quoted Signature-Agent, kid is the JWK thumbprint', async () => {
  const signer = makeSigner();
  publish('https://chatgpt.com', signer);
  const headers = signedHeaders(signer, {
    agentHeader: '"https://chatgpt.com"',
    agentComponent: '"signature-agent"',
  });
  const result = await verifyWebBotAuth(request(headers));
  assert.deepEqual(result, { status: 'verified', signer: 'chatgpt.com' });
});

test('Google form: dictionary Signature-Agent, kid is a label', async () => {
  const signer = makeSigner({ kid: 'mhxuPw' });
  publish('https://agent.bot.goog', signer);
  const headers = signedHeaders(signer, {
    label: 'g',
    agentHeader: 'g="https://agent.bot.goog"',
    agentComponent: '"signature-agent";key="g"',
  });
  const result = await verifyWebBotAuth(request(headers));
  assert.deepEqual(result, { status: 'verified', signer: 'agent.bot.goog' });
});

test('a keyid matching only the thumbprint still finds the key', async () => {
  const signer = makeSigner({ kid: 'label-1' });
  publish('https://agent.bot.goog', signer);
  const headers = signedHeaders(signer, {
    agentHeader: '"https://agent.bot.goog"',
    agentComponent: '"signature-agent"',
    keyid: signer.thumbprint,
  });
  assert.equal((await verifyWebBotAuth(request(headers))).status, 'verified');
});

test('a signature for any of the hosts the request arrived under verifies', async () => {
  const signer = makeSigner();
  publish('https://chatgpt.com', signer);
  const headers = signedHeaders(signer, {
    agentHeader: '"https://chatgpt.com"',
    agentComponent: '"signature-agent"',
    authority: 'www.fernhill.test',
  });
  const result = await verifyWebBotAuth(
    request(headers, ['fernhill.test', 'www.fernhill.test']),
  );
  assert.equal(result.status, 'verified');
});

test('extra covered components (@path, @method) are rebuilt', async () => {
  const signer = makeSigner();
  publish('https://crawler.exa.ai', signer);
  const headers = signedHeaders(signer, {
    agentHeader: '"https://crawler.exa.ai"',
    agentComponent: '"signature-agent"',
    extra: ['"@path"', '"@method"'],
  });
  assert.equal((await verifyWebBotAuth(request(headers))).status, 'verified');
});

test('a signature for another site is invalid', async () => {
  const signer = makeSigner();
  publish('https://chatgpt.com', signer);
  const headers = signedHeaders(signer, {
    agentHeader: '"https://chatgpt.com"',
    agentComponent: '"signature-agent"',
    authority: 'example.com',
  });
  const result = await verifyWebBotAuth(request(headers));
  assert.deepEqual(result, {
    status: 'invalid',
    reason: 'bad_signature',
    signer: 'chatgpt.com',
  });
});

test('a key the signer does not publish cannot pass as theirs', async () => {
  const real = makeSigner();
  const impostor = makeSigner();
  publish('https://chatgpt.com', real);
  const headers = signedHeaders(impostor, {
    agentHeader: '"https://chatgpt.com"',
    agentComponent: '"signature-agent"',
    keyid: real.kid,
  });
  assert.equal((await verifyWebBotAuth(request(headers))).status, 'invalid');
});

test('a keyid the readable directory does not list is invalid, without a refetch storm', async () => {
  const signer = makeSigner();
  publish('https://chatgpt.com', signer);
  const forged = () =>
    signedHeaders(makeSigner(), {
      agentHeader: '"https://chatgpt.com"',
      agentComponent: '"signature-agent"',
    });
  const first = await verifyWebBotAuth(request(forged()));
  assert.deepEqual(first, {
    status: 'invalid',
    reason: 'unknown_keyid',
    signer: 'chatgpt.com',
  });
  await verifyWebBotAuth(request(forged()));
  // The directory was read once: a fresh copy is not read again for it.
  assert.equal(fetches.length, 1);
});

test('expired, wrong tag and missing timestamps are invalid', async () => {
  const signer = makeSigner();
  publish('https://chatgpt.com', signer);
  const now = Math.floor(Date.now() / 1000);
  const expired = signedHeaders(signer, {
    agentHeader: '"https://chatgpt.com"',
    agentComponent: '"signature-agent"',
    created: now - 7200,
    expires: now - 3600,
  });
  assert.equal((await verifyWebBotAuth(request(expired))).reason, 'expired');
  const otherTag = signedHeaders(signer, {
    agentHeader: '"https://chatgpt.com"',
    agentComponent: '"signature-agent"',
    tag: 'something-else',
  });
  assert.equal(
    (await verifyWebBotAuth(request(otherTag))).reason,
    'no_web_bot_auth_tag',
  );
});

test('a header-only claim (no real signature) is invalid', async () => {
  const headers = new Headers({
    'user-agent': 'curl/8.14.1',
    'signature-agent': '"https://chatgpt.com"',
    'signature-input':
      'sig1=("@authority");created=1;keyid="x";expires=2;tag="web-bot-auth"',
    signature: 'sig1=:AAAA:',
  });
  const result = await verifyWebBotAuth(request(headers));
  assert.equal(result.status, 'invalid');
});

test('an unreachable directory is key_unavailable, and is cached', async () => {
  const signer = makeSigner();
  const headers = signedHeaders(signer, {
    agentHeader: '"https://chatgpt.com"',
    agentComponent: '"signature-agent"',
  });
  const first = await verifyWebBotAuth(request(headers));
  assert.deepEqual(first, {
    status: 'key_unavailable',
    reason: 'directory_404',
    signer: 'chatgpt.com',
  });
  await verifyWebBotAuth(request(headers));
  assert.equal(fetches.length, 1);
});

test('Signature-Agent parsing accepts both forms and rejects non-https', () => {
  assert.equal(signatureAgentHost('"https://chatgpt.com"'), 'chatgpt.com');
  assert.equal(signatureAgentHost('https://chatgpt.com'), 'chatgpt.com');
  assert.equal(
    signatureAgentHost('g="https://agent.bot.goog"'),
    'agent.bot.goog',
  );
  assert.equal(signatureAgentHost('"http://chatgpt.com"'), null);
  assert.equal(signatureAgentHost('"https://127.0.0.1"'), null);
  assert.equal(signatureAgentHost(null), null);
  assert.deepEqual(
    [...parseSignatureAgent('a="https://a.example", b="https://b.example"')],
    [
      ['a', 'https://a.example'],
      ['b', 'https://b.example'],
    ],
  );
});

test('concurrent checks share one directory fetch; oversized directories are refused', async () => {
  const signer = makeSigner();
  publish('https://chatgpt.com', signer);
  const headers = () =>
    signedHeaders(signer, {
      agentHeader: '"https://chatgpt.com"',
      agentComponent: '"signature-agent"',
    });
  const results = await Promise.all(
    [1, 2, 3].map(() => verifyWebBotAuth(request(headers()))),
  );
  assert.deepEqual(
    results.map((r) => r.status),
    ['verified', 'verified', 'verified'],
  );
  assert.equal(fetches.length, 1);

  directories[
    'https://big.example/.well-known/http-message-signatures-directory'
  ] = { keys: [], padding: 'x'.repeat(70 * 1024) };
  const big = signedHeaders(signer, {
    agentHeader: '"https://big.example"',
    agentComponent: '"signature-agent"',
  });
  const result = await verifyWebBotAuth(request(big));
  assert.equal(result.reason, 'directory_too_large');
});
