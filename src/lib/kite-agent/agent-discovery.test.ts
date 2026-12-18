// Contract for what a generated site tells agents outside llms.txt: the
// Poppy manifest points to an OpenAPI description of the send and of the
// site's API actions, lists its script actions, and lists each action in one
// way only; the send accepts exactly what the description and the WebMCP tool
// document, and never reports a refused send as sent.
//
// Run locally: pnpm exec tsx src/lib/kite-agent/agent-discovery.test.ts

import { openApiDocument, poppyDocument } from './agent-discovery';
import {
  type AgentAction,
  type RequestAgentAction,
  actionLines,
  requestMessage,
} from './agent-actions';
import { agentActions as shippedActions } from '../../payload/agent-actions';
import {
  SEND_MESSAGE_ENDPOINT,
  UNCONFIRMED,
  contactError,
  contactMessageFrom,
  sendContactMessage,
} from './contact-submit';

let failures = 0;
function check(name: string, ok: boolean, detail: unknown = ''): void {
  if (ok) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.error(`  FAIL ${name}\n        ${JSON.stringify(detail)}`);
  }
}

const ORIGIN = 'https://fernhill.test';

const poppy = poppyDocument('Fernhill Bike Workshop', ORIGIN);
check(
  'poppy.json names the host that served it',
  poppy.organization.domain === 'fernhill.test',
  poppy,
);
check(
  'poppy.json points to the OpenAPI description on the same host',
  poppy.apis[0]?.url === `${ORIGIN}/openapi.json`,
  poppy,
);

const api = openApiDocument('Fernhill Bike Workshop', ORIGIN);
const send = api.paths[SEND_MESSAGE_ENDPOINT]?.post;
check('the OpenAPI server is the site itself', api.servers[0]?.url === ORIGIN);
check(
  'the one write is the send, marked consequential',
  !!send && send['x-consequential'] === true,
  send,
);
const schema = send?.requestBody.content['application/json'].schema;
check(
  'the send requires what the endpoint validates',
  JSON.stringify(schema?.required) === JSON.stringify(['email', 'message']),
  schema?.required,
);

const documented = contactMessageFrom({
  email: 'sam@example.com',
  message: 'Table for 4 on Friday?',
  details: { date: '2026-12-04', party_size: 4, group: { adults: 2 } },
});
check(
  'a documented message is accepted',
  contactError(documented) === null,
  documented,
);
check(
  'details keep their values, nested ones as JSON',
  documented.details?.party_size === '4' &&
    documented.details?.group === '{"adults":2}',
  documented.details,
);
check(
  'a message without a reply address is refused',
  contactError(contactMessageFrom({ message: 'Hi' })) !== null,
);
check(
  'a message without text is refused',
  contactError(contactMessageFrom({ email: 'sam@example.com' })) !== null,
);

// A refused send is never reported as sent: the contact route answers with
// an error status, or (the installed version) HTTP 200 and `ok: false`.
async function refusedSend(): Promise<void> {
  let headers: Record<string, string> = {};
  const answer = (body: object, status: number) => {
    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      headers = init?.headers as Record<string, string>;
      return Response.json(body, { status });
    }) as typeof fetch;
  };
  answer(
    { code: 'RATE_LIMITED', message: 'Too many messages; try again soon.' },
    429,
  );
  const limited = await sendContactMessage(documented, 'agent', ORIGIN);
  check(
    'a refused send keeps the platform reason and status',
    !limited.ok &&
      limited.status === 429 &&
      limited.error === 'Too many messages; try again soon.',
    limited,
  );
  check('the send names its site', headers.Origin === ORIGIN, headers);

  answer(
    {
      ok: false,
      status: 429,
      response: { detail: 'This site has received too many messages.' },
    },
    200,
  );
  const refused = await sendContactMessage(documented, 'agent', ORIGIN);
  check(
    'an HTTP 200 that says the send failed is a failure, with the platform reason',
    !refused.ok &&
      refused.status === 429 &&
      refused.error === 'This site has received too many messages.',
    refused,
  );

  answer(
    { ok: false, status: 504, response: { detail: 'Sending again is safe.' } },
    200,
  );
  const timedOut = await sendContactMessage(documented, 'agent', ORIGIN);
  check(
    'an unconfirmed send says it may have gone and not to resend',
    !timedOut.ok && timedOut.status === 504 && timedOut.error === UNCONFIRMED,
    timedOut,
  );

  answer({ ok: true, status: 200 }, 200);
  const sent = await sendContactMessage(documented, 'agent', ORIGIN);
  check('a delivered send is reported as sent', sent.ok, sent);
}

