// Contract for who the middleware records as an AI agent, and how sure it is
// (agent-visit.ts): a named agent is `declared` until its address is on the
// operator's published list or it carries a valid Web Bot Auth signature;
// people, search crawlers and scripts loading pages are never recorded; and
// prefetches never count as visits.
//
// Run locally: pnpm exec tsx src/lib/agent-visitors/agent-visit.test.ts

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchUserAgent } from './agent-catalog';
import { checkAgentIp, parseIp } from './agent-ip-ranges';
import {
  agentVisitEvent,
  classifyRequest,
  identifyRequest,
  ipCheckFor,
  visitKind,
  requestKind,
  type RequestFacts,
} from './agent-visit';
import type { SignatureCheck } from './web-bot-auth';

const CHROME =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36';

const facts = (over: Partial<RequestFacts> = {}): RequestFacts => ({
  userAgent: CHROME,
  signatureAgent: null,
  signed: false,
  path: '/pricing',
  accept: 'text/html,application/xhtml+xml',
  fetchMode: 'navigate',
  clientIp: null,
  ...over,
});

// User agents seen in real traffic and in operators' docs.
test('AI agents are recognised by their user agent', () => {
  const cases: [string, string, string][] = [
    [
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot',
      'ChatGPT',
      'ai_user_fetch',
    ],
    [
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.3; +https://openai.com/searchbot',
      'ChatGPT search',
      'ai_search_indexer',
    ],
    [
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.4; +https://openai.com/gptbot',
      'GPTBot',
      'ai_crawler',
    ],
    [
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +Claude-User@anthropic.com)',
      'Claude',
      'ai_user_fetch',
    ],
    [
      'Claude-User (claude-code/2.1.322; +https://support.anthropic.com/)',
      'Claude Code',
      'ai_user_fetch',
    ],
    [
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)',
      'ClaudeBot',
      'ai_crawler',
    ],
    [
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-Agent/1.0) Chrome/154.0.0.0 Safari/537.36',
      'Claude browser agent',
      'browser_agent',
    ],
    [
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko; compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent) Chrome/154.0.0.0 Safari/537.36',
      'Google-Agent',
      'browser_agent',
    ],
    [
      'Mozilla/5.0 (compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)',
      'Perplexity',
      'ai_user_fetch',
    ],
    [
      'Mozilla/5.0 (compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)',
      'Perplexity search',
      'ai_search_indexer',
    ],
    [
      'meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)',
      'Meta crawler',
      'ai_crawler',
    ],
    [
      'meta-webindexer/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)',
      'Meta AI search',
      'ai_search_indexer',
    ],
    [
      'Mozilla/5.0 (compatible; ExaSearchBot/1.0; +https://crawler.exa.ai/)',
      'Exa search',
      'ai_search_indexer',
    ],
    [
      'Mozilla/5.0 (compatible; ExaUser/1.0; +https://exauser.crawler.exa.ai)',
      'Exa',
      'ai_user_fetch',
    ],
    [
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ShapBot/0.1.0',
      'Parallel search',
      'ai_search_indexer',
    ],
    [
      'Mozilla/5.0 (Linux; Android 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Mobile Safari/537.36 (compatible; Bytespider; https://zhanzhang.toutiao.com/)',
      'Bytespider',
      'ai_crawler',
    ],
    ['CCBot/2.0 (https://commoncrawl.org/faq/)', 'Common Crawl', 'ai_crawler'],
    [
      'DuckAssistBot/1.2; (+http://duckduckgo.com/duckassistbot.html)',
      'DuckDuckGo Duck.ai',
      'ai_user_fetch',
    ],
    [
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; MistralAI-User/1.0; +https://docs.mistral.ai/robots)',
      'Le Chat',
      'ai_user_fetch',
    ],
  ];
  for (const [ua, name, type] of cases) {
    const found = matchUserAgent(ua);
    assert.equal(found?.name, name, ua);
    assert.equal(found?.type, type, ua);
  }
});

