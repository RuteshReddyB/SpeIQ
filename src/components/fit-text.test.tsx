// Contract for FitText's first paint: before the browser measures the line,
// the server's markup already keeps it on one line and sizes it from the
// letter count against its own box, so a long name starts smaller than a
// short one and neither waits on a `vw` guess. The measurement itself needs a
// browser; static render, no test runner, as Footer.test.tsx explains.
// Run locally: pnpm exec tsx src/components/fit-text.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FitText } from './fit-text';

let failures = 0;
function check(name: string, condition: boolean): void {
  if (condition) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.error(`  FAIL ${name}`);
  }
}

function estimate(markup: string): number {
  const match = /font-size:max\([\d.]+rem, ([\d.]+)cqw\)/.exec(markup);
  return match ? Number(match[1]) : NaN;
}

const long = renderToStaticMarkup(
  <FitText className="font-display uppercase" aria-hidden="true">
    Mercer Lyle LLP
  </FitText>,
);
const short = renderToStaticMarkup(<FitText>Quill</FitText>);

check('the line never wraps', long.includes('whitespace-nowrap'));
check(
  'a box with no width still shows the text',
  long.includes('font-size:max(0.75rem,'),
);
check(
  "the box is the size's reference",
  long.includes('[container-type:inline-size]') && long.includes('w-full'),
);
check(
  "the caller's classes and attributes style the box",
  long.includes('font-display uppercase') &&
    long.includes('aria-hidden="true"'),
);
check(
  'a long name starts smaller than a short one',
  estimate(long) > 0 && estimate(long) < estimate(short),
);
check(
  'the estimate fits the box',
  // 15 letters at 0.6em each fill 100cqw at about 11.1cqw.
  Math.abs(estimate(long) - 100 / (15 * 0.6)) < 0.01,
);

if (failures > 0) {
  console.error(`${failures} FitText check(s) failed`);
  process.exit(1);
}
console.log('FitText contract holds');