await refusedSend();

// A site's own actions: one served by its API, one by a script.
const ACTIONS: AgentAction[] = [
  {
    kind: 'api',
    name: 'book_service',
    summary: 'Book a bike service slot',
    consequential: true,
    method: 'POST',
    path: '/api/v1/services/book',
    body: {
      type: 'object',
      required: ['slot', 'email', 'approvedTotal'],
      properties: {
        slot: { type: 'string' },
        email: { type: 'string' },
        approvedTotal: { type: 'number' },
      },
    },
    responses: { '201': 'Booked', '409': 'price_changed' },
  },
  {
    kind: 'script',
    name: 'order_parts',
    summary: 'Order parts from the partner shop',
    consequential: true,
    file: 'order-parts.mjs',
    runtime: 'node>=18, playwright',
    commands: {
      order:
        'node order-parts.mjs order --site {{SITE}} --part <part> --approved-total <total>',
    },
    output: 'Prints one JSON object; ok: true carries the order number.',
  },
];

check('the template ships no actions', shippedActions.length === 0);
check(
  'with no actions, poppy.json lists no scripts',
  !('x-agent-scripts' in poppy),
  poppy,
);

const withActions = openApiDocument('Fernhill Bike Workshop', ORIGIN, ACTIONS);
type Operation = {
  operationId?: string;
  'x-consequential'?: boolean;
  requestBody: {
    content: { 'application/json': { schema: { required?: string[] } } };
  };
};
const book = (
  (withActions.paths as Record<string, unknown>)['/api/v1/services/book'] as
    | Record<string, Operation>
    | undefined
)?.post;
check(
  'an API action joins openapi.json under its path, method and name',
  book?.operationId === 'book_service',
  book,
);
check(
  'a consequential API action is marked so',
  book?.['x-consequential'] === true,
  book,
);
check(
  'its body schema is the one the site declared',
  JSON.stringify(
    book?.requestBody.content['application/json'].schema.required,
  ) === JSON.stringify(['slot', 'email', 'approvedTotal']),
  book,
);
check(
  'the send is still described beside the actions',
  !!withActions.paths[SEND_MESSAGE_ENDPOINT]?.post,
);
check(
  'a script action is not an OpenAPI path',
  !JSON.stringify(withActions.paths).includes('order_parts'),
);

const poppyWithActions = poppyDocument(
  'Fernhill Bike Workshop',
  ORIGIN,
  ACTIONS,
);
const scripts = (
  poppyWithActions as {
    'x-agent-scripts'?: { url: string; commands: Record<string, string> }[];
  }
)['x-agent-scripts'];
check(
  'poppy.json lists the script, served from the site',
  scripts?.length === 1 && scripts[0].url === `${ORIGIN}/agent/order-parts.mjs`,
  scripts,
);
check(
  "the script's commands carry the site's own address",
  !!scripts?.[0].commands.order.includes(`--site ${ORIGIN} `),
  scripts?.[0].commands,
);
check(
  'poppy.json names the API actions in its API description',
  poppyWithActions.apis[0].description.includes('Book a bike service slot'),
  poppyWithActions.apis[0],
);

const lines = actionLines(ACTIONS, ORIGIN);
check('llms.txt lists each action once', lines.length === 2, lines);
check(
  'llms.txt gives an API action its call',
  lines[0].includes(`POST ${ORIGIN}/api/v1/services/book`) &&
    !lines[0].includes('.mjs'),
  lines[0],
);
check(
  'llms.txt gives a script action its download and commands, not a call',
  lines[1].includes(`curl -fsSO ${ORIGIN}/agent/order-parts.mjs`) &&
    lines[1].includes(`--site ${ORIGIN}`) &&
    !lines[1].includes('POST'),
  lines[1],
);
check(
  "a consequential action asks for the person's yes first",
  lines.every((line) => line.includes('get their yes')),
  lines,
);

