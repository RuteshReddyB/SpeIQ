// Contract for the reconnecting pg Pool the Payload adapter builds. A
// statement is only ever sent on a connection the pool has just seen alive:
// a long-idle client is pinged first and a dead one replaced, and a checkout
// that failed on a dead or unopenable connection is tried once more. A
// statement that failed after it was sent is never retried, and every retry
// stays within the pool's `max`. The template ships no unit-test runner, so
// this is a self-contained tsx script (run in CI by
// nextjs-template-code-quality.yml).
//
// Run locally: pnpm exec tsx src/payload/db-reconnect.test.ts

import { EventEmitter } from 'node:events';
import net from 'node:net';
import pg from 'pg';
import {
  isConnectionError,
  ReconnectingPool,
  reconnectingPg,
  STALE_AFTER_MS,
} from './db-reconnect';

let failures = 0;
function check(name: string, condition: boolean, detail = ''): void {
  if (condition) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.error(`  FAIL ${name}${detail ? `\n        ${detail}` : ''}`);
  }
}

function errorWithCode(message: string, code?: string): Error {
  return Object.assign(new Error(message), code ? { code } : {});
}

const INSERT = 'insert into "pages" ("title") values ($1)';

// Classification: the errors seen in production, plus the SQL and auth errors
// that must never be mistaken for a lost connection.
{
  const connection: Array<[string, Error]> = [
    [
      'terminated unexpectedly',
      errorWithCode('Connection terminated unexpectedly'),
    ],
    ['ECONNRESET', errorWithCode('read ECONNRESET', 'ECONNRESET')],
    ['EPIPE', errorWithCode('write EPIPE', 'EPIPE')],
    ['ETIMEDOUT', errorWithCode('connect ETIMEDOUT', 'ETIMEDOUT')],
    ['57P01 admin shutdown', errorWithCode('terminating connection', '57P01')],
    ['57P02 crash shutdown', errorWithCode('crash', '57P02')],
    ['57P03 cannot connect now', errorWithCode('starting up', '57P03')],
    [
      'EAI_AGAIN',
      errorWithCode('getaddrinfo EAI_AGAIN ep-x-pooler', 'EAI_AGAIN'),
    ],
    ['ENOTFOUND', errorWithCode('getaddrinfo ENOTFOUND', 'ENOTFOUND')],
    ['ECONNREFUSED', errorWithCode('connect ECONNREFUSED', 'ECONNREFUSED')],
    [
      'connect timeout',
      errorWithCode('Connection terminated due to connection timeout'),
    ],
  ];
  for (const [name, err] of connection) {
    check(`${name} is a connection error`, isConnectionError(err));
  }
  const notConnection: Array<[string, Error]> = [
    ['unique violation', errorWithCode('duplicate key', '23505')],
    ['syntax error', errorWithCode('syntax error at or near', '42601')],
    ['undefined table', errorWithCode('relation does not exist', '42P01')],
    ['statement timeout', errorWithCode('canceling statement', '57014')],
    ['bad password', errorWithCode('password authentication failed', '28P01')],
  ];
  for (const [name, err] of notConnection) {
    check(`${name} is not a connection error`, !isConnectionError(err));
  }
  check('a non-Error is not a connection error', !isConnectionError('x'));
}

// A stand-in pooled client: `alive` decides whether its socket answers.
class FakeClient extends EventEmitter {
  sent: string[] = [];
  releasedWith: Array<Error | undefined> = [];
  constructor(
    private readonly pool: ScriptedPool,
    readonly name: string,
    public alive: boolean,
    private readonly statementError?: Error,
  ) {
    super();
  }
  query(text: string, values?: unknown, cb?: unknown): unknown {
    const callback = (typeof values === 'function' ? values : cb) as
      | ((err: Error | undefined, res?: unknown) => void)
      | undefined;
    this.sent.push(text);
    const err = !this.alive
      ? errorWithCode('read ECONNRESET', 'ECONNRESET')
      : text !== 'SELECT 1'
        ? this.statementError
        : undefined;
    const result = { rows: [] };
    if (callback) {
      queueMicrotask(() => callback(err, err ? undefined : result));
      return undefined;
    }
    return err ? Promise.reject(err) : Promise.resolve(result);
  }
  release(err?: Error): void {
    this.releasedWith.push(err);
    this.pool.emit('release', err, this);
  }
}

class ScriptedPool extends ReconnectingPool {
  acquisitions: Array<() => Promise<FakeClient>> = [];
  acquired = 0;
  clock = 1_000_000;
  constructor(max = 10) {
    super({ max });
    this.retryDelayMs = 0;
  }
  protected override acquire(): Promise<pg.PoolClient> {
    this.acquired++;
    const next = this.acquisitions.shift();
    if (!next) return Promise.reject(new Error('test: no more clients'));
    return next() as unknown as Promise<pg.PoolClient>;
  }
  protected override now(): number {
    return this.clock;
  }
  // Marks a client as having gone idle `ago` ms before now.
  idle(client: FakeClient, ago: number): FakeClient {
    const real = this.clock;
    this.clock = real - ago;
    this.emit('release', undefined, client);
    this.clock = real;
    return client;
  }
}

