// Checks Web Bot Auth signatures: agents such as ChatGPT agent, Google-Agent,
// Browserbase, Exa and Parallel sign each request with an Ed25519 key
// (HTTP Message Signatures, RFC 9421, profiled by the IETF webbotauth drafts)
// and name, in the Signature-Agent header, the site whose key directory holds
// the public key. A request that verifies really comes from that operator; one
// that does not is only claiming to.
//
// Runs in the middleware. Only signed requests reach it, so people's page
// loads never wait on it. Key directories are cached per server instance for
// an hour (ten minutes after a failure); a cold fetch waits at most 1.5 s, or
// twice that when the directory sits behind a www redirect.
//
// Both forms of Signature-Agent seen today are accepted:
//   OpenAI:  Signature-Agent: "https://chatgpt.com"          (string)
//   Google:  Signature-Agent: g="https://agent.bot.goog"      (dictionary)
// A key is found by the signature's keyid, matched against each key's `kid`
// or its JWK thumbprint (Google's kids are labels, not thumbprints).

export type SignatureStatus =
  /** Valid signature from a key the signer publishes. */
  | 'verified'
  /** Bad signature, expired, a key the signer does not list, or not a
   * web-bot-auth signature. */
  | 'invalid'
  /** The signer's key directory could not be read. */
  | 'key_unavailable';

export type SignatureCheck = {
  status: SignatureStatus;
  /** Why it is not verified, in a few words. */
  reason?: string;
  /** The signer's host, such as "chatgpt.com". */
  signer: string | null;
};

export type SignedRequest = {
  method: string;
  /** Path and query, as requested. */
  pathAndQuery: string;
  /** Hosts the signer may have signed for: the request's host as received. */
  authorities: string[];
  headers: Headers;
};

// ---------------------------------------------------------------------------
// Structured fields (RFC 8941), only as much as signatures need.

type Bare = string | number | boolean | Uint8Array;
type Params = Map<string, Bare>;
type Item = { value: Bare; params: Params; raw: string };
type Member = {
  items: Item[] | null;
  item: Item | null;
  params: Params;
  raw: string;
};

class Parser {
  i = 0;
  constructor(readonly s: string) {}
  ws() {
    while (this.s[this.i] === ' ' || this.s[this.i] === '\t') this.i++;
  }
  key(): string {
    const m = /^[a-z*][a-z0-9_\-.*]*/.exec(this.s.slice(this.i));
    if (!m) throw new Error('key');
    this.i += m[0].length;
    return m[0];
  }
  bare(): Bare {
    const c = this.s[this.i];
    if (c === '"') {
      let out = '';
      this.i++;
      while (this.i < this.s.length) {
        const ch = this.s[this.i++];
        if (ch === '\\') out += this.s[this.i++];
        else if (ch === '"') return out;
        else out += ch;
      }
      throw new Error('string');
    }
    if (c === ':') {
      const end = this.s.indexOf(':', this.i + 1);
      if (end < 0) throw new Error('bytes');
      const b64 = this.s.slice(this.i + 1, end);
      this.i = end + 1;
      return base64ToBytes(b64);
    }
    if (c === '?') {
      this.i += 2;
      return this.s[this.i - 1] === '1';
    }
    const m = /^-?[0-9]+(\.[0-9]+)?|^[A-Za-z*][\w:/!#$%&'*+\-.^`|~]*/.exec(
      this.s.slice(this.i),
    );
    if (!m) throw new Error('item');
    this.i += m[0].length;
    return /^-?[0-9]/.test(m[0]) ? Number(m[0]) : m[0];
  }
  params(): Params {
    const out: Params = new Map();
    while (this.s[this.i] === ';') {
      this.i++;
      this.ws();
      const k = this.key();
      let v: Bare = true;
      if (this.s[this.i] === '=') {
        this.i++;
        v = this.bare();
      }
      out.set(k, v);
    }
    return out;
  }
  item(): Item {
    const start = this.i;
    const value = this.bare();
    const params = this.params();
    return { value, params, raw: this.s.slice(start, this.i) };
  }
  member(): Member {
    const start = this.i;
    if (this.s[this.i] === '(') {
      this.i++;
      const items: Item[] = [];
      for (;;) {
        this.ws();
        if (this.s[this.i] === ')') {
          this.i++;
          break;
        }
        if (this.i >= this.s.length) throw new Error('list');
        items.push(this.item());
      }
      const params = this.params();
      return { items, item: null, params, raw: this.s.slice(start, this.i) };
    }
    const item = this.item();
    return { items: null, item, params: item.params, raw: item.raw };
  }
  dictionary(): Map<string, Member> {
    const out = new Map<string, Member>();
    this.ws();
    while (this.i < this.s.length) {
      const k = this.key();
      let m: Member;
      if (this.s[this.i] === '=') {
        this.i++;
        m = this.member();
      } else {
        const params = this.params();
        m = {
          items: null,
          item: { value: true, params, raw: '?1' },
          params,
          raw: '?1',
        };
      }
      out.set(k, m);
      this.ws();
      if (this.i >= this.s.length) break;
      if (this.s[this.i] !== ',') throw new Error('dict');
      this.i++;
      this.ws();
    }
    return out;
  }
}

