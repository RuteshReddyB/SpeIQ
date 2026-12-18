// A pg Pool that never sends a statement on a connection it has not just seen
// alive, and that retries a checkout which failed on a dead or unopenable
// connection.
//
// The sandbox dev server is long-lived and its database is a remote Neon
// instance. Neon suspending an idle compute, or the sandbox being paused and
// resumed, kills pooled sockets without the pool noticing, so the next query
// on one fails (`Connection terminated unexpectedly`, `ECONNRESET`), and right
// after a resume DNS can fail for a moment (`EAI_AGAIN`). Payload hands the
// adapter's `pg` option to `new pg.Pool()`, which is the supported seam for
// this; nothing global is patched.
//
// A statement that failed after it was sent is never retried: the server may
// have run it. Instead the checkout makes sure the connection works before
// handing it over:
// - an idle client that sat unused for longer than STALE_AFTER_MS (a pause or
//   resume shows up here, since wall-clock time keeps running) is pinged with
//   `SELECT 1`; a dead one is destroyed and the next client is tried;
// - a checkout that failed with a connection-class error (DNS, refused, reset,
//   timeout while opening) is tried once more after a short wait.
// Every checkout goes through this, both pool.query (Payload's reads and
// non-transactional writes) and connect() (transactions), and every retry
// stays inside the pool, so `max` still caps the connections.

import pg from 'pg';
import { attachPoolErrorHandler } from './pool-error-handler';

const CONNECTION_ERROR_CODES = new Set([
  'EAI_AGAIN',
  'ENOTFOUND',
  'ECONNREFUSED',
  'ECONNRESET',
  'EPIPE',
  'ETIMEDOUT',
  // admin_shutdown (Neon ends idle connections with it), crash_shutdown,
  // cannot_connect_now.
  '57P01',
  '57P02',
  '57P03',
]);
// pg raises these without a code.
const CONNECTION_ERROR_MESSAGES = [
  'Connection terminated unexpectedly',
  'Connection terminated due to connection timeout',
  'timeout exceeded when trying to connect',
];

export const RETRY_DELAY_MS = 250;
export const STALE_AFTER_MS = 30_000;

export function isConnectionError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const code = (err as { code?: unknown }).code;
  if (typeof code === 'string' && CONNECTION_ERROR_CODES.has(code)) return true;
  return CONNECTION_ERROR_MESSAGES.some((m) => err.message.includes(m));
}

function describe(err: unknown): string {
  const code = (err as { code?: unknown }).code;
  const message = err instanceof Error ? err.message : String(err);
  return `code=${typeof code === 'string' ? code : 'unknown'}: ${message}`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// A pooled client that failed its liveness ping. It has been destroyed, and
// nothing but the ping was sent on it.
class DeadIdleClient extends Error {
  constructor(readonly cause: unknown) {
    super('idle database connection was dead');
  }
}

export class ReconnectingPool extends pg.Pool {
  retryDelayMs = RETRY_DELAY_MS;
  staleAfterMs = STALE_AFTER_MS;
  private readonly idleSince = new WeakMap<object, number>();

  constructor(config?: pg.PoolConfig) {
    super(config);
    // From construction: the adapter pushes the schema and seeds on this pool
    // before any Payload hook could attach a listener.
    attachPoolErrorHandler(this, console);
    this.on('release', (_err, client) => {
      this.idleSince.set(client, this.now());
    });
  }

  // pg-pool's own `query` checks out with the callback form, so routing that
  // form through the promise form puts reads and writes behind the same check.
  override connect(...args: any[]): any {
    const callback = args[0];
    if (typeof callback === 'function') {
      this.checkout().then(
        (client) =>
          callback(undefined, client, (e?: Error) => client.release(e)),
        (err: unknown) => callback(err, undefined, () => {}),
      );
      return undefined;
    }
    return this.checkout();
  }

  private async checkout(): Promise<pg.PoolClient> {
    // Every idle client may have died in the same pause, so dead ones do not
    // use up the retry; at most `max` of them can be in the pool.
    let deadIdle = 0;
    let retried = false;
    for (;;) {
      try {
        return await this.checkoutOnce();
      } catch (err) {
        if (err instanceof DeadIdleClient && deadIdle < this.maxClients()) {
          deadIdle++;
          continue;
        }
        const cause = err instanceof DeadIdleClient ? err.cause : err;
        if (retried || !isConnectionError(cause)) throw cause;
        retried = true;
        console.warn(
          `db pool: retrying checkout once after a connection error (${describe(cause)})`,
        );
        await sleep(this.retryDelayMs);
      }
    }
  }

  private async checkoutOnce(): Promise<pg.PoolClient> {
    const client = await this.acquire();
    const idleSince = this.idleSince.get(client);
    if (idleSince === undefined || this.now() - idleSince < this.staleAfterMs) {
      return client;
    }
    // A checked-out client has no pool 'error' listener; without this one a
    // dead socket's error event would crash the process.
    const ignore = () => {};
    client.on('error', ignore);
    try {
      await client.query('SELECT 1');
      return client;
    } catch (err) {
      client.release(err instanceof Error ? err : new Error(String(err)));
      throw new DeadIdleClient(err);
    } finally {
      client.removeListener('error', ignore);
    }
  }

  protected acquire(): Promise<pg.PoolClient> {
    return super.connect();
  }

  protected now(): number {
    return Date.now();
  }

  private maxClients(): number {
    return this.options.max ?? 10;
  }
}

// The `pg` module the Payload adapter builds its pool from.
export const reconnectingPg: typeof pg = { ...pg, Pool: ReconnectingPool };
