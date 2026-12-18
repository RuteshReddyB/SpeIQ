import { getPayload } from 'payload';
import config from '@payload-config';
import {
  CMS_CONTENT_TAG,
  SITE_SETTINGS_TAG,
  cmsCached,
} from '../../../../lib/cms-cache';
import { getBaseUrl } from '../../../../lib/site-url';
import { llmsResponse, requestedPart } from '../../../../payload/llms-route';
import { readLlmsSection } from '../../../../payload/llms-txt';

// One section's llms.txt, linked from the root /llms.txt. The segment is
// named `slug` like the CMS catch-all's, since Next refuses two names for one
// dynamic segment.
export const dynamic = 'force-dynamic';

const read = cmsCached(
  async (section: string, part: number) =>
    readLlmsSection(await getPayload({ config }), getBaseUrl(), section, part),
  ['llms-section-txt', getBaseUrl()],
  [CMS_CONTENT_TAG, SITE_SETTINGS_TAG],
);

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
): Promise<Response> {
  const { slug } = await params;
  const part = requestedPart(request);
  return llmsResponse('section llms.txt', async () =>
    Number.isNaN(part) ? null : read(slug, part),
  );
}
