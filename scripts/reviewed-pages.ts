import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { sql, type PostgresAdapter } from '@payloadcms/db-postgres';
import {
  commitTransaction,
  createLocalReq,
  initTransaction,
  killTransaction,
  type Payload,
  type PayloadRequest,
} from 'payload';

const platformReceipts = sql`kite_reviewed_cms.receipts`;
const legacyReceiptTable = 'cms_content_migrations';
const workingSchema = /^payload_iter[123]$/;
const editableFields = ['title', 'layout', 'seo'] as const;
type Field = (typeof editableFields)[number];

type Migration = {
  id: string;
  digest: string;
  slug: string;
} & (
  | { kind: 'create'; data: Record<string, unknown> }
  | {
      kind: 'update';
      expected: Partial<Record<Field, unknown>>;
      data: Partial<Record<Field, unknown>>;
    }
);

export class ReviewedManifestError extends Error {}

function invalid(id: string, detail: string): never {
  throw new ReviewedManifestError(`${id}: ${detail}`);
}

function object(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function parseManifest(id: string, bytes: Buffer): Migration {
  let json: unknown;
  try {
    json = JSON.parse(bytes.toString('utf8'));
  } catch {
    invalid(id, 'invalid JSON');
  }
  const raw = object(json);
  if (
    !raw ||
    raw.version !== 1 ||
    typeof raw.slug !== 'string' ||
    !/^[a-z0-9][a-z0-9-]*(\/[a-z0-9][a-z0-9-]*)*$/.test(raw.slug)
  ) {
    invalid(id, 'expected version 1 and a page slug without a leading slash');
  }
  const { slug, kind } = raw;
  const data = object(raw.data);
  const fields = Object.keys(data ?? {});
  if (
    !data ||
    fields.length === 0 ||
    fields.some((key) => !editableFields.some((field) => field === key))
  ) {
    invalid(id, 'data must contain one or more of title, layout and seo');
  }
  if (
    ('title' in data &&
      (typeof data.title !== 'string' || !data.title.trim())) ||
    ('layout' in data &&
      (!Array.isArray(data.layout) ||
        (kind === 'create' && data.layout.length === 0))) ||
    ('seo' in data && !object(data.seo))
  ) {
    invalid(
      id,
      'expected a non-empty title, a layout array (non-empty for create) and an SEO object when supplied',
    );
  }
  const base = {
    id,
    slug,
    digest: createHash('sha256').update(bytes).digest('hex'),
  };
  const allowed = ['version', 'slug', 'kind', 'data'];
  if (kind === 'update') allowed.push('expected');
  if (Object.keys(raw).some((key) => !allowed.includes(key)))
    invalid(id, 'unknown manifest property');
  if (kind === 'create' && 'title' in data && 'layout' in data) {
    return { ...base, kind, data };
  }
  const expected = object(raw.expected);
  if (
    kind === 'update' &&
    expected &&
    isDeepStrictEqual(Object.keys(expected).sort(), fields.sort())
  ) {
    return { ...base, kind, expected, data };
  }
  invalid(
    id,
    'create needs title and layout; update needs one expected value per changed field',
  );
}

export function reviewedPages(file: string): Migration[] {
  const input = object(JSON.parse(readFileSync(file, 'utf8')));
  if (!input || !Object.keys(input).length) {
    throw new Error('Expected a bundle of reviewed CMS manifest files');
  }
  return Object.keys(input)
    .sort()
    .map((name) => {
      const content = input[name];
      if (
        !/^\d{14}-[a-z0-9-]+\.json$/.test(name) ||
        typeof content !== 'string'
      ) {
        throw new Error('Expected a migration filename and its JSON text');
      }
      return parseManifest(name, Buffer.from(content, 'utf8'));
    });
}

function assertExpected(
  migration: Migration,
  page: Record<string, unknown> | null,
): void {
  if (migration.kind === 'create') {
    if (page)
      invalid(
        migration.id,
        `/${migration.slug} already exists; review its current contents`,
      );
    return;
  }
  if (!page || page.proposed)
    invalid(
      migration.id,
      `/${migration.slug} needs an existing, published CMS page`,
    );
  for (const field of editableFields) {
    if (
      Object.hasOwn(migration.expected, field) &&
      !isDeepStrictEqual(page[field] ?? null, migration.expected[field])
    ) {
      invalid(
        migration.id,
        `conflict on /${migration.slug} field "${field}"; review the editor's current value`,
      );
    }
  }
}

// Payload may add generated IDs and defaults. Every reviewed value must still
// survive validation, including the order and length of reviewed arrays.
function containsReview(actual: unknown, reviewed: unknown): boolean {
  if (Array.isArray(reviewed)) {
    return (
      Array.isArray(actual) &&
      actual.length === reviewed.length &&
      reviewed.every((item, index) => containsReview(actual[index], item))
    );
  }
  const fields = object(reviewed);
  if (!fields) return isDeepStrictEqual(actual, reviewed);
  const stored = object(actual);
  return (
    !!stored &&
    Object.entries(fields).every(
      ([key, value]) =>
        Object.hasOwn(stored, key) && containsReview(stored[key], value),
    )
  );
}

function assertSaved(
  migration: Migration,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
): void {
  if (
    after?.slug !== migration.slug ||
    after.proposed ||
    !containsReview(after, migration.data)
  ) {
    invalid(
      migration.id,
      `Payload did not store the reviewed data for /${migration.slug}`,
    );
  }
  if (before) {
    for (const [field, value] of Object.entries(before)) {
      // The Local API normalizes an absent blocks field to an empty list.
      const emptyLayout =
        field === 'layout' &&
        value == null &&
        Array.isArray(after.layout) &&
        after.layout.length === 0;
      if (
        !emptyLayout &&
        field !== 'updatedAt' &&
        !Object.hasOwn(migration.data, field) &&
        !isDeepStrictEqual(value, after[field])
      ) {
        invalid(
          migration.id,
          `Payload also changed "${field}" on /${migration.slug}; transaction cancelled`,
        );
      }
    }
  }
}

export function reviewedTarget(): string {
  const schema = process.env.PAYLOAD_SCHEMA ?? '';
  if (
    process.env.NODE_ENV !== 'production' ||
    process.env.PAYLOAD_MIGRATING !== 'true'
  ) {
    throw new Error(
      'Reviewed CMS migrations require schema auto-push to be disabled',
    );
  }
  const connection = process.env.APP_DATABASE_URL;
  if (!connection || !process.env.PAYLOAD_SECRET) {
    throw new Error(
      'Reviewed CMS migrations require APP_DATABASE_URL and PAYLOAD_SECRET',
    );
  }
  if (workingSchema.test(schema)) return schema;
  if (/^e2e_[a-z0-9_]+$/.test(schema) && !schema.includes('_pub_')) {
    const url = URL.parse(connection);
    if (
      url &&
      ['postgres:', 'postgresql:'].includes(url.protocol) &&
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
      !Array.from(url.searchParams.keys()).some((key) =>
        ['host', 'hostaddr', 'service'].includes(key.toLowerCase()),
      )
    )
      return schema;
  }
  throw new Error(
    'Reviewed CMS migrations require a working CMS schema or a local e2e schema',
  );
}

type SavePage = (
  payload: Payload,
  id: string | number | undefined,
  page: Record<string, unknown>,
  req?: PayloadRequest,
) => Promise<void>;

export async function applyReviewedPages(
  payload: Payload,
  schema: string,
  migrations: Migration[],
  savePage: SavePage,
): Promise<void> {
  const adapter = payload.db as unknown as PostgresAdapter;
  if (adapter.name !== 'postgres' || adapter.schemaName !== schema) {
    throw new Error('Payload did not select the working CMS schema');
  }
  const req = await createLocalReq({}, payload);
  if (!(await initTransaction(req))) {
    throw new Error('Reviewed CMS migrations require a PostgreSQL transaction');
  }
  const legacyReceipts = sql`${sql.identifier(schema)}.${sql.identifier(legacyReceiptTable)}`;
  const schemaOid = sql`to_regnamespace(${schema})::oid`;
  let readReceipt: (id: string) => ReturnType<typeof sql>;
  const applied: Migration[] = [];
  try {
    const id = await req.transactionID;
    const tx = id != null ? adapter.sessions[id]?.db : undefined;
    if (!tx)
      throw new Error('Reviewed CMS migrations have no transaction to lock in');
    if (workingSchema.test(schema)) {
      const { rows } = await tx.execute(
        sql`select 1 from pg_namespace where nspname::text ~ ${`^${schema}_pub_[0-9]{14}$`} limit 1`,
      );
      if (!rows.length) {
        throw new Error(
          'Kite has no separate published CMS snapshot for the working schema',
        );
      }
    }
    // A Pages write by any editor takes a conflicting table lock, including
    // a concurrent insert for a slug that is still missing here.
    await tx.execute(sql`set local lock_timeout = '5s'`);
    await tx.execute(sql`set local statement_timeout = '30s'`);
    await tx.execute(
      sql`set local idle_in_transaction_session_timeout = '30s'`,
    );
    await tx.execute(
      sql`lock table ${sql.identifier(schema)}.${sql.identifier('pages')} in share row exclusive mode`,
    );

    const { rows: tables } = await tx.execute(
      sql`select to_regclass(${`${schema}.${legacyReceiptTable}`}) is not null as legacy,
                 to_regclass('kite_reviewed_cms.receipts') is not null as platform`,
    );
    const { legacy, platform } = tables[0];
    if (!legacy && !platform) {
      await tx.execute(sql`create schema if not exists kite_reviewed_cms`);
      await tx.execute(sql`
        create table if not exists ${platformReceipts} (
          schema_oid oid not null,
          migration_id text not null,
          digest text not null,
          primary key (schema_oid, migration_id)
        )
      `);
    }

    const queryPlatform = !legacy || platform;
    readReceipt = (migrationId) => {
      const legacyQuery = sql`select digest from ${legacyReceipts} where migration_id = ${migrationId}`;
      const platformQuery = sql`select digest from ${platformReceipts}
        where schema_oid = ${schemaOid} and migration_id = ${migrationId}`;
      if (legacy && queryPlatform)
        return sql`${legacyQuery} union all ${platformQuery}`;
      return legacy ? legacyQuery : platformQuery;
    };

    for (const migration of migrations) {
      const { id, digest, slug } = migration;
      const { rows } = await tx.execute(readReceipt(id));
      if (rows.length) {
        if (rows.some((row) => row.digest !== digest)) {
          invalid(
            id,
            'an applied migration changed; restore it and add a new migration',
          );
        }
        continue;
      }
      const where = { slug: { equals: slug } };
      const before = await payload.db.findOne({
        collection: 'pages',
        where,
        req,
      });
      assertExpected(migration, before);
      try {
        await savePage(
          payload,
          before?.id,
          before
            ? migration.data
            : { ...migration.data, slug, proposed: false },
          req,
        );
      } catch {
        invalid(
          id,
          `Payload rejected /${slug}. Check the page data against the current schema.`,
        );
      }
      const after = await payload.db.findOne({
        collection: 'pages',
        where,
        req,
      });
      assertSaved(migration, before, after);
      await tx.execute(
        legacy
          ? sql`insert into ${legacyReceipts} (migration_id, digest) values (${id}, ${digest})`
          : sql`insert into ${platformReceipts} (schema_oid, migration_id, digest)
                  values (${schemaOid}, ${id}, ${digest})`,
      );
      applied.push(migration);
    }
    await commitTransaction(req);
  } catch (error) {
    await killTransaction(req);
    throw error;
  }
  // The adapter may resolve after a failed commit. Verify durable receipts
  // from outside the transaction before reporting success.
  for (const { id, digest } of applied) {
    const { rows } = await adapter.drizzle.execute(readReceipt(id));
    if (!rows.length || rows.some((row) => row.digest !== digest))
      invalid(id, 'commit could not be confirmed; retry the job');
  }
}
