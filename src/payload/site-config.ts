import type { CollectionConfig } from 'payload';

// This site's own server-side Payload config, for what `generated.ts` does not
// cover. `payload.config.ts` applies it; the template ships it empty and never
// replaces a site's copy, so editing it keeps the Payload layer an unedited
// template copy that still takes template updates.
//
// - `siteCollections`: collections that are not repeating page content, such
//   as a form's submissions. Content collections (blog, case studies) belong in
//   `collections/generated.ts`, which the site's routes render.
// - `withSiteCollection`: runs on every collection, the template's included,
//   before the admin styling; return it changed to extend one, unchanged
//   otherwise.
//
// Only the Payload config sees these. The block-schema export and the site's
// content readers read `blocks/generated.ts` and `collections/generated.ts`,
// so a block or content collection belongs there, not here.
//
// Modules these import go under `src/payload/site/`, which is the site's too.
//
//   import { Consents } from './site/Consents';
//   import { withMarketingEditor } from './site/marketingEditor';
//   export const siteCollections: CollectionConfig[] = [Consents];
//   export function withSiteCollection(collection: CollectionConfig) {
//     return collection.slug === 'pages'
//       ? withMarketingEditor(collection)
//       : collection;
//   }
export const siteCollections: CollectionConfig[] = [];

export function withSiteCollection(
  collection: CollectionConfig,
): CollectionConfig {
  return collection;
}
