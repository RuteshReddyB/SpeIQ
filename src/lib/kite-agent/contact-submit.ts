// The one way an agent sends the business a message: the WebMCP tool and
// the HTTP endpoint both end here, so they stay the same action with the
// same rules.
export const CONTACT_ENDPOINT = '/api/v1/kite-platform/contact-form/submit';

// Takes the `send_message` tool's own input, so an agent without a browser
// sends the same JSON the tool documents instead of the platform's shape.
export const SEND_MESSAGE_ENDPOINT = '/api/v1/send-message';

export type ContactMessage = {
  email: string;
  message: string;
  name?: string;
  phone?: string;
  subject?: string;
  details?: Record<string, string>;
};

export type ContactResult =
  | { ok: true }
  | { ok: false; status: number; error: string };

const text = (value: unknown) =>
  typeof value === 'string' ? value : undefined;

/** The `send_message` input an agent sent, whatever JSON it arrived as. */
export function contactMessageFrom(
  input: Record<string, unknown>,
): ContactMessage {
  const details =
    input.details && typeof input.details === 'object'
      ? Object.fromEntries(
          Object.entries(input.details as Record<string, unknown>)
            .filter(([, value]) => value != null)
            .map(([key, value]) => [
              key,
              typeof value === 'object' ? JSON.stringify(value) : String(value),
            ]),
        )
      : undefined;
  return {
    email: text(input.email) ?? '',
    message: text(input.message) ?? '',
    name: text(input.name),
    phone: text(input.phone),
    subject: text(input.subject),
    details,
  };
}

export const UNCONFIRMED =
  'The message may have been sent, but the site could not confirm it. Do not send it again; tell the person it may have gone and they can contact the business directly.';

// The platform's agent-message window; a refused send can go after it.
export const RETRY_AFTER_SECONDS = 600;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function contactError(input: ContactMessage): string | null {
  if (!EMAIL.test(input.email?.trim() ?? ''))
    return 'A valid email address is required so the business can reply.';
  if (!input.message?.trim()) return 'A message is required.';
  return null;
}

export async function sendContactMessage(
  input: ContactMessage,
  formType: string,
  // Server callers pass the request's origin; the browser resolves the path.
  origin = '',
  // The page's visitor tags (window.__kite.visitor), from the WebMCP tool.
  // Server routes send none, and the platform labels an agent send itself.
  visitor: Record<string, unknown> = {},
): Promise<ContactResult> {
  const invalid = contactError(input);
  if (invalid) return { ok: false, status: 400, error: invalid };
  const fields: Record<string, string> = { ...input.details };
  if (input.name?.trim()) fields.name = input.name.trim();
  if (input.phone?.trim()) fields.phone = input.phone.trim();
  const response = await fetch(`${origin}${CONTACT_ENDPOINT}`, {
    method: 'POST',
    // A server-side send names the site it came from, as a browser would.
    headers: {
      'Content-Type': 'application/json',
      ...(origin ? { Origin: origin } : {}),
    },
    body: JSON.stringify({
      email: input.email.trim(),
      subject: input.subject?.trim() || undefined,
      text_body: input.message.trim(),
      json_body: Object.keys(fields).length ? fields : undefined,
      analytics: {
        // The send's caps; a longer value would refuse the message.
        ...Object.fromEntries(
          Object.entries(visitor)
            .filter(([, value]) => typeof value === 'string')
            .map(([key, value]) => [key, (value as string).slice(0, 120)]),
        ),
        form_type: formType,
      },
    }),
  });
  // The contact route answers a refused or timed-out send either with an
  // error status or, in older versions, with HTTP 200 and `ok: false` plus
  // the platform's status. Either way the agent gets the platform's words.
  const body = (await response.json().catch(() => null)) as {
    ok?: unknown;
    status?: unknown;
    message?: unknown;
    error?: unknown;
    response?: { detail?: unknown };
  } | null;
  if (response.ok && body?.ok !== false) return { ok: true };
  const status =
    response.ok && typeof body?.status === 'number' && body.status >= 400
      ? body.status
      : response.ok
        ? 502
        : response.status;
  // The installed route forwards no idempotency key, so a resend after a
  // timeout can arrive twice, whatever the platform's own wording says.
  if (status === 504) return { ok: false, status, error: UNCONFIRMED };
  const reason = body?.message ?? body?.error ?? body?.response?.detail;
  const error =
    typeof reason === 'string' && reason
      ? reason
      : `The site could not send the message (HTTP ${status}).`;
  return { ok: false, status, error };
}
