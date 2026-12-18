// Decides, in the middleware, whether a request comes from an AI agent and
// builds the `agent_visit` event that records it in the site's PostHog
// project. The middleware runs ahead of the cache on every page and agent
// file, so it sees agents that never run the page's analytics scripts:
// ChatGPT, Claude and Perplexity fetching a page to answer someone, their
// search and training crawlers, and agents that sign their requests (Web Bot
// Auth).
//
// Who a request comes from (identifyRequest):
//   - a user agent that names an agent, crawler or tool (agent-catalog.ts). It
//     is `declared` until proven: `verified` when the request's address is on
//     the operator's published list for it (agent-ip-ranges.ts);
//   - a Web Bot Auth signature, checked against the signer's published key
//     (web-bot-auth.ts). One that fails is classified by its user agent
//     alone, so a script cannot pass itself off as ChatGPT agent;
//   - an unknown client reading a file only agents read (llms.txt, the
//     OpenAPI and Poppy descriptions, Markdown copies) or asking a page for
//     Markdown.
// What gets recorded (shouldRecord): AI agents, and anyone but a person
// reading those agent files. Search and SEO crawlers and scripts loading
// pages, signed or not, are not AI agents: they are only tagged through the
// visitor cookie, if they run the page's scripts.
//
// No personal data is sent: one fixed id per agent, no person profiles, and
// no IP address (an address is only compared with the published lists).

import {
  AI_AGENT_TYPES,
  looksLikeBrowser,
  matchUserAgent,
  productToken,
  signerAgent,
  signerOwnedBy,
  type KnownAgent,
} from './agent-catalog';
import { checkAgentIp, type IpCheck } from './agent-ip-ranges';
import type { AgentVerdict } from './visitor-verdict';
import { signatureAgentHost, type SignatureCheck } from './web-bot-auth';

export type RequestKind =
  | 'page'
  | 'markdown'
  | 'llms_txt'
  | 'agent_manifest'
  | 'robots'
  | 'sitemap'
  | 'well_known'
  | 'file';

/** What kind of address was requested. */
export function requestKind(path: string): RequestKind {
  const p = path.toLowerCase();
  if (p.endsWith('.md')) return 'markdown';
  // The root files, and a section's own (`/blog/llms.txt`).
  if (/^(?:\/[^/]+)?\/llms(?:-full)?\.txt$/.test(p)) return 'llms_txt';
  if (
    p === '/.well-known/poppy.json' ||
    p === '/openapi.json' ||
    p.startsWith('/.well-known/mcp') ||
    p === '/.well-known/agent-card.json' ||
    p === '/.well-known/agent.json' ||
    p === '/.well-known/ai-plugin.json'
  )
    return 'agent_manifest';
  if (p === '/robots.txt') return 'robots';
  if (p === '/sitemap.xml') return 'sitemap';
  if (p.startsWith('/.well-known/')) return 'well_known';
  if (/\.[^/]*$/.test(p)) return 'file';
  return 'page';
}

/** Addresses only agents read. An unknown client reading one is recorded. */
const AGENT_ONLY_KINDS: ReadonlySet<RequestKind> = new Set([
  'markdown',
  'llms_txt',
  'agent_manifest',
]);

export type RequestFacts = {
  userAgent: string | null;
  /** The Signature-Agent header, if any. */
  signatureAgent: string | null;
  /** Signature and Signature-Input are both present. */
  signed: boolean;
  path: string;
  accept: string | null;
  /** Sec-Fetch-Mode; "navigate" when a browser opens the address itself. */
  fetchMode: string | null;
  /**
   * The client's address, only when it can be trusted (the middleware
   * decides); null otherwise. Used to check named agents against their
   * operator's published IP list, never sent anywhere.
   */
  clientIp: string | null;
};

/** How a request's address compares with its named agent's published list. */
export function ipCheckFor(facts: RequestFacts): IpCheck {
  return checkAgentIp(matchUserAgent(facts.userAgent)?.ipList, facts.clientIp);
}

