// Contract for the database URL the Payload adapter hands `pg`. Kite stores
// Neon's `sslmode=require` URL, and `pg-connection-string` 2.x emits a
// `SECURITY WARNING` for that mode (and for `prefer` and `verify-ca`), which the
// preview surfaced as a console error. The URL `pg` receives must parse without
// that warning, keep every other parsed setting, and still verify the server's
// certificate and hostname; a URL that cannot connect must still fail.
//
// Every URL here is synthetic. The parser warns once per process, so each
// parse runs in a fresh `node` that loads the template's own `pg`. The template
// ships no unit-test runner, so this is a self-contained tsx script (run in CI
// by nextjs-template-code-quality.yml). It needs `openssl` for its test
// certificates.
//
// Run locally: pnpm exec tsx src/payload/database-url.test.ts

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import pg from 'pg';
import { verifiedTlsDatabaseUrl } from './database-url';

let failures = 0;
function check(name: string, condition: boolean, detail = ''): void {
  if (condition) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.error(`  FAIL ${name}${detail ? `\n        ${detail}` : ''}`);
  }
}

type Parsed = {
  warnings: string[];
  config: Record<string, unknown>;
  ssl:
    | false
    | true
    | undefined
    | {
        rejectUnauthorized: unknown;
        overridesServerIdentity: boolean;
        hasCa: boolean;
      };
};

const PARSE_IN_FRESH_PROCESS = `
const pg = require('pg');
const warnings = [];
process.on('warning', (w) => warnings.push(w.message));
const client = new pg.Client({ connectionString: process.env.URL_UNDER_TEST });
const p = client.connectionParameters;
const ssl = p.ssl;
setImmediate(() => {
  process.stdout.write(JSON.stringify({
    warnings,
    config: {
      user: p.user, password: p.password, host: p.host, port: p.port,
      database: p.database, options: p.options,
      application_name: p.application_name,
      connect_timeout: p.connect_timeout,
    },
    ssl: typeof ssl === 'object' && ssl !== null
      ? {
          rejectUnauthorized: ssl.rejectUnauthorized,
          overridesServerIdentity: typeof ssl.checkServerIdentity === 'function',
          hasCa: typeof ssl.ca === 'string',
        }
      : ssl,
  }));
});
`;

