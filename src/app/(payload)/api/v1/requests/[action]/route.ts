import { agentActions } from '../../../../../../payload/agent-actions';
import {
  type RequestAgentAction,
  requestMessage,
} from '../../../../../../lib/kite-agent/agent-actions';
import {
  RETRY_AFTER_SECONDS,
  contactError,
  sendContactMessage,
} from '../../../../../../lib/kite-agent/contact-submit';

// A request action the site lists: emailed to the business through the same
// send as `send_message`, answered as a request, never as a booking.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ action: string }> },
) {
  const { action: name } = await params;
  const action = agentActions.find(
    (a): a is RequestAgentAction => a.kind === 'request' && a.name === name,
  );
  if (!action)
    return Response.json(
      { ok: false, error: 'No such request on this site; see /llms.txt.' },
      { status: 404 },
    );
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== 'object')
    return Response.json(
      { ok: false, error: 'Send a JSON object.' },
      { status: 400 },
    );
  const message = requestMessage(action, body as Record<string, unknown>);
  if ('error' in message)
    return Response.json({ ok: false, error: message.error }, { status: 400 });
  const invalid = contactError(message);
  if (invalid)
    return Response.json({ ok: false, error: invalid }, { status: 400 });
  const sent = await sendContactMessage(
    message,
    'agent',
    new URL(request.url).origin,
  );
  return sent.ok
    ? Response.json({
        ok: true,
        booked: false,
        status: 'requested',
        note: `Sent as a request. Nothing is booked until the business confirms by reply to ${message.email}.`,
      })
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
