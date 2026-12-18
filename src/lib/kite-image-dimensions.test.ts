// Contract for the header logo's size lookup (lib/kite-image-dimensions.ts):
// the CDN's answer gives the logo both dimensions, and a slow, failing or
// off-CDN lookup never holds the page — it renders without dimensions, as a
// logo did before.
//
// Self-contained tsx script (the template ships no unit-test runner), run in
// CI by nextjs-template-code-quality.yml. Exits non-zero on any failure.
//
// Run locally: pnpm exec tsx src/lib/kite-image-dimensions.test.ts

import {
  cdnImageDimensions,
  dimensionsFromInfo,
  scaleToHeight,
} from './kite-image-dimensions';

let failures = 0;
function check(name: string, condition: boolean, detail = ''): void {
  if (condition) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.error(`  FAIL ${name}${detail ? `\n        ${detail}` : ''}`);
  }
}

const LOGO =
  'https://static.kite.ai/image/upload/e_trim/v1794415972/app/x/brand-mark.png';
const realFetch = globalThis.fetch;
const asked: string[] = [];

function answer(respond: () => Promise<Response>): void {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    asked.push(String(input));
    return respond();
  }) as typeof fetch;
}

async function main(): Promise<void> {
  answer(async () =>
    Response.json({ output: { width: 867, height: 859, format: 'png' } }),
  );
  const size = await cdnImageDimensions(LOGO);
  check(
    "the CDN's answer is the logo's size, asked of the logo's own transform",
    JSON.stringify(size) === JSON.stringify({ width: 867, height: 859 }) &&
      asked.at(-1) ===
        'https://static.kite.ai/image/upload/e_trim/fl_getinfo/v1794415972/app/x/brand-mark.png',
    `${JSON.stringify(size)} from ${asked.at(-1)}`,
  );

  answer(() => new Promise<Response>(() => {}));
  const started = Date.now();
  const stalled = await cdnImageDimensions(LOGO, 50);
  const waited = Date.now() - started;
  check(
    'a stalled CDN holds the render no longer than the wait, then gives no size',
    stalled === null && waited < 1_000,
    `${JSON.stringify(stalled)} after ${waited} ms`,
  );

  answer(async () => new Response('busy', { status: 503 }));
  check(
    'a failed lookup gives no size',
    (await cdnImageDimensions(LOGO)) === null,
  );

  const before = asked.length;
  check(
    'a logo off the CDN is not looked up',
    (await cdnImageDimensions('/images/logo.png')) === null &&
      asked.length === before,
  );

  check(
    'only whole positive pixel sizes are read from the answer',
    dimensionsFromInfo({ output: { width: 0, height: 10 } }) === null &&
      dimensionsFromInfo({ output: { width: 1.5, height: 10 } }) === null &&
      dimensionsFromInfo({ input: { width: 10, height: 10 } }) === null &&
      dimensionsFromInfo('nope') === null,
  );

  check(
    'a 28 px tall logo keeps its ratio',
    JSON.stringify(scaleToHeight({ width: 867, height: 859 }, 28)) ===
      JSON.stringify({ width: 28, height: 28 }) &&
      JSON.stringify(scaleToHeight({ width: 400, height: 100 }, 28)) ===
        JSON.stringify({ width: 112, height: 28 }),
  );

  globalThis.fetch = realFetch;
  if (failures) {
    console.error(`\n${failures} logo size check(s) failed`);
    process.exit(1);
  }
  console.log('\nlogo size contract OK');
}

void main();
