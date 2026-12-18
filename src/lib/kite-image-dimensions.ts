import { imageInfoUrl } from './kite-image';

// The pixel size of an image the platform CDN hosts, asked of the CDN itself
// (`fl_getinfo`). A CMS image field holds only a URL, so a component that
// must emit `width` and `height` for an image whose box the layout does not
// fix (the header logo: fixed height, width from the image's ratio) has
// nowhere else to learn the ratio. An image element without both dimensions
// is a layout shift waiting for the file, and Lighthouse's "unsized images"
// audit on every page.
//
// Server-side only: the answer is cached by Next's fetch cache for a day, so
// a site asks once per image per deploy. A render waits for it at most
// RENDER_WAIT_MS; a slower answer still lands in the cache for the next
// render, so a stalled CDN never holds a page for longer than that. Any
// failure, a late answer, or a URL off the CDN yields null and the caller
// renders without dimensions, as before.

export type ImageDimensions = { width: number; height: number };

const INFO_TIMEOUT_MS = 5_000;
const RENDER_WAIT_MS = 1_000;
const CACHE_SECONDS = 86_400;

/** The `output` size in a CDN `fl_getinfo` answer, or null for any other shape. */
export function dimensionsFromInfo(info: unknown): ImageDimensions | null {
  if (!info || typeof info !== 'object') return null;
  const output = (info as { output?: unknown }).output;
  if (!output || typeof output !== 'object') return null;
  const { width, height } = output as { width?: unknown; height?: unknown };
  if (
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return null;
  }
  return { width, height };
}

/** `dimensions` scaled to `height` pixels tall, rounded to whole pixels. */
export function scaleToHeight(
  dimensions: ImageDimensions,
  height: number,
): ImageDimensions {
  return {
    width: Math.max(
      1,
      Math.round((dimensions.width * height) / dimensions.height),
    ),
    height,
  };
}

async function fetchDimensions(
  infoUrl: string,
): Promise<ImageDimensions | null> {
  try {
    const response = await fetch(infoUrl, {
      signal: AbortSignal.timeout(INFO_TIMEOUT_MS),
      next: { revalidate: CACHE_SECONDS },
    });
    if (!response.ok) return null;
    return dimensionsFromInfo(await response.json());
  } catch {
    return null;
  }
}

export async function cdnImageDimensions(
  url: string,
  waitMs: number = RENDER_WAIT_MS,
): Promise<ImageDimensions | null> {
  const infoUrl = imageInfoUrl(url);
  if (!infoUrl) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), waitMs);
  });
  try {
    return await Promise.race([fetchDimensions(infoUrl), late]);
  } finally {
    clearTimeout(timer);
  }
}
