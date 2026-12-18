// Checks whether a request's IP address is on the list its claimed operator
// publishes for that agent: OpenAI for ChatGPT-User, OAI-SearchBot and
// GPTBot, Anthropic for ClaudeBot and Claude-User, Google, Perplexity, and
// others (agent-ip-ranges.json, refreshed by
// scripts/update-agent-ip-ranges.ts). A user agent says who a request claims
// to be; a match with the operator's list is what makes it verified.
//
// Used only by the middleware, and only for requests whose user agent names
// an agent with a published list, so people's requests never reach it.

import snapshot from './agent-ip-ranges.json';
import type { IpListKey } from './agent-catalog';

/** The result of checking a request's address against its agent's list. */
export type IpCheck =
  /** The address is on the operator's published list. */
  | 'match'
  /** The address is not on it. */
  | 'mismatch'
  /** No trusted client address for this request (see the middleware). */
  | 'unavailable'
  /** The operator publishes no list for this agent. */
  | 'no_list';

type Range = { v6: boolean; start: bigint; end: bigint };

/** Parses an IPv4 or IPv6 address. IPv4-mapped IPv6 counts as IPv4. */
export function parseIp(text: string): { v6: boolean; n: bigint } | null {
  const ip = text.trim();
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (v4) {
    const parts = v4.slice(1).map(Number);
    if (parts.some((p) => p > 255)) return null;
    return {
      v6: false,
      n: parts.reduce((acc, p) => (acc << 8n) + BigInt(p), 0n),
    };
  }
  if (!ip.includes(':') || !/^[0-9a-f:.]+$/i.test(ip)) return null;
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (mapped) return parseIp(mapped[1]);
  const halves = ip.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const groups = [
    ...head,
    ...Array(halves.length === 2 ? missing : 0).fill('0'),
    ...tail,
  ];
  if (groups.some((g) => !/^[0-9a-f]{1,4}$/i.test(g))) return null;
  return {
    v6: true,
    n: groups.reduce((acc, g) => (acc << 16n) + BigInt(parseInt(g, 16)), 0n),
  };
}

function parseRange(cidr: string): Range | null {
  const [address, bitsText] = cidr.split('/');
  const ip = parseIp(address);
  const bits = Number(bitsText);
  const width = ip?.v6 ? 128 : 32;
  if (!ip || !Number.isInteger(bits) || bits < 0 || bits > width) return null;
  const hostBits = BigInt(width - bits);
  const start = (ip.n >> hostBits) << hostBits;
  return { v6: ip.v6, start, end: start + (1n << hostBits) - 1n };
}

const lists = new Map<string, Range[]>();

function rangesFor(key: IpListKey): Range[] | null {
  const cached = lists.get(key);
  if (cached) return cached;
  const entry = (
    snapshot.lists as Record<string, { prefixes: string[] } | undefined>
  )[key];
  if (!entry) return null;
  const parsed = entry.prefixes
    .map(parseRange)
    .filter((r): r is Range => r !== null);
  lists.set(key, parsed);
  return parsed;
}

/** Checks a client address against an agent's published list. */
export function checkAgentIp(
  key: IpListKey | undefined,
  clientIp: string | null,
): IpCheck {
  if (!key) return 'no_list';
  if (!clientIp) return 'unavailable';
  const ip = parseIp(clientIp);
  const ranges = rangesFor(key);
  if (!ranges) return 'no_list';
  if (!ip) return 'unavailable';
  return ranges.some((r) => r.v6 === ip.v6 && ip.n >= r.start && ip.n <= r.end)
    ? 'match'
    : 'mismatch';
}

/** When the snapshot of published lists was taken. */
export const IP_RANGES_FETCHED_AT: string = snapshot.fetched_at;
