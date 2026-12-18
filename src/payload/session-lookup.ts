// Turns a failed session lookup into a 503 instead of an anonymous request.
//
// Payload runs auth strategies inside `executeAuthStrategies`, which logs and
// swallows anything a strategy throws and carries on with `user: null`. When
// the `platform-token` strategy's user lookup fails because the database is
// unreachable, Payload therefore serves the request as anonymous: `/access`
// lists only `users` and content reads return 403, which looks to Kite like a
// site with nothing to edit. The strategy records the failure here, and the
// CMS API route answers 503 so the caller retries or reports an outage.

import { AsyncLocalStorage } from 'node:async_hooks';

type LookupState = { failed: boolean };

const lookupState = new AsyncLocalStorage<LookupState>();

export function recordSessionLookupFailure(): void {
  const state = lookupState.getStore();
  if (state) state.failed = true;
}

export function sessionLookupUnavailableResponse(): Response {
  return Response.json(
    {
      errors: [
        {
          message:
            'The site database could not be reached to check the session. Try again shortly.',
        },
      ],
    },
    { status: 503, headers: { 'Retry-After': '5' } },
  );
}

export function failWhenSessionLookupFails<Rest extends unknown[]>(
  handler: (request: Request, ...rest: Rest) => Promise<Response>,
): (request: Request, ...rest: Rest) => Promise<Response> {
  return (request, ...rest) => {
    const state: LookupState = { failed: false };
    return lookupState.run(state, async () => {
      const response = await handler(request, ...rest);
      return state.failed ? sessionLookupUnavailableResponse() : response;
    });
  };
}
