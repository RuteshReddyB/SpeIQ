// Who is visiting the site when it can be identified: one table of AI agents,
// crawlers and automation tools. The middleware (agent-visit.ts) uses it to
// record agents that never run the page's scripts, and to tell the page's own
// analytics what it found through the visitor cookie (visitor-verdict.ts).
//
// Each entry names the agent the way a report should show it and says what
// kind of visitor it is. Sources, checked November 2026: the operators' own
// bot pages (OpenAI, Anthropic, Perplexity, Google, Apple, Amazon, Common
// Crawl, Meta, Mistral, DuckDuckGo, Kagi). Entries without an operator page are
// marked in a comment. Google-Extended and Applebot-Extended are robots.txt
// tokens only and never appear in a user agent, so they are not here.
//
// TO ADD AN AGENT: add one row to the right group. A more specific token must
// come before one it contains (the first match wins).

export type VisitorType =
  /**
   * No identifying signal: an ordinary browser request. Most of these are
   * people, but nothing proves it, so they are not counted as human.
   */
  | 'unknown'
  /** Collects pages for model training. */
  | 'ai_crawler'
  /** Indexes pages for an AI search or answer engine. */
  | 'ai_search_indexer'
  /**
   * Fetches a page, or uses one of the site's agent actions, because a person
   * asked an assistant something.
   */
  | 'ai_user_fetch'
  /** Operates a browser for a person: loads pages, clicks, fills forms. */
  | 'browser_agent'
  /** A script or automated browser that does not say who runs it. */
  | 'automation'
  /** A search, SEO, ad-review, link-preview or monitoring bot (not AI). */
  | 'crawler';

/** Visitor types that are AI agents, as opposed to other bots or scripts. */
export const AI_AGENT_TYPES: ReadonlySet<VisitorType> = new Set([
  'ai_crawler',
  'ai_search_indexer',
  'ai_user_fetch',
  'browser_agent',
]);

export type KnownAgent = {
  /** The name shown in reports, such as "ChatGPT" or "ClaudeBot". */
  name: string;
  /** The company behind it. */
  vendor: string;
  type: Exclude<VisitorType, 'unknown'>;
  /**
   * The operator's published IP list for this agent, when there is one. A
   * request from an address on it is verified (agent-ip-ranges.ts).
   */
  ipList?: IpListKey;
};

/** Published IP lists, snapshotted in agent-ip-ranges.json. */
export type IpListKey =
  | 'openai-chatgpt-user'
  | 'openai-searchbot'
  | 'openai-gptbot'
  | 'openai-adsbot'
  | 'anthropic'
  | 'perplexity-user'
  | 'perplexitybot'
  | 'google-common-crawlers'
  | 'google-user-triggered-agents'
  | 'google-user-triggered-fetchers'
  | 'apple'
  | 'bing'
  | 'commoncrawl'
  | 'mistral-user'
  | 'mistral-index'
  | 'duckduckgo';

type Row = [
  pattern: RegExp,
  name: string | null,
  vendor: string,
  ipList?: IpListKey,
];

// `null` as the name means "use the token the pattern matched".
const AI_USER_FETCH: Row[] = [
  // Claude Code fetches from the user's own machine, so it is never on
  // Anthropic's list: it stays declared.
  [/Claude-User[^)]*claude-code/i, 'Claude Code', 'Anthropic'],
  [/Claude-User/i, 'Claude', 'Anthropic', 'anthropic'],
  [/ChatGPT-User/i, 'ChatGPT', 'OpenAI', 'openai-chatgpt-user'],
  [/Perplexity-User/i, 'Perplexity', 'Perplexity', 'perplexity-user'],
  [/MistralAI-User/i, 'Le Chat', 'Mistral', 'mistral-user'],
  [/DuckAssistBot/i, 'DuckDuckGo Duck.ai', 'DuckDuckGo', 'duckduckgo'],
  [/Meta-ExternalFetcher/i, 'Meta AI', 'Meta'],
  [/Amzn-User/i, 'Amazon Alexa+', 'Amazon'],
  [
    /Google-GeminiNotebook|Google-NotebookLM/i,
    'NotebookLM',
    'Google',
    'google-user-triggered-fetchers',
  ],
  // Exa and Parallel sign their requests; their user agents are from those
  // signed requests.
  [/ExaUser/i, 'Exa', 'Exa'],
  [/Shap-User/i, 'Parallel', 'Parallel'],
  // No operator pages for these; tokens from public bot directories.
  [/GrokBot|GrokAgent|xAI-Grok|Grok-DeepSearch/i, 'Grok', 'xAI'],
  [/Manus-User/i, 'Manus', 'Manus'],
  // Seen in real traffic: Amazon Quick reading a page for a user, and
  // QuillBot's citation and writing tools.
  [/amazon-Quick-on-behalf-of/i, 'Amazon Quick', 'Amazon'],
  [/quillbot/i, 'QuillBot', 'QuillBot'],
  [/cohere-ai/i, 'Cohere', 'Cohere'],
];

