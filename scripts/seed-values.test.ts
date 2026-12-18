// Contract for the values the seed hands Payload: a null where the schema has
// a group, an array or a blocks list becomes the value that clears it (each
// group field null, an empty list) instead of failing the whole seed, a null
// row inside a list is dropped, and every other value is kept as written.
// scripts/seed-nulls.e2e.test.ts proves the clear against real Postgres.
//
// Run locally: pnpm exec tsx scripts/seed-values.test.ts

import type { Field } from 'payload';
import { clearNulls, withinTimeLimit } from './seed-values';

let failures = 0;

function check(name: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.error(`  FAIL ${name}${detail ? `\n        ${detail}` : ''}`);
  }
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

const fields = [
  { name: 'title', type: 'text' },
  { name: 'image', type: 'upload', relationTo: 'media' },
  {
    name: 'contact',
    type: 'group',
    fields: [{ name: 'email', type: 'email' }],
  },
  {
    name: 'stats',
    type: 'array',
    fields: [
      { name: 'label', type: 'text' },
      { name: 'links', type: 'array', fields: [{ name: 'url', type: 'text' }] },
    ],
  },
  {
    type: 'row',
    fields: [{ name: 'badges', type: 'array', fields: [] }],
  },
  {
    type: 'tabs',
    tabs: [
      {
        name: 'seo',
        fields: [{ name: 'keywords', type: 'array', fields: [] }],
      },
    ],
  },
  {
    name: 'layout',
    type: 'blocks',
    blocks: [
      {
        slug: 'cta',
        fields: [
          {
            name: 'buttons',
            type: 'array',
            fields: [{ name: 'label', type: 'text' }],
          },
        ],
      },
    ],
  },
] as unknown as Field[];

console.log('seed-values');

{
  const doc: Record<string, unknown> = {
    slug: 'home',
    stats: null,
    layout: null,
  };
  clearNulls(fields, doc);
  check(
    'a null array or blocks list becomes an empty list, which clears its rows',
    same(doc, { slug: 'home', stats: [], layout: [] }),
    JSON.stringify(doc),
  );
}

{
  const doc: Record<string, unknown> = { slug: 'contact', contact: null };
  clearNulls(fields, doc);
  check(
    'a null group becomes the group with each field null, so the write clears it',
    same(doc, { slug: 'contact', contact: { email: null } }),
    JSON.stringify(doc),
  );
}

{
  const doc: Record<string, unknown> = { slug: 'about', seo: null };
  clearNulls(fields, doc);
  check(
    'a null named tab clears each field, with its lists emptied',
    same(doc, { slug: 'about', seo: { keywords: [] } }),
    JSON.stringify(doc),
  );
}

{
  const doc: Record<string, unknown> = {
    slug: 'home',
    stats: [null, { label: 'Clients', links: [null, { url: '/a' }] }, null],
    badges: null,
    seo: { keywords: null },
    layout: [null, { blockType: 'cta', buttons: null }],
  };
  clearNulls(fields, doc);
  check(
    'null rows are dropped and null lists emptied at every depth: rows, named tabs, array items and blocks',
    same(doc, {
      slug: 'home',
      stats: [{ label: 'Clients', links: [{ url: '/a' }] }],
      badges: [],
      seo: { keywords: [] },
      layout: [{ blockType: 'cta', buttons: [] }],
    }),
    JSON.stringify(doc),
  );
}

{
  const doc: Record<string, unknown> = {
    slug: 'about',
    title: null,
    image: null,
    unknownField: null,
    contact: { email: null },
  };
  const before = JSON.stringify(doc);
  clearNulls(fields, doc);
  check(
    'a null Payload accepts (text, upload, a field inside a group) is kept',
    JSON.stringify(doc) === before,
    JSON.stringify(doc),
  );
}

{
  const doc: Record<string, unknown> = { slug: 'home' };
  clearNulls(fields, doc);
  check(
    'a field the document leaves out stays out, so Payload keeps its stored value',
    same(doc, { slug: 'home' }),
    JSON.stringify(doc),
  );
}

// withinTimeLimit: the never-fatal last seed step must not hold the seed.
await (async () => {
  const done = await withinTimeLimit(Promise.resolve('x'), 200);
  check(
    'work that ends in time reports done',
    done.outcome === 'done',
    JSON.stringify(done),
  );

  const failed = await withinTimeLimit(Promise.reject(new Error('boom')), 200);
  check(
    'work that throws in time reports failed with the error',
    failed.outcome === 'failed' && (failed.error as Error).message === 'boom',
    JSON.stringify(failed),
  );

  let lateReject: (e: Error) => void = () => {};
  const hanging = new Promise((_, reject) => {
    lateReject = reject;
  });
  const t0 = Date.now();
  const timedOut = await withinTimeLimit(hanging, 50);
  const waited = Date.now() - t0;
  check(
    'work that hangs reports timeout after the limit, not later',
    timedOut.outcome === 'timeout' && waited >= 45 && waited < 1000,
    `${JSON.stringify(timedOut)} waited=${waited}`,
  );

  let unhandled = false;
  const onUnhandled = () => {
    unhandled = true;
  };
  process.on('unhandledRejection', onUnhandled);
  lateReject(new Error('late'));
  await new Promise((r) => setTimeout(r, 20));
  process.off('unhandledRejection', onUnhandled);
  check(
    'a rejection after the limit is not an unhandled rejection',
    !unhandled,
  );
})();

if (failures > 0) {
  console.error(`\n${failures} failed`);
  process.exit(1);
}
console.log('\nall passed');