const warnings: string[] = [];
const originalWarn = console.warn;
console.warn = (msg: string) => void warnings.push(msg);

{
  const pool = new ScriptedPool();
  const fresh = new FakeClient(pool, 'fresh', true);
  pool.acquisitions.push(async () => fresh);
  const got = await pool.connect();
  check(
    'a newly opened client is handed over without a ping',
    got === (fresh as unknown) && fresh.sent.length === 0,
  );
}
{
  const pool = new ScriptedPool();
  const recent = pool.idle(
    new FakeClient(pool, 'recent', true),
    STALE_AFTER_MS - 1,
  );
  pool.acquisitions.push(async () => recent);
  await pool.connect();
  check(
    'a recently used client is handed over without a ping',
    recent.sent.length === 0,
  );
}
{
  const pool = new ScriptedPool();
  const old = pool.idle(new FakeClient(pool, 'old', true), STALE_AFTER_MS + 1);
  pool.acquisitions.push(async () => old);
  const got = await pool.connect();
  check(
    'a long-idle live client is pinged, then handed over',
    got === (old as unknown) && old.sent.join() === 'SELECT 1',
  );
}
{
  // Two clients died in the same pause; the write must land on a live one
  // and be sent exactly once.
  const pool = new ScriptedPool();
  const deadA = pool.idle(new FakeClient(pool, 'A', false), 120_000);
  const deadB = pool.idle(new FakeClient(pool, 'B', false), 120_000);
  const live = new FakeClient(pool, 'C', true);
  pool.acquisitions.push(
    async () => deadA,
    async () => deadB,
    async () => live,
  );
  await pool.query(INSERT, ['x']);
  check(
    'dead idle clients only ever saw the ping',
    deadA.sent.join() === 'SELECT 1' && deadB.sent.join() === 'SELECT 1',
  );
  check(
    'dead idle clients are destroyed',
    deadA.releasedWith[0] instanceof Error &&
      deadB.releasedWith[0] instanceof Error,
  );
  check(
    'the INSERT is sent once, on a live client',
    live.sent.join() === INSERT,
  );
}
{
  // The same for a transaction checkout right after a recovered read.
  const pool = new ScriptedPool();
  const deadA = pool.idle(new FakeClient(pool, 'A', false), 120_000);
  const deadB = pool.idle(new FakeClient(pool, 'B', false), 120_000);
  const live1 = new FakeClient(pool, 'C', true);
  const live2 = new FakeClient(pool, 'D', true);
  pool.acquisitions.push(
    async () => deadA,
    async () => live1,
    async () => deadB,
    async () => live2,
  );
  await pool.query('select count(*) from users');
  const txClient = await pool.connect();
  check(
    'a transaction checkout after a resume gets a live client',
    txClient === (live2 as unknown),
  );
}
{
  const pool = new ScriptedPool();
  const live = new FakeClient(pool, 'live', true);
  pool.acquisitions.push(
    () => Promise.reject(errorWithCode('read ECONNRESET', 'ECONNRESET')),
    async () => live,
  );
  const got = await pool.connect();
  check(
    'a reset while opening a connection is retried once',
    got === (live as unknown) && pool.acquired === 2,
  );
  check(
    'the retry is logged',
    warnings.some((w) => w.includes('retrying checkout')),
  );
}
{
  const pool = new ScriptedPool();
  const live = new FakeClient(pool, 'live', true);
  pool.acquisitions.push(
    () => Promise.reject(errorWithCode('getaddrinfo EAI_AGAIN', 'EAI_AGAIN')),
    async () => live,
  );
  await pool.query(INSERT, ['x']);
  check(
    'a DNS failure before a write is retried, and the write sent once',
    live.sent.join() === INSERT,
  );
}
{
  const pool = new ScriptedPool();
  const second = errorWithCode('Connection terminated unexpectedly');
  pool.acquisitions.push(
    () => Promise.reject(errorWithCode('connect ETIMEDOUT', 'ETIMEDOUT')),
    () => Promise.reject(second),
  );
  let thrown: unknown;
  await pool.connect().catch((e: unknown) => (thrown = e));
  check(
    'a second failed checkout is returned, not retried again',
    thrown === second && pool.acquired === 2,
  );
}
{
  const pool = new ScriptedPool();
  const err = errorWithCode('password authentication failed', '28P01');
  pool.acquisitions.push(() => Promise.reject(err));
  let thrown: unknown;
  await pool.connect().catch((e: unknown) => (thrown = e));
  check(
    'a non-connection checkout error is not retried',
    thrown === err && pool.acquired === 1,
  );
}
{
  // The statement reached the server before the socket died: it may have
  // run, so it is not sent again.
  const pool = new ScriptedPool();
  const err = errorWithCode('read ECONNRESET', 'ECONNRESET');
  const client = new FakeClient(pool, 'dies mid-query', true, err);
  pool.acquisitions.push(async () => client);
  let thrown: unknown;
  await pool.query(INSERT, ['x']).catch((e: unknown) => (thrown = e));
  check(
    'a statement that failed after it was sent is not retried',
    thrown === err && client.sent.join() === INSERT && pool.acquired === 1,
  );
}
{
  const pool = new ScriptedPool(3);
  const deads = Array.from({ length: 10 }, (_, i) =>
    pool.idle(new FakeClient(pool, `dead${i}`, false), 120_000),
  );
  for (const d of deads) pool.acquisitions.push(async () => d);
  let thrown: unknown;
  await pool.connect().catch((e: unknown) => (thrown = e));
  check(
    'replacing dead idle clients is bounded by the pool size',
    thrown instanceof Error && pool.acquired <= 3 + 2,
    `acquired=${pool.acquired}`,
  );
}