const BROWSER_AGENTS: Row[] = [
  // Anthropic's hosted browser adds this token to a normal Chrome user agent.
  [/Claude-Agent/i, 'Claude browser agent', 'Anthropic'],
  // Google's agents that act for a person (Project Mariner, Gemini agent).
  [/Google-Agent/i, 'Google-Agent', 'Google', 'google-user-triggered-agents'],
  // Cloudflare lists Meta's Muse under a "muse-" user agent, and Meta's early
  // signed tests were reported under Meta-ExternalTest.
  [/^muse-|Meta-ExternalTest/i, 'Meta Muse', 'Meta'],
];

const AI_SEARCH_INDEXERS: Row[] = [
  [/OAI-SearchBot/i, 'ChatGPT search', 'OpenAI', 'openai-searchbot'],
  [/Claude-SearchBot/i, 'Claude search', 'Anthropic', 'anthropic'],
  [/PerplexityBot/i, 'Perplexity search', 'Perplexity', 'perplexitybot'],
  [/meta-webindexer/i, 'Meta AI search', 'Meta'],
  [/MistralAI-Index/i, 'Mistral search', 'Mistral', 'mistral-index'],
  [/Amzn-SearchBot/i, 'Amazon search', 'Amazon'],
  [/ExaSearchBot/i, 'Exa search', 'Exa'],
  [/ShapBot/i, 'Parallel search', 'Parallel'],
  [/Google-CloudVertexBot/i, 'Vertex AI Search', 'Google'],
  [/YouBot/i, 'You.com search', 'You.com'],
];

const AI_CRAWLERS: Row[] = [
  [/GPTBot/i, 'GPTBot', 'OpenAI', 'openai-gptbot'],
  [/ClaudeBot/i, 'ClaudeBot', 'Anthropic', 'anthropic'],
  [/CCBot/i, 'Common Crawl', 'Common Crawl', 'commoncrawl'],
  [/Meta-ExternalAgent/i, 'Meta crawler', 'Meta'],
  [/MistralAI-Training/i, 'Mistral crawler', 'Mistral'],
  [/Amazonbot/i, 'Amazonbot', 'Amazon'],
  // No operator pages for these; tokens from public bot directories.
  [/Bytespider/i, 'Bytespider', 'ByteDance'],
  [/Diffbot/i, 'Diffbot', 'Diffbot'],
  [/Timpibot/i, 'Timpibot', 'Timpi'],
  [/cohere-training-data-crawler/i, 'Cohere crawler', 'Cohere'],
];