test('other bots and automation are recognised, but not as AI agents', () => {
  const cases: [string, string][] = [
    [
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/154.0.8037.97 Safari/537.36',
      'crawler',
    ],
    [
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; HubSpot Crawler; +https://www.hubspot.com) Chrome/131.0.0.0 Safari/537.36',
      'crawler',
    ],
    [
      'meta-externalads/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)',
      'crawler',
    ],
    [
      'Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)',
      'crawler',
    ],
    ['PromptingBot/1.0.0', 'crawler'],
    [
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/145.0.7632.6 Safari/537.36',
      'automation',
    ],
    ['curl/8.14.1', 'automation'],
    ['python-requests/2.32.3', 'automation'],
    ['HanaleiBot runid=beta-stage-integration-test', 'crawler'],
    [
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0 Safari/537.36 AgentReadyScan/0.1 (+https://agentready.co/methodology)',
      'crawler',
    ],
  ];
  for (const [ua, type] of cases)
    assert.equal(matchUserAgent(ua)?.type, type, ua);
});

test('people’s browsers, in-app browsers and CUBOT phones are not bots', () => {
  const people = [
    CHROME,
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Safari/605.1.15',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21G93 Instagram 350.0.0.0.0 (iPhone14,5; iOS 17_6_1; en_US; en; scale=3.00; 1170x2532; 123)',
    'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/AP2A.240805.005; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/127.0.6533.103 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/478.0.0.42.86;]',
    'Mozilla/5.0 (Linux; Android 10; CUBOT X30) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36',
    // In-app browsers whose user agent does not start with Mozilla.
    '[FBAN/FB4A;FBAV/586.0.0.52.53;FBBV/1106981410;FBDM/{density=3.0,width=1080,height=2340};FBLC/en_US;FBRV/1111143382;FBCR/T-Mobile;FBMF/samsung;FBBD/samsung;FBPN/com.facebook.katana;FBDV/SM-S921U;FBSV/16;FBOP/1;FBCA/arm64-v8a:;]',
    'Instagram 453.0.0.39.58 (iPhone17,2; iOS 26_5; en_US; en; scale=3.00; 1320x2868; 1099096960) AppleWebKit/420+',
  ];
  for (const ua of people) assert.equal(matchUserAgent(ua), null, ua);
});

test('a person loading a page is not recorded', () => {
  assert.equal(classifyRequest(facts(), null), null);
});

test('named AI agents are recorded; search crawlers and scripts on pages are not', () => {
  const chatgpt = classifyRequest(
    facts({
      userAgent:
        'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot',
      fetchMode: null,
    }),
    null,
  );
  assert.deepEqual(chatgpt, {
    visitor_type: 'ai_user_fetch',
    agent_name: 'ChatGPT',
    agent_vendor: 'OpenAI',
    detection_method: 'user_agent',
    agent_confidence: 'declared',
  });
  assert.equal(
    classifyRequest(
      facts({
        userAgent:
          'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      }),
      null,
    ),
    null,
  );
  assert.equal(
    classifyRequest(facts({ userAgent: 'curl/8.14.1' }), null),
    null,
  );
});

test('crawlers and scripts are identified for the page analytics, people are not', () => {
  const googlebot = facts({
    userAgent:
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    fetchMode: null,
  });
  assert.deepEqual(identifyRequest(googlebot, null), {
    visitor_type: 'crawler',
    agent_name: 'Googlebot',
    agent_vendor: 'Google',
    detection_method: 'user_agent',
    agent_confidence: 'declared',
  });
  // 66.249.66.1 is on Google's common-crawlers list.
  assert.equal(
    identifyRequest({ ...googlebot, clientIp: '66.249.66.1' }, null)
      ?.agent_confidence,
    'verified',
  );
  assert.equal(
    identifyRequest(facts({ userAgent: 'curl/8.14.1' }), null)?.visitor_type,
    'automation',
  );
  assert.equal(identifyRequest(facts(), null), null);
});

test('agent-only files are recorded for unknown clients, not for people navigating', () => {
  const script = classifyRequest(
    facts({
      userAgent: 'python-requests/2.32.3',
      path: '/llms.txt',
      fetchMode: null,
    }),
    null,
  );
  assert.equal(script?.visitor_type, 'automation');
  assert.equal(script?.agent_name, 'python-requests');
  const browserFetch = classifyRequest(
    facts({ path: '/pricing.md', fetchMode: 'cors' }),
    null,
  );
  assert.deepEqual(browserFetch, {
    visitor_type: 'automation',
    agent_name: 'Mozilla',
    agent_vendor: 'unknown',
    detection_method: 'agent_file_request',
    agent_confidence: 'suspected',
  });
  assert.equal(classifyRequest(facts({ path: '/llms.txt' }), null), null);
  const markdownAsk = classifyRequest(
    facts({
      accept: 'text/markdown, text/html;q=0.8',
      fetchMode: null,
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
    }),
    null,
  );
  assert.equal(markdownAsk?.detection_method, 'agent_file_request');
  // robots.txt and the sitemap only count for known agents.
  assert.equal(
    classifyRequest(
      facts({ path: '/robots.txt', userAgent: 'curl/8.14.1', fetchMode: null }),
      null,
    ),
    null,
  );
});

const signedFacts = (signature: SignatureCheck, over: Partial<RequestFacts>) =>
  facts({
    signed: true,
    signatureAgent: `"https://${signature.signer}"`,
    fetchMode: null,
    ...over,
  });
const signed = (signature: SignatureCheck, over: Partial<RequestFacts> = {}) =>
  identifyRequest(
    facts({
      signed: true,
      signatureAgent: `"https://${signature.signer}"`,
      fetchMode: null,
      ...over,
    }),
    signature,
  );

test('a verified ChatGPT agent signature is verified', () => {
  assert.deepEqual(signed({ status: 'verified', signer: 'chatgpt.com' }), {
    visitor_type: 'browser_agent',
    agent_name: 'ChatGPT agent',
    agent_vendor: 'OpenAI',
    detection_method: 'web_bot_auth',
    agent_confidence: 'verified',
  });
});

test('an unreachable key leaves the claim declared', () => {
  const verdict = signed({
    status: 'key_unavailable',
    reason: 'directory_403',
    signer: 'chatgpt.com',
  });
  assert.equal(verdict?.agent_name, 'ChatGPT agent');
  assert.equal(verdict?.agent_confidence, 'declared');
});

test('curl claiming to be ChatGPT agent is identified as curl', () => {
  const verdict = signed(
    { status: 'invalid', reason: 'bad_signature', signer: 'chatgpt.com' },
    { userAgent: 'curl/8.14.1' },
  );
  assert.deepEqual(verdict, {
    visitor_type: 'automation',
    agent_name: 'curl',
    agent_vendor: 'unknown',
    detection_method: 'user_agent',
    agent_confidence: 'declared',
  });
});

test('curl naming ChatGPT agent, when its keys cannot be read, stays curl', () => {
  const verdict = signed(
    {
      status: 'key_unavailable',
      reason: 'directory_403',
      signer: 'chatgpt.com',
    },
    { userAgent: 'curl/8.14.1' },
  );
  assert.equal(verdict?.agent_name, 'curl');
  assert.equal(verdict?.visitor_type, 'automation');
});

test('a valid signature from another site does not verify a user agent claim', () => {
  const verdict = signed(
    { status: 'verified', signer: 'agents.example.com' },
    {
      userAgent:
        'Mozilla/5.0 (compatible; ExaSearchBot/1.0; +https://crawler.exa.ai/)',
    },
  );
  assert.equal(verdict?.agent_name, 'Exa search');
  assert.equal(verdict?.agent_confidence, 'declared');
  assert.equal(verdict?.detection_method, 'user_agent');
  const own = signed(
    { status: 'verified', signer: 'bot.duckduckgo.com' },
    { userAgent: 'DuckDuckBot/1.1; (+http://duckduckgo.com/duckduckbot.html)' },
  );
  assert.equal(own?.agent_confidence, 'verified');
});

test('a signer whose host only contains a vendor name proves nothing', () => {
  const CHATGPT_USER =
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot';
  for (const host of [
    'openai.attacker.test',
    'openai.xyz',
    'chatgpt.com.evil.test',
  ]) {
    const verdict = signed(
      { status: 'verified', signer: host },
      { userAgent: CHATGPT_USER },
    );
    assert.equal(verdict?.agent_name, 'ChatGPT', host);
    assert.equal(verdict?.agent_confidence, 'declared', host);
  }
  // A host below a domain the vendor owns does prove it.
  const own = signed(
    { status: 'verified', signer: 'agents.openai.com' },
    { userAgent: CHATGPT_USER },
  );
  assert.equal(own?.agent_confidence, 'verified');
  // workers.dev hosts are Cloudflare's customers'; only the documented one is
  // Cloudflare Browser Run.
  assert.equal(
    signed({
      status: 'verified',
      signer: 'web-bot-auth.cloudflare-browser-rendering-085.workers.dev',
    })?.agent_name,
    'Cloudflare Browser Run',
  );
  assert.equal(
    signed({
      status: 'verified',
      signer: 'evil.my-cloudflare-browser-rendering.workers.dev',
    })?.agent_name,
    'Signed agent (evil.my-cloudflare-browser-rendering.workers.dev)',
  );
});

test('signed crawlers keep the identity their user agent gives', () => {
  const exa = signed(
    { status: 'verified', signer: 'crawler.exa.ai' },
    {
      userAgent:
        'Mozilla/5.0 (compatible; ExaSearchBot/1.0; +https://crawler.exa.ai/)',
    },
  );
  assert.equal(exa?.visitor_type, 'ai_search_indexer');
  assert.equal(exa?.agent_confidence, 'verified');
  const ahrefs = signed(
    { status: 'verified', signer: 'ahrefs.com' },
    {
      userAgent:
        'Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)',
    },
  );
  assert.equal(ahrefs?.visitor_type, 'crawler');
  const unknownBot = signed(
    { status: 'verified', signer: 'api.kamata.ai' },
    {
      userAgent:
        'Mozilla/5.0 (compatible; KamataBot/1.0; +https://api.kamata.ai/bot)',
    },
  );
  assert.deepEqual(
    [unknownBot?.agent_name, unknownBot?.agent_vendor],
    ['KamataBot', 'api.kamata.ai'],
  );
  const unknownBrowser = signed({
    status: 'verified',
    signer: 'agents.example.com',
  });
  assert.equal(unknownBrowser?.visitor_type, 'browser_agent');
  assert.equal(unknownBrowser?.agent_name, 'Signed agent (agents.example.com)');
});

test('a signature identifies a visitor; only AI agents on pages are recorded', () => {
  const record = (signature: SignatureCheck, over: Partial<RequestFacts>) =>
    classifyRequest(signedFacts(signature, over), signature);
  const AHREFS =
    'Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)';
  // A verified SEO crawler and a script with a forged signature are not AI
  // agents: identified for the page's analytics, never recorded on a page.
  assert.equal(
    record({ status: 'verified', signer: 'ahrefs.com' }, { userAgent: AHREFS }),
    null,
  );
  assert.equal(
    record(
      { status: 'invalid', reason: 'bad_signature', signer: 'chatgpt.com' },
      { userAgent: 'curl/8.14.1' },
    ),
    null,
  );
  assert.equal(
    record(
      { status: 'invalid', reason: 'bad_signature', signer: 'chatgpt.com' },
      {},
    ),
    null,
  );
  // The same script reading an agent file is recorded.
  assert.equal(
    record(
      { status: 'invalid', reason: 'bad_signature', signer: 'chatgpt.com' },
      { userAgent: 'curl/8.14.1', path: '/llms.txt' },
    )?.agent_name,
    'curl',
  );
  // Signed AI agents and signed browser agents are.
  assert.equal(
    record(
      { status: 'verified', signer: 'crawler.exa.ai' },
      {
        userAgent:
          'Mozilla/5.0 (compatible; ExaSearchBot/1.0; +https://crawler.exa.ai/)',
      },
    )?.agent_confidence,
    'verified',
  );
  assert.equal(
    record({ status: 'verified', signer: 'agents.example.com' }, {})
      ?.visitor_type,
    'browser_agent',
  );
});

test('the event carries the verdict and the site, but no address and no person profile', () => {
  const f = facts({
    userAgent:
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.4; +https://openai.com/gptbot',
    path: '/blog/post.md',
    accept: 'text/markdown',
    clientIp: '132.196.86.17',
  });
  const verdict = classifyRequest(f, null)!;
  const body = agentVisitEvent(verdict, f, {
    host: 'fernhill.test',
    signature: null,
    site: { websiteId: 'site-1', accountId: 'team-1' },
  });
  assert.equal(body.event, 'agent_visit');
  assert.equal(body.distinct_id, 'agent:gptbot');
  assert.equal(
    body.properties.$current_url,
    'https://fernhill.test/blog/post.md',
  );
  assert.equal(body.properties.request_kind, 'markdown');
  assert.equal(body.properties.agent_confidence, 'verified');
  assert.equal(body.properties.ip_check, 'match');
  assert.equal(body.properties.website_id, 'site-1');
  assert.equal(body.properties.account_id, 'team-1');
  assert.equal(body.properties.$process_person_profile, false);
  assert.equal(body.properties.$geoip_disable, true);
  assert.ok(!JSON.stringify(body).includes('132.196.86.17'));
  const bare = agentVisitEvent(verdict, f, {
    host: 'fernhill.test',
    signature: null,
    site: {},
  });
  assert.ok(!('website_id' in bare.properties));
});

test('request kinds', () => {
  assert.equal(requestKind('/'), 'page');
  assert.equal(requestKind('/blog/x.md'), 'markdown');
  assert.equal(requestKind('/llms-full.txt'), 'llms_txt');
  assert.equal(requestKind('/blog/llms.txt'), 'llms_txt');
  assert.equal(requestKind('/blog/llms-full.txt'), 'llms_txt');
  assert.equal(requestKind('/blog/guides/llms.txt'), 'file');
  assert.equal(requestKind('/.well-known/poppy.json'), 'agent_manifest');
  assert.equal(requestKind('/openapi.json'), 'agent_manifest');
  assert.equal(requestKind('/.well-known/security.txt'), 'well_known');
  assert.equal(requestKind('/robots.txt'), 'robots');
  assert.equal(requestKind('/sitemap.xml'), 'sitemap');
});

test('prefetches and page-data fetches are background; every page load counts once', () => {
  const h = (values: Record<string, string>) => new Headers(values);
  // Next.js page data / link prefetch: a fetch() from the page.
  assert.equal(
    visitKind(
      h({ 'sec-fetch-dest': 'empty', 'sec-fetch-mode': 'cors' }),
      '/contact',
    ),
    'background',
  );
  assert.equal(
    visitKind(h({ 'sec-purpose': 'prefetch' }), '/pricing'),
    'background',
  );
  // A Chromium page load counts on its first try (see the next test).
  assert.equal(
    visitKind(
      h({ 'sec-fetch-dest': 'document', 'sec-ch-ua': '"Chromium";v="156"' }),
      '/pricing',
    ),
    'visit',
  );
  // Clients without Fetch Metadata count at once.
  assert.equal(visitKind(h({}), '/pricing'), 'visit');
  // Agent files fetched by a script, and Markdown asked of a page, count.
  assert.equal(
    visitKind(h({ 'sec-fetch-dest': 'empty' }), '/llms.txt'),
    'visit',
  );
  assert.equal(
    visitKind(
      h({ 'sec-fetch-dest': 'empty', accept: 'text/markdown' }),
      '/pricing',
    ),
    'visit',
  );
});

test('public pages send no Critical-CH, so Chromium loads each page once', async () => {
  // Payload's withPayload asks for Sec-CH-Prefers-Color-Scheme with
  // Critical-CH on every response; Chromium then repeats a first load to send
  // it. client-hints.mjs keeps it on the admin, which the middleware skips, so
  // visitKind records a page load's first try. If this fails, every Chromium
  // page load would be recorded twice.
  const { default: config } = await import('../../../next.config.mjs');
  const nextConfig = await config();
  const rules: { source: string; headers: { key: string; value: string }[] }[] =
    (await nextConfig.headers?.()) ?? [];
  const publicCriticalCh = rules
    .filter((rule) => !rule.source.startsWith('/admin'))
    .flatMap((rule) => rule.headers)
    .filter((header) => header.key.toLowerCase() === 'critical-ch');
  assert.deepEqual(publicCriticalCh, []);
});

const GPTBOT =
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.4; +https://openai.com/gptbot';
const CHATGPT_USER =
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot';

test('a named agent from its operator’s published range is verified', () => {
  // 132.196.86.0/24 is on openai.com/gptbot.json; 104.210.139.192/28 on
  // chatgpt-user.json (snapshot in agent-ip-ranges.json).
  const crawler = classifyRequest(
    facts({ userAgent: GPTBOT, clientIp: '132.196.86.17', fetchMode: null }),
    null,
  );
  assert.deepEqual(
    [
      crawler?.visitor_type,
      crawler?.agent_confidence,
      crawler?.detection_method,
    ],
    ['ai_crawler', 'verified', 'ip_verified'],
  );
  const fetch = classifyRequest(
    facts({
      userAgent: CHATGPT_USER,
      clientIp: '104.210.139.200',
      fetchMode: null,
    }),
    null,
  );
  assert.deepEqual(
    [fetch?.visitor_type, fetch?.agent_confidence],
    ['ai_user_fetch', 'verified'],
  );
  // ChatGPT-User's address checked against GPTBot's list would not count:
  // each agent has its own list.
  assert.equal(checkAgentIp('openai-gptbot', '104.210.139.200'), 'mismatch');
});

test('a named agent from anywhere else, or with no trusted address, stays declared', () => {
  const elsewhere = facts({
    userAgent: GPTBOT,
    clientIp: '203.0.113.9',
    fetchMode: null,
  });
  assert.equal(classifyRequest(elsewhere, null)?.agent_confidence, 'declared');
  assert.equal(ipCheckFor(elsewhere), 'mismatch');
  const behindCdn = facts({ userAgent: GPTBOT, fetchMode: null });
  assert.equal(classifyRequest(behindCdn, null)?.agent_confidence, 'declared');
  assert.equal(ipCheckFor(behindCdn), 'unavailable');
  // Kite's own Site Health fetches pages as GPTBot, PerplexityBot and ClaudeBot
  // from Kite's servers: each stays declared, with the mismatch recorded.
  for (const ua of [
    GPTBOT,
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)',
  ]) {
    const siteHealth = facts({ userAgent: ua, clientIp: '3.6.18.20' });
    assert.equal(
      classifyRequest(siteHealth, null)?.agent_confidence,
      'declared',
      ua,
    );
    assert.equal(ipCheckFor(siteHealth), 'mismatch', ua);
  }
  // Claude Code fetches from the user's machine; Anthropic lists no range for it.
  const claudeCode = facts({
    userAgent:
      'Claude-User (claude-code/2.1.322; +https://support.anthropic.com/)',
    clientIp: '203.0.113.9',
    fetchMode: null,
  });
  assert.equal(ipCheckFor(claudeCode), 'no_list');
  assert.equal(classifyRequest(claudeCode, null)?.agent_confidence, 'declared');
});

test('IP parsing covers IPv4, IPv6 and mapped IPv4', () => {
  assert.equal(parseIp('216.73.216.5')?.v6, false);
  assert.equal(parseIp('2001:db8::1')?.v6, true);
  assert.equal(parseIp('::ffff:132.196.86.17')?.v6, false);
  assert.equal(parseIp('300.1.1.1'), null);
  assert.equal(parseIp('not an ip'), null);
  assert.equal(checkAgentIp('anthropic', '216.73.216.5'), 'match');
  assert.equal(checkAgentIp('anthropic', '::ffff:216.73.216.5'), 'match');
  assert.equal(checkAgentIp(undefined, '203.0.113.9'), 'no_list');
});
