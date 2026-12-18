// Pool-level 'error' listener for the Payload postgres adapter's pool.
//
// Neon terminates idle connections server-side (Postgres 57P01,
// "terminating connection due to administrator command"), and a dropped
// socket ends one with "Connection terminated unexpectedly". node-postgres
// surfaces either as a pool-level 'error' event for the dead idle client, and
// with no listener Node escalates it to an uncaughtException that ends the
// process. The pool has already discarded the dead client and the next query
// dials a fresh connection, so 57P01 idle churn is one warn line. Other pool
// errors stay at error so they remain distinguishable from that churn.
//
// `ReconnectingPool` attaches this in its constructor: the adapter runs the
// schema push and the seed on the pool before Payload calls any config hook.

export const NEON_IDLE_TERMINATION_CODE = '57P01';

type PoolLike = {
  on(event: 'error', listener: (err: Error) => void): unknown;
};

export type PoolErrorLogger = {
  warn(message: string): unknown;
  error(message: string): unknown;
};

export function attachPoolErrorHandler(
  pool: PoolLike,
  logger: PoolErrorLogger,
): void {
  pool.on('error', (err) => {
    try {
      const code = (err as { code?: string }).code ?? 'unknown';
      if (code === NEON_IDLE_TERMINATION_CODE) {
        logger.warn(
          `db pool: server closed an idle connection (code=${code}): ${err.message}`,
        );
      } else {
        logger.error(
          `db pool: connection error (code=${code}): ${err.message}`,
        );
      }
    } catch {
      // The error handler itself must never throw.
    }
  });
}
