import {
  RETRY_AFTER_SECONDS,
  contactError,
  contactMessageFrom,
  sendContactMessage,
} from '../../../../../lib/kite-agent/contact-submit';

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== 'object')
    return Response.json(
      { ok: false, error: 'Send a JSON object.' },
      { status: 400 },
    );
  const message = contactMessageFrom(body as Record<string, unknown>);
  const invalid = contactError(message);
  if (invalid)
    return Response.json({ ok: false, error: invalid }, { status: 400 });
  const sent = await sendContactMessage(
    message,
    'agent',
    new URL(request.url).origin,
  );
  return sent.ok
    ? Response.json({ ok: true })
    : Response.json(
        { ok: false, error: sent.error },
        {
          status: sent.status || 502,
          headers:
            sent.status === 429
              ? { 'Retry-After': String(RETRY_AFTER_SECONDS) }
              : undefined,
        },
      );
}
