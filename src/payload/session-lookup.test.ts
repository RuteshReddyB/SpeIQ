// Contract for the `platform-token` strategy when the database is down. A
// valid session whose user lookup fails must make the CMS API answer 503, not
// run as an anonymous request (which Kite reads as "nothing to edit"). An
// absent or invalid session, or a lookup that finds no user, still resolves
// to `{ user: null }` and the response passes through. Runs the strategy
// through Payload's own `executeAuthStrategies`, which swallows strategy
// errors. The template ships no unit-test runner, so this is a self-contained
// tsx script (run in CI by nextjs-template-code-quality.yml).
//
// Run locally: pnpm exec tsx src/payload/session-lookup.test.ts

import { executeAuthStrategies, type Payload } from 'payload';
import { Users } from './collections/Users';
import { CMS_SESSION_COOKIE, mintSessionToken } from './platform-token';
import { failWhenSessionLookupFails } from './session-lookup';

const SECRET = 'a'.repeat(64);
process.env.PAYLOAD_SECRET = SECRET;

let failures = 0;
function check(name: string, condition: boolean, detail = ''): void {
  if (condition) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.error(`  FAIL ${name}${detail ? `\n        ${detail}` : ''}`);
  }
}

const strategies = (Users.auth as { strategies: unknown[] }).strategies;
const ADMIN = { id: 1, email: 'admin@site.test' };

function fakePayload(find: () => Promise<unknown>): Payload {
  const silent = () => undefined;
  return {
    authStrategies: strategies,
    config: { loggingLevels: {} },
    logger: { error: silent, warn: silent, info: silent },
    find,
  } as unknown as Payload;
}

// Stands in for Payload's REST handler: resolve the user through the auth
// strategies, then answer the way Payload does for an anonymous caller.
function restHandler(payload: Payload) {
  return async (request: Request): Promise<Response> => {
    const { user } = await executeAuthStrategies({
      headers: request.headers,
      payload,
    } as Parameters<typeof executeAuthStrategies>[0]);
    return user
      ? Response.json({ docs: [{ id: 'home' }] })
      : Response.json({ errors: [{ message: 'Forbidden' }] }, { status: 403 });
  };
}

function request(cookie?: string): Request {
  const headers = new Headers();
  if (cookie) headers.set('cookie', `${CMS_SESSION_COOKIE}=${cookie}`);
  return new Request('https://site.test/cms-api/pages', { headers });
}

const session = mintSessionToken(SECRET, 'app-123', 900)!;
const dbDown = () =>
  Promise.reject(
    Object.assign(new Error('Connection terminated unexpectedly'), {}),
  );

{
  const handler = failWhenSessionLookupFails(restHandler(fakePayload(dbDown)));
  const response = await handler(request(session));
  check(
    'valid session + database down: 503, not an anonymous 403',
    response.status === 503,
    `status=${response.status}`,
  );
  check(
    'valid session + database down: tells the caller when to retry',
    response.headers.get('retry-after') !== null,
  );
}
{
  // Without the route wrapper Payload still serves the request anonymously:
  // this is the failure the wrapper exists to catch.
  const response = await restHandler(fakePayload(dbDown))(request(session));
  check(
    'unwrapped handler shows the anonymous fallback',
    response.status === 403,
  );
}
{
  const handler = failWhenSessionLookupFails(
    restHandler(fakePayload(async () => ({ docs: [ADMIN] }))),
  );
  const response = await handler(request(session));
  check('valid session + database up: authenticated', response.status === 200);
}
{
  let finds = 0;
  const handler = failWhenSessionLookupFails(
    restHandler(
      fakePayload(async () => {
        finds++;
        return dbDown();
      }),
    ),
  );
  const none = await handler(request());
  check('no session cookie: anonymous, not 503', none.status === 403);
  const forged = await handler(request(`${session.slice(0, -4)}AAAA`));
  check('invalid session cookie: anonymous, not 503', forged.status === 403);
  check('an invalid or absent session never reaches the database', finds === 0);
}
{
  const handler = failWhenSessionLookupFails(
    restHandler(fakePayload(async () => ({ docs: [] }))),
  );
  const response = await handler(request(session));
  check(
    'valid session + no admin user: anonymous, not 503',
    response.status === 403,
  );
}
{
  // One failed request must not leak its failure into the next one.
  let down = true;
  const handler = failWhenSessionLookupFails(
    restHandler(fakePayload(async () => (down ? dbDown() : { docs: [ADMIN] }))),
  );
  const first = await handler(request(session));
  down = false;
  const second = await handler(request(session));
  check(
    'a later request after recovery is authenticated',
    first.status === 503 && second.status === 200,
    `first=${first.status} second=${second.status}`,
  );
}

if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nall session-lookup checks passed');
