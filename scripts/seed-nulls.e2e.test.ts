// End-to-end contract for scripts/seed-payload.ts on real Postgres: a manifest
// that writes null for a group (`contact`, `footer`, a page's `seo`) or a list
// (`navItems`) seeds, and the null clears that field. Payload's hooks read a
// group's fields off it and the Postgres adapter looks for `$push` in a list,
// so a null reaching `updateGlobal` failed the whole design iteration. A null
// row inside a list is dropped. A field the manifest leaves out keeps its
// stored value.
//
// Needs `APP_DATABASE_URL` naming a Postgres SERVER where this user may create
// databases (the script makes its own and drops it) and `PAYLOAD_SECRET`
// (32+ characters).
//
// Run locally:
//   APP_DATABASE_URL=postgres://postgres@127.0.0.1:5432/postgres \
//   PAYLOAD_SECRET=<32+ chars> pnpm exec tsx scripts/seed-nulls.e2e.test.ts

import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TSX = path.join(ROOT, 'node_modules', '.bin', 'tsx');

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`${name} is required (see the header of this script)`);
    process.exit(2);
  }
  return value;
}

const SERVER_URL = requireEnv('APP_DATABASE_URL');
const SECRET = requireEnv('PAYLOAD_SECRET');
const DATABASE = `seed_nulls_${crypto.randomBytes(4).toString('hex')}`;
const url = new URL(SERVER_URL);
url.pathname = `/${DATABASE}`;
const DATABASE_URL = url.toString();
const SCHEMA = 'payload_iter1';

async function query<T extends pg.QueryResultRow>(
  connectionString: string,
  text: string,
): Promise<T[]> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    return (await client.query<T>(text)).rows;
  } finally {
    await client.end();
  }
}

function scriptEnv(extra: Record<string, string> = {}) {
  const env: Record<string, string> = {
    APP_DATABASE_URL: DATABASE_URL,
    PAYLOAD_SECRET: SECRET,
    PAYLOAD_SCHEMA: SCHEMA,
    NODE_ENV: 'development',
    // A dev boot regenerates the types file; keep the checkout as it is.
    PAYLOAD_TS_OUTPUT_PATH: path.join(os.tmpdir(), `${DATABASE}-types.ts`),
    ...extra,
  };
  for (const key of ['PATH', 'HOME', 'TMPDIR', 'LANG', 'CI']) {
    const value = process.env[key];
    if (value !== undefined) env[key] = value;
  }
  return env as NodeJS.ProcessEnv;
}

