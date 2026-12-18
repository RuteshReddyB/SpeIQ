import { getPayload } from 'payload';
import config from '@payload-config';
import {
  CMS_CONTENT_TAG,
  SITE_SETTINGS_TAG,
  cmsCached,
} from '../../../lib/cms-cache';
import { getBaseUrl } from '../../../lib/site-url';
import { llmsResponse, requestedPart } from '../../../payload/llms-route';
import { readLlmsFull } from '../../../payload/llms-txt';

export const dynamic = 'force-dynamic';

const read = cmsCached(
  async (part: number) =>
    readLlmsFull(await getPayload({ config }), getBaseUrl(), { part }),
  ['llms-full-txt', getBaseUrl()],
  [CMS_CONTENT_TAG, SITE_SETTINGS_TAG],
);

export async function GET(request: Request): Promise<Response> {
  const part = requestedPart(request);
  return llmsResponse('llms-full.txt', async () =>
    Number.isNaN(part) ? null : read(part),
  );
}
