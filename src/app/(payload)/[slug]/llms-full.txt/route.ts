import { getPayload } from 'payload';
import config from '@payload-config';
import {
  CMS_CONTENT_TAG,
  SITE_SETTINGS_TAG,
  cmsCached,
} from '../../../../lib/cms-cache';
import { getBaseUrl } from '../../../../lib/site-url';
import { llmsResponse, requestedPart } from '../../../../payload/llms-route';
import { readLlmsFull } from '../../../../payload/llms-txt';

// The text of one section's pages, linked from /llms-full.txt and from the
// section's llms.txt.
export const dynamic = 'force-dynamic';

const read = cmsCached(
  async (section: string, part: number) =>
    readLlmsFull(await getPayload({ config }), getBaseUrl(), { section, part }),
  ['llms-section-full-txt', getBaseUrl()],
  [CMS_CONTENT_TAG, SITE_SETTINGS_TAG],
);

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
): Promise<Response> {
  const { slug } = await params;
  const part = requestedPart(request);
  return llmsResponse('section llms-full.txt', async () =>
    Number.isNaN(part) ? null : read(slug, part),
  );
}