// As payload_steps runs it: the schema already made, push off.
function seed(manifest: unknown) {
  const file = path.join(
    os.tmpdir(),
    `${DATABASE}-${crypto.randomBytes(4).toString('hex')}.json`,
  );
  fs.writeFileSync(file, JSON.stringify(manifest));
  const runSeed = () =>
    spawnSync(TSX, ['scripts/seed-payload.ts', file], {
      cwd: ROOT,
      env: scriptEnv({ PAYLOAD_MIGRATING: 'true' }),
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'utf8',
    });
  try {
    let run = runSeed();
    // tsx can exit 0 before the script ran (payload_scripts.py); run it again.
    for (
      let attempt = 1;
      attempt < 3 &&
      run.status === 0 &&
      !run.stdout.includes(`seed complete: ${SCHEMA}`);
      attempt++
    ) {
      run = runSeed();
    }
    return {
      ok: run.status === 0 && run.stdout.includes(`seed complete: ${SCHEMA}`),
      output: run.stdout + run.stderr,
    };
  } finally {
    fs.rmSync(file, { force: true });
  }
}

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok   ${name}`);
    return;
  }
  failures++;
  console.error(
    `  FAIL ${name}\n${detail.trim().split('\n').slice(-30).join('\n')}`,
  );
}

type Settings = {
  brand_name: string;
  colors_primary: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  footer_tagline: string | null;
  nav_items: number;
  footer_links: number;
};

async function settings(): Promise<Settings> {
  const [row] = await query<Settings>(
    DATABASE_URL,
    `SELECT s.brand_name, s.colors_primary, s.contact_email, s.contact_phone,
            s.footer_tagline,
            (SELECT count(*)::int FROM "${SCHEMA}".site_settings_nav_items) AS nav_items,
            (SELECT count(*)::int FROM "${SCHEMA}".site_settings_footer_links) AS footer_links
       FROM "${SCHEMA}".site_settings s`,
  );
  return row;
}

async function seoTitle(slug: string): Promise<string | null | undefined> {
  const rows = await query<{ seo_title: string | null }>(
    DATABASE_URL,
    `SELECT seo_title FROM "${SCHEMA}".pages WHERE slug = '${slug}'`,
  );
  return rows[0]?.seo_title;
}

async function main(): Promise<void> {
  const made = spawnSync(TSX, ['scripts/create-schema.ts'], {
    cwd: ROOT,
    env: scriptEnv(),
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
  });
  if (!made.stdout.includes(`schema ${SCHEMA} is ready`)) {
    throw new Error(`create-schema failed:\n${made.stdout}${made.stderr}`);
  }

  // A null on a site that has nothing stored yet, as a design's first seed.
  const fresh = seed({
    siteSettings: { brandName: 'Acme', contact: null, navItems: null },
    pages: [{ slug: 'home', title: 'Home', seo: null }],
  });
  check(
    'first seed with null group and list: completes',
    fresh.ok,
    fresh.output,
  );

  const full = seed({
    siteSettings: {
      brandName: 'Acme',
      colors: { primary: '#123456' },
      contact: { email: 'hello@acme.test', phone: '555' },
      footer: { tagline: 'Since 1999', links: [{ label: 'A', href: '/a' }] },
      navItems: [{ label: 'Home', href: '/' }],
    },
    pages: [{ slug: 'home', title: 'Home', seo: { title: 'Acme home' } }],
  });
  check('seed with every field set: completes', full.ok, full.output);
  const before = await settings();
  check(
    'seed with every field set: stores them',
    before?.contact_email === 'hello@acme.test' &&
      before.footer_tagline === 'Since 1999' &&
      before.nav_items === 1 &&
      before.footer_links === 1,
    JSON.stringify(before),
  );

  const cleared = seed({
    siteSettings: {
      brandName: 'Acme',
      contact: null,
      footer: null,
      navItems: null,
    },
    pages: [{ slug: 'home', title: 'Home', seo: null }],
  });
  check(
    'reseed with null groups and list: completes',
    cleared.ok,
    cleared.output,
  );
  const after = await settings();
  check(
    'a null group clears each of its fields',
    after?.contact_email === null &&
      after.contact_phone === null &&
      after.footer_tagline === null,
    JSON.stringify(after),
  );
  check(
    'a null list, or a null group holding one, leaves no rows',
    after?.nav_items === 0 && after.footer_links === 0,
    JSON.stringify(after),
  );
  check(
    'a group the manifest leaves out keeps its value',
    after?.colors_primary === '#123456' && after.brand_name === 'Acme',
    JSON.stringify(after),
  );
  const title = await seoTitle('home');
  check('a null page group clears it', title === null, String(title));

  // A null row inside a list is not a row: Payload must never see it.
  const rows = seed({
    siteSettings: {
      brandName: 'Acme',
      footer: { links: [null] },
      navItems: [null, { label: 'About', href: '/about' }],
    },
    pages: [{ slug: 'home', title: 'Home', layout: [null] }],
  });
  check('seed with null list rows: completes', rows.ok, rows.output);
  const withRows = await settings();
  check(
    'a null list row is dropped and the other rows are stored',
    withRows?.nav_items === 1 && withRows.footer_links === 0,
    JSON.stringify(withRows),
  );
}

async function run(): Promise<void> {
  await query(SERVER_URL, `CREATE DATABASE ${DATABASE}`);
  try {
    await main();
  } finally {
    await query(SERVER_URL, `DROP DATABASE IF EXISTS ${DATABASE} WITH (FORCE)`);
    fs.rmSync(path.join(os.tmpdir(), `${DATABASE}-types.ts`), { force: true });
  }
  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log('\nall checks passed');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
