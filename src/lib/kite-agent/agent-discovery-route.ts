import { getPayload } from 'payload';
import config from '@payload-config';
import { SITE_SETTINGS_TAG, cmsCached } from '../cms-cache';

const brandName = cmsCached(
  async () => {
    const settings = await (
      await getPayload({ config })
    ).findGlobal({
      slug: 'site-settings',
      depth: 0,
      select: { brandName: true },
    });
    return settings.brandName?.trim() || '';
  },
  ['agent-discovery-brand'],
  [SITE_SETTINGS_TAG],
);

export const brandFor = async (origin: string) =>
  (await brandName()) || new URL(origin).host;

// Discovery documents name the host that served them (Poppy requires it), so
// the same site on a custom domain and its default domain each describe
// themselves.
export async function discoveryResponse(
  request: Request,
  build: (origin: string) => Promise<object>,
): Promise<Response> {
  const url = new URL(request.url);
  const local = ['localhost', '127.0.0.1'].includes(url.hostname);
  const origin = `${local ? url.protocol : 'https:'}//${url.host}`;
  try {
    return Response.json(await build(origin), {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('[agent discovery] CMS read failed', error);
    return Response.json(
      { error: 'Site information is temporarily unavailable.' },
      { status: 503, headers: { 'Retry-After': '30' } },
    );
  }
}
