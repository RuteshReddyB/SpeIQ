// Refreshes src/lib/agent-visitors/agent-ip-ranges.json: the IP ranges AI and
// search operators publish for their crawlers and agents. A request from an
// agent whose address is on its operator's list is recorded as verified
// (src/lib/agent-visitors/agent-ip-ranges.ts).
//
// The ranges ship with the site instead of being fetched at request time:
// openai.com and perplexity.ai refuse requests from Vercel's network, and a
// snapshot costs no request any latency. Operators change these lists a few
// times a year; refresh with:
//
//   pnpm exec tsx scripts/update-agent-ip-ranges.ts
//
// and commit the result. An agent whose new range is missing is recorded as
// declared, not verified, until the next refresh.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import prettier from 'prettier';
import type { IpListKey } from '../src/lib/agent-visitors/agent-catalog';

const SOURCES: Record<IpListKey, string> = {
  // https://developers.openai.com/api/docs/bots
  'openai-chatgpt-user': 'https://openai.com/chatgpt-user.json',
  'openai-searchbot': 'https://openai.com/searchbot.json',
  'openai-gptbot': 'https://openai.com/gptbot.json',
  'openai-adsbot': 'https://openai.com/adsbot.json',
  // ClaudeBot, Claude-User and Claude-SearchBot share one list.
  anthropic: 'https://claude.com/crawling/bots.json',
  // https://docs.perplexity.ai/guides/bots
  'perplexity-user': 'https://www.perplexity.ai/perplexity-user.json',
  perplexitybot: 'https://www.perplexity.ai/perplexitybot.json',
  // https://developers.google.com/crawling/docs/crawlers-fetchers/verify-google-requests
  'google-common-crawlers':
    'https://developers.google.com/static/crawling/ipranges/common-crawlers.json',
  'google-user-triggered-agents':
    'https://developers.google.com/static/crawling/ipranges/user-triggered-agents.json',
  'google-user-triggered-fetchers':
    'https://developers.google.com/static/crawling/ipranges/user-triggered-fetchers-google.json',
  apple: 'https://search.developer.apple.com/applebot.json',
  bing: 'https://www.bing.com/toolbox/bingbot.json',
  commoncrawl: 'https://index.commoncrawl.org/ccbot.json',
  // https://docs.mistral.ai/robots
  'mistral-user': 'https://mistral.ai/mistralai-user-ips.json',
  'mistral-index': 'https://mistral.ai/mistralai-index-ips.json',
  // DuckAssistBot and DuckDuckBot publish the same list.
  duckduckgo: 'https://duckduckgo.com/duckassistbot.json',
};

type Published = {
  creationTime?: string;
  prefixes?: { ipv4Prefix?: string; ipv6Prefix?: string }[];
};

async function main() {
  const lists: Record<
    string,
    { source: string; published: string | null; prefixes: string[] }
  > = {};
  for (const [key, source] of Object.entries(SOURCES)) {
    const res = await fetch(source, {
      headers: {
        accept: 'application/json',
        'user-agent': 'Kite agent-ip-ranges refresh (+https://kite.ai)',
      },
    });
    if (!res.ok) throw new Error(`${source}: HTTP ${res.status}`);
    const body = (await res.json()) as Published;
    const prefixes = (body.prefixes ?? [])
      .map((p) => p.ipv4Prefix ?? p.ipv6Prefix)
      .filter((p): p is string => typeof p === 'string' && p.includes('/'));
    if (!prefixes.length) throw new Error(`${source}: no prefixes`);
    lists[key] = {
      source,
      published: body.creationTime ?? null,
      prefixes: [...new Set(prefixes)].sort(),
    };
    console.log(`${key}: ${prefixes.length} ranges`);
  }
  const out = path.join(
    process.cwd(),
    'src/lib/agent-visitors/agent-ip-ranges.json',
  );
  // Formatted like the rest of the repo, so `pnpm prettier` stays clean.
  const text = await prettier.format(
    JSON.stringify({ fetched_at: new Date().toISOString(), lists }),
    { ...(await prettier.resolveConfig(out)), parser: 'json' },
  );
  writeFileSync(out, text);
  console.log(`wrote ${out}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