function parseWithPg(url: string): Parsed {
  const out = execFileSync(process.execPath, ['-e', PARSE_IN_FRESH_PROCESS], {
    cwd: process.cwd(),
    env: { ...process.env, URL_UNDER_TEST: url, NODE_OPTIONS: '' },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  return JSON.parse(out) as Parsed;
}

const securityWarnings = (parsed: Parsed) =>
  parsed.warnings.filter((w) => w.includes('SECURITY WARNING'));

const verifiesTls = (parsed: Parsed) =>
  typeof parsed.ssl === 'object' &&
  parsed.ssl.rejectUnauthorized !== false &&
  !parsed.ssl.overridesServerIdentity;

const NEON_POOLED =
  'postgresql://neondb_owner:npg_SyntheticPw0rd@ep-quiet-fog-a1b2c3d4-pooler.us-east-2.aws.neon.tech/neondb';

// URLs whose mode the parser warns about: each must reach `pg` as verified TLS
// with no warning and otherwise the same settings.
const ALIASED: Array<[string, string]> = [
  [
    'Neon pooled URI as Kite stores it',
    `${NEON_POOLED}?sslmode=require&channel_binding=require`,
  ],
  ['sslmode=require alone', `${NEON_POOLED}?sslmode=require`],
  ['sslmode=prefer', `${NEON_POOLED}?sslmode=prefer`],
  ['sslmode=verify-ca', `${NEON_POOLED}?sslmode=verify-ca`],
  [
    'encoded credentials, a port and more parameters',
    'postgres://kite%2Buser:p%40ss%2Fw%3Ard%20x@ep-quiet-fog-a1b2c3d4-pooler.eu-central-1.aws.neon.tech:5432/site%20db' +
      '?application_name=kite%20site&sslmode=require&options=endpoint%3Dep-quiet-fog-a1b2c3d4&connect_timeout=10',
  ],
  [
    'a repeated sslmode whose last value is require',
    `${NEON_POOLED}?sslmode=disable&channel_binding=require&sslmode=require`,
  ],
];

// URLs the parser does not warn about: never ours to change.
const UNCHANGED: Array<[string, string]> = [
  ['no sslmode', NEON_POOLED],
  ['sslmode=verify-full', `${NEON_POOLED}?sslmode=verify-full`],
  ['sslmode=disable', `${NEON_POOLED}?sslmode=disable`],
  ['sslmode=no-verify', `${NEON_POOLED}?sslmode=no-verify`],
  [
    'an explicit libpq-compatible require',
    `${NEON_POOLED}?uselibpqcompat=true&sslmode=require`,
  ],
  ['a unix socket path', '/var/run/postgresql neondb'],
  ['an unset APP_DATABASE_URL', ''],
];

console.log('Aliased SSL modes reach pg as verified TLS, without the warning:');
for (const [name, url] of ALIASED) {
  const fixed = verifiedTlsDatabaseUrl(url);
  const before = parseWithPg(url);
  const after = parseWithPg(fixed);
  check(
    `${name}: the stored URL reproduces the parser's SECURITY WARNING`,
    securityWarnings(before).length === 1,
    JSON.stringify(before.warnings),
  );
  check(
    `${name}: the URL pg is given parses with no SECURITY WARNING`,
    securityWarnings(after).length === 0,
    securityWarnings(after).join(' | '),
  );
  check(
    `${name}: pg verifies the certificate and hostname`,
    verifiesTls(after),
    JSON.stringify(after.ssl),
  );
  check(
    `${name}: host, credentials, database and parameters are unchanged`,
    JSON.stringify(after.config) === JSON.stringify(before.config),
    `${JSON.stringify(before.config)} -> ${JSON.stringify(after.config)}`,
  );
}

console.log('Other URLs are passed through as they are:');
for (const [name, url] of UNCHANGED) {
  check(name, verifiedTlsDatabaseUrl(url) === url, verifiedTlsDatabaseUrl(url));
}
check(
  'a libpq-compatible require parses without the warning already',
  securityWarnings(
    parseWithPg(`${NEON_POOLED}?uselibpqcompat=true&sslmode=require`),
  ).length === 0,
);

// A real TLS handshake with pg against a local server that answers Postgres'
// SSLRequest, so the verification above is the one pg actually performs.
const certDir = mkdtempSync(path.join(tmpdir(), 'kite-pg-tls-'));
function selfSigned(name: string, subjectAltName: string) {
  const key = path.join(certDir, `${name}.key`);
  const cert = path.join(certDir, `${name}.crt`);
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      `/CN=${name}`,
      '-addext',
      `subjectAltName=${subjectAltName}`,
      '-keyout',
      key,
      '-out',
      cert,
    ],
    { stdio: 'ignore' },
  );
  return { key: readFileSync(key), cert: readFileSync(cert), certPath: cert };
}

const SSL_REQUEST_CODE = 80877103;