/** Accept prefers Markdown over HTML, as some AI tools ask. */
export function prefersMarkdown(accept: string | null): boolean {
  if (!accept || !/text\/markdown/i.test(accept)) return false;
  const html = accept.search(/text\/html/i);
  return html < 0 || accept.search(/text\/markdown/i) < html;
}

/**
 * Whether a request is a visit to record. `background` covers browser
 * prefetches and the fetches Next.js makes for the next page's data (and for
 * every link it prefetches). Next.js strips its own RSC headers before the
 * middleware runs, so these are told apart by Fetch Metadata: a page load
 * says Sec-Fetch-Dest: document, a script's fetch() says empty. Clients that
 * send no Fetch Metadata (curl, crawlers, AI fetchers) always count as
 * loading the page, and a fetch() that asks a page for Markdown is still an
 * agent reading it.
 *
 * A Chromium first load counts at once: the site keeps Payload's
 * `Critical-CH` hint on the admin (client-hints.mjs), so public pages are
 * never loaded twice for it. agent-visit.test.ts fails if that changes.
 */
export function visitKind(
  headers: { get(name: string): string | null },
  path: string,
): 'visit' | 'background' {
  const purpose = headers.get('sec-purpose') ?? headers.get('purpose') ?? '';
  if (/prefetch/i.test(purpose)) return 'background';
  if (requestKind(path) !== 'page') return 'visit';
  const dest = headers.get('sec-fetch-dest');
  if (!dest || dest === 'document' || dest === 'iframe') return 'visit';
  return prefersMarkdown(headers.get('accept')) ? 'visit' : 'background';
}

/**
 * Who a request comes from, or null when nothing identifies it (an ordinary
 * browser). `signature` is the result of checking the request's Web Bot Auth
 * signature, when it has one. This verdict goes to the page's analytics
 * through the visitor cookie; shouldRecord decides whether it is a visit.
 */
export function identifyRequest(
  facts: RequestFacts,
  signature: SignatureCheck | null,
): AgentVerdict | null {
  const ua = facts.userAgent ?? '';
  const named = matchUserAgent(ua);
  // The operator's published IP list proves a named agent's identity.
  const ipVerified =
    !!named && checkAgentIp(named.ipList, facts.clientIp) === 'match';

  const signer = signature?.signer ?? signatureAgentHost(facts.signatureAgent);
  if (facts.signed && signer && signature) {
    // An invalid signature proves nothing about the signer: classify by the
    // user agent alone, as an unsigned request would be, but still record it.
    // A signer whose keys could not be read is taken at its word, except
    // from a script that names itself (curl, python-requests): the real
    // agents that sign send a browser or bot user agent.
    const trusted =
      signature.status === 'verified' ||
      (signature.status === 'key_unavailable' && named?.type !== 'automation');
    const bySigner = trusted ? signerAgent(signer) : null;
    let agent: KnownAgent;
    let fromSigner = false;
    let ownSigner = true;
    let fromUserAgent = false;
    if (named && named.type !== 'automation') {
      // The user agent names the product precisely (ExaSearchBot, AhrefsBot).
      agent =
        named.vendor === 'unknown' && trusted
          ? { ...named, vendor: signer }
          : named;
      // A valid signature only proves the user agent's claim when the signer
      // is that vendor's own site.
      ownSigner =
        named.vendor === 'unknown' || signerOwnedBy(signer, named.vendor);
      fromUserAgent = true;
    } else if (bySigner) {
      agent = bySigner;
      fromSigner = true;
    } else if (!trusted) {
      agent = named ?? {
        name: productToken(ua),
        vendor: 'unknown',
        type: 'automation',
      };
    } else if (looksLikeBrowser(ua)) {
      agent = {
        name: `Signed agent (${signer})`,
        vendor: signer,
        type: 'browser_agent',
      };
      fromSigner = true;
    } else {
      agent = { name: productToken(ua), vendor: signer, type: 'crawler' };
    }
    const signatureProves = signature.status === 'verified' && ownSigner;
    const ipProves = fromUserAgent && ipVerified;
    return {
      visitor_type: agent.type,
      agent_name: agent.name,
      agent_vendor: agent.vendor,
      detection_method:
        signatureProves || fromSigner
          ? 'web_bot_auth'
          : ipProves
            ? 'ip_verified'
            : 'user_agent',
      agent_confidence:
        signatureProves || ipProves
          ? 'verified'
          : named || fromSigner
            ? 'declared'
            : 'suspected',
    };
  }

  if (named) {
    return {
      visitor_type: named.type,
      agent_name: named.name,
      agent_vendor: named.vendor,
      detection_method: ipVerified ? 'ip_verified' : 'user_agent',
      agent_confidence: ipVerified ? 'verified' : 'declared',
    };
  }

  if (readsAgentFile(facts)) {
    return {
      visitor_type: 'automation',
      agent_name: ua ? productToken(ua) : 'no user agent',
      agent_vendor: 'unknown',
      detection_method: 'agent_file_request',
      agent_confidence: 'suspected',
    };
  }
  return null;
}

