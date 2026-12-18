// The verdict on a visitor that is not a person, as the middleware hands it to
// the page's own analytics. The analytics SDK (public/kite-analytics.js, from
// @appsmithorg/kite-analytics) reads the cookie and tags every event from the
// page with it, so a browser agent that runs the page's scripts is counted the
// same way as its server record.

import type { VisitorType } from './agent-catalog';

export type DetectionMethod =
  | 'user_agent'
  | 'ip_verified'
  | 'web_bot_auth'
  | 'agent_file_request';

export type AgentConfidence = 'verified' | 'declared' | 'suspected';

/** The verdict on an identified agent, bot or automation. */
export type AgentVerdict = {
  visitor_type: Exclude<VisitorType, 'unknown'>;
  agent_name: string;
  agent_vendor: string;
  detection_method: DetectionMethod;
  agent_confidence: AgentConfidence;
};

// Set only on a page load the middleware identified; an ordinary browser never
// gets it. The SDK reads the name and the five-part JSON array below, so the
// two change together (src/lib/agent-visitors/visitor-tags.test.ts).
export const VISITOR_COOKIE_NAME = 'kite_visitor';
export const VISITOR_COOKIE_MAX_AGE_SECONDS = 30 * 60;

/** The cookie value. Next.js URL-encodes it when setting the cookie. */
export function encodeVerdictCookie(verdict: AgentVerdict): string {
  return JSON.stringify([
    verdict.visitor_type,
    verdict.agent_name,
    verdict.agent_vendor,
    verdict.detection_method,
    verdict.agent_confidence,
  ]);
}
