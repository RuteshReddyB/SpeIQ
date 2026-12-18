// Behaviour contract for the ChatGPT Ads pixel loader the root layout inlines.
// The template ships no unit-test runner, so this is a self-contained script
// (run in CI by nextjs-template-code-quality.yml). Every case executes the exact
// string the layout puts into <script id="chatgpt-ads-pixel"> against a stub
// window and document, so a refactor that breaks it fails here and not in
// every visitor's browser.
//
// Run locally:
//   pnpm dlx tsx src/lib/chatgpt-ads-pixel.test.ts

import { chatGptAdsPixelScript } from './chatgpt-ads-pixel';

let failures = 0;

function check(name: string, actual: unknown, expected: unknown): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.error(
      `  FAIL ${name}\n        expected: ${e}\n        actual:   ${a}`,
    );
  }
}

type Call = unknown[];
type Relay = { url: string; init: { body: string; [k: string]: unknown } };
type Page = {
  calls: Call[];
  sdkSrc: string[];
  relays: Relay[];
  fire: (detail: unknown) => void;
  setCookie: (cookie: string) => void;
};

/**
 * Runs the loader on a stub page whose first <script> the SDK is inserted before.
 * `ids` are the event ids the browser's crypto hands out, in order.
 */
function load(
  script: string,
  cookie = '',
  ids: string[] = ['id-1', 'id-2'],
): Page {
  const calls: Call[] = [];
  const sdkSrc: string[] = [];
  const relays: Relay[] = [];
  const listeners: Record<string, ((e: unknown) => void)[]> = {};
  const anchor = {
    parentNode: {
      insertBefore: (node: { src?: string }) => {
        sdkSrc.push(node.src ?? '');
      },
    },
  };
  const doc = {
    cookie,
    getElementsByTagName: (name: string) => (name === 'script' ? [anchor] : []),
    createElement: () => ({}) as { src?: string },
  };
  const win: Record<string, unknown> = {
    crypto: { randomUUID: () => ids.shift() },
    location: { origin: 'https://shop.example.com', pathname: '/contact' },
    fetch: (url: string, init: Relay['init']) => {
      relays.push({ url, init });
      return Promise.resolve();
    },
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      (listeners[type] ??= []).push(fn);
    },
  };
  // The loader's snippet defines oaiq itself; record what reaches the queue.
  new Function('window', 'document', script)(win, doc);
  const page: Page = {
    calls,
    sdkSrc,
    relays,
    fire: (detail) =>
      (listeners['kite:goal'] ?? []).forEach((fn) => fn({ detail })),
    setCookie: (c) => {
      doc.cookie = c;
    },
  };
  Object.defineProperty(page, 'calls', {
    get: () =>
      ((win.oaiq as { q: unknown[][] } | undefined)?.q ?? []).map((args) =>
        Array.from(args as ArrayLike<unknown>),
      ),
  });
  return page;
}

const PIXEL = '7Sbrbngb7HXMvm4stP1QRZ';
const script = chatGptAdsPixelScript(PIXEL)!;

// The id gate: it lands inside a script.
for (const bad of [
  undefined,
  '',
  'has space',
  'a"; alert(1);//',
  '<script>',
  'x'.repeat(129),
]) {
  check(`refuses ${JSON.stringify(bad)}`, chatGptAdsPixelScript(bad), null);
}
check(
  'accepts the spec grammar',
  chatGptAdsPixelScript('Ab_9-z') !== null,
  true,
);

{
  const page = load(script);
  check('loads the SDK from OpenAI', page.sdkSrc, [
    'https://bzrcdn.openai.com/sdk/oaiq.min.js',
  ]);
  check('inits with the pixel id', page.calls, [['init', { pixelId: PIXEL }]]);
}

