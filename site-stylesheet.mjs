import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { MODERN_BROWSERSLIST_TARGET } from 'next/constants.js';

// The public site's stylesheet, compiled once per production build and handed
// to `(frontend)/site-stylesheet.tsx`, which writes it as a plain `<style>`.
//
// Next's `experimental.inlineCss` emits a stylesheet as `<style precedence>`,
// and React's server renderer writes every such style ahead of the hoisted
// `<title>` and `<meta>` tags. A crawler that reads only the start of the raw
// HTML then meets tens of kilobytes of CSS before the page says what it is. A
// `<style>` without `href`/`precedence` stays where the layout writes it, after
// the title and description, and still needs no stylesheet request.
// Stylesheets imported anywhere else (a block's, a CSS module) stay with Next,
// and React now writes them before this sheet: against it they win on
// specificity, not on order.
//
// The layout imports the module below, whose stylesheet imports are what
// development hot-reloads and what this file compiles, in their order. A
// production build that compiles the sheet points that import at the `.inline`
// module instead, which writes the compiled text. When the build cannot produce
// the sheet as Next would, or does not run on Turbopack (`next build
// --webpack`), the imports stay as they are.
export const SITE_STYLESHEET_DEFINE = '__KITE_SITE_STYLESHEET__';
export const SITE_STYLESHEET_MODULE = '@/app/(frontend)/site-stylesheet';
const SITE_STYLESHEET_FILE = 'src/app/(frontend)/site-stylesheet.tsx';
export const INLINE_SITE_STYLESHEET =
  './src/app/(frontend)/site-stylesheet.inline.tsx';

// The stylesheets the module imports, as project paths, or the reason they
// cannot be compiled here. Anything else it imports would be lost when the
// build swaps the module, so that leaves the sheet to Next.
function siteStylesheets(projectDir) {
  const file = path.join(projectDir, SITE_STYLESHEET_FILE);
  if (!fs.existsSync(file))
    return { reason: `${SITE_STYLESHEET_FILE} does not exist` };
  const sheets = [];
  for (const [, specifier] of fs
    .readFileSync(file, 'utf8')
    .matchAll(/^\s*import\s+([^;]*?)\s*;?\s*$/gm)) {
    const bare = /^['"]([^'"]+\.css)['"]$/.exec(specifier)?.[1];
    if (!bare)
      return { reason: `${SITE_STYLESHEET_FILE} imports ${specifier}` };
    const resolved = bare.startsWith('@/')
      ? path.join(projectDir, 'src', bare.slice(2))
      : path.resolve(path.dirname(file), bare);
    if (!fs.existsSync(resolved)) return { reason: `${bare} does not exist` };
    sheets.push(resolved);
  }
  if (!sheets.length)
    return { reason: `${SITE_STYLESHEET_FILE} imports no stylesheet` };
  return { sheets };
}

// The template's PostCSS setup, which this file reproduces: Tailwind v4 (which
// also resolves the imports) plus plugins named in an object.
const TAILWIND = '@tailwindcss/postcss';

// What Next does after PostCSS: Lightning CSS lowers the sheet for the project's
// browserslist (Next's default without one), adding the fallbacks older
// browsers need, and minifies it. Lightning CSS is loaded as Tailwind loads it.
async function lowerAndMinify(css, projectDir) {
  const require = createRequire(path.join(projectDir, 'package.json'));
  const tailwindNode = createRequire(require.resolve('@tailwindcss/node'));
  const { transform, browserslistToTargets, Features } =
    tailwindNode('lightningcss');
  const browserslist = require('browserslist');
  const configured = browserslist.loadConfig({
    path: projectDir,
    env: 'production',
  });
  const browsers = configured?.length
    ? browserslist(configured)
    : MODERN_BROWSERSLIST_TARGET;
  const { code } = transform({
    filename: 'site-stylesheet.css',
    code: Buffer.from(css),
    minify: true,
    targets: browserslistToTargets(browserslist(browsers)),
    // Next writes `(width>=40rem)` as `(min-width:40rem)`, which Safari
    // before 16.4 also reads.
    include: Features.MediaQueries,
  });
  return code.toString();
}

// A path-relative url() is resolved against the page's address once the sheet
// is inline; Next's own pipeline rewrites one to a bundled asset instead.
function relativeUrl(css) {
  for (const [, raw] of css.matchAll(/url\(([^)]*)\)/gi)) {
    const ref = raw.trim().replace(/^['"]|['"]$/g, '');
    if (ref && !/^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(ref)) return ref;
  }
  return null;
}

// The compiled sheet, or the reason this build leaves it to Next.
export async function compileSiteStylesheet(projectDir) {
  const { sheets, reason } = siteStylesheets(projectDir);
  if (!sheets) return { reason };
  const configFile = path.join(projectDir, 'postcss.config.mjs');
  if (!fs.existsSync(configFile)) return { reason: 'no postcss.config.mjs' };
  const { default: config } = await import(pathToFileURL(configFile).href);
  const named = config?.plugins;
  if (!named || typeof named !== 'object' || Array.isArray(named)) {
    return { reason: 'postcss.config.mjs does not name its plugins' };
  }
  if (!(TAILWIND in named)) return { reason: `no ${TAILWIND} in PostCSS` };

  const { default: postcss } = await import('postcss');
  const plugins = [];
  for (const [name, options] of Object.entries(named)) {
    if (options === false) continue;
    const { default: plugin } = await import(name);
    // Optimized as in a production build, whatever NODE_ENV the config saw.
    plugins.push(
      plugin(name === TAILWIND ? { optimize: true, ...options } : options),
    );
  }
  // Tailwind resolves and inlines the imports and scans the project for class
  // names, as Next's CSS pipeline does with the same config.
  const entry = path.join(projectDir, 'src/app/.site-stylesheet.css');
  const source = sheets
    .map((file) => {
      const from = path.relative(path.dirname(entry), file);
      return `@import ${JSON.stringify(from.startsWith('.') ? from : `./${from}`)};`;
    })
    .join('\n');
  const { css: processed } = await postcss(plugins).process(source, {
    from: entry,
    map: false,
  });
  const css = await lowerAndMinify(processed, projectDir);
  const relative = relativeUrl(css);
  if (relative) return { reason: `it loads "${relative}" by a relative path` };
  // A `</style` in a string would close the element; `\/` is still `/` to CSS.
  return { css: css.replace(/<\/(style)/gi, '<\\/$1') };
}

// Next loads its config more than once per build; the sheet compiles once.
const compiled = new Map();
function compileOnce(projectDir) {
  if (!compiled.has(projectDir)) {
    compiled.set(
      projectDir,
      compileSiteStylesheet(projectDir).catch((error) => ({
        reason: error instanceof Error ? error.message : String(error),
      })),
    );
  }
  return compiled.get(projectDir);
}

export async function withSiteStylesheet(config, projectDir) {
  const first = !compiled.has(projectDir);
  const result = await compileOnce(projectDir);
  if (result.css === undefined) {
    if (first)
      console.warn(
        `The site stylesheet stays a Next.js stylesheet, ahead of the page title: ${result.reason}`,
      );
    return config;
  }
  return {
    ...config,
    turbopack: {
      ...config.turbopack,
      resolveAlias: {
        ...config.turbopack?.resolveAlias,
        [SITE_STYLESHEET_MODULE]: INLINE_SITE_STYLESHEET,
      },
    },
    compiler: {
      ...config.compiler,
      defineServer: {
        ...config.compiler?.defineServer,
        [SITE_STYLESHEET_DEFINE]: result.css,
      },
    },
  };
}