function parseDictionary(value: string | null): Map<string, Member> | null {
  if (!value) return null;
  try {
    return new Parser(value.trim()).dictionary();
  } catch {
    return null;
  }
}

/** A Signature-Agent value as label → URL, from either header form. */
export function parseSignatureAgent(
  header: string | null,
): Map<string, string> {
  const out = new Map<string, string>();
  if (!header) return out;
  const trimmed = header.trim();
  // Legacy string form, sometimes sent without quotes.
  if (trimmed.startsWith('"') || /^https?:\/\//i.test(trimmed)) {
    const url = trimmed.replace(/^"|"$/g, '');
    out.set('', url);
    return out;
  }
  const dict = parseDictionary(trimmed);
  for (const [label, member] of dict ?? []) {
    if (typeof member.item?.value === 'string')
      out.set(label, member.item.value);
  }
  return out;
}

/** The host a Signature-Agent URL names, such as "chatgpt.com". */
export function signerHost(url: string | undefined | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    // Real names only: no IP literals, no single-label or local hosts.
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) || /^[\d.]+$/.test(host))
      return null;
    return host;
  } catch {
    return null;
  }
}

/** The signer host named by a Signature-Agent header (either form). */
export function signatureAgentHost(header: string | null): string | null {
  const first = parseSignatureAgent(header).values().next().value;
  return signerHost(first);
}

// ---------------------------------------------------------------------------
// Key directories.

type Key = { kid?: string; thumbprint: string; x: string };
type DirectoryEntry = { at: number; keys: Key[] | null; reason?: string };

const DIRECTORY_TTL_MS = 60 * 60 * 1000;
const FAILURE_TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 1500;
// A keyid the cached directory lacks may be a key published since; the
// directory is read again for it, at most this often per signer.
const REFETCH_AFTER_MS = 60 * 1000;
const MAX_DIRECTORY_BYTES = 64 * 1024;
// Signer hosts come from request headers, so the cache is bounded.
const MAX_DIRECTORIES = 200;
const directories = new Map<string, DirectoryEntry>();
const pending = new Map<string, Promise<DirectoryEntry>>();

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
let fetcher: Fetcher = (url, init) => fetch(url, init);

/** Tests replace the network and clear the cache. */
export function setDirectoryFetcherForTests(next: Fetcher | null) {
  fetcher = next ?? ((url, init) => fetch(url, init));
  directories.clear();
  pending.clear();
}

/** Reads at most `max` bytes of a body; null when it is longer. */
async function readCapped(res: Response, max: number): Promise<string | null> {
  if (Number(res.headers.get('content-length') ?? 0) > max) return null;
  if (!res.body) return res.text();
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return new TextDecoder().decode(bytes);
}

async function jwkThumbprint(x: string): Promise<string> {
  // RFC 7638 / RFC 8037: members in lexicographic order, no whitespace.
  const json = `{"crv":"Ed25519","kty":"OKP","x":"${x}"}`;
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(json),
  );
  return bytesToBase64Url(new Uint8Array(digest));
}

