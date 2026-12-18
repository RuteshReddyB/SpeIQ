import {
  NextResponse,
  type NextFetchEvent,
  type NextRequest,
} from 'next/server';
import {
  agentVisitEvent,
  identifyRequest,
  requestKind,
  shouldRecord,
  visitKind,
  type RequestFacts,
} from './src/lib/agent-visitors/agent-visit';
import {
  VISITOR_COOKIE_MAX_AGE_SECONDS,
  VISITOR_COOKIE_NAME,
  encodeVerdictCookie,
  type AgentVerdict,
} from './src/lib/agent-visitors/visitor-verdict';
import {
  verifyWebBotAuth,
  type SignatureCheck,
} from './src/lib/agent-visitors/web-bot-auth';

// Records AI agents that visit the published site (ChatGPT, Claude,
// Perplexity, their crawlers, and agents that sign their requests) as
// `agent_visit` events in the site's own PostHog project. Running ahead of
// the cache is what makes this possible: those agents never run the page's
// analytics scripts. It also tells the page's analytics what it found, through
// the `kite_visitor` cookie. See src/lib/agent-visitors/agent-visit.ts.
//
// It never changes what a page serves: crawlers and people get the same
// content, so nothing here may rewrite, redirect or vary a response on who is
// asking.
//
// Two invariants, both with an incident behind them:
// - Pass-through is ALWAYS `NextResponse.next()`. Never `fetch(req)` — that
//   re-enters the edge and 508s.
// - Recording must never break a page. People's requests are classified in
//   memory with no network call, and the event is sent after the response has
//   gone out, with failures dropped.

const POSTHOG_KEY = process.env.NEXT_PUBLIC_KITE_POSTHOG_KEY ?? '';
const POSTHOG_HOST = (
  process.env.NEXT_PUBLIC_KITE_POSTHOG_HOST || 'https://us.i.posthog.com'
).replace(/\/+$/, '');
const SITE = {
  websiteId: process.env.NEXT_PUBLIC_KITE_WEBSITE_ID || undefined,
  accountId: process.env.NEXT_PUBLIC_KITE_ACCOUNT_ID || undefined,
};

// Only the published site records; the editing preview and any other
// deployment do not.
const RECORDING =
  process.env.VERCEL_ENV === 'production' &&
  /^phc_[A-Za-z0-9_]+$/.test(POSTHOG_KEY);

// KITE_AGENT_VISIT_DEBUG=1 logs each event the middleware builds, published
// or not.
const DEBUG = process.env.KITE_AGENT_VISIT_DEBUG === '1';

// The CMS admin, its API and the platform's own routes, by first path segment.
const NOT_VISITS = new Set([
  'admin',
  'admin-login',
  'admin-relogin',
  'api',
  'cms-api',
  'cms-revalidate',
  'kite-fonts',
]);

// On Vercel, x-real-ip is the address that connected, and Vercel overwrites
// any value the client sends. Anywhere else it could be forged, so it is not
// read. A proxy the site's owner puts in front of Vercel makes it the proxy's
// address, which only ever fails the check.
function trustedClientIp(request: NextRequest): string | null {
  if (!process.env.VERCEL_ENV) return null;
  return request.headers.get('x-real-ip')?.trim() || null;
}

function requestFacts(request: NextRequest): RequestFacts {
  const headers = request.headers;
  return {
    userAgent: headers.get('user-agent'),
    signatureAgent: headers.get('signature-agent'),
    signed: headers.has('signature') && headers.has('signature-input'),
    path: request.nextUrl.pathname,
    accept: headers.get('accept'),
    fetchMode: headers.get('sec-fetch-mode'),
    clientIp: trustedClientIp(request),
  };
}

function record(
  verdict: AgentVerdict,
  facts: RequestFacts,
  signature: SignatureCheck | null,
  host: string,
  event: NextFetchEvent,
) {
  const body = agentVisitEvent(verdict, facts, { host, signature, site: SITE });
  if (DEBUG) console.info('[agent_visit]', JSON.stringify(body));
  if (!RECORDING) return;
  event.waitUntil(
    fetch(`${POSTHOG_HOST}/i/v0/e/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: POSTHOG_KEY, ...body }),
    }).catch(() => undefined),
  );
}

export default async function middleware(
  request: NextRequest,
  event: NextFetchEvent,
) {
  const response = NextResponse.next();
  const path = request.nextUrl.pathname;
  // A visit is a GET: HEAD and CORS preflights would count one visit twice.
  if (request.method !== 'GET') return response;
  if (NOT_VISITS.has(path.split('/')[1] ?? '')) return response;
  try {
    if (visitKind(request.headers, path) === 'background') return response;
    const facts = requestFacts(request);
    const host = request.nextUrl.host;
    // Only signed requests wait, and only on the signer's key directory
    // (cached; a cold fetch waits a few seconds at most), so the page's own
    // analytics get the same verdict through the cookie.
    const signature =
      facts.signed && facts.signatureAgent
        ? await verifyWebBotAuth({
            method: request.method,
            pathAndQuery: path + request.nextUrl.search,
            // The host as received, and as Next.js normalised it.
            authorities: [
              ...new Set([host, request.headers.get('host') ?? host]),
            ],
            headers: request.headers,
          })
        : null;
    const verdict = identifyRequest(facts, signature);
    if (verdict && shouldRecord(verdict, facts))
      record(verdict, facts, signature, host, event);

    // Crawlers and tools are not recorded, but the page's analytics still get
    // the verdict: several run the page's scripts.
    if (verdict && requestKind(path) === 'page') {
      response.cookies.set(VISITOR_COOKIE_NAME, encodeVerdictCookie(verdict), {
        path: '/',
        maxAge: VISITOR_COOKIE_MAX_AGE_SECONDS,
        sameSite: 'lax',
        // Read by the analytics SDK in the page.
        httpOnly: false,
        secure: request.nextUrl.protocol === 'https:',
      });
    } else if (
      requestKind(path) === 'page' &&
      request.cookies.has(VISITOR_COOKIE_NAME)
    ) {
      // A browser that was identified once (a Lighthouse run in someone's own
      // browser, say) is not tagged after it stops looking like one.
      response.cookies.delete({ name: VISITOR_COOKIE_NAME, path: '/' });
    }
  } catch {
    // Recording must never break a page.
  }
  return response;
}

export const config = {
  matcher: [
    // Pages: not Next's own files or other files.
    '/((?!_next/|.*\\..*).*)',
    // The files agents read instead of pages, and the ones crawlers start from.
    '/((?!_next/).*\\.md)',
    '/llms.txt',
    '/llms-full.txt',
    '/:section/llms.txt',
    '/:section/llms-full.txt',
    '/openapi.json',
    '/robots.txt',
    '/sitemap.xml',
    // Not Vercel's own /.well-known/vercel/ paths.
    '/.well-known/((?!vercel/).*)',
  ],
};
