// End-to-end contract for scripts/create-schema.ts on real Postgres. The
// platform (backend `cms_publish_preview`) counts a Publish copy's tables as
// made only when the script's output holds `schema <name> is ready`, so:
//   1. a fresh schema gets its tables, and the output says so; the tables
//      are the ones Payload's own push makes;
//   2. when Payload starts without pushing (PAYLOAD_MIGRATING=true stands in
//      for any boot that makes no tables), the script exits 1 and the output
//      never says the schema is ready.
//
// Needs `APP_DATABASE_URL` naming a Postgres SERVER where this user may create
// databases (the script makes its own and drops it) and `PAYLOAD_SECRET`
// (32+ characters). Children get only these variables, never `.env*` files.
//
// Run locally:
//   APP_DATABASE_URL=postgres://postgres@127.0.0.1:5432/postgres \
//   PAYLOAD_SECRET=<32+ chars> pnpm exec tsx scripts/create-schema.e2e.test.ts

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
const legacyReceipts = process.argv.includes('--legacy-receipts');
const SECRET = requireEnv('PAYLOAD_SECRET');
const DATABASE = `create_schema_${crypto.randomBytes(4).toString('hex')}`;
const url = new URL(SERVER_URL);
url.pathname = `/${DATABASE}`;
const DATABASE_URL = url.toString();

async function query<T extends pg.QueryResultRow>(
  connectionString: string,
  text: string,
  values: unknown[] = [],
): Promise<T[]> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    return (await client.query<T>(text, values)).rows;
  } finally {
    await client.end();
  }
}