async function fetchDirectory(origin: string): Promise<DirectoryEntry> {
  const at = Date.now();
  const headers = {
    accept: 'application/http-message-signatures-directory+json',
    'user-agent': 'Kite web-bot-auth verifier (+https://kite.ai)',
  };
  try {
    let url = `${origin}/.well-known/http-message-signatures-directory`;
    let res = await fetcher(url, {
      headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    // The drafts forbid following redirects. Allow only the bare ↔ www hop
    // (browserbase.com serves its directory from www.browserbase.com).
    if (res.status >= 300 && res.status < 400) {
      const next = new URL(res.headers.get('location') ?? '', url);
      const from = new URL(url).hostname.replace(/^www\./, '');
      if (
        next.protocol !== 'https:' ||
        next.hostname.replace(/^www\./, '') !== from
      )
        return { at, keys: null, reason: 'directory_redirect' };
      url = next.toString();
      res = await fetcher(url, {
        headers,
        redirect: 'manual',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
    }
    if (!res.ok) return { at, keys: null, reason: `directory_${res.status}` };
    const text = await readCapped(res, MAX_DIRECTORY_BYTES);
    if (text === null) return { at, keys: null, reason: 'directory_too_large' };
    const body = JSON.parse(text) as { keys?: unknown[] };
    // Shopify serves a bare JWK rather than a key set.
    const list = Array.isArray(body.keys) ? body.keys : [body];
    const keys: Key[] = [];
    for (const raw of list.slice(0, 20)) {
      const jwk = raw as Record<string, unknown>;
      if (jwk.kty !== 'OKP' || jwk.crv !== 'Ed25519') continue;
      if (typeof jwk.x !== 'string') continue;
      if (typeof jwk.exp === 'number' && jwk.exp * 1000 < at) continue;
      keys.push({
        kid: typeof jwk.kid === 'string' ? jwk.kid : undefined,
        thumbprint: await jwkThumbprint(jwk.x),
        x: jwk.x,
      });
    }
    return keys.length
      ? { at, keys }
      : { at, keys: null, reason: 'directory_no_keys' };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'TimeoutError';
    return {
      at,
      keys: null,
      reason: timedOut ? 'directory_timeout' : 'directory_error',
    };
  }
}

async function directoryFor(
  origin: string,
  maxAgeMs?: number,
): Promise<DirectoryEntry> {
  const cached = directories.get(origin);
  const ttl = maxAgeMs ?? (cached?.keys ? DIRECTORY_TTL_MS : FAILURE_TTL_MS);
  if (cached && Date.now() - cached.at < ttl) return cached;
  // Concurrent requests from one signer share a single fetch.
  const inFlight = pending.get(origin);
  if (inFlight) return inFlight;
  const fetching = fetchDirectory(origin).then((fresh) => {
    pending.delete(origin);
    if (directories.size >= MAX_DIRECTORIES && !directories.has(origin)) {
      const oldest = directories.keys().next().value;
      if (oldest !== undefined) directories.delete(oldest);
    }
    directories.set(origin, fresh);
    return fresh;
  });
  pending.set(origin, fetching);
  return fetching;
}

// ---------------------------------------------------------------------------
// Signature base (RFC 9421 §2.5) and verification.

function componentValue(
  item: Item,
  request: SignedRequest,
  authority: string,
): string | null {
  const name = typeof item.value === 'string' ? item.value.toLowerCase() : '';
  const [path, query = ''] = request.pathAndQuery.split(/\?(.*)/s);
  switch (name) {
    case '@authority':
      return authority;
    case '@method':
      return request.method.toUpperCase();
    case '@scheme':
      return 'https';
    case '@path':
      return path || '/';
    case '@query':
      return `?${query}`;
    case '@request-target':
      return request.pathAndQuery;
    case '@target-uri':
      return `https://${authority}${request.pathAndQuery}`;
  }
  if (name.startsWith('@')) return null;
  const header = request.headers.get(name);
  if (header === null) return null;
  const key = item.params.get('key');
  if (typeof key === 'string') {
    // `;key=` picks one member of a dictionary header, re-serialised.
    const dict = parseDictionary(header);
    const member = dict?.get(key);
    // The legacy string form of Signature-Agent counts as a dictionary keyed
    // by the signature's label.
    if (!member && name === 'signature-agent' && header.trim().startsWith('"'))
      return header.trim();
    return member ? member.raw : null;
  }
  return header.trim().replace(/\s*\n\s*/g, ' ');
}

function signatureBase(
  input: Member,
  request: SignedRequest,
  authority: string,
): string | null {
  const lines: string[] = [];
  for (const item of input.items ?? []) {
    const value = componentValue(item, request, authority);
    if (value === null) return null;
    lines.push(`${item.raw}: ${value}`);
  }
  // `@signature-params` repeats the Signature-Input member as sent.
  lines.push(`"@signature-params": ${input.raw}`);
  return lines.join('\n');
}

/** Verifies a request's Web Bot Auth signature. Never throws. */
export async function verifyWebBotAuth(
  request: SignedRequest,
  now = Date.now(),
): Promise<SignatureCheck> {
  const agents = parseSignatureAgent(request.headers.get('signature-agent'));
  const inputs = parseDictionary(request.headers.get('signature-input'));
  const signatures = parseDictionary(request.headers.get('signature'));
  const fail = (reason: string, signer: string | null): SignatureCheck => ({
    status: 'invalid',
    reason,
    signer,
  });
  if (!inputs || !signatures) return fail('malformed_headers', null);

  // The first web-bot-auth signature is the one to check.
  let label: string | null = null;
  for (const [name, member] of inputs) {
    if (member.params.get('tag') === 'web-bot-auth') {
      label = name;
      break;
    }
  }
  if (label === null) return fail('no_web_bot_auth_tag', null);
  const input = inputs.get(label)!;
  // The signer is the Signature-Agent member the signature covers, else the
  // one under the signature's own label, else the only one sent.
  const coveredAgent = (input.items ?? []).find(
    (item) => item.value === 'signature-agent',
  );
  const agentKey = coveredAgent?.params.get('key');
  const signer = signerHost(
    (typeof agentKey === 'string' ? agents.get(agentKey) : undefined) ??
      agents.get(label) ??
      agents.get('') ??
      agents.values().next().value,
  );
  if (!signer) return fail('no_signature_agent', null);

  const sig = signatures.get(label)?.item?.value;
  if (!(sig instanceof Uint8Array) || sig.length !== 64)
    return fail('malformed_signature', signer);
  const alg = input.params.get('alg');
  if (alg !== undefined && alg !== 'ed25519')
    return fail('unsupported_alg', signer);
  const created = input.params.get('created');
  const expires = input.params.get('expires');
  const keyid = input.params.get('keyid');
  if (typeof created !== 'number' || typeof expires !== 'number')
    return fail('missing_timestamps', signer);
  if (typeof keyid !== 'string') return fail('missing_keyid', signer);
  const skew = 60;
  const nowSeconds = Math.floor(now / 1000);
  if (created > nowSeconds + skew) return fail('created_in_future', signer);
  if (expires < nowSeconds - skew) return fail('expired', signer);
  const covered = (input.items ?? []).map((item) => item.value);
  if (!covered.includes('@authority') && !covered.includes('@target-uri'))
    return fail('authority_not_covered', signer);

  const origin = `https://${signer}`;
  const findKey = (entry: DirectoryEntry) =>
    entry.keys?.find((k) => k.kid === keyid || k.thumbprint === keyid);
  let directory = await directoryFor(origin);
  let key = findKey(directory);
  if (directory.keys && !key) {
    directory = await directoryFor(origin, REFETCH_AFTER_MS);
    key = findKey(directory);
  }
  if (!directory.keys)
    return { status: 'key_unavailable', reason: directory.reason, signer };
  // The signer's directory was read and does not list this key: the
  // signature is not the signer's.
  if (!key) return fail('unknown_keyid', signer);

  try {
    const publicKey = await crypto.subtle.importKey(
      'jwk',
      { kty: 'OKP', crv: 'Ed25519', x: key.x },
      { name: 'Ed25519' },
      false,
      ['verify'],
    );
    for (const authority of request.authorities) {
      const base = signatureBase(input, request, authority);
      if (base === null) return fail('missing_component', signer);
      const ok = await crypto.subtle.verify(
        { name: 'Ed25519' },
        publicKey,
        sig as Uint8Array<ArrayBuffer>,
        new TextEncoder().encode(base),
      );
      if (ok) return { status: 'verified', signer };
    }
  } catch {
    return fail('verify_error', signer);
  }
  return fail('bad_signature', signer);
}

// ---------------------------------------------------------------------------

function base64ToBytes(b64: string): Uint8Array {
  const normal = b64.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(normal + '='.repeat((4 - (normal.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
