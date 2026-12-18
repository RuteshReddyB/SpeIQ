// Keeps Payload's colour-scheme client hint on the admin alone. Imported by
// next.config.mjs and kept free of anything outside this template, because
// every generated site ships it.
//
// `withPayload` answers every response with `Accept-CH`, `Critical-CH` and
// `Vary` for `Sec-CH-Prefers-Color-Scheme`, so the admin can paint in the
// browser's colour scheme on its first request. A `Critical-CH` hint the
// browser did not send makes it restart the request with the hint attached:
// on a public page that is a second round trip before the first byte of HTML,
// which Lighthouse reports as a redirect of several hundred milliseconds on
// mobile. Only the admin reads the hint, so the three headers are moved to its
// routes and every other response is left without them.

const CLIENT_HINT = 'Sec-CH-Prefers-Color-Scheme';
const HINT_HEADER_KEYS = new Set(['accept-ch', 'critical-ch', 'vary']);

// The admin lives at `/admin` and below (`app/(payload)/admin/[[...segments]]`).
export const ADMIN_SOURCES = ['/admin', '/admin/:path*'];

function isClientHintHeader(header) {
  return (
    HINT_HEADER_KEYS.has(String(header.key).toLowerCase()) &&
    fields(header.value).includes(CLIENT_HINT.toLowerCase())
  );
}

function fields(value) {
  return String(value)
    .split(',')
    .map((field) => field.trim().toLowerCase())
    .filter(Boolean);
}

// The header without the hint, or null when the hint was all it listed: a
// combined `Vary: Accept-Language, Sec-CH-Prefers-Color-Scheme` keeps varying
// public responses on the language.
function withoutHint(header) {
  const rest = String(header.value)
    .split(',')
    .map((field) => field.trim())
    .filter(
      (field) => field && field.toLowerCase() !== CLIENT_HINT.toLowerCase(),
    );
  return rest.length ? { ...header, value: rest.join(', ') } : null;
}

/**
 * The header rules with the colour-scheme hint removed from every header that
 * lists it, and those headers re-added whole under the admin sources. A rule
 * left with no headers is dropped. Rules without the hint are returned as
 * they came.
 */
export function scopeClientHintsToAdmin(rules) {
  const kept = [];
  const hints = [];
  const seen = new Set();
  for (const rule of rules) {
    const own = [];
    let carriesHint = false;
    for (const header of rule.headers ?? []) {
      if (!isClientHintHeader(header)) {
        own.push(header);
        continue;
      }
      carriesHint = true;
      const rest = withoutHint(header);
      if (rest) own.push(rest);
      const id = `${String(header.key).toLowerCase()}:${header.value}`;
      if (!seen.has(id)) {
        seen.add(id);
        hints.push(header);
      }
    }
    if (!carriesHint) kept.push(rule);
    else if (own.length) kept.push({ ...rule, headers: own });
  }
  if (!hints.length) return kept;
  return [
    ...kept,
    ...ADMIN_SOURCES.map((source) => ({ source, headers: hints })),
  ];
}

/** `config` with its `headers()` answering through `scopeClientHintsToAdmin`. */
export function withAdminOnlyClientHints(config) {
  const inner = config.headers;
  return {
    ...config,
    async headers() {
      const rules = typeof inner === 'function' ? await inner() : [];
      return scopeClientHintsToAdmin(rules ?? []);
    },
  };
}
