// Contract for the site-owned Payload config seam: a site's `site-config.ts`
// adds collections and changes any collection, the template's included,
// without editing `payload.config.ts`, and the admin styling still reaches
// what it changed.
//
// The template ships no unit-test runner, so this is a self-contained tsx
// script (run in CI by nextjs-template-code-quality.yml).
//
// Run locally: pnpm exec tsx src/payload/collections/compose.test.ts

import type { CollectionConfig } from 'payload';
import { composeCollections } from './compose';
import { contentCollectionSlugs } from '../../admin/ideaPanelFlow';
import * as shipped from '../site-config';

let failures = 0;
function check(name: string, condition: boolean): void {
  if (condition) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.error(`  FAIL  ${name}`);
  }
}

const pages: CollectionConfig = {
  slug: 'pages',
  fields: [{ name: 'title', type: 'text' }],
};
const consents: CollectionConfig = {
  slug: 'consents',
  fields: [{ name: 'email', type: 'email' }],
};

const plain = composeCollections([pages], shipped);
check(
  'the shipped site config adds and changes nothing',
  plain.map((c) => c.slug).join() === 'pages' &&
    plain[0].fields.map((f) => ('name' in f ? f.name : '')).join() === 'title',
);

const empty = composeCollections([pages], {});
check(
  'a site config with neither export still loads',
  empty.map((c) => c.slug).join() === 'pages',
);

const composed = composeCollections([pages], {
  siteCollections: [consents],
  withSiteCollection: (collection) =>
    collection.slug === 'pages'
      ? {
          ...collection,
          fields: [...collection.fields, { name: 'summary', type: 'textarea' }],
        }
      : collection,
});
const bySlug = new Map(composed.map((c) => [c.slug, c]));
check('a site collection is registered', bySlug.has('consents'));
check(
  'the admin never offers a site collection to the planner as page content',
  !contentCollectionSlugs(composed).includes('consents'),
);
const extended = bySlug.get('pages');
const summary = extended?.fields.find(
  (f) => 'name' in f && f.name === 'summary',
);
check('the site can extend a template collection', summary !== undefined);
check(
  'the admin styling reaches a field the site added',
  summary !== undefined &&
    JSON.stringify(summary) !==
      JSON.stringify({ name: 'summary', type: 'textarea' }),
);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nall checks passed');