// Bots that are not AI agents. They matter because several of them run the
// page's scripts, and without this they would be counted as people.
const CRAWLERS: Row[] = [
  [/OAI-AdsBot/i, 'OpenAI ad review', 'OpenAI', 'openai-adsbot'],
  [/meta-externalads/i, 'Meta ad review', 'Meta'],
  [
    /Googlebot|Google-InspectionTool|GoogleOther|Storebot-Google|Google-PageRenderer/i,
    null,
    'Google',
    'google-common-crawlers',
  ],
  [
    /AdsBot-Google|Mediapartners-Google|APIs-Google|FeedFetcher-Google|Google-Read-Aloud|Google-Site-Verification|Google Web Preview/i,
    null,
    'Google',
  ],
  [/bingbot|BingPreview|msnbot|AdIdxBot/i, null, 'Microsoft', 'bing'],
  [/Applebot/i, 'Applebot', 'Apple', 'apple'],
  [/DuckDuckBot/i, 'DuckDuckBot', 'DuckDuckGo', 'duckduckgo'],
  [/YandexBot|YandexRenderResourcesBot/i, null, 'Yandex'],
  [/Baiduspider/i, 'Baiduspider', 'Baidu'],
  [/PetalBot/i, 'PetalBot', 'Huawei'],
  [/Kagibot/i, 'Kagibot', 'Kagi'],
  [/SeznamBot/i, 'SeznamBot', 'Seznam'],
  [/AhrefsBot|AhrefsSiteAudit/i, null, 'Ahrefs'],
  [/SemrushBot|SiteAuditBot|SplitSignalBot/i, null, 'Semrush'],
  [/MJ12bot/i, 'Majestic', 'Majestic'],
  [/DotBot|rogerbot/i, null, 'Moz'],
  [/Barkrowler/i, 'Barkrowler', 'Babbar'],
  [/DataForSeoBot/i, 'DataForSEO', 'DataForSEO'],
  [/Screaming Frog/i, 'Screaming Frog', 'Screaming Frog'],
  [/HubSpot/i, 'HubSpot crawler', 'HubSpot'],
  [/facebookexternalhit|facebookcatalog|Facebot/i, 'Facebook preview', 'Meta'],
  [/Twitterbot/i, 'X preview', 'X'],
  [/LinkedInBot/i, 'LinkedIn preview', 'LinkedIn'],
  [/Slackbot/i, 'Slack preview', 'Slack'],
  [/Discordbot/i, 'Discord preview', 'Discord'],
  [/TelegramBot/i, 'Telegram preview', 'Telegram'],
  [/WhatsApp/i, 'WhatsApp preview', 'Meta'],
  [/Pinterestbot/i, 'Pinterest', 'Pinterest'],
  [/redditbot/i, 'Reddit preview', 'Reddit'],
  [/Chrome-Lighthouse|PageSpeed/i, 'Lighthouse', 'Google'],
  [/vercel-screenshot|vercelbot/i, 'Vercel', 'Vercel'],
  [
    /UptimeRobot|Pingdom|Better Uptime|SentryUptimeBot|StatusCake|Site24x7/i,
    null,
    'uptime monitor',
  ],
];

