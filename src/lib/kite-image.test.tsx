// Contract for how template components deliver CMS images (lib/kite-image.ts,
// components/blocks/KiteImage.tsx). What it pins:
//   - an original upload on the platform CDN is requested resized, in the
//     browser's best format, with a srcset — never as the multi-megabyte file;
//   - every other URL is served exactly as written: another host, a local
//     file, an SVG or GIF, and an upload whose author chose a crop, trim or
//     overlay (re-deriving those changes the image or chains a derivation the
//     CDN never refreshes) — except the platform's own logo trim on a
//     versioned upload, which is resized after the trim;
//   - the page's main image is fetched eagerly at high priority, every other
//     image lazily, and fixed-size images carry their width and height;
//   - a CDN-hosted hero video gets a still poster frame and plays a re-encoded,
//     width-capped rendition, with the original as the fallback source;
//   - the baked block renderer hands every block its CMS video URLs as the
//     rendition, so a generated block with a plain <video> never fetches the
//     original;
//   - an empty optional image or video field (null) draws nothing and fails
//     no page, and `isResizable` answers false for it, which is what an
//     existing site's own KiteImage copy asks first.
//
// Self-contained tsx script (the template ships no unit-test runner), run in CI
// by nextjs-template-code-quality.yml. Exits non-zero on any failure.
//
// Run locally: pnpm exec tsx src/lib/kite-image.test.tsx

// Explicit React import: this file sits outside tsconfig.json's scope, so the
// runner uses the classic JSX transform (see Footer.test.tsx).
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Hero } from '../components/blocks/Hero';
import { KiteImage } from '../components/blocks/KiteImage';
import { KiteVideo } from '../components/blocks/KiteVideo';
import { LogoCloud } from '../components/blocks/LogoCloud';
import kiteImageLoader from './kite-image-loader';
import {
  isResizable,
  kiteImageUrl,
  RESPONSIVE_WIDTHS,
  SRCSET_FALLBACK_WIDTH,
  SRCSET_WIDTHS,
  kiteVideoPosterUrl,
  kiteVideoSources,
  kiteVideoUrl,
  withVideoRenditions,
} from './kite-image';
import { RenderBlocks } from '../components/blocks/RenderBlocks';

let failures = 0;
function check(name: string, condition: boolean): void {
  if (condition) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.error(`  FAIL ${name}`);
  }
}

const CDN = 'https://static.kite.ai/image/upload/';
const ASSET = 'v1789396035/app/5faed0c9/hero-sep2026/counter-r1.png';
const ORIGINAL = `${CDN}${ASSET}`;
const at = (width: number) => `${CDN}c_limit,w_${width},f_auto,q_auto/${ASSET}`;

// This file reaches existing sites through the Payload layer sync; their own
// KiteImage copy does not, and imports exactly these. Changing what they answer
// changes the images on every existing site, which needs the owner's go-ahead.
check(
  "an existing site's KiteImage gets the helper answers it was built with",
  JSON.stringify(RESPONSIVE_WIDTHS) ===
    JSON.stringify([640, 828, 1080, 1320, 1440, 1920]) &&
    SRCSET_FALLBACK_WIDTH === 1080 &&
    isResizable(ORIGINAL) &&
    RESPONSIVE_WIDTHS.every(
      (w) =>
        kiteImageUrl(ORIGINAL, { width: w }) ===
        `${CDN}c_limit,w_${w},f_auto,q_auto/${ASSET}`,
    ) &&
    kiteImageUrl(ORIGINAL, { width: 320, height: 240 }) ===
      kiteImageUrl(ORIGINAL, { width: 320, height: 240 }, 'auto') &&
    !kiteImageUrl(ORIGINAL, { height: 48 }).includes('f_avif'),
);

check(
  'an original upload is requested resized and format-negotiated',
  kiteImageUrl(ORIGINAL, { width: 1080 }) === at(1080),
);
check(
  'a height bound is honoured for fixed-height images',
  kiteImageUrl(ORIGINAL, { height: 56 }) ===
    `${CDN}c_limit,h_56,f_auto,q_auto/${ASSET}`,
);
check(
  'delivery-only transforms are replaced, not chained',
  kiteImageUrl(`${CDN}f_auto,q_auto/${ASSET}`, { width: 640 }) === at(640) &&
    kiteImageUrl(`${CDN}w_800/${ASSET}`, { width: 640 }) === at(640),
);
check(
  'an unversioned asset path keeps its folders, underscored ones included',
  kiteImageUrl(`${CDN}app/my_folder/hero_bg.png`, { width: 640 }) ===
    `${CDN}c_limit,w_640,f_auto,q_auto/app/my_folder/hero_bg.png`,
);
check(
  'a transform-shaped filename stays the asset',
  kiteImageUrl(`${CDN}e_sunset.png`, { width: 640 }) ===
    `${CDN}c_limit,w_640,f_auto,q_auto/e_sunset.png`,
);

