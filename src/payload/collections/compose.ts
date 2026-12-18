import type { CollectionConfig } from 'payload';
import { SITE_COLLECTION_MARK } from '../../admin/ideaPanelFlow';
import { withKiteAdmin } from '../kiteAdmin';

/**
 * What a site's `site-config.ts` exports. Both are optional, so a site whose
 * file predates the seam, or leaves one out, still loads.
 */
export type SiteConfig = {
  siteCollections?: CollectionConfig[];
  withSiteCollection?: (collection: CollectionConfig) => CollectionConfig;
};

/**
 * The collections `payload.config.ts` registers: the template's and the
 * site's, each passed through the site's `withSiteCollection` and then the
 * admin styling, so a collection the site extends is styled like the rest.
 */
export function composeCollections(
  template: CollectionConfig[],
  site: SiteConfig,
): CollectionConfig[] {
  const { siteCollections = [], withSiteCollection = (c) => c } = site;
  // Marked so the admin never offers one to the planner as page content.
  const marked = siteCollections.map((collection) => ({
    ...collection,
    admin: {
      ...collection.admin,
      custom: { ...collection.admin?.custom, [SITE_COLLECTION_MARK]: true },
    },
  }));
  return [...template, ...marked]
    .map((collection) => withSiteCollection(collection))
    .map(withKiteAdmin);
}
