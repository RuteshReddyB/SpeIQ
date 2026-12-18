/* eslint-disable no-console */
import { spawnSync } from 'node:child_process';
import { getPayload } from 'payload';
import config from '../src/payload.config';

// Create the Payload tables of the schema PAYLOAD_SCHEMA names, then exit.
//
// Publish copies a site's content into a fresh schema before the deployed site
// reads it, and only Payload's `push` knows the tables this code needs. Push
// runs when Payload boots outside production, so the platform runs this once
// in the site's editing sandbox (same code Publish deploys) with
// `NODE_ENV=development`. The deployed site never pushes. Not
// `ensure-schema.ts`, which the build runs to bring an existing schema up to
// this code and which leaves a schema with no tables alone.
//
// The platform writes this file into every Payload site, whatever version of
// this template made it, so it imports only what all of them have: `payload`
// and the site's `src/payload.config.ts`.
//
// The push is the one Payload's boot makes (`pushDevSchema`), with its
// statements sent to the database as one script: one by one they cost a round
// trip each, which on Neon is most of the time this script takes. An adapter
// without that push API gets Payload's own push, in a second run of this
// script that boots without the flag below.
//
// The last line, `schema <name> is ready (<n> tables)`, is the platform's only
// proof that the tables exist (`cms_publish_preview`), so it is printed after
// counting them. Exit code 0 is not proof: under tsx the process can end with
// code 0 while it is still loading the imports above, before any line here
// runs.
//
// Required env: APP_DATABASE_URL, PAYLOAD_SECRET, PAYLOAD_SCHEMA.

const PLAIN_PUSH = 'KITE_CREATE_SCHEMA_PLAIN_PUSH';
const ENUM_VALUE = /^ALTER TYPE \S+ ADD VALUE\b/i;

type Pool = {
  query: <T>(text: string, values?: unknown[]) => Promise<{ rows: T[] }>;
};

type PushAdapter = {
  pool: Pool;
  schema?: unknown;
  drizzle?: unknown;
  schemaName?: string;
  push?: boolean;
  tablesFilter?: string[];
  extensions?: { postgis?: boolean };
  requireDrizzleKit?: () => {
    pushSchema?: (
      schema: unknown,
      drizzle: unknown,
      schemaFilters?: string[],
      tablesFilter?: string[],
      extensionsFilter?: string[],
    ) => Promise<{ warnings: string[]; statementsToExecute: string[] }>;
  };
};

async function push(adapter: PushAdapter): Promise<boolean> {
  const pushSchema = adapter.requireDrizzleKit?.().pushSchema;
  if (!pushSchema || !adapter.schema || !adapter.drizzle) return false;
  const { warnings, statementsToExecute } = await pushSchema(
    adapter.schema,
    adapter.drizzle,
    adapter.schemaName ? [adapter.schemaName] : undefined,
    adapter.tablesFilter,
    adapter.extensions?.postgis ? ['postgis'] : undefined,
  );
  // Payload's push asks before a change that loses data, and with no one to
  // answer it pushes nothing.
  if (warnings.length > 0) {
    throw new Error(`push needs an answer:\n${warnings.join('\n')}`);
  }
  // Postgres cannot use an enum value added in the same transaction, so a
  // diff that adds one runs a statement at a time, as Payload's push does.
  if (statementsToExecute.some((s) => ENUM_VALUE.test(s.trim()))) {
    for (const statement of statementsToExecute) {
      await adapter.pool.query(statement);
    }
  } else if (statementsToExecute.length > 0) {
    // No parameters: sent as one simple query, run as one transaction.
    await adapter.pool.query(statementsToExecute.join(';\n'));
  }
  // What Payload's push records after it applies.
  const migrations = adapter.schemaName
    ? `"${adapter.schemaName}"."payload_migrations"`
    : '"payload_migrations"';
  const { rows } = await adapter.pool.query(
    `SELECT 1 FROM ${migrations} WHERE batch = '-1'`,
  );
  await adapter.pool.query(
    rows.length === 0
      ? `INSERT INTO ${migrations} (name, batch) VALUES ('dev', -1)`
      : `UPDATE ${migrations} SET updated_at = CURRENT_TIMESTAMP WHERE batch = '-1'`,
  );
  return true;
}

async function main() {
  // Unset or `public` would push into the connection's default schema.
  const schema = process.env.PAYLOAD_SCHEMA;
  if (!schema || schema === 'public') {
    throw new Error('PAYLOAD_SCHEMA is required');
  }
  // The same conditions under which Payload's boot pushes.
  const pushes =
    process.env.NODE_ENV !== 'production' &&
    process.env.PAYLOAD_MIGRATING !== 'true' &&
    process.env[PLAIN_PUSH] !== '1';
  if (pushes) process.env.PAYLOAD_MIGRATING = 'true';
  const payload = await getPayload({ config });
  const adapter = payload.db as unknown as PushAdapter;
  if (pushes && adapter.push !== false && !(await push(adapter))) {
    const again = spawnSync(
      process.execPath,
      [...process.execArgv, ...process.argv.slice(1)],
      {
        stdio: 'inherit',
        env: { ...process.env, PAYLOAD_MIGRATING: '', [PLAIN_PUSH]: '1' },
      },
    );
    process.exit(again.status ?? 1);
  }
  const { rows } = await adapter.pool.query<{ tables: number }>(
    "SELECT count(*)::int AS tables FROM information_schema.tables WHERE table_schema = $1 AND table_type = 'BASE TABLE'",
    [schema],
  );
  const tables = rows[0]?.tables ?? 0;
  if (tables === 0) {
    throw new Error(`Payload started but made no tables in ${schema}`);
  }
  // Exit once the line is written: the open database pool would keep the
  // process alive.
  process.stdout.write(`schema ${schema} is ready (${tables} tables)\n`, () =>
    process.exit(0),
  );
}

main().catch((err) => {
  console.error('create-schema failed:', err);
  process.exit(1);
});