const TRIMMED_LOGO = `${CDN}e_trim/v1794415972/app/x/brand-mark.png`;
check(
  "the platform's trimmed logo is resized after its trim",
  kiteImageUrl(TRIMMED_LOGO, { height: 56 }) ===
    `${CDN}e_trim/c_limit,h_56,f_auto,q_auto/v1794415972/app/x/brand-mark.png`,
);
check(
  'a trimmed logo with delivery transforms has them replaced after the trim',
  kiteImageUrl(`${CDN}e_trim/f_auto,q_auto/v1794415972/app/x/brand-mark.png`, {
    width: 80,
  }) ===
    `${CDN}e_trim/c_limit,w_80,f_auto,q_auto/v1794415972/app/x/brand-mark.png`,
);
check(
  'a fixed-size trimmed logo gets a resized 1x/2x pair, never the original',
  renderToStaticMarkup(
    <KiteImage src={TRIMMED_LOGO} alt="Brand" width={40} height={40} />,
  ).includes(
    'e_trim/if_ar_gt_1/c_limit,h_80/if_else/c_limit,w_80/if_end/f_auto,q_auto/v1794415972/app/x/brand-mark.png 2x',
  ),
);

const untouched = [
  `${CDN}e_trim/f_auto,q_auto,h_80/${ASSET}`,
  // A trim on an unversioned path: a re-upload keeps the URL, so a derived
  // copy could outlive it.
  `${CDN}e_trim/app/x/brand-mark.png`,
  `${CDN}e_trim/f_auto,q_auto/c_pad,w_1024,h_1024,b_transparent/${ASSET}`,
  `${CDN}c_fill,w_1200,h_630,g_north/${ASSET}`,
  `${CDN}h_400/${ASSET}`,
  `${CDN}l_app:x:logo,w_220/fl_layer_apply,g_north_west/${ASSET}`,
  `${CDN}v1769585012/app/x/logo.svg`,
  `${CDN}v1769585012/app/x/loop.gif`,
  `${CDN}v1769585012/app/x/no-extension`,
  `${ORIGINAL}?v=2`,
  'https://static.kite.ai/video/upload/app/x/clip.mp4',
  'https://res.cloudinary.com/other/image/upload/app/x/photo.png',
  'https://images.unsplash.com/photo-1.jpg',
  '/images/team.png',
];
for (const url of untouched) {
  check(`served as written: ${url}`, kiteImageUrl(url, { width: 640 }) === url);
}

check(
  'the next/image loader uses the same rule',
  kiteImageLoader({ src: ORIGINAL, width: 1320 }) === at(1320) &&
    kiteImageLoader({ src: '/images/team.png', width: 1320 }) ===
      '/images/team.png',
);

function imgTag(element: React.ReactElement): Record<string, string> {
  const html = renderToStaticMarkup(element);
  const tag = html.match(/<img [^>]*>/)?.[0] ?? '';
  return Object.fromEntries(
    [...tag.matchAll(/([a-zA-Z-]+)="([^"]*)"/g)].map((m) => [
      m[1].toLowerCase(),
      m[2],
    ]),
  );
}

const hero = imgTag(<KiteImage src={ORIGINAL} alt="" sizes="100vw" preload />);
// The candidate a browser takes for a `100vw` srcset when it wants full
// sharpness: the smallest width covering the CSS width times the device pixel
// ratio, else the largest. Chromium can round down between two candidates, but
// for these viewports it picks the same widths.
function chosenWidth(widths: readonly number[], cssWidth: number, dpr: number) {
  const needed = cssWidth * dpr;
  const sorted = [...widths].sort((a, b) => a - b);
  return sorted.find((w) => w >= needed) ?? sorted[sorted.length - 1];
}
for (const [cssWidth, dpr] of [
  [390, 2],
  [412, 1.75],
  [414, 2],
] as const) {
  const needed = cssWidth * dpr;
  for (const [image, widths] of [
    ['an image', SRCSET_WIDTHS],
    ['the main image', RESPONSIVE_WIDTHS],
  ] as const) {
    const picked = chosenWidth(widths, cssWidth, dpr);
    check(
      `${image} on a ${cssWidth}px phone at ${dpr}x gets a candidate at most 1.3x the width it needs (${picked}w for ${needed})`,
      picked <= needed * 1.3,
    );
  }
}
for (const [cssWidth, dpr] of [
  [1350, 1],
  [1366, 1],
  [1440, 1],
] as const) {
  const picked = chosenWidth(SRCSET_WIDTHS, cssWidth, dpr);
  check(
    `a full-bleed image on a ${cssWidth}px laptop at ${dpr}x gets a candidate no wider than 1440, not 1920 (${picked}w)`,
    picked <= 1440,
  );
}
for (const [cssWidth, dpr] of [
  [360, 3],
  [390, 3],
  [1440, 1],
] as const) {
  check(
    `the ladder has a candidate that covers a ${cssWidth}px viewport at ${dpr}x`,
    SRCSET_WIDTHS.some((w) => w >= cssWidth * dpr),
  );
}
for (const [cssWidth, dpr] of [
  [360, 1],
  [320, 1],
] as const) {
  const picked = chosenWidth(SRCSET_WIDTHS, cssWidth, dpr);
  check(
    `a ${cssWidth}px grid tile at ${dpr}x gets a candidate at most 1.3x the width it shows (${picked}w)`,
    picked <= cssWidth * dpr * 1.3,
  );
}
check('browsers without srcset get the 1080 rendition', hero.src === at(1080));