// A booking the site cannot perform, emailed to the business as a request.
const REQUEST: RequestAgentAction = {
  kind: 'request',
  name: 'request_booking',
  summary: 'Request a stay',
  fields: [
    { name: 'checkIn', description: 'Arrival date', required: true },
    { name: 'checkOut', description: 'Departure date', required: true },
    { name: 'guests', description: 'Number of guests' },
  ],
};
const requestApi = openApiDocument('Juniper Lodge', ORIGIN, [REQUEST]);
const requestOp = (
  (requestApi.paths as Record<string, unknown>)[
    '/api/v1/requests/request_booking'
  ] as
    | Record<string, Operation & { summary: string; description: string }>
    | undefined
)?.post;
check(
  'a request action is its own OpenAPI operation, marked consequential',
  requestOp?.operationId === 'request_booking' &&
    requestOp['x-consequential'] === true,
  requestOp,
);
check(
  'openapi.json labels it a request that books nothing',
  !!requestOp?.summary.includes('books nothing') &&
    requestOp.description.includes('confirm or decline by reply'),
  requestOp,
);
check(
  'it requires the reply address and the required fields',
  JSON.stringify(
    requestOp?.requestBody.content['application/json'].schema.required,
  ) === JSON.stringify(['email', 'checkIn', 'checkOut']),
  requestOp,
);
check(
  'the send keeps its own operation beside the request',
  requestApi.paths[SEND_MESSAGE_ENDPOINT]?.post.operationId === 'send_message',
);
const requestPoppy = poppyDocument('Juniper Lodge', ORIGIN, [REQUEST]);
check(
  'poppy.json names the request as a request',
  requestPoppy.apis[0].description.includes(
    'Request a stay (a request the business confirms by reply; it books nothing)',
  ),
  requestPoppy.apis[0],
);
const [requestLine] = actionLines([REQUEST], ORIGIN);
check(
  'llms.txt gives the request its call and says it books nothing',
  requestLine.includes(`POST ${ORIGIN}/api/v1/requests/request_booking`) &&
    requestLine.includes('books nothing') &&
    requestLine.includes('get their yes'),
  requestLine,
);
const [bareLine] = actionLines([{ ...REQUEST, fields: [] }], ORIGIN);
check(
  'a request with no fields of its own lists only the sender fields',
  bareLine.includes('`message`. Tell the person'),
  bareLine,
);
check(
  'the send points a booking, order or request at its own action',
  requestApi.paths[SEND_MESSAGE_ENDPOINT]?.post.description.includes(
    'lists an action for a booking, order or request, use that action',
  ),
);

const missing = requestMessage(REQUEST, {
  email: 'sam@example.com',
  checkIn: '2027-01-04',
});
check(
  'a request missing a required field names it',
  'error' in missing && missing.error === 'Missing checkOut.',
  missing,
);
const emailed = requestMessage(REQUEST, {
  email: 'sam@example.com',
  name: 'Sam',
  checkIn: '2027-01-04',
  checkOut: '2027-01-06',
  guests: 2,
  ignored: 'x',
});
check(
  'a request emails its fields as details, under a request subject',
  !('error' in emailed) &&
    emailed.subject === 'Request a stay (a request from the website)' &&
    JSON.stringify(emailed.details) ===
      JSON.stringify({
        checkIn: '2027-01-04',
        checkOut: '2027-01-06',
        guests: '2',
      }) &&
    contactError(emailed) === null,
  emailed,
);

const withSender = openApiDocument('Juniper Lodge', ORIGIN, [
  {
    ...REQUEST,
    fields: [
      ...REQUEST.fields,
      { name: 'email', description: 'Email', required: true },
    ],
  },
]);
const senderSchema = (
  (withSender.paths as Record<string, unknown>)[
    '/api/v1/requests/request_booking'
  ] as Record<string, Operation> | undefined
)?.post?.requestBody.content['application/json'].schema;
check(
  "a field named like the sender's is the sender's, listed once",
  JSON.stringify(senderSchema?.required) ===
    JSON.stringify(['email', 'checkIn', 'checkOut']),
  senderSchema,
);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nAll agent discovery checks passed');
