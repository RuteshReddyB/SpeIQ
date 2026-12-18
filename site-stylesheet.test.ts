// Contract for the site stylesheet a production build writes as a plain
// `<style>` after the page's title (site-stylesheet.mjs): it compiles the
// stylesheets `(frontend)/site-stylesheet.tsx` imports, in their order; the
// build swaps that module for the `.inline` one only when the sheet compiled;
// and any sheet it cannot reproduce stays with Next, with the reason.
//
// The template ships no unit-test runner, so this is a self-contained tsx
// script (run in CI by nextjs-template-code-quality.yml). Exits non-zero on
// any failure.
//
// Run locally: pnpm exec tsx site-stylesheet.test.ts

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  INLINE_SITE_STYLESHEET,
  SITE_STYLESHEET_DEFINE,
  SITE_STYLESHEET_MODULE,
  compileSiteStylesheet,
  withSiteStylesheet,
} from './site-stylesheet.mjs';

const templateDir = path.dirname(fileURLToPath(import.meta.url));

let failures = 0;
function check(name: string, condition: boolean, detail = ''): void {
  if (condition) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.error(`  FAIL ${name}${detail ? `\n        ${detail}` : ''}`);
  }
}

// A project beside the template, so its packages resolve as a site's would.
function project(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(templateDir, '.site-stylesheet-test-'));
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
  return dir;
}
const POSTCSS = `export default { plugins: { '@tailwindcss/postcss': {} } };\n`;
const MODULE = 'src/app/(frontend)/site-stylesheet.tsx';
const imports = (...specifiers: string[]) =>
  specifiers.map((s) => `import '${s}';\n`).join('') +
  'export default function SiteStylesheet() {\n  return null;\n}\n';

const made: string[] = [];
try {
  // The template as it ships.
  const shipped = await compileSiteStylesheet(templateDir);
  check(
    'the template compiles its own sheet',
    typeof shipped.css === 'string' &&
      shipped.css.includes('[data-hero]') &&
      shipped.css.includes('.reveal'),
    shipped.reason,
  );
  const config = (await withSiteStylesheet({}, templateDir)) as {
    turbopack?: { resolveAlias?: Record<string, string> };
    compiler?: { defineServer?: Record<string, string> };
  };
  const alias = config.turbopack?.resolveAlias?.[SITE_STYLESHEET_MODULE];
  check(
    "the build swaps the layout's stylesheet module for the inline one",
    alias === INLINE_SITE_STYLESHEET &&
      fs
        .readFileSync(
          path.join(templateDir, 'src/app/(frontend)/layout.tsx'),
          'utf8',
        )
        .includes(`from '${SITE_STYLESHEET_MODULE}'`),
    String(alias),
  );
  check(
    'the inline module writes the compiled sheet it is given',
    config.compiler?.defineServer?.[SITE_STYLESHEET_DEFINE] === shipped.css &&
      fs
        .readFileSync(path.join(templateDir, INLINE_SITE_STYLESHEET), 'utf8')
        .includes(SITE_STYLESHEET_DEFINE),
  );

  // Every stylesheet the module imports, in its order; text that would close
  // the `<style>` element is escaped.
  const ordered = project({
    'postcss.config.mjs': POSTCSS,
    [MODULE]: imports('../globals.css', '@/components/extra.css'),
    'src/app/globals.css': `@import 'tailwindcss';\n.first { color: red; }\n`,
    'src/components/extra.css': `.second::after { content: '</style><script>'; }\n`,
  });
  made.push(ordered);
  const both = await compileSiteStylesheet(ordered);
  check(
    'an added import is compiled after the ones before it',
    !!both.css &&
      both.css.indexOf('.first') !== -1 &&
      both.css.indexOf('.first') < both.css.indexOf('.second'),
    both.reason ?? both.css?.slice(-200),
  );
  check(
    'a closing style tag in the CSS cannot end the element',
    !!both.css && !/<\/style/i.test(both.css) && both.css.includes('<\\/style'),
    both.css?.slice(-200),
  );

  // What stays with Next.
  const cases: [string, Record<string, string>, RegExp][] = [
    [
      'a module that imports more than stylesheets',
      {
        'postcss.config.mjs': POSTCSS,
        [MODULE]: `import x from './x';\n` + imports('../globals.css'),
        'src/app/globals.css': `@import 'tailwindcss';\n`,
      },
      /imports x from/,
    ],
    [
      'a stylesheet that loads a file by a relative path',
      {
        'postcss.config.mjs': POSTCSS,
        [MODULE]: imports('../globals.css'),
        'src/app/globals.css': `@import 'tailwindcss';\n.bg { background: url(img/a.png); }\n`,
      },
      /img\/a\.png" by a relative path/,
    ],
    [
      'a project without a PostCSS config',
      {
        [MODULE]: imports('../globals.css'),
        'src/app/globals.css': `.a { color: red; }\n`,
      },
      /no postcss\.config\.mjs/,
    ],
  ];
  for (const [name, files, reason] of cases) {
    const dir = project(files);
    made.push(dir);
    const result = await compileSiteStylesheet(dir);
    const kept = await withSiteStylesheet({ marker: true }, dir);
    check(
      `${name} stays with Next`,
      result.css === undefined &&
        reason.test(result.reason ?? '') &&
        JSON.stringify(kept) === '{"marker":true}',
      result.reason ?? 'compiled',
    );
  }
} finally {
  for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
}

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nsite stylesheet contract OK');
