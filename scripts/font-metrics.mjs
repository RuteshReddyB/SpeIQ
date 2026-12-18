// Writes src/lib/font-metrics.json: for each family in the metrics table
// next/font reads, the numbers font-stylesheet.ts sizes fallback faces with.
// A site reads the committed file, never Next's internal table, so a Next
// upgrade cannot break a site's fonts. font-stylesheet.test.ts fails when the
// committed file drifts from the installed Next's table; then run
// `node scripts/font-metrics.mjs && pnpm exec prettier --write src/lib/font-metrics.json`.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

/**
 * Per family key: [category, [ascent, descent, lineGap, unitsPerEm,
 * xWidthAvg]], then the same five numbers for its 700 weight when the table
 * has one.
 */
export function slimFontMetrics(table) {
  const row = (f) => [
    f.ascent,
    f.descent,
    f.lineGap,
    f.unitsPerEm,
    f.xWidthAvg,
  ];
  const slim = {};
  for (const key of Object.keys(table).sort()) {
    const font = table[key];
    const bold = font.variants?.['700'];
    slim[key] = [font.category, row(font), ...(bold ? [row(bold)] : [])];
  }
  return slim;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const table = require('next/dist/server/capsize-font-metrics.json');
  const target = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    '../src/lib/font-metrics.json',
  );
  fs.writeFileSync(target, `${JSON.stringify(slimFontMetrics(table))}\n`);
  console.log(`wrote ${target}`);
}
