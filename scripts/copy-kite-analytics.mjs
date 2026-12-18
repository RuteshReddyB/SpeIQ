// Puts the analytics SDK the lockfile resolved into public/ as
// /kite-analytics.js, minified with the SWC build Next ships: the served file
// is about a quarter of the source, which is what Lighthouse's "minify
// JavaScript" audit asks for. The source stays the package's file; only the
// served copy changes. Minification that is unavailable for any reason falls
// back to a plain copy, so a build never fails on this step. Run by the
// template's `prebuild` and `predev` scripts.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const source = require.resolve('@appsmithorg/kite-analytics/kite-analytics.js');
const target = path.join(process.cwd(), 'public', 'kite-analytics.js');

let code = fs.readFileSync(source, 'utf8');
try {
  const { loadBindings } = require('next/dist/build/swc');
  const bindings = await loadBindings();
  const result = await bindings.minify(code, { compress: true, mangle: true });
  const minified = typeof result === 'string' ? result : result?.code;
  if (typeof minified !== 'string' || !minified.trim()) {
    throw new Error('minifier returned no code');
  }
  code = minified;
} catch (error) {
  console.warn(
    `kite-analytics: serving the SDK unminified (${error instanceof Error ? error.message : error})`,
  );
}
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, code);
