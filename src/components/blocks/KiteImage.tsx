import type { ImgHTMLAttributes } from 'react';
import { preload } from 'react-dom';
import {
  isResizable,
  type KiteImageFormat,
  kiteImageUrl,
  RESPONSIVE_WIDTHS,
  SRCSET_FALLBACK_WIDTH,
  SRCSET_WIDTHS,
} from '../../lib/kite-image';

// The one way template components draw a CMS image: an `<img>` whose `srcset`
// asks the CDN for a resized copy instead of the original upload (see
// lib/kite-image.ts), lazy unless it is the page's main image. A CDN image
// sits in a `<picture>` whose AVIF source every current browser takes; the
// `<img>` keeps the CDN's own format choice for the rest. The `<picture>` is
// `display: contents`, so the `<img>` is still the box the layout sizes. Not
// next/image, so the output does not depend on the site's next.config, and
// nothing here reads the request, so the cached page is the same for every
// visitor.
//
// Size the image one of three ways:
//   sizes            — width follows the layout; `sizes` is the rendered width
//                      per breakpoint, exactly as in the HTML attribute.
//   width + height   — a fixed pixel box (avatar, icon). Both are emitted, and
//                      the CDN copy covers the box whatever the image's ratio;
//                      with `fit="contain"` it fits inside the box instead,
//                      for an image drawn with object-contain (a logo slot).
//   height           — fixed height, width from the image's own ratio.
// `width`/`height` are emitted only where the layout fixes them: a CMS image
// field is a bare URL, so its intrinsic size is unknown here. In fixed-height
// mode pair it with the matching `h-*` class: Tailwind's preflight sets `img`
// height to auto, so only the class reserves the row before the file loads.
//
// `src` may be an optional image field as Payload types it (`string | null`):
// an empty one draws nothing and preloads nothing, so a component can pass the
// field straight through. A URL that is present is drawn as written even when
// malformed, so a bad value stays visible.
type Sizing =
  | { sizes: string; width?: never; height?: never; fit?: never }
  | { width: number; height: number; sizes?: never; fit?: 'cover' | 'contain' }
  | { height: number; width?: never; sizes?: never; fit?: never };

export type KiteImageProps = Omit<
  ImgHTMLAttributes<HTMLImageElement>,
  'src' | 'srcSet' | 'sizes' | 'width' | 'height' | 'fetchPriority'
> & {
  src: string | null | undefined;
  alt: string;
  // The page's largest above-the-fold image: fetched first and preloaded, as
  // next/image's `preload` does. Use it on one image per page.
  preload?: boolean;
  // In a slideshow or photo viewer that shows one image and changes its `src`,
  // the images the visitor can switch to next (the previous and the next one).
  // Each is drawn now as a hidden `<img>` fetched at low priority, keyed by its
  // address, so switching to it shows the element that already holds the file
  // instead of a blank box while it downloads. Pass it only while the viewer
  // is open: a hidden photo downloads as soon as it is drawn. A photo shown
  // this way does not fire `onLoad` again, so never hide the image until
  // `onLoad`. A slider whose slides sit side by side in one track needs none:
  // each slide is its own lazy image.
  loadAhead?: readonly string[];
} & Sizing;

export function KiteImage({ loadAhead, src, ...rest }: KiteImageProps) {
  if (!src) return null;
  const props = { ...rest, src };
  const ahead = [...new Set(loadAhead)].filter((url) => url && url !== src);
  if (ahead.length === 0) return <OneImage {...props} />;
  const { sizes, width, height, fit } = props;
  const sizing = { sizes, width, height, fit } as Sizing;
  // One flat keyed list: React matches keys only among siblings, so the shown
  // photo and the ones ahead must share it for a switch to reuse an element.
  return (
    <>
      {[props.src, ...ahead].map((src) =>
        src === props.src ? (
          <OneImage key={src} {...props} />
        ) : (
          <OneImage
            key={src}
            {...sizing}
            src={src}
            alt=""
            className={props.className}
            ahead
          />
        ),
      )}
    </>
  );
}

function OneImage({
  src,
  alt,
  preload: isMain = false,
  ahead = false,
  loading,
  sizes,
  width,
  height,
  fit,
  ...rest
}: Omit<KiteImageProps, 'loadAhead' | 'src'> & {
  src: string;
  ahead?: boolean;
}) {
  // The main image leaves out the grid-tile widths (384, 480). Its preload
  // repeats every width as a full CDN address ahead of the page's title, and
  // each one pushes the title further from the start of the HTML a crawler
  // reads. The cost is a 1x phone, which now takes the 640 copy.
  const widths = isMain ? RESPONSIVE_WIDTHS : SRCSET_WIDTHS;
  // The srcset and the `src` for browsers that ignore srcset, in `format`.
  const deliver = (format: KiteImageFormat) => {
    if (sizes) {
      return {
        srcSet: widths
          .map((w) => `${kiteImageUrl(src, { width: w }, format)} ${w}w`)
          .join(', '),
        src: kiteImageUrl(src, { width: SRCSET_FALLBACK_WIDTH }, format),
      };
    }
    const at = (scale: number) =>
      width !== undefined
        ? kiteImageUrl(
            src,
            {
              width: width * scale,
              height: height === undefined ? undefined : height * scale,
              fit,
            },
            format,
          )
        : kiteImageUrl(src, { height: (height ?? 0) * scale }, format);
    return { srcSet: `${at(1)} 1x, ${at(2)} 2x`, src: at(2) };
  };
  const auto = isResizable(src) ? deliver('auto') : undefined;
  const avif = isResizable(src) ? deliver('avif') : undefined;
  if (isMain) {
    // Only browsers that decode AVIF use this preload, and they are the ones
    // that take the AVIF source, so no browser fetches the main image twice.
    preload(avif?.src ?? src, {
      as: 'image',
      fetchPriority: 'high',
      imageSrcSet: avif?.srcSet,
      imageSizes: avif ? sizes : undefined,
      type: avif ? 'image/avif' : undefined,
    });
  }
  const img = (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      {...rest}
      alt={alt}
      width={width}
      height={width !== undefined ? height : undefined}
      sizes={auto ? sizes : undefined}
      srcSet={auto?.srcSet}
      src={auto?.src ?? src}
      hidden={ahead || rest.hidden}
      loading={isMain || ahead ? 'eager' : (loading ?? 'lazy')}
      fetchPriority={isMain ? 'high' : ahead ? 'low' : undefined}
      decoding={rest.decoding ?? 'async'}
    />
  );
  if (!avif) return img;
  return (
    <picture className="contents">
      <source type="image/avif" srcSet={avif.srcSet} sizes={sizes} />
      {img}
    </picture>
  );
}