// Against real pg: a server that accepts and then drops every connection.
// Nothing reaches it but the startup message, so the checkout is retried
// once, and concurrent retries never hold more sockets than `max`.
{
  let total = 0;
  let open = 0;
  let peak = 0;
  const server = net.createServer((socket) => {
    total++;
    open++;
    peak = Math.max(peak, open);
    socket.on('close', () => open--);
    socket.once('data', () => setTimeout(() => socket.destroy(), 20));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as net.AddressInfo;
  const pool = new reconnectingPg.Pool({
    connectionString: `postgres://u:p@127.0.0.1:${port}/db`,
    max: 2,
  }) as ReconnectingPool;
  pool.retryDelayMs = 0;

  await pool.query(INSERT, ['x']).catch(() => undefined);
  check(
    'real pg: a dropped connection attempt is retried once',
    total === 2,
    `connections=${total}`,
  );

  await Promise.all(
    Array.from({ length: 6 }, () =>
      pool.query('select 1').catch(() => undefined),
    ),
  );
  check('real pg: retries stay within the pool max', peak <= 2, `peak=${peak}`);

  await pool.end();
  await new Promise((resolve) => server.close(resolve));
}

// The adapter builds this pool and runs the schema push and the seed on it
// before Payload calls any config hook. An idle client the server drops in
// that window raises a pool 'error'; with no listener Node turns it into an
// uncaught exception that ends the seed process.
{
  const sockets = new Set<net.Socket>();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    // AuthenticationOk, then ReadyForQuery: the client is connected and idle.
    socket.once('data', () =>
      socket.write(
        Buffer.from([0x52, 0, 0, 0, 8, 0, 0, 0, 0, 0x5a, 0, 0, 0, 5, 0x49]),
      ),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as net.AddressInfo;

  const uncaught: Error[] = [];
  let settle = () => {};
  const settled = new Promise<void>((resolve) => (settle = resolve));
  const timer = setTimeout(() => settle(), 5_000);
  const onUncaught = (err: Error) => {
    uncaught.push(err);
    settle();
  };
  process.on('uncaughtException', onUncaught);
  const errors: string[] = [];
  const originalError = console.error;
  console.error = (msg: string) => void errors.push(msg);

  const pool = new reconnectingPg.Pool({
    connectionString: `postgres://u:p@127.0.0.1:${port}/db`,
    max: 1,
  });
  let ended = false;
  try {
    const client = await pool.connect();
    client.release();
    // An uncaught throw aborts pg's handler before the client emits 'end'.
    client.once('end', () => {
      ended = true;
      setImmediate(settle);
    });
    for (const socket of sockets) socket.destroy();
    await settled;
  } finally {
    clearTimeout(timer);
    console.error = originalError;
    process.off('uncaughtException', onUncaught);
  }
  check(
    'the dropped idle client ends, or the process would have crashed',
    ended || uncaught.length > 0,
  );
  check(
    'an idle client dropped before any config hook runs does not crash the process',
    uncaught.length === 0,
    uncaught.map((e) => e.message).join('; '),
  );
  check(
    'the dropped idle client is logged',
    errors.some((m) => m.includes('Connection terminated unexpectedly')),
    `errors=${JSON.stringify(errors)}`,
  );

  await pool.end();
  await new Promise((resolve) => server.close(resolve));
}

check(
  'the adapter pg module builds a ReconnectingPool',
  new reconnectingPg.Pool({}) instanceof ReconnectingPool,
);
check(
  'the adapter pg module keeps pg.Client',
  reconnectingPg.Client === pg.Client,
);

console.warn = originalWarn;
if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nall db-reconnect checks passed');