const wide = imgTag(<KiteImage src={ORIGINAL} alt="" sizes="100vw" />);
check(
  'a responsive image offers resized candidates and never the original',
  wide.srcset === SRCSET_WIDTHS.map((w) => `${at(w)} ${w}w`).join(', ') &&
    !wide.srcset?.includes(`${ORIGINAL} `) &&
    wide.src !== ORIGINAL &&
    wide.sizes === '100vw',
);
check(
  'the main image leaves out the grid-tile widths',
  hero.srcset === RESPONSIVE_WIDTHS.map((w) => `${at(w)} ${w}w`).join(', '),
);
check(
  'the main image is fetched eagerly at high priority',
  hero.loading === 'eager' && hero.fetchpriority === 'high',
);

// The AVIF source the CDN's own format choice never makes: every candidate
// the <img> offers, as AVIF, for the same layout width.
function avifSource(element: React.ReactElement): Record<string, string> {
  const html = renderToStaticMarkup(element);
  const picture = html.match(/<picture class="contents"><source [^>]*>/)?.[0];
  const tag = picture?.match(/<source [^>]*>/)?.[0] ?? '';
  return Object.fromEntries(
    [...tag.matchAll(/([a-zA-Z-]+)="([^"]*)"/g)].map((m) => [
      m[1].toLowerCase(),
      m[2],
    ]),
  );
}
const avifAt = (width: number) =>
  `${CDN}c_limit,w_${width},f_avif,q_auto/${ASSET}`;
const wideAvif = avifSource(<KiteImage src={ORIGINAL} alt="" sizes="100vw" />);
check(
  'a CDN image offers AVIF at every width to browsers that decode it',
  wideAvif.type === 'image/avif' &&
    wideAvif.sizes === '100vw' &&
    wideAvif.srcset ===
      SRCSET_WIDTHS.map((w) => `${avifAt(w)} ${w}w`).join(', '),
);
const heroAvif = avifSource(
  <KiteImage src={ORIGINAL} alt="" sizes="100vw" preload />,
);
check(
  'the main image offers AVIF at its own widths',
  heroAvif.srcset ===
    RESPONSIVE_WIDTHS.map((w) => `${avifAt(w)} ${w}w`).join(', '),
);

const card = imgTag(
  <KiteImage src={ORIGINAL} alt="Product" sizes="(min-width: 768px) 33vw" />,
);
check(
  'any other image loads lazily at normal priority',
  card.loading === 'lazy' && card.fetchpriority === undefined,
);