async function tlsServer(identity: { key: Buffer; cert: Buffer }) {
  let handshakes = 0;
  const server = net.createServer((socket) => {
    socket.once('data', (data) => {
      if (data.length < 8 || data.readInt32BE(4) !== SSL_REQUEST_CODE) {
        socket.destroy();
        return;
      }
      socket.write('S');
      const secure = new tls.TLSSocket(socket, {
        isServer: true,
        key: identity.key,
        cert: identity.cert,
      });
      secure.on('secure', () => {
        handshakes++;
        // Past TLS this is not a Postgres server; hang up.
        secure.destroy();
      });
      secure.on('error', () => socket.destroy());
    });
    socket.on('error', () => {});
  });
  await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));
  const { port } = server.address() as net.AddressInfo;
  return {
    port,
    handshakes: () => handshakes,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function connectError(
  url: string,
): Promise<NodeJS.ErrnoException | undefined> {
  const client = new pg.Client({
    connectionString: url,
    connectionTimeoutMillis: 5000,
  });
  try {
    await client.connect();
    return undefined;
  } catch (error) {
    return error as NodeJS.ErrnoException;
  } finally {
    await client.end().catch(() => {});
  }
}

const TLS_ERROR_CODES = new Set([
  'ERR_TLS_CERT_ALTNAME_INVALID',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
]);

async function handshakeChecks(): Promise<void> {
  const matching = selfSigned('kite-local', 'DNS:localhost');
  const otherHost = selfSigned('kite-other', 'DNS:other.invalid');
  const credentials = 'kite%2Buser:p%40ss%2Fw%3Ard';

  console.log('pg connects with verified TLS:');
  {
    const server = await tlsServer(matching);
    const stored = `postgresql://${credentials}@localhost:${server.port}/neondb?sslmode=require&sslrootcert=${encodeURIComponent(matching.certPath)}&channel_binding=require`;
    const error = await connectError(verifiedTlsDatabaseUrl(stored));
    check(
      'a certificate for the host, signed by the trusted root, completes the handshake',
      server.handshakes() === 1 && !TLS_ERROR_CODES.has(error?.code ?? ''),
      `handshakes=${server.handshakes()} error=${error?.code} ${error?.message}`,
    );
    await server.close();
  }
  {
    const server = await tlsServer(otherHost);
    const stored = `postgresql://${credentials}@localhost:${server.port}/neondb?sslmode=require&sslrootcert=${encodeURIComponent(otherHost.certPath)}`;
    const error = await connectError(verifiedTlsDatabaseUrl(stored));
    check(
      'a trusted certificate for another host is refused (hostname checked)',
      error?.code === 'ERR_TLS_CERT_ALTNAME_INVALID',
      `error=${error?.code} ${error?.message}`,
    );
    await server.close();
  }
  {
    const server = await tlsServer(matching);
    const stored = `postgresql://${credentials}@localhost:${server.port}/neondb?sslmode=require&channel_binding=require`;
    const error = await connectError(verifiedTlsDatabaseUrl(stored));
    check(
      'a certificate no trusted root signed is refused (certificate checked)',
      error?.code === 'DEPTH_ZERO_SELF_SIGNED_CERT',
      `error=${error?.code} ${error?.message}`,
    );
    await server.close();
  }

  console.log('Configuration and connection errors still surface:');
  {
    const closed = await tlsServer(matching);
    const { port } = closed;
    await closed.close();
    const error = await connectError(
      verifiedTlsDatabaseUrl(
        `postgresql://${credentials}@localhost:${port}/neondb?sslmode=require`,
      ),
    );
    check(
      'an unreachable database fails to connect',
      error?.code === 'ECONNREFUSED',
      `error=${error?.code} ${error?.message}`,
    );
  }
  {
    let thrown: unknown;
    try {
      new pg.Client({
        connectionString: verifiedTlsDatabaseUrl(
          'postgresql://neondb_owner:npg_SyntheticPw0rd@[not-a-host/neondb?sslmode=require',
        ),
      });
    } catch (error) {
      thrown = error;
    }
    check('an unparsable URL still throws in pg', thrown instanceof Error);
  }
}

handshakeChecks()
  .catch((error) => {
    failures++;
    console.error('  FAIL handshake checks crashed', error);
  })
  .finally(() => {
    rmSync(certDir, { recursive: true, force: true });
    if (failures > 0) {
      console.error(`\n${failures} check(s) failed`);
      process.exit(1);
    }
    console.log('\nall checks passed');
  });