/**
 * A request for a file only agents read, or a page asked for as Markdown, by
 * anything but a person: someone who opens llms.txt in their browser
 * navigates to it, while agents and scripts fetch it.
 */
function readsAgentFile(facts: RequestFacts): boolean {
  const kind = requestKind(facts.path);
  const agentOnly =
    AGENT_ONLY_KINDS.has(kind) ||
    (kind === 'page' && prefersMarkdown(facts.accept));
  const personNavigating =
    looksLikeBrowser(facts.userAgent) &&
    facts.fetchMode?.toLowerCase() === 'navigate';
  return agentOnly && !personNavigating;
}

/** Whether an identified request is a visit to record as `agent_visit`. */
export function shouldRecord(
  verdict: AgentVerdict,
  facts: RequestFacts,
): boolean {
  return AI_AGENT_TYPES.has(verdict.visitor_type) || readsAgentFile(facts);
}

/** The verdict to record for a request, or null when it is not one. */
export function classifyRequest(
  facts: RequestFacts,
  signature: SignatureCheck | null,
): AgentVerdict | null {
  const verdict = identifyRequest(facts, signature);
  return verdict && shouldRecord(verdict, facts) ? verdict : null;
}

/** The Kite website and team the site belongs to, as the SDK reports them. */
export type SiteIdentity = {
  websiteId?: string;
  accountId?: string;
};

/** The PostHog event for one agent request. */
export function agentVisitEvent(
  verdict: AgentVerdict,
  facts: RequestFacts,
  context: {
    host: string;
    signature: SignatureCheck | null;
    site: SiteIdentity;
  },
) {
  const signer =
    context.signature?.signer ?? signatureAgentHost(facts.signatureAgent);
  return {
    event: 'agent_visit',
    // One fixed id per agent, so no person profiles are made for bots.
    distinct_id: `agent:${verdict.agent_name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    timestamp: new Date().toISOString(),
    properties: {
      ...verdict,
      request_kind: requestKind(facts.path),
      path: facts.path,
      host: context.host,
      $current_url: `https://${context.host}${facts.path}`,
      accept: (facts.accept ?? '').slice(0, 120),
      user_agent: (facts.userAgent ?? '').slice(0, 300),
      signed: facts.signed,
      signature_agent: signer,
      signature_status: context.signature?.status ?? null,
      signature_failure: context.signature?.reason ?? null,
      // match / mismatch / unavailable (no trusted address) / no_list.
      ip_check: ipCheckFor(facts),
      ...(context.site.websiteId ? { website_id: context.site.websiteId } : {}),
      ...(context.site.accountId ? { account_id: context.site.accountId } : {}),
      $lib: 'kite-middleware',
      $process_person_profile: false,
      // Sent from the site's server, so PostHog would otherwise place every
      // agent wherever that server runs.
      $geoip_disable: true,
    },
  };
}