// A photo viewer showing one image at a time: the photos one step away are
// fetched before the visitor switches to them, so the switch never shows an
// empty box while the file downloads. They wait hidden in the page, and each
// keeps its element (keyed by its address) when it becomes the shown photo,
// which is what makes the switch instant: React reuses the loaded `<img>`.
const NEXT = `${CDN}v1789396035/app/5faed0c9/gallery/next.jpg`;
const PREV = `${CDN}v1789396035/app/5faed0c9/gallery/prev.jpg`;
function allImgTags(element: React.ReactElement) {
  const html = renderToStaticMarkup(element);
  return [...html.matchAll(/<img [^>]*>/g)].map((m) =>
    Object.fromEntries(
      [...m[0].matchAll(/([a-zA-Z-]+)(?:="([^"]*)")?/g)]
        .slice(1)
        .map((a) => [a[1].toLowerCase(), a[2] ?? '']),
    ),
  );
}
const viewer = allImgTags(
  <KiteImage
    src={ORIGINAL}
    alt="Living room"
    sizes="100vw"
    className="max-h-[85vh]"
    loadAhead={[NEXT, PREV, NEXT, ORIGINAL]}
  />,
);
const [shown, ...waiting] = viewer;
check(
  'a viewer photo draws the shown image as usual, visible',
  viewer.length === 3 &&
    shown.alt === 'Living room' &&
    shown.hidden === undefined &&
    shown.loading === 'lazy' &&
    shown.srcset?.includes(`${at(640)} 640w`) === true,
);
check(
  'each photo one step away is fetched now, hidden, at low priority, once',
  waiting.length === 2 &&
    waiting.every(
      (img) =>
        img.hidden === '' &&
        img.loading === 'eager' &&
        img.fetchpriority === 'low' &&
        img.alt === '' &&
        img.sizes === '100vw' &&
        img.class === 'max-h-[85vh]',
    ) &&
    waiting[0].srcset?.includes('gallery/next.jpg 640w') === true &&
    waiting[1].srcset?.includes('gallery/prev.jpg 640w') === true,
);
// React matches keys only among siblings of one array, so the shown photo
// and the ones loaded ahead must be one flat keyed list (not an element beside
// a nested array) for a switch to reuse the element that holds the file.
function siblingKeys(element: React.ReactElement): string[] | null {
  const rendered = (element.type as (p: unknown) => React.ReactElement)(
    element.props,
  ) as React.ReactElement<{ children: unknown }>;
  const children = rendered.props.children;
  if (
    !Array.isArray(children) ||
    !children.every((child) => React.isValidElement(child))
  ) {
    return null;
  }
  return children.map((child) => String((child as React.ReactElement).key));
}
const before = siblingKeys(
  <KiteImage src={ORIGINAL} alt="" sizes="100vw" loadAhead={[NEXT]} />,
);
const after = siblingKeys(
  <KiteImage src={NEXT} alt="" sizes="100vw" loadAhead={[ORIGINAL, PREV]} />,
);
check(
  "switching to a photo loaded ahead keeps that photo's element: shown and ahead photos are siblings keyed by address",
  before !== null &&
    after !== null &&
    before.includes(NEXT) &&
    after.includes(NEXT) &&
    after.includes(ORIGINAL),
);
check(
  'an image with nothing to load ahead renders one <img>',
  allImgTags(<KiteImage src={ORIGINAL} alt="" sizes="100vw" loadAhead={[]} />)
    .length === 1,
);

const avatar = imgTag(
  <KiteImage src={ORIGINAL} alt="Ada" width={40} height={40} />,
);
// The CDN copy that covers a w x h box: a landscape source limited by its
// height, any other by its width (checked against static.kite.ai: a 1344x768
// source asked for 128x128 comes back 224x128).
const cover = (w: number, h: number, ratio: string) =>
  `${CDN}if_ar_gt_${ratio}/c_limit,h_${h}/if_else/c_limit,w_${w}/if_end/f_auto,q_auto/${ASSET}`;
check(
  'a fixed-size image carries its box size and a 1x/2x pair that covers the box',
  avatar.width === '40' &&
    avatar.height === '40' &&
    avatar.srcset === `${cover(40, 40, '1')} 1x, ${cover(80, 80, '1')} 2x`,
);
check(
  'a fixed-size image offers the same 1x/2x pair as AVIF',
  avifSource(<KiteImage src={ORIGINAL} alt="Ada" width={40} height={40} />)
    .srcset ===
    `${cover(40, 40, '1').replace('f_auto', 'f_avif')} 1x, ${cover(80, 80, '1').replace('f_auto', 'f_avif')} 2x`,
);
check(
  'a box that is not square compares the source to its own ratio',
  kiteImageUrl(ORIGINAL, { width: 64, height: 48 }) === cover(64, 48, '1.333'),
);
check(
  'a folder that only starts like a condition is still an asset path',
  kiteImageUrl(`${CDN}if_studio/hero.png`, { width: 640 }) ===
    `${CDN}c_limit,w_640,f_auto,q_auto/if_studio/hero.png`,
);
check(
  'a covering URL is not resized again',
  kiteImageUrl(cover(80, 80, '1'), { width: 640 }) === cover(80, 80, '1'),
);

const logo = imgTag(<KiteImage src={ORIGINAL} alt="Brand" height={32} />);
check(
  'a fixed-height image claims no width it does not know',
  logo.width === undefined &&
    logo.height === undefined &&
    logo.srcset?.includes(`${CDN}c_limit,h_64,f_auto,q_auto/${ASSET} 2x`),
);

// A logo slot: drawn with object-contain, so the CDN copy fits inside the
// box (checked against static.kite.ai: a 2698x3000 source asked for 128x32
// comes back 29x32, where the covering copy is 128x142).
const contained = (w: number, h: number) =>
  `${CDN}c_limit,w_${w},h_${h},f_auto,q_auto/${ASSET}`;
const slotted = imgTag(
  <LogoCloud
    blockType="logoCloud"
    logos={[{ id: 'a', imageUrl: ORIGINAL, alt: 'Crewline' }]}
  />,
);
check(
  'a logo-cloud logo carries its slot size and a 1x/2x pair that fits inside it',
  slotted.width === '128' &&
    slotted.height === '32' &&
    slotted.srcset === `${contained(128, 32)} 1x, ${contained(256, 64)} 2x`,
);

const external = imgTag(
  <KiteImage
    src="https://images.unsplash.com/photo-1.jpg"
    alt=""
    sizes="100vw"
  />,
);
check(
  'an image the CDN cannot resize is drawn as written, without a srcset',
  external.src === 'https://images.unsplash.com/photo-1.jpg' &&
    external.srcset === undefined &&
    external.sizes === undefined,
);
check(
  'an image the CDN cannot resize gets no <picture> or AVIF source',
  !renderToStaticMarkup(
    <KiteImage
      src="https://images.unsplash.com/photo-1.jpg"
      alt=""
      sizes="100vw"
    />,
  ).includes('<picture'),
);

// An optional CMS image field left empty reaches a component as null (Payload
// types it `string | null`). The page must still render, with no image and no
// preload for it, while a malformed URL that is present stays drawn as written.
function renders(element: React.ReactElement): string | null {
  try {
    return renderToStaticMarkup(element);
  } catch (error) {
    console.error('  render threw:', error);
    return null;
  }
}
const absent = [null, undefined, ''].map((src) =>
  renders(<KiteImage src={src} alt="" sizes="100vw" preload />),
);
check(
  'an absent CMS image draws nothing and preloads nothing',
  absent.every((html) => html === ''),
);
check(
  'an absent image in a fixed box draws nothing',
  renders(<KiteImage src={null} alt="" width={40} height={40} />) === '',
);
check(
  'a photo viewer with no current photo draws nothing, not its neighbours',
  renders(
    <KiteImage src={null} alt="" sizes="100vw" loadAhead={[ORIGINAL]} />,
  ) === '',
);
check(
  'a malformed image URL that is present is still drawn as written',
  imgTag(<KiteImage src="not a url" alt="" sizes="100vw" />).src ===
    'not a url',
);
// An existing site's own KiteImage copy calls isResizable on whatever the CMS
// held before it draws; only this file reaches those sites.
check(
  "an existing site's KiteImage is told an absent image is not a CDN image",
  [null, undefined].every((src) => {
    try {
      return isResizable(src) === false;
    } catch {
      return false;
    }
  }),
);
const galleryWithHole = renders(
  <RenderBlocks
    blocks={[
      {
        blockType: 'gallery',
        images: [
          { imageUrl: ORIGINAL, alt: 'Shown' },
          // A required field still null in stored data.
          { imageUrl: null as unknown as string, alt: 'Missing' },
        ],
      },
    ]}
  />,
);
check(
  'a block page with a null image renders, drawing only the images it has',
  galleryWithHole !== null &&
    [...galleryWithHole.matchAll(/<img /g)].length === 1 &&
    galleryWithHole.includes('alt="Shown"'),
);

check(
  'a CDN-hosted video gets a resized still of its first frame as poster',
  kiteVideoPosterUrl(
    'https://static.kite.ai/video/upload/v123/app/x/videos/hero.mp4',
  ) ===
    'https://static.kite.ai/video/upload/so_0,c_limit,w_1920,f_auto,q_auto/v123/app/x/videos/hero.jpg',
);
check(
  'a video carrying only delivery transforms still gets a poster',
  kiteVideoPosterUrl(
    'https://static.kite.ai/video/upload/f_auto,q_auto/v123/app/x/videos/hero.mp4',
  ) ===
    'https://static.kite.ai/video/upload/so_0,c_limit,w_1920,f_auto,q_auto/v123/app/x/videos/hero.jpg',
);
check(
  'no poster for a video hosted elsewhere or cropped by its author',
  kiteVideoPosterUrl('https://cdn.example.com/hero.mp4') === null &&
    kiteVideoPosterUrl(
      'https://static.kite.ai/video/upload/c_fill,w_1200,h_750/app/x/hero.mp4',
    ) === null,
);

const VIDEO_CDN = 'https://static.kite.ai/video/upload/';
const VIDEO_ASSET = 'v123/app/x/videos/hero.mp4';
const VIDEO = `${VIDEO_CDN}${VIDEO_ASSET}`;
const PLAYBACK = `${VIDEO_CDN}c_limit,w_1280,q_auto,vc_auto/${VIDEO_ASSET}`;

check(
  'an uploaded video plays re-encoded and width-capped, never upscaled',
  kiteVideoUrl(VIDEO) === PLAYBACK,
);
check(
  'a video carrying only delivery transforms has them replaced, not chained',
  kiteVideoUrl(`${VIDEO_CDN}q_auto,vc_auto/${VIDEO_ASSET}`) === PLAYBACK &&
    kiteVideoUrl(`${VIDEO_CDN}w_1920/${VIDEO_ASSET}`) === PLAYBACK &&
    kiteVideoUrl(PLAYBACK) === PLAYBACK,
);
check(
  'a video keeps the container it was uploaded in',
  kiteVideoUrl(`${VIDEO_CDN}v1/app/x/clip.webm`) ===
    `${VIDEO_CDN}c_limit,w_1280,q_auto,vc_auto/v1/app/x/clip.webm`,
);
const untouchedVideos = [
  `${VIDEO_CDN}so_2,du_5/${VIDEO_ASSET}`,
  `${VIDEO_CDN}e_reverse/${VIDEO_ASSET}`,
  `${VIDEO_CDN}c_fill,w_1200,h_750/${VIDEO_ASSET}`,
  `${VIDEO}?v=2`,
  `${VIDEO}#t=3`,
  'https://cdn.example.com/hero.mp4',
  'https://res.cloudinary.com/other/video/upload/v1/app/x/hero.mp4',
  '/videos/hero.mp4',
  ORIGINAL,
];
for (const url of untouchedVideos) {
  check(`video served as written: ${url}`, kiteVideoUrl(url) === url);
}

function videoSources(element: React.ReactElement): string[] {
  const html = renderToStaticMarkup(element);
  return [...html.matchAll(/<source src="([^"]*)"/g)].map((m) => m[1]);
}

const heroProps = { blockType: 'hero', heading: 'Welcome' } as const;
check(
  'the hero video plays the re-encoded rendition first, the original as fallback',
  JSON.stringify(videoSources(<Hero {...heroProps} imageUrl={VIDEO} />)) ===
    JSON.stringify([PLAYBACK, VIDEO]),
);
check(
  'a hero video the CDN cannot re-encode is offered once, as written',
  JSON.stringify(
    videoSources(
      <Hero {...heroProps} imageUrl="https://cdn.example.com/hero.mp4" />,
    ),
  ) === JSON.stringify(['https://cdn.example.com/hero.mp4']),
);

function videoTag(element: React.ReactElement): Record<string, string> {
  const tag = renderToStaticMarkup(element).match(/<video[^>]*>/)?.[0] ?? '';
  return Object.fromEntries(
    [...tag.matchAll(/([a-zA-Z-]+)(?:="([^"]*)")?/g)]
      .slice(1)
      .map((m) => [m[1].toLowerCase(), m[2] ?? '']),
  );
}

const background = videoTag(<KiteVideo src={VIDEO} muted autoPlay loop />);
check(
  'a CMS video plays the rendition with the original as fallback',
  JSON.stringify(videoSources(<KiteVideo src={VIDEO} />)) ===
    JSON.stringify([PLAYBACK, VIDEO]),
);
check(
  'a CMS video paints a CDN poster and fetches only metadata up front',
  background.poster === kiteVideoPosterUrl(VIDEO) &&
    background.preload === 'metadata' &&
    'playsinline' in background &&
    'autoplay' in background &&
    'loop' in background,
);
const content = videoTag(
  <KiteVideo src={VIDEO} controls poster="/still.jpg" preload="none" />,
);
check(
  'a content video keeps the playback options its caller chose',
  'controls' in content &&
    !('autoplay' in content) &&
    content.poster === '/still.jpg' &&
    content.preload === 'none',
);
check(
  'a video the CDN does not host is drawn once, as written, without a poster',
  JSON.stringify(
    videoSources(<KiteVideo src="https://cdn.example.com/hero.mp4" />),
  ) === JSON.stringify(['https://cdn.example.com/hero.mp4']) &&
    videoTag(<KiteVideo src="https://cdn.example.com/hero.mp4" />).poster ===
      undefined,
);
check(
  'an absent CMS video draws nothing',
  [null, undefined, ''].every(
    (src) => renders(<KiteVideo src={src} muted autoPlay loop />) === '',
  ),
);

check(
  'a rendition URL still offers the original as its fallback source',
  JSON.stringify(kiteVideoSources(PLAYBACK)) ===
    JSON.stringify([PLAYBACK, VIDEO]) &&
    JSON.stringify(kiteVideoSources('/videos/hero.mp4')) ===
      JSON.stringify(['/videos/hero.mp4']),
);

const OTHER_HOST_VIDEO = 'https://cdn.example.com/hero.mp4';
const blockData = {
  blockType: 'hero',
  heading: 'Welcome',
  imageUrl: VIDEO,
  primaryCtaLabel: 'Download the film',
  primaryCtaHref: VIDEO,
  items: [
    {
      videoSrc: VIDEO,
      videoLink: VIDEO,
      ctaTarget: VIDEO,
      href: VIDEO,
      photoUrl: ORIGINAL,
      externalClip: OTHER_HOST_VIDEO,
    },
  ],
  body: {
    root: {
      children: [{ type: 'link', fields: { url: VIDEO }, children: [] }],
    },
  },
  count: 3,
  hidden: null,
};
const rewritten = withVideoRenditions(blockData);
check(
  'every CDN video URL, in a playback field or a link, nested or not, becomes the rendition',
  rewritten.imageUrl === PLAYBACK &&
    rewritten.primaryCtaHref === PLAYBACK &&
    rewritten.items[0].videoSrc === PLAYBACK &&
    rewritten.items[0].videoLink === PLAYBACK &&
    rewritten.items[0].ctaTarget === PLAYBACK &&
    rewritten.items[0].href === PLAYBACK &&
    rewritten.body.root.children[0].fields.url === PLAYBACK,
);
check(
  'an image, a video on another host and non-URL values are untouched, and the CMS data is not mutated',
  rewritten.items[0].photoUrl === ORIGINAL &&
    rewritten.items[0].externalClip === OTHER_HOST_VIDEO &&
    rewritten.heading === 'Welcome' &&
    rewritten.count === 3 &&
    rewritten.hidden === null &&
    blockData.imageUrl === VIDEO &&
    blockData.items[0].href === VIDEO,
);
const collectionItem = withVideoRenditions({
  slug: 'spring-retreat',
  title: 'Spring retreat',
  gallery: [{ clipUrl: VIDEO }],
});
check(
  'a collection item gets the same rendition as a block',
  collectionItem.gallery[0].clipUrl === PLAYBACK &&
    collectionItem.slug === 'spring-retreat',
);

// Gallery draws its items' URL field as written (KiteImage leaves a non-image
// URL alone), standing in for a generated block with a plain <video src>: the
// rendition can only appear here if the renderer rewrote the block's data.
const rendered = renderToStaticMarkup(
  <RenderBlocks
    blocks={[
      { blockType: 'gallery', images: [{ imageUrl: VIDEO, alt: 'Clip' }] },
      {
        blockType: 'hero',
        heading: 'Welcome',
        imageUrl: VIDEO,
        primaryCtaLabel: 'Download the film',
        primaryCtaHref: VIDEO,
      },
    ]}
  />,
);
check(
  'the block renderer hands blocks the rendition, never the original, as a field value',
  JSON.stringify(
    [...rendered.matchAll(/<img [^>]*src="([^"]*)"/g)].map((m) => m[1]),
  ) === JSON.stringify([PLAYBACK]),
);
check(
  'a hero CTA linking to the uploaded video links to the rendition',
  rendered.includes(`href="${PLAYBACK}"`) &&
    !rendered.includes(`href="${VIDEO}"`),
);
check(
  'a rewritten hero video still falls back to the original',
  JSON.stringify(
    [...rendered.matchAll(/<source src="([^"]*)"/g)].map((m) => m[1]),
  ) === JSON.stringify([PLAYBACK, VIDEO]),
);

// A team's private photo or video: served as written until the platform sets
// NEXT_PUBLIC_KITE_MEDIA_URL and NEXT_PUBLIC_KITE_WEBSITE_ID (once the team's
// new files are stored private); then, for a file in the site's own folder,
// through that address, signature dropped, resized the same way.
const KITE_MEDIA = 'https://kite.example/api/v1/site-media';
const PRIVATE_ASSET = 'v1700000000/app/5faed0c9/hero.png';
const SIGNED_PHOTO = `https://static.kite.ai/image/authenticated/s--AbCd_9-x--/${PRIVATE_ASSET}`;
const SIGNED_VIDEO =
  'https://static.kite.ai/video/authenticated/s--AbCd_9-x--/v1700000000/app/5faed0c9/intro.mp4';
const SIGNED_GIF = `https://static.kite.ai/image/authenticated/s--AbCd_9-x--/v1700000000/app/5faed0c9/spin.gif`;

delete process.env.NEXT_PUBLIC_KITE_MEDIA_URL;
check(
  'without the media address, a private link is served exactly as written',
  kiteImageUrl(SIGNED_PHOTO, { width: 640 }) === SIGNED_PHOTO &&
    !isResizable(SIGNED_PHOTO) &&
    kiteVideoUrl(SIGNED_VIDEO) === SIGNED_VIDEO &&
    JSON.stringify(kiteVideoSources(SIGNED_VIDEO)) ===
      JSON.stringify([SIGNED_VIDEO]) &&
    kiteVideoPosterUrl(SIGNED_VIDEO) === null &&
    JSON.stringify(withVideoRenditions({ image: SIGNED_PHOTO })) ===
      JSON.stringify({ image: SIGNED_PHOTO }),
);

process.env.NEXT_PUBLIC_KITE_MEDIA_URL = `${KITE_MEDIA}/`;
check(
  'without the website id, a private link is served exactly as written',
  kiteImageUrl(SIGNED_PHOTO, { width: 640 }) === SIGNED_PHOTO &&
    kiteVideoUrl(SIGNED_VIDEO) === SIGNED_VIDEO,
);

process.env.NEXT_PUBLIC_KITE_WEBSITE_ID = '5faed0c9';
// The platform signs only the site's own folder; a chat's, a task's or a
// team's file is shown by its own signed link, unresized.
const OTHER_FOLDERS = [
  'https://static.kite.ai/image/authenticated/s--AbCd_9-x--/v1700000000/app/0c1d2e3f/hero.png',
  'https://static.kite.ai/image/authenticated/s--AbCd_9-x--/c_limit,w_800/v1700000000/teams/5faed0c9/hero.png',
  'https://static.kite.ai/image/authenticated/s--AbCd_9-x--/v1700000000/app/5faed0c9-other/hero.png',
];
const OTHER_VIDEO =
  'https://static.kite.ai/video/authenticated/s--AbCd_9-x--/v1700000000/task/0c1d2e3f/intro.mp4';
check(
  "a private link outside the site's own folder is served exactly as written",
  OTHER_FOLDERS.every(
    (url) =>
      kiteImageUrl(url, { width: 640 }) === url &&
      !isResizable(url) &&
      JSON.stringify(withVideoRenditions({ image: url })) ===
        JSON.stringify({ image: url }),
  ) &&
    kiteVideoUrl(OTHER_VIDEO) === OTHER_VIDEO &&
    JSON.stringify(kiteVideoSources(OTHER_VIDEO)) ===
      JSON.stringify([OTHER_VIDEO]) &&
    kiteVideoPosterUrl(OTHER_VIDEO) === null,
);
check(
  'a private photo is requested resized through the media address, never by its signed link',
  isResizable(SIGNED_PHOTO) &&
    kiteImageUrl(SIGNED_PHOTO, { width: 640 }) ===
      `${KITE_MEDIA}/image/authenticated/c_limit,w_640,f_auto,q_auto/${PRIVATE_ASSET}` &&
    kiteImageLoader({ src: SIGNED_PHOTO, width: 1080 }) ===
      `${KITE_MEDIA}/image/authenticated/c_limit,w_1080,f_auto,q_auto/${PRIVATE_ASSET}`,
);
check(
  'a private photo the code already points at the media address is resized there',
  kiteImageUrl(`${KITE_MEDIA}/image/authenticated/${PRIVATE_ASSET}`, {
    width: 828,
  }) ===
    `${KITE_MEDIA}/image/authenticated/c_limit,w_828,f_auto,q_auto/${PRIVATE_ASSET}`,
);
check(
  'a private GIF is not resized but still goes through the media address',
  kiteImageUrl(SIGNED_GIF, { width: 640 }) ===
    `${KITE_MEDIA}/image/authenticated/v1700000000/app/5faed0c9/spin.gif`,
);
check(
  'a public upload is unchanged by the media address',
  kiteImageUrl(ORIGINAL, { width: 1080 }) === at(1080),
);
const privateVideo = `${KITE_MEDIA}/video/authenticated/`;
check(
  'a private video plays, falls back and shows its poster through the media address',
  JSON.stringify(kiteVideoSources(SIGNED_VIDEO)) ===
    JSON.stringify([
      `${privateVideo}c_limit,w_1280,q_auto,vc_auto/v1700000000/app/5faed0c9/intro.mp4`,
      `${privateVideo}v1700000000/app/5faed0c9/intro.mp4`,
    ]) &&
    kiteVideoPosterUrl(SIGNED_VIDEO) ===
      `${privateVideo}so_0,c_limit,w_1920,f_auto,q_auto/v1700000000/app/5faed0c9/intro.jpg`,
);
check(
  "CMS data's private links reach blocks through the media address",
  JSON.stringify(
    withVideoRenditions({ image: SIGNED_PHOTO, items: [{ src: SIGNED_GIF }] }),
  ) ===
    JSON.stringify({
      image: `${KITE_MEDIA}/image/authenticated/${PRIVATE_ASSET}`,
      items: [
        {
          src: `${KITE_MEDIA}/image/authenticated/v1700000000/app/5faed0c9/spin.gif`,
        },
      ],
    }),
);
check(
  'a KiteImage of a private photo carries no signed link',
  (() => {
    const html = renderToStaticMarkup(
      <KiteImage src={SIGNED_PHOTO} alt="Hero" sizes="100vw" />,
    );
    return (
      !html.includes('static.kite.ai') &&
      html.includes(
        `${KITE_MEDIA}/image/authenticated/c_limit,w_1080,f_avif,q_auto/${PRIVATE_ASSET}`,
      )
    );
  })(),
);
delete process.env.NEXT_PUBLIC_KITE_MEDIA_URL;
delete process.env.NEXT_PUBLIC_KITE_WEBSITE_ID;

// next.config.mjs is read, not copied: its deviceSizes are what next/image
// would ask the loader for, so they must stay the srcset ladder.
let configDeviceSizes: unknown;
try {
  const { default: config } = await import('../../next.config.mjs');
  configDeviceSizes = (await config()).images?.deviceSizes;
} catch (error) {
  console.error('  could not load next.config.mjs:', error);
}
check(
  'next.config deviceSizes equal the srcset ladder',
  JSON.stringify(configDeviceSizes) === JSON.stringify([...SRCSET_WIDTHS]),
);

if (failures > 0) {
  console.error(`\n${failures} image delivery check(s) failed`);
  process.exit(1);
}
console.log('\nimage delivery contract OK');