// Automated browsers and HTTP libraries. They say they are automated but not
// who runs them.
const AUTOMATION: Row[] = [
  [/HeadlessChrome/i, 'Headless Chrome', 'unknown'],
  [/Lightpanda/i, 'Lightpanda', 'unknown'],
  [/PhantomJS/i, 'PhantomJS', 'unknown'],
  [/Cypress/i, 'Cypress', 'unknown'],
  [/^curl\//i, 'curl', 'unknown'],
  [/^Wget\//i, 'Wget', 'unknown'],
  [
    /python-requests|python-urllib|aiohttp|python-httpx|^Python\//i,
    null,
    'unknown',
  ],
  [/^Go-http-client/i, 'Go HTTP client', 'unknown'],
  [/^axios\/|node-fetch|undici|^node$/i, null, 'unknown'],
  [/^Java\/|okhttp|Apache-HttpClient/i, null, 'unknown'],
  [/Scrapy/i, 'Scrapy', 'unknown'],
  [/PostmanRuntime/i, 'Postman', 'unknown'],
  [/^Deno\/|^Bun\//i, null, 'unknown'],
];

const GROUPS: [Row[], KnownAgent['type']][] = [
  [AI_USER_FETCH, 'ai_user_fetch'],
  [BROWSER_AGENTS, 'browser_agent'],
  [AI_SEARCH_INDEXERS, 'ai_search_indexer'],
  [AI_CRAWLERS, 'ai_crawler'],
  [CRAWLERS, 'crawler'],
  [AUTOMATION, 'automation'],
];

// Any other self-declared bot: a "...bot/1.0"-style product token, a
// "compatible; ...bot" comment, a user agent that starts with a bot's name, or
// a "+https://" contact link. Phones whose model name ends in "bot" (CUBOT)
// carry none of these.
const GENERIC_BOT = [
  /\b([\w.-]*?(?:bot|crawler|spider|scraper|fetcher))\/\d/i,
  /\(compatible;[^)]*?([a-z][\w.-]*(?:bot|crawler|spider))/i,
  /^([a-z][\w.-]*?(?:bot|crawler|spider))\b/i,
  /([a-z][\w.-]*)\/[\d.]+\s*\(\+https?:\/\//i,
  /\+https?:\/\//i,
];

/** The agent, crawler or tool a user agent names, or null for a browser. */
export function matchUserAgent(
  userAgent: string | null | undefined,
): KnownAgent | null {
  const ua = userAgent ?? '';
  if (!ua) return null;
  for (const [rows, type] of GROUPS) {
    for (const [pattern, name, vendor, ipList] of rows) {
      const found = ua.match(pattern);
      if (found) {
        return ipList
          ? { name: name ?? found[0], vendor, type, ipList }
          : { name: name ?? found[0], vendor, type };
      }
    }
  }
  for (const pattern of GENERIC_BOT) {
    const found = ua.match(pattern);
    if (found) {
      return {
        name: found[1] ?? productToken(ua),
        vendor: 'unknown',
        type: 'crawler',
      };
    }
  }
  return null;
}

/** The first product token of a user agent, such as "curl" or "Mozilla". */
export function productToken(userAgent: string): string {
  return (
    userAgent
      .trim()
      .split(/[\s/;(]/)[0]
      ?.slice(0, 40) || 'unknown'
  );
}

/** Whether a user agent looks like an ordinary web browser. */
export function looksLikeBrowser(userAgent: string | null | undefined) {
  return (
    /^Mozilla\/5\.0 \(/.test(userAgent ?? '') && !matchUserAgent(userAgent)
  );
}

// Agents that sign their requests with Web Bot Auth, by the host in their
// Signature-Agent header. A signer is only trusted after web-bot-auth.ts
// verifies the signature. Hosts whose user agent already names them
// (ahrefs.com, bot.duckduckgo.com, meta.com, ibou.io) need no row here.
const SIGNERS: Record<string, KnownAgent> = {
  'chatgpt.com': {
    name: 'ChatGPT agent',
    vendor: 'OpenAI',
    type: 'browser_agent',
  },
  'agent.bot.goog': {
    name: 'Google-Agent',
    vendor: 'Google',
    type: 'browser_agent',
  },
  'browserbase.com': {
    name: 'Browserbase',
    vendor: 'Browserbase',
    type: 'browser_agent',
  },
  'muse.ai': { name: 'Meta Muse', vendor: 'Meta', type: 'browser_agent' },
  'crawler.exa.ai': {
    name: 'Exa search',
    vendor: 'Exa',
    type: 'ai_search_indexer',
  },
  'exauser.crawler.exa.ai': {
    name: 'Exa',
    vendor: 'Exa',
    type: 'ai_user_fetch',
  },
  'shapbot.parallel.ai': {
    name: 'Parallel search',
    vendor: 'Parallel',
    type: 'ai_search_indexer',
  },
  'shap-user.parallel.ai': {
    name: 'Parallel',
    vendor: 'Parallel',
    type: 'ai_user_fetch',
  },
  // Seen signing in real traffic; no operator page.
  'lyrenth.com': {
    name: 'Lyrenth',
    vendor: 'Lyrenth',
    type: 'ai_search_indexer',
  },
  // The one host Cloudflare documents for Browser Run. Other workers.dev
  // hosts belong to Cloudflare's customers.
  'web-bot-auth.cloudflare-browser-rendering-085.workers.dev': {
    name: 'Cloudflare Browser Run',
    vendor: 'Cloudflare',
    type: 'browser_agent',
  },
};

/** The agent a Web Bot Auth signer host stands for, if we know it. */
export function signerAgent(host: string): KnownAgent | null {
  return SIGNERS[host.replace(/^www\./, '')] ?? null;
}

// Domains each vendor owns, so a valid signature from one of their hosts
// proves a user agent's claim to be that vendor's agent. Only registered
// domains (and Google's own .goog TLD): a host merely containing a vendor's
// name (openai.example.com) proves nothing.
const VENDOR_DOMAINS: Record<string, string[]> = {
  OpenAI: ['openai.com', 'chatgpt.com'],
  Anthropic: ['anthropic.com', 'claude.ai', 'claude.com'],
  Google: ['google.com', 'googlebot.com', 'goog'],
  Perplexity: ['perplexity.ai'],
  Microsoft: ['microsoft.com', 'bing.com'],
  Meta: ['meta.com', 'facebook.com', 'meta.ai'],
  Amazon: ['amazon.com'],
  Apple: ['apple.com'],
  Mistral: ['mistral.ai'],
  DuckDuckGo: ['duckduckgo.com'],
  Exa: ['exa.ai'],
  Parallel: ['parallel.ai'],
  'Common Crawl': ['commoncrawl.org'],
  Ahrefs: ['ahrefs.com'],
  Semrush: ['semrush.com'],
  Kagi: ['kagi.com'],
  Cohere: ['cohere.com', 'cohere.ai'],
  xAI: ['x.ai'],
};

/** Whether a signer host is the vendor's own: one of its domains or below. */
export function signerOwnedBy(host: string, vendor: string): boolean {
  if (signerAgent(host)?.vendor === vendor) return true;
  return (VENDOR_DOMAINS[vendor] ?? []).some(
    (domain) => host === domain || host.endsWith(`.${domain}`),
  );
}
