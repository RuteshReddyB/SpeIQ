import type { MetadataRoute } from 'next';
import { SEND_MESSAGE_ENDPOINT } from '../lib/kite-agent/contact-submit';
import { agentActions } from '../payload/agent-actions';
import { requestPath } from '../lib/kite-agent/agent-actions';
import { hiddenFromSearch } from '../lib/search-visibility';
import { getBaseUrl } from '../lib/site-url';

// Next.js serves this at `/robots.txt` automatically. Emitted from code so
// the `Sitemap:` directive can be an absolute URL — sitemaps.org and Google
// both silently ignore relative `Sitemap:` lines, so a static
// `public/robots.txt` saying `Sitemap: /sitemap.xml` would not actually
// register the sitemap with crawlers.

// Major AI crawlers and agent user-agents, named explicitly so the site
// declares an AI-bot policy instead of leaving agents to infer one from `*`
// (the "AI bot rules" agent-readiness check). Same policy as `*` — these
// sites want AI visibility. Adjust only when the user asks to restrict AI
// access (see the `website-agent-readiness` skill).
const AI_CRAWLERS = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-User',
  'Claude-SearchBot',
  'PerplexityBot',
  'Perplexity-User',
  'Google-Extended',
  'Applebot-Extended',
  'Meta-ExternalAgent',
  'Amazonbot',
  'DuckAssistBot',
  'CCBot',
];

// Keep the CMS admin and its REST API out of the index.
const DISALLOWED_PATHS = ['/api/', '/cms-api/', '/admin'];

// The endpoints llms.txt tells agents to call; the longer, more specific
// rules win over `/api/`, so a strict agent is not told to stay away. A path
// with a parameter is allowed up to it.
const ALLOWED_PATHS = [
  '/',
  SEND_MESSAGE_ENDPOINT,
  ...new Set(
    agentActions.flatMap((a) =>
      a.kind === 'api'
        ? [a.path.split('{')[0]]
        : a.kind === 'request'
          ? [requestPath(a)]
          : [],
    ),
  ),
];

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getBaseUrl();
  return {
    rules: [
      {
        userAgent: '*',
        allow: ALLOWED_PATHS,
        disallow: DISALLOWED_PATHS,
      },
      {
        userAgent: AI_CRAWLERS,
        allow: ALLOWED_PATHS,
        disallow: DISALLOWED_PATHS,
      },
    ],
    // Crawlers still fetch a hidden site's pages, which is how they read its
    // noindex header; only the sitemap pointer goes.
    ...(hiddenFromSearch() ? {} : { sitemap: `${baseUrl}/sitemap.xml` }),
  };
}
