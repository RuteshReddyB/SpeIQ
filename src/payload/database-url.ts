/**
 * SSL modes `pg-connection-string` 2.x treats as `verify-full` while warning
 * that its next major release gives them libpq's weaker meaning (`require` and
 * `prefer` would stop checking the certificate, `verify-ca` the hostname).
 */
const ALIASED_SSL_MODES = new Set(['prefer', 'require', 'verify-ca']);
const VERIFY_FULL = 'verify-full';

function paramName(segment: string): string | undefined {
  return new URLSearchParams(segment).keys().next().value;
}

/**
 * The database URL `pg` should be given: one whose `sslmode` names the
 * verified TLS `pg` applies today, so the parser has no alias to warn about
 * and a `pg` upgrade cannot quietly drop certificate or hostname checks.
 *
 * Neon hands out `sslmode=require` URLs, which `pg` 8 already connects to as
 * `verify-full`. Only that parameter changes; the host, credentials and every
 * other parameter stay byte for byte. A URL with no `sslmode`, a stronger or
 * disabled one, or `uselibpqcompat=true` (an explicit choice of libpq's
 * meaning) is returned as is, and so is one `pg` cannot parse, so `pg` still
 * raises its own error for it.
 */
export function verifiedTlsDatabaseUrl(url: string): string {
  // `pg` reads a leading `/` as a socket path and no URL parameters at all.
  if (url.startsWith('/')) return url;
  const queryStart = url.indexOf('?');
  const fragmentStart = url.indexOf('#');
  if (
    queryStart === -1 ||
    (fragmentStart !== -1 && fragmentStart < queryStart)
  ) {
    return url;
  }
  const queryEnd = fragmentStart === -1 ? url.length : fragmentStart;
  const query = url.slice(queryStart + 1, queryEnd);
  const params = new URLSearchParams(query);
  // `pg` keeps the last value of a repeated parameter.
  if (params.getAll('uselibpqcompat').at(-1) === 'true') return url;
  const sslmode = params.getAll('sslmode').at(-1);
  if (sslmode === undefined || !ALIASED_SSL_MODES.has(sslmode)) return url;
  const rewritten = query
    .split('&')
    .map((segment) =>
      paramName(segment) === 'sslmode' ? `sslmode=${VERIFY_FULL}` : segment,
    )
    .join('&');
  return url.slice(0, queryStart + 1) + rewritten + url.slice(queryEnd);
}