// As the platform runs it in the main preview sandbox.
function scriptEnv(schema: string, extra: Record<string, string> = {}) {
  const env: Record<string, string> = {
    APP_DATABASE_URL: DATABASE_URL,
    PAYLOAD_SECRET: SECRET,
    PAYLOAD_SCHEMA: schema,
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

function createSchema(schema: string, extra: Record<string, string> = {}) {
  const run = spawnSync(TSX, ['scripts/create-schema.ts'], {
    cwd: ROOT,
    env: scriptEnv(schema, extra),
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
  });
  return {
    code: run.status,
    stdout: run.stdout,
    output: run.stdout + run.stderr,
  };
}

async function tablesIn(schema: string): Promise<number> {
  const [row] = await query<{ tables: number }>(
    DATABASE_URL,
    "SELECT count(*)::int AS tables FROM information_schema.tables WHERE table_schema = $1 AND table_type = 'BASE TABLE'",
    [schema],
  );
  return row.tables;
}

// Every fact about a schema's tables, with its own name taken out.
async function shapeOf(schema: string): Promise<string[]> {
  const rows = await query<{ fact: string }>(
    DATABASE_URL,
    `SELECT 'col ' || c.relname || '.' || a.attname || ' ' || format_type(a.atttypid, a.atttypmod)
            || ' nn=' || a.attnotnull || ' def=' || coalesce(pg_get_expr(d.adbin, d.adrelid), '') AS fact
       FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
       LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
      WHERE c.relnamespace = to_regnamespace($1) AND c.relkind = 'r' AND a.attnum > 0
        AND NOT a.attisdropped
     UNION ALL SELECT 'con ' || c.relname || ' ' || con.conname || ' ' || pg_get_constraintdef(con.oid)
       FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid
      WHERE con.connamespace = to_regnamespace($1)
     UNION ALL SELECT 'idx ' || pg_get_indexdef(i.indexrelid)
       FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
      WHERE c.relnamespace = to_regnamespace($1)
     UNION ALL SELECT 'enum ' || t.typname || ' '
            || (SELECT string_agg(enumlabel, ',' ORDER BY enumsortorder) FROM pg_enum
                WHERE enumtypid = t.oid)
       FROM pg_type t WHERE t.typnamespace = to_regnamespace($1) AND t.typtype = 'e'
     UNION ALL SELECT 'migration ' || name || ' ' || batch FROM "${schema}".payload_migrations`,
    [schema],
  );
  return rows.map((r) => r.fact.split(`${schema}.`).join('')).sort();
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

async function main(): Promise<void> {
  const made = 'payload_iter1_pub_20261013000000';
  const run = createSchema(made);
  const tables = await tablesIn(made);
  check('made: exits 0', run.code === 0, run.output);
  check(`made: the schema has tables (${tables})`, tables > 0, run.output);
  check(
    'made: the output says the schema is ready, with its table count',
    run.stdout.includes(`schema ${made} is ready (${tables} tables)`),
    run.output,
  );

  // The statements go to the database as one script; Payload's own push sends
  // them one by one. Both must leave the same tables behind.
  const plain = 'payload_iter1_pub_20261013000002';
  const plainRun = createSchema(plain, { KITE_CREATE_SCHEMA_PLAIN_PUSH: '1' });
  check('plain push: exits 0', plainRun.code === 0, plainRun.output);
  const [batched, pushed] = await Promise.all([shapeOf(made), shapeOf(plain)]);
  check(
    `one script makes what Payload's push makes (${batched.length} facts)`,
    batched.length > 0 && batched.join('\n') === pushed.join('\n'),
    `${batched.filter((f) => !pushed.includes(f)).join('\n')}\n---\n${pushed
      .filter((f) => !batched.includes(f))
      .join('\n')}`,
  );

  const skipped = 'payload_iter1_pub_20261013000001';
  const noPush = createSchema(skipped, { PAYLOAD_MIGRATING: 'true' });
  check('no push: exits 1', noPush.code === 1, noPush.output);
  check(
    'no push: the output never says the schema is ready',
    !noPush.output.includes(`schema ${skipped} is ready`),
    noPush.output,
  );

  const manifest = path.join(os.tmpdir(), `${DATABASE}-changed-docs.json`);
  const source = path.join(os.tmpdir(), `${DATABASE}-source.json`);
  try {
    fs.writeFileSync(
      source,
      JSON.stringify({
        pages: [{ slug: 'home', title: 'Draft merge round trip' }],
      }),
    );
    const seed = (schema: string, file: string, reviewed = false) => {
      const args = reviewed ? ['--reviewed', file] : [file];
      const env = scriptEnv(schema, {
        NODE_ENV: 'production',
        PAYLOAD_MIGRATING: 'true',
      });
      const runSeed = () =>
        spawnSync(TSX, ['scripts/seed-payload.ts', ...args], {
          cwd: ROOT,
          env,
          stdio: ['ignore', 'pipe', 'pipe'],
          encoding: 'utf8',
        });
      let run = runSeed();
      for (
        let attempt = 1;
        attempt < 3 &&
        run.status === 0 &&
        !run.stdout.includes(`seed complete: ${schema}`);
        attempt++
      ) {
        run = runSeed();
      }
      return run;
    };
    const sourceSeed = seed(made, source);
    check(
      'source seed: completes',
      sourceSeed.status === 0 &&
        sourceSeed.stdout.includes(`seed complete: ${made}`),
      sourceSeed.stdout + sourceSeed.stderr,
    );
    const exportDocs = () => {
      fs.rmSync(manifest, { force: true });
      return spawnSync(TSX, ['scripts/export-changed-docs.ts'], {
        cwd: ROOT,
        env: scriptEnv(made, {
          SINCE: '2000-01-01T00:00:00.000Z',
          OUT_FILE: manifest,
        }),
        stdio: ['ignore', 'pipe', 'pipe'],
        encoding: 'utf8',
      });
    };
    let exported = exportDocs();
    for (
      let attempt = 1;
      attempt < 3 &&
      exported.status === 0 &&
      !exported.stdout.includes(`wrote ${manifest}:`);
      attempt++
    ) {
      exported = exportDocs();
    }
    check('export: exits 0', exported.status === 0, exported.stderr);
    check(
      'export: writes its manifest',
      fs.existsSync(manifest),
      exported.stderr,
    );
    check(
      'export: reports the written manifest as its last line',
      exported.stdout
        .trimEnd()
        .split('\n')
        .at(-1)
        ?.startsWith(`wrote ${manifest}:`) ?? false,
      exported.stdout + exported.stderr,
    );
    if (fs.existsSync(manifest)) {
      check(
        'export: manifest is JSON',
        typeof JSON.parse(fs.readFileSync(manifest, 'utf8')) === 'object',
      );
      const target = 'payload_iter1_pub_20261013000002';
      const targetCreate = createSchema(target);
      check(
        'target: schema is ready',
        targetCreate.code === 0,
        targetCreate.output,
      );
      const targetSeed = seed(target, manifest);
      check(
        'target seed: completes',
        targetSeed.status === 0 &&
          targetSeed.stdout.includes(`seed complete: ${target}`),
        targetSeed.stdout + targetSeed.stderr,
      );
      const pages = await query<{ title: string }>(
        DATABASE_URL,
        `SELECT title FROM "${target}".pages WHERE slug = $1`,
        ['home'],
      );
      check(
        'draft export and seed carry the page into the target schema',
        pages[0]?.title === 'Draft merge round trip',
        JSON.stringify(pages),
      );
    }
    const working = 'payload_iter1';
    const workingCreate = createSchema(working);
    check(
      'working schema is ready',
      workingCreate.code === 0,
      workingCreate.output,
    );
    if (legacyReceipts) {
      await query(
        DATABASE_URL,
        `CREATE TABLE "${working}".cms_content_migrations (migration_id text primary key, digest text not null)`,
      );
    }
    const baseline = seed(working, source);
    check(
      'working baseline is seeded',
      baseline.status === 0,
      baseline.stdout + baseline.stderr,
    );

    const create = JSON.stringify({
      version: 1,
      kind: 'create',
      slug: 'reviewed-page',
      data: {
        title: 'Reviewed page',
        layout: [{ blockType: 'hero', heading: 'Reviewed copy' }],
      },
    });
    const bundle = (expected: string) =>
      JSON.stringify({
        '20261013000000-create.json': create,
        '20261013000001-update.json': JSON.stringify({
          version: 1,
          kind: 'update',
          slug: 'home',
          expected: { title: expected },
          data: { title: 'Reviewed title' },
        }),
      });
    const title = async (schema: string, slug: string) =>
      (
        await query<{ title: string }>(
          DATABASE_URL,
          `SELECT title FROM "${schema}".pages WHERE slug = $1`,
          [slug],
        )
      )[0]?.title;

    fs.writeFileSync(manifest, bundle('stale title'));
    const conflicted = seed(working, manifest, true);
    check(
      'reviewed merge reports a stale title',
      conflicted.status === 1 &&
        /^Reviewed CMS refusal: .* conflict on \/home field "title";/m.test(
          conflicted.stderr,
        ),
      conflicted.stdout + conflicted.stderr,
    );
    check(
      'conflict rolls back the earlier page and preserves the existing title',
      !(await title(working, 'reviewed-page')) &&
        (await title(working, 'home')) === 'Draft merge round trip',
    );

    fs.writeFileSync(manifest, bundle('Draft merge round trip'));
    const applied = seed(working, manifest, true);
    check(
      'reviewed merge writes both pages to working CMS only',
      applied.status === 0 &&
        applied.stdout.includes(`seed complete: ${working}`) &&
        (await title(working, 'reviewed-page')) === 'Reviewed page' &&
        (await title(working, 'home')) === 'Reviewed title' &&
        (await title(made, 'home')) === 'Draft merge round trip' &&
        !(await title(made, 'reviewed-page')),
      applied.stdout + applied.stderr,
    );
    const receipts = await query<{ migration_id: string }>(
      DATABASE_URL,
      legacyReceipts
        ? `SELECT migration_id FROM "${working}".cms_content_migrations ORDER BY migration_id`
        : `SELECT migration_id FROM kite_reviewed_cms.receipts
             WHERE schema_oid = to_regnamespace('${working}')::oid ORDER BY migration_id`,
    );
    check(
      'both reviewed writes leave a durable receipt',
      receipts.map((row) => row.migration_id).join(',') ===
        '20261013000000-create.json,20261013000001-update.json',
    );

    fs.writeFileSync(
      source,
      JSON.stringify({ pages: [{ slug: 'home', title: 'Editor follow-up' }] }),
    );
    const laterEdit = seed(working, source);
    check(
      'post-merge editor save lands',
      laterEdit.status === 0,
      laterEdit.stdout + laterEdit.stderr,
    );
    const retried = seed(working, manifest, true);
    check(
      'retry leaves a later editor save alone',
      retried.status === 0 &&
        retried.stdout.includes(`seed complete: ${working}`) &&
        (await title(working, 'home')) === 'Editor follow-up',
      retried.stdout + retried.stderr,
    );
    const readLayout = async () =>
      (
        await query<{ layout: unknown[] }>(
          DATABASE_URL,
          `SELECT layout FROM "${working}".pages WHERE slug = $1`,
          ['reviewed-page'],
        )
      )[0]?.layout;
    const existingLayout = await readLayout();
    fs.writeFileSync(
      manifest,
      JSON.stringify({
        '20261013000002-clear.json': JSON.stringify({
          version: 1,
          kind: 'update',
          slug: 'reviewed-page',
          expected: { layout: existingLayout },
          data: { layout: [] },
        }),
      }),
    );
    const cleared = seed(working, manifest, true);
    check(
      'reviewed update can clear every existing block',
      (existingLayout?.length ?? 0) > 0 &&
        cleared.status === 0 &&
        (await readLayout())?.length === 0,
      cleared.stdout + cleared.stderr,
    );
  } finally {
    fs.rmSync(manifest, { force: true });
    fs.rmSync(source, { force: true });
  }
}

await query(SERVER_URL, `create database ${DATABASE}`);
try {
  await main();
} catch (error) {
  failures++;
  console.error(`\nFAIL ${error instanceof Error ? error.stack : error}`);
} finally {
  await query(SERVER_URL, `drop database if exists ${DATABASE} with (force)`);
}
if (failures > 0) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log('all checks passed');