const cases: [string, string, Call][] = [
  [
    'signup',
    'registration_completed',
    [
      'measure',
      'registration_completed',
      { type: 'customer_action' },
      { event_id: 'id-1' },
    ],
  ],
  [
    'purchase',
    'order_created',
    ['measure', 'order_created', { type: 'contents' }, { event_id: 'id-1' }],
  ],
  ...['lead', 'inquiry', 'contact', 'quote', 'booking'].map(
    (goal): [string, string, Call] => [
      goal,
      'lead_created',
      [
        'measure',
        'lead_created',
        { type: 'customer_action' },
        { event_id: 'id-1' },
      ],
    ],
  ),
];
for (const [goal, event, call] of cases) {
  const page = load(script);
  page.fire({ goal_type: goal });
  check(`${goal} goal sends ${event} once`, page.calls.slice(1), [
    ['consent', true],
    call,
  ]);
  check(
    `${goal} goal is relayed once with the id the pixel got`,
    page.relays.map((r) => [r.url, JSON.parse(r.init.body)]),
    [
      [
        '/api/v1/kite-platform/chatgpt-ads/conversion',
        {
          goal_type: goal,
          event_id: 'id-1',
          source_url: 'https://shop.example.com/contact',
        },
      ],
    ],
  );
}

for (const goal of [
  'subscribe',
  'download',
  'donate',
  'other',
  'nope',
  undefined,
]) {
  const page = load(script);
  page.fire({ goal_type: goal });
  check(`${String(goal)} goal sends nothing`, page.calls.length, 1);
}
{
  const page = load(script);
  page.fire(undefined);
  page.fire({});
  check('a malformed goal event sends nothing', page.calls.length, 1);
  check('and relays nothing', page.relays.length, 0);
}
{
  const page = load(script);
  page.fire({ goal_type: 'constructor' });
  page.fire({ goal_type: '__proto__' });
  check(
    'a goal named like an object member sends nothing',
    page.calls.length,
    1,
  );
}

{
  const page = load(script, 'a=1; kite_consent=denied');
  check('a denied visitor loads nothing from OpenAI', page.sdkSrc, []);
  check('and sends nothing', page.calls, []);
  check('a denied visitor is never relayed', page.relays.length, 0);
  page.fire({ goal_type: 'signup' });
  check(
    'a denied visitor never sends a conversion or loads the SDK',
    page.calls.length === 0 &&
      page.sdkSrc.length === 0 &&
      page.relays.length === 0,
    true,
  );
  page.setCookie('a=1');
  page.fire({ goal_type: 'signup' });
  check('a visitor who then grants consent loads the SDK', page.sdkSrc, [
    'https://bzrcdn.openai.com/sdk/oaiq.min.js',
  ]);
  check('and is measured after init', page.calls, [
    ['init', { pixelId: PIXEL }],
    ['consent', true],
    [
      'measure',
      'registration_completed',
      { type: 'customer_action' },
      { event_id: 'id-1' },
    ],
  ]);
  page.setCookie('a=1; kite_consent=denied');
  page.fire({ goal_type: 'signup' });
  check(
    'consent withdrawn mid-session stops further conversions and switches the pixel off',
    page.calls.slice(3),
    [['consent', false]],
  );
}

{
  const page = load(script, 'a=1; __oppref=op%20ref; __obref=ob-1');
  page.fire({ goal_type: 'signup' });
  check(
    'the pixel references ride the relay',
    JSON.parse(page.relays[0].init.body),
    {
      goal_type: 'signup',
      event_id: 'id-1',
      source_url: 'https://shop.example.com/contact',
      oppref: 'op ref',
      obref: 'ob-1',
    },
  );
  page.fire({ goal_type: 'lead' });
  check(
    'every goal gets its own id',
    page.relays.map((r) => JSON.parse(r.init.body).event_id),
    ['id-1', 'id-2'],
  );
  check(
    'the pixel and the relay share each id',
    page.calls
      .filter((c) => c[0] === 'measure')
      .map((c) => (c[3] as { event_id: string }).event_id),
    ['id-1', 'id-2'],
  );
}
{
  // crypto.randomUUID() returns undefined here: the fallback must still be a usable id.
  const noCrypto = load(
    script.replace('w.crypto.randomUUID()', 'undefined.x'),
    '',
    [],
  );
  noCrypto.fire({ goal_type: 'lead' });
  const id = JSON.parse(noCrypto.relays[0].init.body).event_id as string;
  check(
    'without crypto the id still fits the grammar',
    /^[A-Za-z0-9_-]{8,128}$/.test(id),
    true,
  );
  check('and is the id the pixel got', (noCrypto.calls[2] as unknown[])[3], {
    event_id: id,
  });
}

if (failures) {
  console.error(`${failures} chatgpt-ads-pixel contract failure(s)`);
  process.exit(1);
}
console.log('chatgpt-ads-pixel contract OK');
