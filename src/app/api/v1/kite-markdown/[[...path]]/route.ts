// A page of this site as markdown, for AI agents. vercel.ts sends `/<page>.md`
// and requests that accept text/markdown here; this renders the page's own HTML,
// so the markdown always says what the page says. Platform-owned: every publish
// copies this file from the template, so it imports nothing and must build on
// any site.

import {
  FETCH_TIMEOUT_MS,
  MARKDOWN_HEADERS,
  MAX_HTML_BYTES,
  documentToMarkdown,
  isNoindex,
  markdownPath,
  pagePath,
  plain,
} from './markdown';

export const runtime = 'nodejs';

// `params` is a Promise from Next 15 and a plain object before it; the file is
// copied into sites on either, so its type accepts both.
type Context = { params: unknown };

export async function GET(request: Request, context: Context) {
  const params = (await context.params) as { path?: string[] } | undefined;
  const path = pagePath(params?.path ?? []);
  if (path === null) return plain(404, 'Not found.');
  const requestUrl = new URL(request.url);
  const pageUrl = `${requestUrl.origin}${path}${requestUrl.search}`;

  // A site behind CloudFront may answer differently when a request did not
  // come through it (kite.ai's origin hosts add noindex then). The visitor's
  // request did, so the page is read the way the visitor would have got it.
  const viaCloudFront = request.headers.get('x-amz-cf-id');
  // CloudFront also reaches Vercel under the origin's own host name, so the
  // address the visitor used is the site's published URL, not the request's.
  const publicOrigin =
    viaCloudFront && process.env.NEXT_PUBLIC_SITE_URL
      ? new URL(process.env.NEXT_PUBLIC_SITE_URL).origin
      : requestUrl.origin;

  let page: Response;
  try {
    page = await fetch(pageUrl, {
      headers: {
        accept: 'text/html',
        ...(viaCloudFront ? { 'x-amz-cf-id': viaCloudFront } : {}),
        // A preview deployment behind Vercel's protection answers its own
        // fetch with 401 unless it carries the project's bypass secret.
        ...(process.env.VERCEL_AUTOMATION_BYPASS_SECRET
          ? {
              'x-vercel-protection-bypass':
                process.env.VERCEL_AUTOMATION_BYPASS_SECRET,
            }
          : {}),
      },
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch {
    return plain(502, 'This page could not be read just now.');
  }

  if (page.status >= 300 && page.status < 400) {
    const location = page.headers.get('location');
    const target = location ? new URL(location, pageUrl) : null;
    if (
      target &&
      (target.origin === requestUrl.origin || target.origin === publicOrigin)
    ) {
      return Response.redirect(
        `${publicOrigin}${markdownPath(target.pathname)}${target.search}`,
        page.status === 301 || page.status === 308 ? 308 : 307,
      );
    }
    return plain(404, 'Not found.');
  }
  if (page.status !== 200)
    return plain(page.status === 404 ? 404 : 502, 'Not found.');
  if (!(page.headers.get('content-type') ?? '').includes('text/html')) {
    return plain(404, 'Not found.');
  }
  const html = await page.text();
  if (html.length > MAX_HTML_BYTES) return plain(404, 'Not found.');
  // A draft or noindex page has no markdown version either.
  if (isNoindex(html, page.headers.get('x-robots-tag'))) {
    return plain(404, 'Not found.');
  }

  const canonical = `${publicOrigin}${path}`;
  return new Response(documentToMarkdown(html, canonical), {
    headers: { ...MARKDOWN_HEADERS, link: `<${canonical}>; rel="canonical"` },
  });
}
