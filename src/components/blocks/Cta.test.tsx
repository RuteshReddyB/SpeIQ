// Contract for the call-to-action block's body text: on every surface it is
// drawn in the heading's colour, at full strength. Generated designs restyle
// this block per brand and keep its patterns, and body text dimmed with
// opacity drops under 4.5:1 on a mid-tone brand surface where the heading
// still passes. The template's own neutral surfaces pass either way, so this
// compares the body with the heading rather than checking a ratio.
//
// Renders to a static HTML string; see Footer.test.tsx for why there is no
// unit-test runner and how test files stay out of the site's type-check
// scope. Self-contained tsx script, run in CI by
// nextjs-template-code-quality.yml. Exits non-zero on any failure.
//
// Run locally: pnpm exec tsx src/components/blocks/Cta.test.tsx

// Explicit React import: this file sits outside tsconfig.json's scope, so the
// runner uses the classic JSX transform (see Footer.test.tsx).
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Cta } from './Cta';
import type { CtaBlock } from '../../payload-types';

const SIZE_OR_ALIGN =
  /^text-(xs|sm|base|lg|[2-9]?xl|left|center|right|justify)$/;
const DIMMING = /^(text-)?opacity-(?!100$)|^text-.+\/(\d+|\[[^\]]+\])$/;

// A variant (`md:`, `dark:`, `hover:`, `[&_a]:`) still applies its utility in
// some state, so the checks look at the utility without its variants.
function utilitiesOf(html: string, tag: 'h2' | 'p'): string[] | null {
  const match = html.match(new RegExp(`<${tag} class="([^"]*)"`));
  return match
    ? match[1]
        .split(/\s+/)
        .filter(Boolean)
        .map((name) => name.replace(/^(?:(?:\[[^\]]*\]|[^:[\]])+:)+/, ''))
    : null;
}

let failures = 0;
function check(name: string, condition: boolean): void {
  if (condition) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.error(`  FAIL ${name}`);
  }
}

const surfaces: CtaBlock['background'][] = [null, 'light', 'muted', 'dark'];
for (const background of surfaces) {
  const html = renderToStaticMarkup(
    <Cta
      blockType="cta"
      heading="Ready to talk about your books?"
      body="Request a free call and tell us about your shop."
      ctaLabel="Book a free call"
      ctaHref="/contact"
      background={background}
    />,
  );
  const label = background ?? 'default';
  const heading = utilitiesOf(html, 'h2');
  const body = utilitiesOf(html, 'p');
  check(
    `${label}: renders the heading and the body`,
    heading !== null && body !== null,
  );
  if (!heading || !body) continue;
  const dimmed = body.filter((name) => DIMMING.test(name));
  check(
    `${label}: the body is not dimmed (${dimmed.join(' ') || 'none'})`,
    dimmed.length === 0,
  );
  const ownColour = body.filter(
    (name) =>
      name.startsWith('text-') &&
      !SIZE_OR_ALIGN.test(name) &&
      !heading.includes(name),
  );
  check(
    `${label}: the body takes the heading's text colour (${ownColour.join(' ') || 'same'})`,
    ownColour.length === 0,
  );
}

if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nall checks passed');
